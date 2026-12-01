import { launch, check, report, todayStr, daysAgo, abort } from './harness.mjs';

// The daily star limit: at most five stars a day, by the day a task is ticked; the Day page
// says where today stands; and a task unticked after its star was spent takes the star off
// tomorrow's limit rather than leaving the balance below zero.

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
const fresh = { baseline: 0, spent: 0, eggs: [], creatures: [], activeId: null };
const counter = (page) => page.locator('.dt-star-count');
const line = (page) => page.locator('.dt-stars-line');
const box = (page, i) => page.locator('.dt-task-row', { hasText: `Task ${i}` }).locator('.dt-checkbox');
const slots = (page, state) => page.locator(`.dt-stars-line .slot[data-slot="${state}"]`);
const settle = (page) => page.waitForTimeout(1200);
const T = todayStr();
const tomorrow = (() => { const d = new Date(); d.setDate(d.getDate() + 1); return todayStr(d); })();

async function run() {
  // ---- earning up to the limit ----
  {
    const { browser, page, kv, errors } = await launch({ seed: seed(fresh) });
    check('the Day page shows today\'s stars', await line(page).isVisible());
    check('with five open slots to start', await slots(page, 'open').count() === 5 && await slots(page, 'earned').count() === 0);
    check('and says 0 of 5', (await line(page).innerText()).includes('0 of 5 stars today'), await line(page).innerText());

    for (let i = 0; i < 3; i++) await box(page, i).click();
    await settle(page);
    check('three ticks fill three slots', await slots(page, 'earned').count() === 3, String(await slots(page, 'earned').count()));
    check('and the counter shows three', (await counter(page).innerText()).trim() === '3');

    await box(page, 3).click();
    await box(page, 4).click();
    await settle(page);
    check('five fill the line', await slots(page, 'earned').count() === 5);
    check('and it says that is all for today', (await line(page).innerText()).includes("that's all for today"), await line(page).innerText());

    await box(page, 5).click();
    const flying = await page.locator('.dt-star-flight').count();
    check('a sixth tick sends no star', flying === 0, String(flying));
    await settle(page);
    check('the task is still ticked', await box(page, 5).evaluate((el) => el.classList.contains('checked')));
    check('and the counter stays at five', (await counter(page).innerText()).trim() === '5', await counter(page).innerText());

    const days = JSON.parse(kv['all-days']);
    check('each tick saved the day it was made', days[T] && days[T].tickedOn && days[T].tickedOn.r0 === T, JSON.stringify(days[T]));
    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- catching up: old days' ticks are today's stars ----
  {
    // Six of an old day's tasks ticked today, and four of another's ticked on the day.
    const old = daysAgo(3);
    const older = daysAgo(4);
    const days = {
      [old]: { oneOff: [], removedRecurring: [], completed: { r0: true, r1: true, r2: true, r3: true, r4: true, r5: true },
        tickedOn: { r0: T, r1: T, r2: T, r3: T, r4: T, r5: T } },
      [older]: { oneOff: [], removedRecurring: [], completed: { r0: true, r1: true, r2: true, r3: true },
        tickedOn: { r0: older, r1: older, r2: older, r3: older } },
    };
    const { browser, page, errors } = await launch({ seed: seed(fresh, days) });
    check('old days ticked today earn today\'s five, and the day ticked on the day its four',
      (await counter(page).innerText()).trim() === '9', await counter(page).innerText());
    check('today\'s line counts the catching up', (await line(page).innerText()).includes('5 of 5 stars today'),
      await line(page).innerText());
    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- unticking with nothing left: tomorrow pays ----
  {
    // Three earned today and three spent: the balance is zero.
    const days = { [T]: { oneOff: [], completed: { r0: true, r1: true, r2: true }, removedRecurring: [], tickedOn: { r0: T, r1: T, r2: T } } };
    const { browser, page, kv, errors } = await launch({ seed: seed({ ...fresh, spent: 3 }, days) });
    check('spent everything: zero', (await counter(page).innerText()).trim() === '0');
    await box(page, 0).click();
    await settle(page);
    check('unticking leaves the balance at zero, not below', (await counter(page).innerText()).trim() === '0');
    const game = JSON.parse(kv.game);
    check('and owes the star from tomorrow', game.debts && game.debts[tomorrow] === 1, JSON.stringify(game));
    check('the line says tomorrow has one fewer', (await line(page).innerText()).includes('1 fewer tomorrow'), await line(page).innerText());

    await box(page, 0).click();
    await settle(page);
    check('ticking it again earns a star you can see', (await counter(page).innerText()).trim() === '1', await counter(page).innerText());
    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- a day with stars taken back ----
  {
    const { browser, page, errors } = await launch({ seed: seed({ ...fresh, spent: 2, debts: { [T]: 2 }, forgiven: 2 }) });
    check('a debt today leaves three to earn', (await line(page).innerText()).includes('0 of 3 stars today'), await line(page).innerText());
    check('two slots are struck through', await slots(page, 'taken').count() === 2);
    check('and it says why', (await line(page).innerText()).includes('2 taken back for an unticked task'));
    for (let i = 0; i < 4; i++) await box(page, i).click();
    await settle(page);
    check('four ticks earn three', (await counter(page).innerText()).trim() === '3', await counter(page).innerText());
    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- in Chinese ----
  {
    const { browser, page, errors } = await launch({ seed: seed(fresh), lang: 'zh-CN' });
    check('zh: the line is translated', (await line(page).innerText()).includes('今天的星星 0/5'), await line(page).innerText());
    check('zh: no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  await report();
}
run().catch(abort);
