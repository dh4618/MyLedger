// The day page, the task form, goals and what is stored for each.
//
// Written as a baseline before Ledger.jsx's state was split into hooks: every flow here
// is something that split moved, and each check reads back what reached the server
// rather than only what is on screen, so a handler wired to the wrong state shows up as
// a wrong row in kv even when the page happens to look right.

import {
  launch, check, report, abort, todayStr, daysAgo, serve, newBrowser, mockSupabase, signIn, BASE,
} from './harness.mjs';

const TODAY = todayStr();
const YESTERDAY = daysAgo(1);
const TOMORROW = daysAgo(-1);

// Reads a stored key the way the app wrote it.
const stored = (kv, key) => { try { return JSON.parse(kv[key]); } catch (e) { return undefined; } };
// Waits for a write to land. Lists are written at once; days and the game are batched
// for 600ms, so every check on them has to wait rather than read straight away.
const until = async (fn, ms = 4000) => {
  const end = Date.now() + ms;
  for (;;) {
    let v;
    try { v = fn(); } catch (e) { v = undefined; }
    if (v || Date.now() > end) return v;
    await new Promise((r) => setTimeout(r, 50));
  }
};
const dayOf = (kv, ds) => (stored(kv, 'all-days') || {})[ds] || { oneOff: [], completed: {}, removedRecurring: [] };

const row = (page, name) => page.locator('.dt-task-row', { hasText: name });
const form = (page) => page.locator('.dt-modal-sheet').filter({ has: page.locator('.dt-field') });
const nameInput = (page) => form(page).locator('input.dt-input').first();
const save = (page) => form(page).locator('.dt-modal-actions .dt-btn-primary').click();
const menu = async (page, name, item) => {
  await row(page, name).locator('.dt-menu-btn').click();
  await row(page, name).locator('.dt-menu-item', { hasText: item }).click();
};
const confirm = (page) => page.locator('[role="alertdialog"] .dt-btn-primary').click();
const openSettings = async (page) => {
  await page.locator('.dt-settings-btn').click();
  await page.waitForSelector('.dt-manage-sheet');
};
const closeSettings = (page) => page.locator('.dt-manage-panel').click({ position: { x: 5, y: 5 } });
const goalRow = (page, name) => page.locator('.dt-manage-sheet .dt-goal-edit-row', { hasText: name });
// The week strip shows one week; a day outside it is reached by the arrow first — the
// back arrow for a day before today, which on a Monday is last week.
const pickDay = async (page, ds) => {
  const n = String(Number(ds.slice(8, 10)));
  const tab = () => page.locator('.dt-day-tab').filter({ has: page.locator('.num', { hasText: new RegExp(`^${n}$`) }) });
  if (await tab().count() === 0) {
    const arrows = page.locator('.dt-week-arrow');
    await (ds < TODAY ? arrows.first() : arrows.last()).click();
  }
  await tab().first().click();
};

const HOME = { id: 'g1', name: 'Home', kind: 'ongoing' };
const WORK = { id: 'g2', name: 'Work', kind: 'ongoing' };
const daily = (id, name, extra = {}) => ({
  id, name, time: null, goalId: null, freq: 'weekly', days: [0, 1, 2, 3, 4, 5, 6], monthDays: [],
  createdDate: daysAgo(30), endDate: null, ...extra,
});
const seedOf = ({ goals = [], recurring = [], presets = [], days = {}, game } = {}) => ({
  goals: JSON.stringify(goals),
  'recurring-tasks': JSON.stringify(recurring),
  presets: JSON.stringify(presets),
  'all-days': JSON.stringify(days),
  ...(game ? { game: JSON.stringify(game) } : {}),
});

async function run() {
  // ---- the task form: one-off, timed, repeating, monthly, and a preset on the way ----
  {
    const { browser, page, kv, errors } = await launch({ seed: seedOf({ goals: [HOME] }) });

    // An empty name saves nothing and leaves the form open.
    await page.locator('.dt-fab').click();
    await save(page);
    check('a task with no name is not saved', await form(page).count() === 1);
    await nameInput(page).fill('Buy milk');
    await form(page).locator('.dt-goal-option', { hasText: 'Home' }).click();
    await form(page).locator('.dt-checkbox-row', { hasText: 'preset' }).locator('input').check();
    await save(page);
    check('the form closes on save', await form(page).count() === 0);
    const milk = await until(() => dayOf(kv, TODAY).oneOff.find((x) => x.name === 'Buy milk'));
    check('a one-off task is stored on the day', !!milk, kv['all-days']);
    check('under the goal picked, with no time and no carry-over',
      milk && milk.goalId === 'g1' && milk.time === null && milk.carryOver === false, JSON.stringify(milk));
    const preset = await until(() => (stored(kv, 'presets') || []).find((x) => x.name === 'Buy milk'));
    check('and saved as a preset under the same goal', preset && preset.goalId === 'g1', kv.presets);
    check('it shows in its goal\'s section',
      await page.locator('.dt-body > div', { has: page.locator('.dt-section-label', { hasText: 'Home' }) })
        .locator('.dt-task-row', { hasText: 'Buy milk' }).count() === 1);

    await page.locator('.dt-fab').click();
    await nameInput(page).fill('Call mum');
    await form(page).locator('.dt-segmented-btn', { hasText: 'Set a time' }).click();
    await form(page).locator('input[type="time"]').fill('08:30');
    await save(page);
    const call = await until(() => dayOf(kv, TODAY).oneOff.find((x) => x.name === 'Call mum'));
    check('a timed task keeps its time', call && call.time === '08:30', JSON.stringify(call));
    check('and leads the day in the timed section',
      (await page.locator('.dt-task-row').first().innerText()).includes('Call mum'));
    check('with no goal', call && call.goalId === null, JSON.stringify(call));

    await page.locator('.dt-fab').click();
    await nameInput(page).fill('Gym');
    await form(page).locator('.dt-segmented-btn', { hasText: 'Repeats' }).click();
    await form(page).locator('.dt-preset-btn', { hasText: 'Weekdays' }).click();
    await save(page);
    const gym = await until(() => (stored(kv, 'recurring-tasks') || []).find((x) => x.name === 'Gym'));
    check('a repeating task is stored with its schedule',
      gym && gym.freq === 'weekly' && JSON.stringify(gym.days) === '[1,2,3,4,5]', JSON.stringify(gym));
    check('starting today, with no end', gym && gym.createdDate === TODAY && gym.endDate === null, JSON.stringify(gym));

    await page.locator('.dt-fab').click();
    await nameInput(page).fill('Pay rent');
    await form(page).locator('.dt-segmented-btn', { hasText: 'Repeats' }).click();
    await form(page).locator('.dt-segmented-btn', { hasText: 'Monthly' }).click();
    check('monthly starts on the day being viewed',
      await form(page).locator('.dt-month-chips .dt-day-chip.active').innerText() === String(Number(TODAY.slice(8))));
    await save(page);
    const rent = await until(() => (stored(kv, 'recurring-tasks') || []).find((x) => x.name === 'Pay rent'));
    check('a monthly task stores its date',
      rent && rent.freq === 'monthly' && JSON.stringify(rent.monthDays) === `[${Number(TODAY.slice(8))}]`, JSON.stringify(rent));
    check('and shows on today', await row(page, 'Pay rent').count() === 1);

    // Edit: the form opens on the task as it is, and saving rewrites it in place.
    await menu(page, 'Call mum', 'Edit');
    check('editing opens on the stored name', await nameInput(page).inputValue() === 'Call mum');
    await nameInput(page).fill('Call dad');
    await save(page);
    const renamed = await until(() => dayOf(kv, TODAY).oneOff.find((x) => x.id === call.id && x.name === 'Call dad'));
    check('an edit rewrites the stored task', !!renamed, kv['all-days']);
    check('without adding a second one', dayOf(kv, TODAY).oneOff.length === 2, kv['all-days']);

    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- ticking, skipping, stopping and deleting ----
  {
    const days = { [TODAY]: { oneOff: [{ id: 'o1', name: 'Read', time: null, goalId: null }], completed: {}, removedRecurring: [] } };
    const { browser, page, kv, errors } = await launch({
      seed: seedOf({ recurring: [daily('r1', 'Water plants'), daily('r2', 'Stretch')], days }),
    });

    await row(page, 'Read').locator('.dt-checkbox').click();
    check('a tick is stored', await until(() => dayOf(kv, TODAY).completed.o1 === true), kv['all-days']);
    await row(page, 'Read').locator('.dt-checkbox').click();
    check('an untick is stored as false', await until(() => dayOf(kv, TODAY).completed.o1 === false), kv['all-days']);

    await menu(page, 'Water plants', 'Skip just today');
    check('skipping takes it off today', await row(page, 'Water plants').count() === 0);
    check('and records the skip on the day',
      await until(() => dayOf(kv, TODAY).removedRecurring.includes('r1')), kv['all-days']);
    check('without touching its schedule', (stored(kv, 'recurring-tasks') || []).find((r) => r.id === 'r1').endDate === null);

    // Stopping ends it the day before the one you are looking at.
    await pickDay(page, TOMORROW);
    check('it is back tomorrow', await row(page, 'Water plants').count() === 1);
    await menu(page, 'Stretch', 'Stop repeating');
    const stretch = await until(() => {
      const r = (stored(kv, 'recurring-tasks') || []).find((x) => x.id === 'r2');
      return r && r.endDate ? r : null;
    });
    check('stopping ends it the day before', stretch && stretch.endDate === TODAY, JSON.stringify(stretch));
    check('so it is gone from that day', await row(page, 'Stretch').count() === 0);
    await page.locator('.dt-today-btn').click();
    check('and still on today', await row(page, 'Stretch').count() === 1);

    await menu(page, 'Read', 'Delete');
    check('deleting removes the task',
      await until(() => !dayOf(kv, TODAY).oneOff.some((x) => x.id === 'o1')), kv['all-days']);
    check('and its tick', !('o1' in dayOf(kv, TODAY).completed), kv['all-days']);
    check('and the row', await row(page, 'Read').count() === 0);

    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- keep until complete ----
  {
    const days = {
      [YESTERDAY]: {
        oneOff: [
          { id: 'c1', name: 'Return book', time: null, goalId: null, carryOver: true },
          { id: 'c2', name: 'Post parcel', time: null, goalId: null, carryOver: true },
        ],
        completed: {}, removedRecurring: [],
      },
    };
    const { browser, page, kv, errors } = await launch({ seed: seedOf({ days }) });
    check('an unfinished carried task is on today', await row(page, 'Return book').count() === 1);
    check('saying where it came from', await row(page, 'Return book').locator('.dt-meta-note').count() === 1);
    await row(page, 'Return book').locator('.dt-checkbox').click();
    check('ticking it there stores the tick on today',
      await until(() => dayOf(kv, TODAY).completed.c1 === true), kv['all-days']);
    await menu(page, 'Post parcel', 'Delete');
    check('deleting it deletes it where it is stored',
      await until(() => !dayOf(kv, YESTERDAY).oneOff.some((x) => x.id === 'c2')), kv['all-days']);
    await pickDay(page, YESTERDAY);
    check('and the day it came from no longer shows it', await row(page, 'Return book').count() === 0);
    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- the goal filter, the sections and the counts ----
  {
    const days = {
      [TODAY]: {
        oneOff: [
          { id: 'a', name: 'Sweep', goalId: 'g1' },
          { id: 'b', name: 'Dust', goalId: 'g1' },
          { id: 'c', name: 'Email', goalId: 'g2' },
          { id: 'd', name: 'Nap', goalId: null },
          { id: 'e', name: 'Orphan', goalId: 'gone' },
        ],
        completed: { a: true }, removedRecurring: [],
      },
    };
    const { browser, page, errors } = await launch({ seed: seedOf({ goals: [HOME, WORK], days }) });
    const count = (name) => page.locator('.dt-goal-pill', { hasText: name }).locator('.dt-goal-count').innerText();
    check('each pill counts its own goal', await count('Home') === '1/2' && await count('Work') === '0/1', await count('Home'));
    check('and "others" counts what has no goal we can find', await count('Others') === '0/1', await count('Others'));
    // textContent, not innerText: the labels are set in capitals by the stylesheet.
    const labels = (await page.locator('.dt-body .dt-section-label').allTextContents()).map((s) => s.trim());
    check('sections follow the goal order, then others', labels.join('|') === 'Home|Work|Others', labels.join('|'));
    const home = await page.locator('.dt-body > div', { has: page.locator('.dt-section-label', { hasText: 'Home' }) })
      .locator('.dt-task-name').allInnerTexts();
    check('done tasks sink within their section', home.join('|') === 'Dust|Sweep', home.join('|'));
    check('a task whose goal was deleted is under others',
      await page.locator('.dt-body > div', { has: page.locator('.dt-section-label', { hasText: 'Others' }) })
        .locator('.dt-task-row', { hasText: 'Orphan' }).count() === 1);
    check('the bar counts the whole day', await page.locator('.dt-progress-count').innerText() === '1/5');

    await page.locator('.dt-goal-pill', { hasText: 'Home' }).click();
    check('filtering shows only that goal', (await page.locator('.dt-task-name').allInnerTexts()).join('|') === 'Dust|Sweep');
    check('and the bar follows it', await page.locator('.dt-progress-count').innerText() === '1/2');
    check('while the other pills keep their totals', await count('Work') === '0/1');
    await page.locator('.dt-goal-pill', { hasText: 'Home' }).click();
    check('tapping it again clears it', await page.locator('.dt-task-row').count() === 5);

    // Deleting the goal you are filtered on drops the filter rather than leaving an
    // empty page with no pill to switch it off.
    await page.locator('.dt-goal-pill', { hasText: 'Work' }).click();
    await openSettings(page);
    await goalRow(page, 'Work').locator('.dt-icon-btn.danger').click();
    await confirm(page);
    await closeSettings(page);
    check('deleting the filtered goal drops the filter', await page.locator('.dt-goal-pill.active').count() === 0);
    check('and shows the whole day again', await page.locator('.dt-task-row').count() === 5);

    // The calendar and the today button both get you back.
    await page.locator('.dt-week-arrow').last().click();
    check('the week arrow moves a week on', await page.locator('.dt-today-btn').count() === 1);
    await page.locator('.dt-date-headline').click();
    await page.locator('.dt-cal-today-link').click();
    check('the calendar\'s today link comes back', await page.locator('.dt-today-btn').count() === 0);
    check('to today\'s tasks', await page.locator('.dt-task-row').count() === 5);

    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- goals in Settings ----
  {
    const { browser, page, kv, errors } = await launch({ seed: seedOf({ goals: [HOME] }) });
    const goal = (name) => (stored(kv, 'goals') || []).find((g) => g.name === name);
    await openSettings(page);

    await page.locator('.dt-manage-sheet .dt-preset-btn', { hasText: 'Add goal' }).click();
    await page.locator('.dt-manage-sheet .dt-segmented-btn', { hasText: 'Achievable' }).click();
    await page.locator('.dt-manage-sheet .dt-add-goal-row input').fill('Learn piano');
    await page.keyboard.press('Enter');
    const piano = await until(() => goal('Learn piano'));
    check('a new goal is stored with its kind', piano && piano.kind === 'project' && piano.achievedDate === null, kv.goals);

    await goalRow(page, 'Learn piano').locator('.dt-icon-btn').nth(1).click();
    await page.locator('.dt-manage-sheet .dt-goal-name-input').fill('Learn guitar');
    await page.keyboard.press('Enter');
    check('renaming is stored', await until(() => goal('Learn guitar') && !goal('Learn piano')), kv.goals);

    await goalRow(page, 'Learn guitar').locator('.dt-goal-badge-btn').click();
    // Second in the list, so its colour was slot 1; the next one along is 2.
    check('cycling the colour stores the next slot', await until(() => goal('Learn guitar').colorSlot === 2), kv.goals);

    await goalRow(page, 'Home').locator('.dt-icon-btn').first().click();
    const firstIcon = page.locator('.dt-manage-sheet .dt-icon-option').first();
    await firstIcon.click();
    const icon = await until(() => goal('Home').icon);
    check('picking an icon stores it', !!icon, kv.goals);
    await firstIcon.click();
    check('picking it again clears it', await until(() => goal('Home').icon === null), kv.goals);

    await goalRow(page, 'Learn guitar').locator('.dt-icon-btn.danger').click();
    check('deleting asks first', await page.locator('[role="alertdialog"]').count() === 1);
    await confirm(page);
    check('and then removes it', await until(() => !goal('Learn guitar')), kv.goals);
    check('leaving the rest', !!goal('Home'), kv.goals);

    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- one goal: achieving, reopening, its templates and its history ----
  {
    const MOVE = { id: 'g1', name: 'Move house', kind: 'project', achievedDate: null };
    const days = { [TODAY]: { oneOff: [{ id: 't1', name: 'Book van', goalId: 'g1' }], completed: { t1: true }, removedRecurring: [] } };
    const { browser, page, kv, errors } = await launch({
      seed: seedOf({
        goals: [MOVE],
        presets: [{ id: 'p1', name: 'Pack box', time: null, goalId: 'g1' }],
        recurring: [daily('r9', 'Declutter', { goalId: 'g1', endDate: YESTERDAY })],
        days,
      }),
    });
    const move = () => (stored(kv, 'goals') || []).find((g) => g.id === 'g1');
    await openSettings(page);
    check('a goal with nothing left says it is ready', await goalRow(page, 'Move house').locator('.dt-ready-chip').count() === 1);
    await page.locator('.dt-manage-sheet .dt-goal-name-text', { hasText: 'Move house' }).click();
    await page.locator('.dt-achieve-prompt').click();
    check('achieving stores the date', await until(() => move().achievedDate === TODAY), kv.goals);
    check('and shows the banner', await page.locator('.dt-achieved-banner').count() === 1);
    await page.locator('.dt-achieved-banner .dt-preset-btn').click();
    check('reopening clears it', await until(() => move().achievedDate === null), kv.goals);
    await page.locator('.dt-achieve-prompt').click();
    await until(() => move().achievedDate === TODAY);
    await closeSettings(page);

    // Unticking a step of an achieved goal reopens it, but only once you say so.
    await row(page, 'Book van').locator('.dt-checkbox').click();
    // Read with a short wait, so a missing question fails here rather than hanging.
    const dialog = page.locator('[role="alertdialog"]');
    const message = await dialog.innerText({ timeout: 3000 }).catch(() => '');
    check('unticking under an achieved goal asks first', /Move house/.test(message), message);
    await page.waitForTimeout(800); // past the day log's batching, so a write would have landed
    check('and changes nothing until you answer', dayOf(kv, TODAY).completed.t1 === true && move().achievedDate === TODAY,
      JSON.stringify(dayOf(kv, TODAY).completed));
    if (await dialog.count()) await confirm(page);
    check('answering reopens the goal', await until(() => move().achievedDate === null), kv.goals);
    check('and unticks the task', await until(() => dayOf(kv, TODAY).completed.t1 === false), kv['all-days']);

    await openSettings(page);
    await page.locator('.dt-manage-sheet .dt-goal-name-text', { hasText: 'Move house' }).click();
    check('a finished repeat is not listed', await page.locator('.dt-recurring-row').count() === 0);
    const pack = page.locator('.dt-template-row', { hasText: 'Pack box' });
    await pack.locator('.dt-add-today-btn').click();
    const packed = await until(() => dayOf(kv, TODAY).oneOff.find((x) => x.name === 'Pack box'));
    check('a template goes on today in one tap', packed && packed.goalId === 'g1', kv['all-days']);
    check('and then says it is there', await pack.locator('.dt-add-today-btn').isDisabled());

    const history = page.locator('.dt-history-instance', { hasText: 'Book van' });
    check('the history lists what was done', await history.count() === 1);
    await history.locator('.dt-menu-btn').click();
    await history.locator('.dt-menu-item', { hasText: 'Save as preset' }).click();
    check('a history row can become a template',
      await until(() => (stored(kv, 'presets') || []).some((p) => p.name === 'Book van' && p.goalId === 'g1')), kv.presets);

    await pack.locator('.dt-icon-btn').first().click();
    await nameInput(page).fill('Pack boxes');
    await save(page);
    check('editing a template renames it',
      await until(() => (stored(kv, 'presets') || []).some((p) => p.id === 'p1' && p.name === 'Pack boxes')), kv.presets);

    await page.locator('.dt-manage-sheet .dt-preset-btn', { hasText: 'Add task' }).click();
    check('adding from a goal starts on that goal',
      await form(page).locator('.dt-goal-option.active').innerText() === 'Move house');
    await nameInput(page).fill('Label boxes');
    await save(page);
    const label = await until(() => dayOf(kv, TODAY).oneOff.find((x) => x.name === 'Label boxes'));
    check('and lands on today under it', label && label.goalId === 'g1', kv['all-days']);

    await page.locator('.dt-goal-detail-head .dt-icon-btn').first().click();
    check('back returns to the list of goals', await goalRow(page, 'Move house').count() === 1);

    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- repeating tasks under a goal ----
  {
    const { browser, page, kv, errors } = await launch({
      seed: seedOf({ goals: [HOME], recurring: [daily('r1', 'Water plants', { goalId: 'g1' })] }),
    });
    await openSettings(page);
    await page.locator('.dt-manage-sheet .dt-goal-name-text', { hasText: 'Home' }).click();
    const plants = page.locator('.dt-recurring-row', { hasText: 'Water plants' });
    check('a running repeat is listed under its goal', await plants.count() === 1);
    await plants.locator('.dt-icon-btn').first().click();
    check('editing it opens its schedule', await form(page).locator('.dt-day-chip.active').count() === 7);
    await nameInput(page).fill('Water the plants');
    await save(page);
    check('and saving rewrites it',
      await until(() => (stored(kv, 'recurring-tasks') || []).some((r) => r.id === 'r1' && r.name === 'Water the plants')),
      kv['recurring-tasks']);
    await page.locator('.dt-recurring-row', { hasText: 'Water the plants' }).locator('.dt-icon-btn').nth(1).click();
    await confirm(page);
    check('deleting it entirely removes it', await until(() => (stored(kv, 'recurring-tasks') || []).length === 0),
      kv['recurring-tasks']);
    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- a write the server refuses ----
  {
    const { browser, ctx, page, kv, errors } = await launch({ seed: seedOf({ goals: [HOME] }) });
    // Registered after the harness's own route, so it is asked first.
    const refuse = (route) => (route.request().method() === 'POST'
      ? route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'boom' }) })
      : route.fallback());
    await ctx.route('**/rest/v1/kv**', refuse);
    await openSettings(page);
    await page.locator('.dt-manage-sheet .dt-preset-btn', { hasText: 'Add goal' }).click();
    await page.locator('.dt-manage-sheet .dt-add-goal-row input').fill('Garden');
    await page.keyboard.press('Enter');
    await page.waitForSelector('.dt-storage-warning', { timeout: 8000 }).catch(() => {});
    const warning = await page.locator('.dt-storage-warning').innerText().catch(() => '');
    check('a refused write says so', /Not saving/.test(warning), warning);
    check('naming what it was and why', /goals/i.test(warning) && /boom/.test(warning), warning);
    check('the goal stays on screen meanwhile', await goalRow(page, 'Garden').count() === 1);
    check('and nothing reached the server', !(stored(kv, 'goals') || []).some((g) => g.name === 'Garden'), kv.goals);

    await ctx.unroute('**/rest/v1/kv**', refuse);
    await goalRow(page, 'Home').locator('.dt-goal-badge-btn').click();
    await page.waitForSelector('.dt-storage-warning', { state: 'detached', timeout: 5000 }).catch(() => {});
    check('the next write that lands clears the warning', await page.locator('.dt-storage-warning').count() === 0);
    check('and it carries the whole list, the refused goal included',
      await until(() => (stored(kv, 'goals') || []).some((g) => g.name === 'Garden')), kv.goals);
    // The refused requests are logged as console errors by design; nothing else should be.
    check('no other errors', errors.every((e) => /failed|500|boom/i.test(e)), errors.join(' | '));
    await browser.close();
  }

  // ---- a load that fails locks writing ----
  //
  // If the reads are rate limited, what is on screen is an empty account rather than
  // yours, and saving anything would write that emptiness over your real data. So the
  // app must refuse to write at all until it is reloaded.
  {
    await serve();
    const browser = await newBrowser();
    const ctx = await browser.newContext({ viewport: { width: 402, height: 874 } });
    const kv = { lang: 'en', ...seedOf({ goals: [HOME], days: { [TODAY]: { oneOff: [{ id: 'x', name: 'Mine' }], completed: {}, removedRecurring: [] } } }) };
    const before = JSON.stringify(kv);
    await mockSupabase(ctx, kv);
    const core = ['goals', 'recurring-tasks', 'presets', 'all-days', 'game'];
    await ctx.route('**/rest/v1/kv**', (route) => {
      const req = route.request();
      const key = (new URL(req.url()).searchParams.get('key') || '').replace(/^eq\./, '');
      if (req.method() === 'GET' && core.includes(key)) {
        return route.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify({ message: 'rate limit exceeded' }) });
      }
      return route.fallback();
    });
    const writes = [];
    ctx.on('request', (req) => {
      if (req.method() !== 'POST' || !/rest\/v1\/kv/.test(req.url())) return;
      const rows = [].concat(JSON.parse(req.postData() || '[]'));
      rows.forEach((r) => { if (core.includes(r.key)) writes.push(r.key); });
    });
    const page = await ctx.newPage();
    await signIn(page);
    // Six attempts with growing back-off is half a minute of real time, so the clock is
    // driven by hand: a step forward, then a moment for the next request to go out.
    await page.clock.install();
    await page.goto(BASE);
    for (let i = 0; i < 60 && await page.locator('.dt-app').count() === 0; i++) {
      await page.clock.runFor(2500);
      await page.waitForTimeout(60);
    }
    check('the app opens after a failed load', await page.locator('.dt-app').count() === 1);
    const warning = await page.locator('.dt-storage-warning').innerText().catch(() => '');
    check('and says it could not load', /Couldn.t load/.test(warning), warning);

    await page.locator('.dt-fab').click();
    await nameInput(page).fill('Something new');
    await save(page);
    await page.locator('.dt-settings-btn').click();
    await page.locator('.dt-manage-sheet .dt-preset-btn', { hasText: 'Add goal' }).click();
    await page.locator('.dt-manage-sheet .dt-add-goal-row input').fill('New goal');
    await page.keyboard.press('Enter');
    await page.clock.runFor(5000);
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.waitForTimeout(300);
    check('nothing is written over what did not load', writes.length === 0, writes.join(','));
    check('so the server still holds it all', JSON.stringify(kv) === before);
    await browser.close();
  }
}

run().then(report).catch(abort);
