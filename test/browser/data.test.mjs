// Whether what you have survives: a backup, a write the app was closed in the middle
// of, a sign-out. Each check here was written against a real way of losing something —
// none of them hypothetical — and the comment on each says which.

import { launch, check, report, todayStr, daysAgo, abort, USER } from './harness.mjs';
import { STAGE_AT, FEED_COST } from '../../src/game.js';
const [, KID_AT, , ADULT_AT] = STAGE_AT;

const GID = 'g1';
// Twelve completed one-offs in the past, so stars exist above a zero baseline.
const history = () => {
  const days = {};
  for (let i = 1; i <= 12; i += 1) {
    days[daysAgo(i)] = { oneOff: [{ id: `o${i}`, name: 'Walk', goalId: GID }], completed: { [`o${i}`]: true }, removedRecurring: [] };
  }
  return days;
};
const base = (game, extra = {}) => ({
  goals: JSON.stringify([{ id: GID, name: 'Fitness', kind: 'ongoing', achievedDate: null }]),
  'recurring-tasks': JSON.stringify([]),
  presets: JSON.stringify([]),
  'all-days': JSON.stringify(history()),
  ...(game ? { game: JSON.stringify(game) } : {}),
  ...extra,
});

// A hatchery worth losing: a grown fox, an egg on its way, a cushion, a pin.
const PETS = {
  baseline: 0, spent: 7,
  eggs: [{ id: 'e1', species: 'frog', progress: 0 }],
  creatures: [{ id: 'c1', species: 'fox', progress: ADULT_AT }],
  activeId: 'c1', icon: { species: 'fox', stage: 'adult' },
  owned: ['cushion'], room: {},
  // The history above is a 12-day streak, which brings Ember's egg: already taken in.
  gifts: ['streak-5', 'streak-10'],
};

const openSettings = async (page) => {
  await page.locator('.dt-settings-btn').click();
  await page.waitForSelector('.dt-manage-sheet');
};
// The confirmation, found by what it is rather than where it falls in the markup.
const confirm = (page) => page.getByRole('alertdialog').locator('.dt-btn-primary').click();

async function run() {
  // ---- a backup carries the hatchery ----
  //
  // It did not: the export held goals, repeats, presets and days, and no `game`. So a
  // backup restored onto a new account brought back every task and not one pet — and
  // since stars are earned above a baseline that lives in the game blob, the new
  // account then counted all that restored history as spent.
  let exported = null;
  {
    const { browser, page, errors } = await launch({ seed: base(PETS) });
    await openSettings(page);
    await page.getByRole('button', { name: 'Export' }).click();
    await page.waitForSelector('.dt-backup-textarea');
    exported = JSON.parse(await page.locator('.dt-backup-textarea').inputValue());
    // Read through a default, so a backup with no hatchery fails the checks below one by
    // one instead of throwing on the first and reporting nothing.
    const game = exported.game || {};
    check('a backup has the hatchery in it', !!exported.game, Object.keys(exported).join(','));
    check('with the creatures', (game.creatures || []).some((c) => c.id === 'c1' && c.species === 'fox'),
      JSON.stringify(game.creatures));
    check('and the eggs', (game.eggs || []).some((e) => e.id === 'e1'), JSON.stringify(game.eggs));
    check('and what was bought', (game.owned || []).includes('cushion'), JSON.stringify(game.owned));
    check('and the baseline stars are counted from', game.baseline === 0, String(game.baseline));
    check('and still everything it had before', ['goals', 'recurring', 'presets', 'days'].every((k) => k in exported),
      Object.keys(exported).join(','));
    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- ...and restoring it onto a new account brings the pets back ----
  {
    // A new account with a little history of its own, so the baseline it writes for
    // itself on first run is not the backup's — with an empty one they are both zero,
    // and a restore that ignored the backup's hatchery would pass by coincidence.
    const own = {};
    for (let i = 1; i <= 3; i += 1) own[daysAgo(20 + i)] = { oneOff: [{ id: `n${i}`, name: 'x' }], completed: { [`n${i}`]: true }, removedRecurring: [] };
    const { browser, page, kv, errors } = await launch({ seed: base(null, { 'all-days': JSON.stringify(own) }) });
    await page.waitForTimeout(900);           // let it write its own baseline
    check('the new account starts its own count first', JSON.parse(kv.game || '{}').baseline === 3,
      String(JSON.parse(kv.game || '{}').baseline));
    await openSettings(page);
    await page.getByRole('button', { name: 'Restore' }).click();
    // The export's own file, but sure of having a hatchery in it: this checks that a
    // restore *uses* one, which has to be able to fail on its own even if the export
    // check above has already failed for leaving it out.
    const backup = { ...exported, game: exported.game || PETS };
    await page.locator('.dt-backup-textarea').fill(JSON.stringify(backup));
    await page.locator('.dt-modal-actions .dt-btn-primary', { hasText: 'Restore' }).click();
    await confirm(page);
    await page.waitForTimeout(1200);
    const g = JSON.parse(kv.game || '{}');
    check('restoring puts the creatures back', (g.creatures || []).some((c) => c.id === 'c1'), JSON.stringify(g.creatures));
    check('and the eggs', (g.eggs || []).some((e) => e.id === 'e1'), JSON.stringify(g.eggs));
    check('and the cushion', (g.owned || []).includes('cushion'), JSON.stringify(g.owned));
    // The baseline came with it, so the restored history is earned against the
    // backup's own line rather than treated as spent.
    check('and the baseline, not the new account\'s', g.baseline === 0, String(g.baseline));
    check('so the stars come back too', Number((await page.locator('.dt-star-count').innerText()).trim()) === 12 - PETS.spent,
      await page.locator('.dt-star-count').innerText());
    await page.locator('.dt-tab[data-tab="pet"]').click();
    await page.waitForSelector('.dt-room');
    check('and the fox is in the room', await page.locator('.dt-resident[data-pet="c1"]').count() === 1);
    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- a backup from before the hatchery was included leaves your pets alone ----
  //
  // Those have no `game` key at all. Restoring one replaces your tasks, as it always
  // did — it must not read the missing key as "no pets" and replace them with nothing.
  {
    const { browser, page, kv, errors } = await launch({ seed: base(PETS) });
    const older = { exportedAt: '2026-01-01T00:00:00.000Z', goals: [], recurring: [], presets: [], days: {} };
    await openSettings(page);
    await page.getByRole('button', { name: 'Restore' }).click();
    await page.locator('.dt-backup-textarea').fill(JSON.stringify(older));
    await page.locator('.dt-modal-actions .dt-btn-primary', { hasText: 'Restore' }).click();
    await confirm(page);
    await page.waitForTimeout(1200);
    const g = JSON.parse(kv.game || '{}');
    check('an older backup restores the tasks', JSON.parse(kv['all-days']) && Object.keys(JSON.parse(kv['all-days'])).length === 0,
      kv['all-days'].slice(0, 60));
    check('and leaves the pets exactly as they were', JSON.stringify(g.creatures) === JSON.stringify(PETS.creatures),
      JSON.stringify(g.creatures));
    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- the confirmation says what a restore replaces ----
  {
    const { browser, page } = await launch({ seed: base(PETS) });
    await openSettings(page);
    await page.getByRole('button', { name: 'Restore' }).click();
    await page.locator('.dt-backup-textarea').fill(JSON.stringify(exported));
    await page.locator('.dt-modal-actions .dt-btn-primary', { hasText: 'Restore' }).click();
    const message = await page.getByRole('alertdialog').innerText();
    check('the restore warning mentions the pets', /pets/.test(message), message);
    await browser.close();
  }

  // ---- a write the app was closed in the middle of is sent on the next launch ----
  //
  // Writes are debounced and mirrored to the device first, and a mirror still there at
  // launch is a write that never reached the server. Days were replayed and re-sent;
  // the game was replayed onto the screen and never re-sent — so the server kept the
  // stale copy, another device saw the old pets, and the mirror replayed itself again
  // on every launch until some later feed happened to write over it.
  {
    const fed = { ...PETS, spent: PETS.spent + 1, creatures: [...PETS.creatures, { id: 'c2', species: 'cat', progress: KID_AT }] };
    const mirror = JSON.stringify({ userId: USER, savedAt: Date.now() - 60000, value: JSON.stringify(fed) });
    const { browser, page, kv, errors } = await launch({
      seed: base(PETS),
      local: { 'ledger:unflushed:game': mirror },
    });
    await page.waitForTimeout(1500);
    const g = JSON.parse(kv.game || '{}');
    check('the unsent game write reaches the server', (g.creatures || []).some((c) => c.id === 'c2'),
      JSON.stringify(g.creatures));
    check('with the stars it spent', g.spent === PETS.spent + 1, String(g.spent));
    const left = await page.evaluate(() => localStorage.getItem('ledger:unflushed:game'));
    check('and the mirror is cleared once it has', left === null, String(left).slice(0, 60));
    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- a mirror left by somebody else is never replayed into your account ----
  {
    const theirs = { ...PETS, creatures: [{ id: 'x1', species: 'inky', progress: ADULT_AT }] };
    const mirror = JSON.stringify({ userId: 'someone-else', savedAt: Date.now(), value: JSON.stringify(theirs) });
    const { browser, page, kv } = await launch({ seed: base(PETS), local: { 'ledger:unflushed:game': mirror } });
    await page.waitForTimeout(1200);
    const g = JSON.parse(kv.game || '{}');
    check('another account\'s unsent write is not replayed into this one', !(g.creatures || []).some((c) => c.id === 'x1'),
      JSON.stringify(g.creatures));
    await browser.close();
  }

  // ---- signing out sends what is still waiting to go ----
  //
  // Sign-out flushed the day writes and not the game's, so feeding a pet or buying
  // something and signing out inside the 600ms debounce lost it.
  {
    const hungry = { ...PETS, activeId: 'e1', eggs: [{ id: 'e1', species: 'frog', progress: 0 }] };
    const { browser, page, kv, errors } = await launch({ seed: base(hungry) });
    await page.locator('.dt-tab[data-tab="pet"]').click();
    await page.waitForSelector('.dt-feed-btn');
    // The page's clock stops here, so the debounced write cannot go out on its own
    // however long the trip to the sign-out button takes. Racing the 600ms instead let
    // this pass with the bug still in: the UI was simply slower than the debounce.
    await page.clock.install();
    await page.clock.pauseAt(Date.now() + 1000);
    await page.locator('.dt-feed-btn').click();
    await page.waitForTimeout(300);
    check('the feed is still waiting to be sent', JSON.parse(kv.game || '{}').spent === hungry.spent,
      String(JSON.parse(kv.game || '{}').spent));
    // At testing pace one meal hatches the egg, and the ta-da that announces it closes
    // itself on a timer — which the paused clock is holding. It closes on a tap too.
    if (await page.locator('.dt-tada').count()) await page.locator('.dt-tada').click();
    await openSettings(page);
    await page.getByRole('button', { name: 'Sign out' }).click();
    await confirm(page);
    await page.waitForTimeout(800);
    const g = JSON.parse(kv.game || '{}');
    check('a feed made just before signing out is saved', g.spent === hungry.spent + FEED_COST,
      JSON.stringify({ spent: g.spent, eggs: g.eggs, creatures: (g.creatures || []).map((c) => c.id) }));
    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- a task's goal chip is the goal's colour ----
  //
  // Goals no longer store a colour — it comes from the palette — and the task row read
  // `goal.color` straight off the stored goal, so its dot painted nothing at all.
  {
    const today = todayStr();
    const { browser, page, errors } = await launch({
      seed: base(null, {
        'all-days': JSON.stringify({ [today]: { oneOff: [{ id: 't1', name: 'Run', time: '07:00', goalId: GID }], completed: {}, removedRecurring: [] } }),
      }),
    });
    await page.waitForSelector('.dt-goal-chip');
    const chip = await page.locator('.dt-goal-chip .dt-goal-chip-dot').first().evaluate((el) => getComputedStyle(el).backgroundColor);
    const pill = await page.locator('.dt-goal-pill .dt-goal-dot').first().evaluate((el) => getComputedStyle(el).backgroundColor);
    check('the chip on a timed task is painted', chip !== 'rgba(0, 0, 0, 0)', chip);
    check('in the same colour as the goal\'s own pill', chip === pill, `${chip} vs ${pill}`);
    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- a repeating task's dates are written in your language ----
  //
  // "from" and "until" were typed straight into the markup, the only two words of
  // English that were, so they stayed English in Chinese.
  {
    const ahead = new Date(); ahead.setDate(ahead.getDate() + 10);
    const later = new Date(); later.setDate(later.getDate() + 40);
    const ds = (d) => todayStr(d);
    for (const [lang, from, until, notThere] of [
      ['en', /from /, /until /, null],
      ['zh-CN', /起/, /至/, /\bfrom\b|\buntil\b/],
    ]) {
      const { browser, page, errors } = await launch({
        lang,
        seed: base(null, {
          'recurring-tasks': JSON.stringify([
            { id: 'r1', name: 'Swim', goalId: GID, freq: 'weekly', days: [1, 3, 5], createdDate: ds(ahead), endDate: ds(later) },
          ]),
        }),
      });
      await openSettings(page);
      await page.locator('.dt-goal-name-text').first().click();
      await page.waitForSelector('.dt-recurring-meta');
      const meta = await page.locator('.dt-recurring-meta').first().innerText();
      check(`${lang}: a future start is shown`, from.test(meta), meta);
      check(`${lang}: and the end`, until.test(meta), meta);
      if (notThere) check(`${lang}: with no English left in it`, !notThere.test(meta), meta);
      check(`${lang}: no errors`, errors.length === 0, errors.join(' | '));
      await browser.close();
    }
  }

  await report();
}
run().catch(abort);
