import { launch, check, report, todayStr, daysAgo, abort } from './harness.mjs';

// The daily quest: ticking tasks reaches milestones at one, three and five tasks, each
// paying its stars once, through a popup that stays until you collect it. The header's
// counter rings today's progress and opens the quest.

const GID = 'g1';
const repeats = Array.from({ length: 7 }, (_, i) => ({
  id: `r${i}`, name: `Task ${i}`, goalId: GID, freq: 'weekly', days: [0, 1, 2, 3, 4, 5, 6], createdDate: daysAgo(60),
}));
const seed = (game, days = {}) => ({
  goals: JSON.stringify([{ id: GID, name: 'Home', kind: 'ongoing' }]),
  'recurring-tasks': JSON.stringify(repeats),
  presets: JSON.stringify([]),
  'all-days': JSON.stringify(days),
  groceries: JSON.stringify({ items: [] }),
  game: JSON.stringify(game),
});
const T = todayStr();
const fresh = { baseline: 0, spent: 0, eggs: [], creatures: [], activeId: null };
const counter = (page) => page.locator('.dt-star-count');
const box = (page, i) => page.locator('.dt-task-row', { hasText: `Task ${i}` }).locator('.dt-checkbox');
const popup = (page) => page.locator('.dt-reward');
const collect = async (page) => { await page.locator('.dt-reward-collect').click(); await page.waitForTimeout(900); };
const ringTicked = async (page) => Number(await page.locator('.dt-star-count .dt-quest-ring').getAttribute('data-ticked'));

async function run() {
  // ---- the first task, and the popup ----
  {
    const { browser, page, kv, errors } = await launch({ rewards: 'manual', seed: seed(fresh) });
    check('no popup before anything is ticked', await popup(page).count() === 0);
    check('the counter rings an empty quest', await ringTicked(page) === 0);
    await box(page, 0).click();
    await popup(page).waitFor();
    check('one tick: the quest is complete', /Quest complete!/.test(await popup(page).innerText()), await popup(page).innerText());
    check('and pays one star', /\+1 stars?/.test(await popup(page).innerText()));
    check('the ring shows one', await ringTicked(page) === 1);
    check('the star is not paid until collected', (await counter(page).innerText()).trim() === '0');
    check('Collect has the focus', await page.evaluate(() => document.activeElement?.classList.contains('dt-reward-collect')));

    // There is no way out but Collect.
    await page.mouse.click(10, 10);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    check('tapping outside or Escape leaves it open', await popup(page).count() === 1);

    await collect(page);
    check('collecting closes it', await popup(page).count() === 0);
    check('and pays the star', (await counter(page).innerText()).trim() === '1', await counter(page).innerText());
    await page.waitForTimeout(600);
    const game = JSON.parse(kv.game);
    check('the claim is written down', JSON.stringify(game.claims) === JSON.stringify({ [T]: [1] }), JSON.stringify(game));
    check('the quest began today', game.questFrom === T);

    // Two more: the second milestone. One between them reaches nothing.
    await box(page, 1).click();
    await page.waitForTimeout(300);
    check('two ticks reach nothing new', await popup(page).count() === 0);
    await box(page, 2).click();
    await popup(page).waitFor();
    check('three ticks pay two', /\+2 stars/.test(await popup(page).innerText()), await popup(page).innerText());
    await collect(page);
    await page.waitForTimeout(500);
    check('three stars now', (await counter(page).innerText()).trim() === '3', await counter(page).innerText());

    await box(page, 3).click();
    await box(page, 4).click();
    await popup(page).waitFor();
    await collect(page);
    await page.waitForTimeout(500);
    check('five ticks: the day pays five', (await counter(page).innerText()).trim() === '5');
    await box(page, 5).click();
    await page.waitForTimeout(400);
    check('a sixth pays nothing more', await popup(page).count() === 0 && (await counter(page).innerText()).trim() === '5');
    check('and the ring stays full at five', await ringTicked(page) === 5);

    const days = JSON.parse(kv['all-days']);
    check('each tick saved the day it was made', days[T] && days[T].tickedOn && days[T].tickedOn.r0 === T, JSON.stringify(days[T]));
    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- the quest sheet ----
  {
    const days = { [T]: { oneOff: [], removedRecurring: [], completed: { r0: true, r1: true }, tickedOn: { r0: T, r1: T } } };
    const { browser, page, errors } = await launch({ rewards: 'manual', seed: seed({ ...fresh, questFrom: T, claims: { [T]: [1] } }, days) });
    check('a reward already collected shows no popup', await popup(page).count() === 0);
    await counter(page).click();
    const sheet = page.locator('.dt-quest-sheet');
    await sheet.waitFor();
    check('the counter opens the quest', /Daily quest/.test(await sheet.innerText()));
    check('it says how many are ticked', /2 tasks ticked today/.test(await sheet.innerText()), await sheet.innerText());
    const states = await page.locator('.dt-quest-row:not([data-milestone="all"])').evaluateAll((els) => els.map((e) => e.dataset.state));
    check('one collected, two still to reach', JSON.stringify(states) === '["claimed","locked","locked"]', JSON.stringify(states));
    check('and how far the next is', /1 to go/.test(await page.locator('.dt-quest-row[data-milestone="3"]').innerText()));
    await page.locator('.dt-quest-sheet .dt-icon-btn').click();
    check('it closes', await sheet.count() === 0);
    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- catching up: old days' ticks count toward today ----
  {
    const old = daysAgo(3);
    const days = { [old]: { oneOff: [], removedRecurring: [], completed: { r0: true, r1: true, r2: true }, tickedOn: { r0: T, r1: T, r2: T } } };
    const { browser, page, errors } = await launch({ rewards: 'manual', seed: seed({ ...fresh, questFrom: T }, days) });
    await popup(page).waitFor();
    check('opening with rewards waiting shows the first', /\+1 star/.test(await popup(page).innerText()), await popup(page).innerText());
    await collect(page);
    await popup(page).waitFor();
    check('then the next', /\+2 stars/.test(await popup(page).innerText()));
    await collect(page);
    await page.waitForTimeout(500);
    check('an old day ticked today paid today\'s three', (await counter(page).innerText()).trim() === '3', await counter(page).innerText());
    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- a save from before the quest keeps its stars ----
  {
    const days = {
      [daysAgo(2)]: { oneOff: [], removedRecurring: [], completed: { r0: true, r1: true }, tickedOn: { r0: daysAgo(2), r1: daysAgo(2) } },
      [T]: { oneOff: [], removedRecurring: [], completed: { r0: true }, tickedOn: { r0: T } },
    };
    const { browser, page, kv, errors } = await launch({ rewards: 'manual', seed: seed(fresh, days) });
    await popup(page).waitFor();
    check('the earlier days\' stars are kept', (await counter(page).innerText()).trim() === '2', await counter(page).innerText());
    await collect(page);
    await page.waitForTimeout(500);
    check('and today\'s tick is paid by the quest', (await counter(page).innerText()).trim() === '3', await counter(page).innerText());
    const game = JSON.parse(kv.game);
    check('the quest starts today on an old save', game.questFrom === T && game.baseline === 0, JSON.stringify(game));
    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- the all-done bonus chest ----
  {
    // Two tasks today (r0 and r1 only), the first milestone already collected.
    const two = repeats.slice(0, 2);
    const seedTwo = { ...seed({ ...fresh, questFrom: T }), 'recurring-tasks': JSON.stringify(two) };
    const { browser, page, kv, errors } = await launch({ rewards: 'manual', seed: seedTwo });
    const chest = page.locator('.dt-bonus-chest');
    check('a chest sits at the end of today\'s progress bar', await page.locator('.dt-progress .dt-bonus-chest').count() === 1);
    check('shut and quiet to start', await chest.getAttribute('data-state') === 'locked' && await page.locator('.dt-bonus-dot').count() === 0);
    await box(page, 0).click();
    await collect(page);
    check('still shut with one of two done', await chest.getAttribute('data-state') === 'locked');
    await box(page, 1).click();
    await page.waitForTimeout(300);
    check('every task done: it is ready', await chest.getAttribute('data-state') === 'ready');
    check('with a dot on it', await page.locator('.dt-bonus-dot').count() === 1);
    check('and it shakes', await chest.evaluate((el) => getComputedStyle(el).animationName) === 'dt-chest-shake');
    check('two ticks reach no milestone, so no popup', await popup(page).count() === 0);
    const before = Number((await counter(page).innerText()).trim());
    await chest.click();
    await page.waitForTimeout(900);
    check('tapping it pays a bonus star', Number((await counter(page).innerText()).trim()) === before + 1, await counter(page).innerText());
    check('and opens it', await chest.getAttribute('data-state') === 'claimed' && await page.locator('.dt-bonus-dot').count() === 0);
    await page.waitForTimeout(500);
    check('the bonus day is written down', JSON.stringify(JSON.parse(kv.game).bonus) === JSON.stringify([T]), kv.game);
    await chest.click();
    check('tapping it again opens the quest', await page.locator('.dt-quest-sheet [data-milestone="all"][data-state="claimed"]').count() === 1);
    await page.locator('.dt-quest-sheet .dt-icon-btn').click();
    // Another day's page has no chest: the bonus is today's.
    await page.locator('.dt-day-tab:not(.today)').first().click();
    await page.waitForTimeout(200);
    check('no chest on another day', await chest.count() === 0);
    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- in Chinese ----
  {
    const { browser, page, errors } = await launch({ rewards: 'manual', seed: seed(fresh), lang: 'zh-CN' });
    await box(page, 0).click();
    await popup(page).waitFor();
    check('zh: the popup is translated', /任务完成！/.test(await popup(page).innerText()) && /领取/.test(await popup(page).innerText()),
      await popup(page).innerText());
    await collect(page);
    await counter(page).click();
    check('zh: the quest is translated', /每日任务/.test(await page.locator('.dt-quest-sheet').innerText()));
    check('zh: no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  await report();
}
run().catch(abort);
