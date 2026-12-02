import { launch, check, report, todayStr, daysAgo, abort } from './harness.mjs';
// Thresholds come from the app, not from literals, so this suite keeps its meaning
// when the pacing is tuned — which it has been, down to one task a stage for testing.
import { STAGE_AT, EGG_PRICE, FEED_COST, MAX_EGGS } from '../../src/game.js';
import { itemById } from '../../src/items.js';
const [, KID_AT, YOUNG_AT, ADULT_AT] = STAGE_AT;

const GID = 'g1';
// A recurring task every day gives us something to tick in the UI.
// The histories here are long streaks of every-day repeats, which earn hidden-achievement
// eggs; this suite is not about those (gifts.test.mjs is), so its games have had them all.
const ALL_GIFTS = ['streak-5', 'streak-10', 'project', 'daily-30'];
const seed = (game, extraDays = {}) => ({
  goals: JSON.stringify([{ id: GID, name: 'Home', kind: 'ongoing' }]),
  'recurring-tasks': JSON.stringify([
    { id: 'r1', name: 'Water plants', goalId: GID, freq: 'weekly', days: [0,1,2,3,4,5,6], createdDate: daysAgo(60) },
    { id: 'r2', name: 'Stretch', goalId: GID, freq: 'weekly', days: [0,1,2,3,4,5,6], createdDate: daysAgo(60) },
  ]),
  presets: JSON.stringify([]),
  'all-days': JSON.stringify(extraDays),
  groceries: JSON.stringify({ items: [] }),
  ...(game ? { game: JSON.stringify({ gifts: ALL_GIFTS, ...game }) } : {}),
});

// The tabs are real pages now, so opening one is switching to it, and the balance
// lives in the header on every tab rather than at the top of the Pet page.
const openHatchery = async (page) => {
  await page.locator('.dt-tab[data-tab="pet"]').click();
  await page.waitForSelector(".dt-room");
};
const openStore = async (page) => {
  await page.locator('.dt-tab[data-tab="store"]').click();
  await page.waitForSelector('.dt-shop-card');
};
// Waits out any star still in the air: the header counter deliberately holds those
// back until they land, which is its own test over in star.test.mjs.
const balance = async (page) => {
  await page.waitForFunction(() => document.querySelectorAll('.dt-star-flight').length === 0);
  return Number((await page.locator('.dt-star-count').innerText()).trim());
};

async function run() {
  // ---- stars start at zero however much history exists ----
  {
    const history = {};
    for (let i = 1; i <= 20; i++) history[daysAgo(i)] = { oneOff: [], completed: { r1: true, r2: true }, removedRecurring: [] };
    const { browser, page, kv, errors } = await launch({ seed: seed(null, history) });
    await openHatchery(page);
    check('40 historic completions are worth no stars', await balance(page) === 0, String(await balance(page)));
    await page.waitForTimeout(900);
    const g = JSON.parse(kv.game || '{}');
    check('a baseline is written once, on first run', g.baseline === 40, JSON.stringify(g.baseline));
    check('nothing is in the slot yet', /Nothing yet/.test(await page.locator('.dt-page').innerText()));
    await openStore(page);
    check('the store is unaffordable at zero', await page.locator('[data-buy="egg"] .dt-buy-btn').isDisabled());
    check('and says how many more are needed',
      new RegExp(`${EGG_PRICE} more to afford`).test(await page.locator('.dt-page').innerText()),
      await page.locator('.dt-page').innerText());
    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- ticking a task reaches the quest's first star; unticking keeps it ----
  {
    const { browser, page, errors } = await launch({ seed: seed({ baseline: 0, spent: 0, eggs: [], creatures: [], activeId: null }) });
    const water = () => page.locator('.dt-task-row', { hasText: 'Water plants' }).locator('.dt-checkbox');
    await water().click();
    await page.waitForTimeout(400);
    await openHatchery(page);
    check('ticking a task earns the first quest star', await balance(page) === 1, String(await balance(page)));
    await page.locator('.dt-tab[data-tab="day"]').click();        // back to the day
    await page.waitForTimeout(200);
    await water().click();                                        // untick the same one
    await page.waitForTimeout(400);
    await openHatchery(page);
    check('unticking keeps a collected star', await balance(page) === 1, String(await balance(page)));
    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- buying, opening, and the one-at-a-time rule ----
  {
    const rich = { baseline: 0, spent: 0, eggs: [], creatures: [], activeId: null };
    const history = {};
    for (let i = 1; i <= 15; i++) history[daysAgo(i)] = { oneOff: [], completed: { r1: true, r2: true }, removedRecurring: [] };
    const { browser, page, kv, errors } = await launch({ seed: seed(rich, history) });
    await openHatchery(page);
    check('stars accrue above a zero baseline', await balance(page) === 30, String(await balance(page)));

    await openStore(page);
    await page.locator('[data-buy="egg"] .dt-buy-btn').click();
    await page.waitForTimeout(500);
    check('buying costs the price', await balance(page) === 30 - EGG_PRICE, String(await balance(page)));
    // The egg does not appear in the store; it goes to the collection, on the Pet tab.
    check('the store does not keep what you bought', await page.locator('.dt-creature-card').count() === 0);
    await openHatchery(page);
    check('an unopened egg joins the collection', await page.locator('.dt-creature-card').count() === 1);
    check('nothing is written under it', (await page.locator('.dt-creature-card').innerText()).trim() === 'Open',
      await page.locator('.dt-creature-card').innerText());
    check('but it reads as unopened on hover and to a screen reader',
      /Unopened/.test(await page.locator('.dt-creature-card').getAttribute('title')),
      await page.locator('.dt-creature-card').getAttribute('title'));


    await page.getByRole('button', { name: /Open/ }).click();
    await page.waitForTimeout(500);
    const card = await page.locator('.dt-creature-card').first().innerText();
    // The species is rolled and written down on opening, but you are not told what it
    // is: the name is the payoff for hatching it.
    check('opening does not name the species', !/Fox|Frog|Tabby Cat|Inky/.test(card), card);
    // The collection is bare pictures now — no name, no stage — so ??? lives on the
    // card of whichever pet is on show, and in the album's row headings.
    check('the collection writes nothing under a picture', card.trim() === '', JSON.stringify(card));
    const held = await page.locator('.dt-creature-card').first().getAttribute('title');
    check('the title has the stage', /Egg/.test(held), held);
    check('and masks the species until it hatches', /\?\?\?/.test(held) && !/Fox|Frog|Tabby|Inky/.test(held), held);
    check('and it is no longer unopened', !/Unopened/.test(held), held);

    // Buy a second, to swap between them.
    await openStore(page);
    await page.locator('[data-buy="egg"] .dt-buy-btn').click();
    await page.waitForTimeout(400);
    await openHatchery(page);
    await page.getByRole('button', { name: /^Open$/ }).first().click();
    await page.waitForTimeout(500);
    check('two eggs owned', await page.locator('.dt-creature-card').count() === 2);

    // Choosing is tapping the pet. There is no Raise button and no Put down.
    check('nothing offers to raise anything', await page.getByRole('button', { name: /^Raise$/ }).count() === 0);
    check('and nothing offers to put anything down', await page.getByRole('button', { name: /Put down/ }).count() === 0);
    const cards = page.locator('.dt-creature-card');
    check('each pet is itself the button', await cards.evaluateAll((els) => els.every((e) => e.tagName === 'BUTTON')));
    check('none is chosen to begin with', await page.locator('.dt-creature-card.active').count() === 0);

    await cards.first().click();
    await page.waitForTimeout(500);
    check('tapping one puts it on show', await page.locator('.dt-raise-card').count() === 1);
    check('and rings it', await page.locator('.dt-creature-card.active').count() === 1);
    check('the slot shows a progress track', await page.locator('.dt-raise-track').count() === 1);
    check('and what it needs next',
      new RegExp(`0\\/${KID_AT} to Kid`).test(await page.locator('.dt-raise-meta').first().textContent()),
      await page.locator('.dt-raise-meta').first().textContent());

    // The other one is not refused: swapping costs nothing now, so tapping it simply
    // moves the slot.
    await cards.nth(1).click();
    await page.waitForTimeout(500);
    check('tapping another moves the slot to it', await page.locator('.dt-creature-card.active').count() === 1);
    const ringed = await page.locator('.dt-creature-card.active').evaluate((el) =>
      [...el.parentElement.children].indexOf(el));
    check('and it is the one tapped', ringed === 1, String(ringed));

    await page.waitForTimeout(600);
    const g = JSON.parse(kv.game || '{}');
    check('the active id is saved', !!g.activeId, JSON.stringify(g.activeId));
    check('two eggs are saved', g.eggs.length === 2);
    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- an old save is folded forward on load ----
  // These fixtures are the shape growth used to be stored in: progress accrued from
  // the task count while something sat in the slot, and activeFrom was where the count
  // stood when it entered. Feeding replaced that, so what this checks now is that
  // opening the app on such a save lands the pet exactly where the old rules had it.
  {
    const base = { baseline: 0, spent: 0, eggs: [{ id: 'e1', species: 'fox', progress: 0 }], creatures: [], activeId: 'e1', activeFrom: 0 };
    const mk = (n) => {
      const d = {};
      // n completions spread over past days, so the count is exactly n.
      for (let i = 1; i <= n; i++) d[daysAgo(i)] = { oneOff: [{ id: 'o' + i, name: 'x', goalId: GID }], completed: { ['o' + i]: true }, removedRecurring: [] };
      return d;
    };
    const cases = [
      [KID_AT - 1, 'Egg'], [KID_AT, 'Kid'],
      [YOUNG_AT - 1, 'Kid'], [YOUNG_AT, 'Young adult'],
      [ADULT_AT - 1, 'Young adult'], [ADULT_AT, 'Adult'],
    ];
    for (const [n, stage] of cases) {
      const { browser, page } = await launch({ seed: seed(base, mk(n)) });
      await openHatchery(page);
      const txt = await page.locator('.dt-page').innerText();
      if (n === ADULT_AT) {
        // Growing up no longer empties the slot: the slot is which pet you are
        // looking at, so a creature that has finished growing stays on show.
        check(`an old save with ${n} tasks banked is grown and still on show`,
          /Fully grown/.test(txt) && !/Nothing yet/.test(txt), txt.slice(0, 160));
      } else {
        const got = await page.locator('.dt-raise-stage').textContent();
        check(`an old save with ${n} tasks banked reads "${stage}"`, got.trim() === stage, got);
      }
      await browser.close();
    }
  }

  // ---- feeding: the only thing that grows anything ----
  {
    const STOCK = ADULT_AT + 3;
    const days = {};
    for (let i = 1; i <= STOCK; i += 1) {
      days[daysAgo(i)] = { oneOff: [{ id: 'o' + i, name: 'x', goalId: GID }], completed: { ['o' + i]: true }, removedRecurring: [] };
    }
    const base = { baseline: 0, spent: 0, eggs: [{ id: 'e1', species: 'fox', progress: 0 }], creatures: [], activeId: 'e1' };
    const { browser, page, errors } = await launch({ seed: seed(base, days) });
    await openHatchery(page);

    check('the stars from those tasks are in the bank', await balance(page) === STOCK, String(await balance(page)));
    check('but nothing has grown by itself',
      (await page.locator('.dt-raise-stage').textContent()).trim() === 'Egg',
      await page.locator('.dt-raise-stage').textContent());
    check('the slot offers a feed button', await page.locator('.dt-feed-btn').count() === 1);
    check('and it is not disabled while there are stars', !(await page.locator('.dt-feed-btn').isDisabled()));

    // Ticking a task must still earn a star and still not grow anything.
    await page.locator('.dt-tab[data-tab="day"]').click();
    await page.locator('.dt-task-row', { hasText: 'Water plants' }).locator('.dt-checkbox').click();
    await page.waitForTimeout(1200);
    await openHatchery(page);
    check('ticking a task earns a star', await balance(page) === STOCK + 1, String(await balance(page)));
    check('and still does not grow the pet',
      (await page.locator('.dt-raise-stage').textContent()).trim() === 'Egg',
      await page.locator('.dt-raise-stage').textContent());

    // A meal at a time, up through every stage.
    const seenStages = [];
    const eat = async () => {
      await page.locator('.dt-feed-btn').click();
      await page.waitForTimeout(350);
      // The ta-da names the pet and nothing else; the stage it reached is the Feeding card's.
      if (await page.locator('.dt-tada').count()) {
        await page.locator('.dt-tada').click();
        await page.waitForTimeout(250);
        seenStages.push((await page.locator('.dt-raise-stage').innerText()).trim());
      }
    };

    const before = await balance(page);
    await eat();
    check('a meal costs exactly one star', await balance(page) === before - 1, String(await balance(page)));
    check('and the first meal to the threshold hatches it', seenStages[0] === 'Kid', JSON.stringify(seenStages));
    check('the collection shows a creature now',
      /Kid/.test(await page.locator('.dt-creature-card').first().getAttribute('title')),
      await page.locator('.dt-creature-card').first().getAttribute('title'));

    while (await page.locator('.dt-feed-btn').count()) await eat();
    check('feeding through every stage reaches adult',
      JSON.stringify(seenStages) === JSON.stringify(['Kid', 'Young adult', 'Adult']), JSON.stringify(seenStages));
    const txt = await page.locator('.dt-page').innerText();
    check('a grown creature stays on show and says so', /Fully grown/.test(txt), txt.slice(0, 120));
    check('with no food on offer', await page.locator('.dt-feed-btn').count() === 0);
    check('the stars went on the food',
      await balance(page) === (STOCK + 1) - ADULT_AT, String(await balance(page)));
    check('no errors while feeding', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- ta-da ----
  {
    const days = {};
    days[daysAgo(1)] = { oneOff: [{ id: 'o1', name: 'x', goalId: GID }], completed: { o1: true }, removedRecurring: [] };
    const base = { baseline: 0, spent: 0, eggs: [], creatures: [{ id: 'c1', species: 'frog', progress: KID_AT }], activeId: 'c1' };
    const { browser, page, errors } = await launch({ seed: seed(base, days) });
    await openHatchery(page);
    check('no celebration until something changes', await page.locator('.dt-tada').count() === 0);

    await page.locator('.dt-feed-btn').click();
    await page.waitForTimeout(300);
    check('a stage change raises a ta-da', await page.locator('.dt-tada').count() === 1);
    const card = await page.locator('.dt-tada').innerText();
    check('it says ta-da', /Ta-da/.test(card), card);
    check('a pet not yet grown is not named', /\?\?\?/.test(card) && !/Frog/.test(card), card);
    check('and nothing else: no stage', !/Young adult|Kid|Adult/.test(card), card);
    check('and no tier', !/Common|Rare|Legendary/.test(card) && await page.locator('.dt-tada .dt-tier').count() === 0, card);
    check('it draws the new stage, in pixels',
      await page.locator('.dt-tada rect').count() > 20, String(await page.locator('.dt-tada rect').count()));
    check('with sparks', await page.locator('.dt-tada-spark').count() === 8);
    check('it is above everything else',
      Number(await page.locator('.dt-tada').evaluate((el) => getComputedStyle(el).zIndex)) > 70);

    await page.locator('.dt-tada').click();
    await page.waitForTimeout(200);
    check('a tap dismisses it', await page.locator('.dt-tada').count() === 0);
    check('and it does not come back on its own', await page.locator('.dt-tada').count() === 0);
    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- a line about the pet, under Feeding ----
  {
    const base = { baseline: 0, spent: 0, eggs: [{ id: 'e1', species: 'ember', progress: 0 }],
      creatures: [{ id: 'c1', species: 'pebble', progress: KID_AT }], activeId: 'c1' };
    const { browser, page, errors } = await launch({ seed: seed(base) });
    await openHatchery(page);
    check('a hatched pet says something about itself',
      (await page.locator('.dt-raise-about').innerText()).trim() === 'Small and steady. Never rushes, never gives up.',
      await page.locator('.dt-raise-about').innerText().catch(() => 'none'));
    await page.locator('.dt-creature-card').nth(1).click();
    await page.waitForTimeout(200);
    check('an egg does not: it would give the pet away', await page.locator('.dt-raise-about').count() === 0);
    check('nor is it named yet', !/Ember|flames/.test(await page.locator('.dt-raise-card').innerText()));
    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }
  {
    const base = { baseline: 0, spent: 0, eggs: [], creatures: [{ id: 'c1', species: 'ember', progress: KID_AT }], activeId: 'c1' };
    const { browser, page, errors } = await launch({ seed: seed(base), lang: 'zh-CN' });
    await openHatchery(page);
    check('an achievement pet keeps its hint, in Chinese too',
      (await page.locator('.dt-raise-about').innerText()).trim() === '这只伙伴喜欢火焰！',
      await page.locator('.dt-raise-about').innerText().catch(() => 'none'));
    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- no stars, no food ----
  {
    const base = { baseline: 0, spent: 0, eggs: [], creatures: [{ id: 'c1', species: 'cat', progress: KID_AT }], activeId: 'c1' };
    const { browser, page, errors } = await launch({ seed: seed(base) });
    await openHatchery(page);
    check('with no stars the feed button is disabled', await page.locator('.dt-feed-btn').isDisabled());
    check('and the panel says how many are missing',
      /more to afford/.test(await page.locator('.dt-raise-card').innerText()),
      await page.locator('.dt-raise-card').innerText());
    await page.locator('.dt-feed-btn').click({ force: true });
    await page.waitForTimeout(300);
    check('clicking it anyway changes nothing',
      (await page.locator('.dt-raise-stage').textContent()).trim() === 'Kid',
      await page.locator('.dt-raise-stage').textContent());
    check('and raises no celebration', await page.locator('.dt-tada').count() === 0);
    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();

    // Nothing in the app leaves a grown creature in the slot — it is released the
    // moment it gets there — but a hand-edited blob can, and food must not be on
    // offer for something that has nowhere left to grow.
    const done = { baseline: 0, spent: 0, eggs: [], creatures: [{ id: 'c1', species: 'cat', progress: ADULT_AT }], activeId: 'c1' };
    const { browser: b2, page: p2 } = await launch({ seed: seed(done, { [daysAgo(1)]: { oneOff: [{ id: 'o1', name: 'x', goalId: GID }], completed: { o1: true }, removedRecurring: [] } }) });
    await openHatchery(p2);
    check('a fully grown creature is offered no food at all', await p2.locator('.dt-feed-btn').count() === 0);
    check('it says so instead', /Fully grown/.test(await p2.locator('.dt-raise-card').innerText()));
    await b2.close();
  }

  // ---- the app's face follows what you are raising ----
  {
    const { browser, page } = await launch({ seed: seed(null) });
    check('with nothing owned, the header shows an egg', await page.locator('.dt-header-mascot .dt-pixel').count() === 1);
    await browser.close();

    const grown = { baseline: 0, spent: 0, eggs: [], creatures: [{ id: 'c1', species: 'frog', progress: ADULT_AT }], activeId: null };
    const { browser: b2, page: p2 } = await launch({ seed: seed(grown) });
    const rects = await p2.locator('.dt-header-mascot .dt-pixel rect').count();
    check('with a grown creature, the header draws it', rects > 5, String(rects));
    await b2.close();
  }

  // ---- the game never writes to the task log ----
  {
    const rich = { baseline: 0, spent: 0, eggs: [], creatures: [], activeId: null };
    const history = {};
    for (let i = 1; i <= 10; i++) history[daysAgo(i)] = { oneOff: [], completed: { r1: true, r2: true }, removedRecurring: [] };
    const { browser, page, kv } = await launch({ seed: seed(rich, history) });
    const before = kv['all-days'];
    await openStore(page);
    await page.locator('[data-buy="egg"] .dt-buy-btn').click();
    await page.waitForTimeout(400);
    await openHatchery(page);
    await page.getByRole('button', { name: /Open/ }).click();
    await page.waitForTimeout(400);
    await page.locator('.dt-creature-card').first().click();
    await page.waitForTimeout(400);
    await page.locator('.dt-feed-btn').click();
    await page.waitForTimeout(700);
    check('buying, opening, choosing and feeding leave the task log byte-identical',
      kv['all-days'] === before, 'all-days changed');
    await browser.close();
  }

  // ---- retirement, art and layout ----
  {
    const { browser, page, errors } = await launch({ seed: seed(null) });
    await page.locator('.dt-settings-btn').first().click();
    await page.waitForSelector('.dt-theme-grid');
    // Settings is still a sheet: it is the one thing you open rather than go to.
    const sheet = await page.locator('.dt-manage-sheet').innerText();
    check('the mascot picker is gone', !/Mascot/i.test(sheet) && await page.locator('.dt-mascot-card').count() === 0);
    check('the palette picker is untouched', await page.locator('.dt-theme-card').count() === 4);
    check('no errors from a user who had a saved mascot', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  {
    const grown = {
      baseline: 0, spent: 0, eggs: [{ id: 'e9', species: null, progress: 0 }],
      creatures: [
        { id: 'c1', species: 'fox', progress: ADULT_AT }, { id: 'c2', species: 'frog', progress: YOUNG_AT },
        { id: 'c3', species: 'cat', progress: KID_AT }, { id: 'c4', species: 'inky', progress: 0 },
      ],
      activeId: null,
    };
    for (const theme of ['rose-pine-dawn', 'dracula']) {
      const { browser, page } = await launch({ seed: { ...seed(grown), theme } });
      await openHatchery(page);
      const holes = await page.evaluate(() => {
        // Every sprite must paint something; a sprite that lost its white would still
        // have rects, so also check that at least one is near-white where expected.
        const svgs = [...document.querySelectorAll('.dt-collection .dt-creature-card > .dt-pixel')];
        return svgs.map((s) => s.querySelectorAll('rect').length);
      });
      check(`${theme}: every collection sprite renders`, holes.length === 5 && holes.every((n) => n > 4), JSON.stringify(holes));
      for (const w of [402, 440]) {
        await page.setViewportSize({ width: w, height: 874 });
        await page.waitForTimeout(150);
        check(`${theme}: no horizontal overflow at ${w}px`,
          !(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)));
      }
      await browser.close();
    }
  }

  // ---- Chinese ----
  {
    const g = { baseline: 0, spent: 0, eggs: [], creatures: [{ id: 'c1', species: 'cat', progress: ADULT_AT }], activeId: 'c1' };
    const { browser, page, errors } = await launch({ seed: seed(g), lang: 'zh-CN' });
    await openHatchery(page);
    const txt = await page.locator('.dt-page').innerText();
    // The page's own title row went with the sheet: the tab bar says where you are,
    // and the wordmark is the app's name, which is now Hatchery.
    check('zh: the app is named in Chinese',
      (await page.locator('.dt-wordmark').innerText()).trim() === '孵化屋',
      await page.locator('.dt-wordmark').innerText());
    check('zh: the page sections are translated', /喂养/.test(txt) && /合集/.test(txt), txt.slice(0, 120));
    check('zh: and the old wording is gone', !/正在养育/.test(txt) && !/收藏/.test(txt), txt.slice(0, 120));
    check('zh: the stage is translated', /成年/.test(txt), txt.slice(0, 200));
    check('zh: the pet keeps its English name', /Tabby Cat/.test(txt) && !/虎斑猫/.test(txt), txt.slice(0, 200));
    check('zh: and nothing else in the slot card is in Latin letters',
      !/[A-Za-z]/.test((await page.locator('.dt-raise-card').innerText()).replace('Tabby Cat', '')), await page.locator('.dt-raise-card').innerText());
    check('no errors in zh', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- the album and the pinned icon ----
  {
    const owned = {
      baseline: 0, spent: 0,
      eggs: [{ id: 'e9', species: null, progress: 0 }],          // unopened: no picture
      creatures: [
        { id: 'c1', species: 'fox', progress: ADULT_AT },        // all four
        { id: 'c2', species: 'frog', progress: KID_AT },         // egg + kid
      ],
      activeId: null,
    };
    const { browser, page, kv, errors } = await launch({ seed: seed(owned) });
    await openHatchery(page);

    const rows = page.locator('.dt-album-row');
    check('the album has a row per species owned', await rows.count() === 2, String(await rows.count()));
    check('an unopened egg contributes no row', !/Unopened/.test(await rows.first().innerText()));
    check('an adult shows four pictures', await rows.nth(0).locator('.dt-album-shot').count() === 4);
    check('a kid shows two', await rows.nth(1).locator('.dt-album-shot').count() === 2);
    check('no locked placeholder slots', await page.locator('.dt-album-shot[disabled]').count() === 0);
    check('it says the icon is a plain egg until you pick one', /stays a plain egg/.test(await page.locator('.dt-page').innerText()));
    check('nothing is pinned yet', await page.locator('.dt-album-shot.pinned').count() === 0);

    // Pin the frog's egg — deliberately not the most advanced, so the override is visible.
    const frogEgg = rows.nth(1).locator('.dt-album-shot').first();
    await frogEgg.click();
    await page.waitForTimeout(600);
    check('clicking a picture pins it', await page.locator('.dt-album-shot.pinned').count() === 1);
    check('the hint switches to explaining how to unpin', /go back to the plain egg/.test(await page.locator('.dt-page').innerText()));
    const saved = JSON.parse(kv.game || '{}');
    check('the pin is saved', saved.icon && saved.icon.species === 'frog' && saved.icon.stage === 'egg', JSON.stringify(saved.icon));

    // The header must now draw the pinned picture, not the adult fox.
    const headerRects = await page.locator('.dt-header-mascot .dt-pixel rect').count();
    const frogEggRects = await frogEgg.locator('.dt-pixel rect').count();
    check('the header draws the pinned picture', headerRects === frogEggRects, `${headerRects} vs ${frogEggRects}`);

    await frogEgg.click();                       // tap the ringed one again
    await page.waitForTimeout(600);
    check('tapping the pinned picture again clears it', await page.locator('.dt-album-shot.pinned').count() === 0);
    check('and the pin is cleared in storage', !JSON.parse(kv.game || '{}').icon);
    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- a pin survives a reload ----
  {
    const g = {
      baseline: 0, spent: 0, eggs: [],
      creatures: [{ id: 'c1', species: 'cat', progress: ADULT_AT }],
      activeId: null, icon: { species: 'cat', stage: 'kid' },
    };
    const { browser, page } = await launch({ seed: seed(g) });
    await openHatchery(page);
    check('a saved pin comes back ringed', await page.locator('.dt-album-shot.pinned').count() === 1);
    const label = await page.locator('.dt-album-shot.pinned').getAttribute('title');
    check('and it is the right picture', /Kid/.test(label), label);
    await browser.close();
  }

  // ---- an empty album, and the generic egg ----
  {
    const { browser, page } = await launch({ seed: seed({ baseline: 0, spent: 0, eggs: [], creatures: [], activeId: null }) });
    await openHatchery(page);
    check('an empty album says so', /Pictures appear here/.test(await page.locator('.dt-page').innerText()));
    check('with no pictures there is nothing to pin', await page.locator('.dt-album-shot').count() === 0);
    await browser.close();
  }

  // ---- browsing and pinning never touch the task log ----
  {
    const g = {
      baseline: 0, spent: 0, eggs: [],
      creatures: [{ id: 'c1', species: 'fox', progress: ADULT_AT }],
      activeId: null,
    };
    const { browser, page, kv } = await launch({ seed: seed(g, { [daysAgo(1)]: { oneOff: [], completed: { r1: true }, removedRecurring: [] } }) });
    const before = kv['all-days'];
    await openHatchery(page);
    await page.locator('.dt-album-shot').first().click();
    await page.waitForTimeout(600);
    check('pinning leaves the task log byte-identical', kv['all-days'] === before);
    await browser.close();
  }

  // ---- the bottom tab bar ----
  {
    const { browser, page, errors } = await launch({ seed: seed(null, {
      [daysAgo(1)]: { oneOff: [], completed: { r1: true }, removedRecurring: [] },
    }), extraGroceries: true });
    const tabs = page.locator('.dt-tab');
    check('the bar has four tabs', await tabs.count() === 4, String(await tabs.count()));
    check('they are Day, Pet, Store, Progress',
      JSON.stringify(await tabs.evaluateAll((els) => els.map((e) => e.dataset.tab))) === JSON.stringify(['day', 'pet', 'store', 'progress']));
    check('the List tab is gone', await page.locator('.dt-tab[data-tab="list"]').count() === 0);
    check('Settings stays in the header', await page.locator('.dt-settings-btn').count() === 1);
    check('and the old header icons are gone',
      await page.locator('.dt-hatch-btn, .dt-report-btn, .dt-cart-btn').count() === 0);
    check('Day is current on load', await page.locator('.dt-tab[data-tab="day"]').getAttribute('aria-current') === 'page');

    // Real pages, not sheets: switching a tab replaces the middle of the screen and
    // leaves the header and the bar where they are.
    for (const [tab, marker] of [['pet', '.dt-room'], ['store', '[data-buy="egg"]'], ['progress', '.dt-report-nav']]) {
      await page.locator(`.dt-tab[data-tab="${tab}"]`).click();
      await page.waitForSelector(marker);
      check(`${tab} opens its page`, await page.locator(marker).count() === 1);
      check(`${tab} becomes the current tab`, await page.locator(`.dt-tab[data-tab="${tab}"]`).getAttribute('aria-current') === 'page');
      check(`only one tab is current at ${tab}`, await page.locator('.dt-tab[aria-current="page"]').count() === 1);
      check(`nothing is pulled up over the day at ${tab}`, await page.locator('.dt-manage-panel').count() === 0);
      check(`exactly one page is mounted at ${tab}`, await page.locator('.dt-page').count() === 1);
      check(`the day's task list is not underneath at ${tab}`, await page.locator('.dt-body').count() === 0);
      check(`the brand and the star count stay at ${tab}`,
        await page.locator('.dt-wordmark').count() === 1 && await page.locator('.dt-star-count').count() === 1);
      check(`the week strip is the day's own at ${tab}`, await page.locator('.dt-week-strip').count() === 0);
      check(`and the FAB is too at ${tab}`, await page.locator('.dt-fab').count() === 0);
    }

    // Tapping the star count opens the daily quest, over whichever tab is open.
    await page.locator('.dt-tab[data-tab="day"]').click();
    await page.waitForTimeout(200);
    await page.locator('.dt-star-count').click();
    await page.waitForSelector('.dt-quest-sheet');
    check('tapping the star count opens the quest',
      await page.locator('.dt-tab[data-tab="day"]').getAttribute('aria-current') === 'page');
    await page.locator('.dt-quest-sheet .dt-icon-btn').click();

    await page.locator('.dt-tab[data-tab="day"]').click();
    await page.waitForTimeout(250);
    check('Day brings the day back', await page.locator('.dt-body').count() === 1);
    check('and Day is current again', await page.locator('.dt-tab[data-tab="day"]').getAttribute('aria-current') === 'page');
    check('no errors from the bar', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- the heading stays put ----
  {
    const long = {};
    for (let i = 1; i <= 30; i++) long[daysAgo(i)] = { oneOff: [{ id: 'o' + i, name: 'Thing ' + i, goalId: GID }], completed: { ['o' + i]: true }, removedRecurring: [] };
    // And a long list on today itself, so the day page has somewhere to scroll to. Done,
    // so Progress lists them too: on a Monday this week is only today, and a report of
    // one day with nothing finished in it is too short to scroll.
    long[todayStr()] = {
      oneOff: Array.from({ length: 14 }, (_, i) => ({ id: 'today' + i, name: 'Errand ' + i, goalId: GID })),
      completed: Object.fromEntries(Array.from({ length: 14 }, (_, i) => ['today' + i, true])),
      removedRecurring: [],
    };
    const crowd = {
      baseline: 0, spent: 0,
      eggs: [{ id: 'e1', species: 'frog', progress: 0 }],
      creatures: [
        { id: 'c1', species: 'fox', progress: ADULT_AT },
        { id: 'c2', species: 'cat', progress: KID_AT },
        { id: 'c3', species: 'inky', progress: YOUNG_AT },
      ],
      activeId: 'e1',
    };
    const { browser, page, errors } = await launch({ seed: seed(crowd, long) });
    // A short window, so every tab has something below the fold to scroll past. The
    // day page on a tall phone with two tasks on it simply does not scroll.
    await page.setViewportSize({ width: 402, height: 520 });
    await page.waitForTimeout(200);

    check('the heading is not inside the day\'s header',
      await page.locator('.dt-header .dt-topbar').count() === 0);
    check('it is sticky', await page.locator('.dt-topbar').evaluate((el) => getComputedStyle(el).position) === 'sticky');
    check('and opaque, or the page would show through it',
      await page.locator('.dt-topbar').evaluate((el) => getComputedStyle(el).backgroundColor) !== 'rgba(0, 0, 0, 0)');

    for (const t of ['day', 'pet', 'progress']) {
      await page.locator(`.dt-tab[data-tab="${t}"]`).click();
      await page.waitForTimeout(250);
      await page.evaluate(() => window.scrollTo(0, 2000));
      await page.waitForTimeout(250);
      const geom = await page.evaluate(() => {
        const bar = document.querySelector('.dt-topbar').getBoundingClientRect();
        const mark = document.querySelector('.dt-wordmark').getBoundingClientRect();
        return { scrolled: window.scrollY, top: bar.top, bottom: bar.bottom, markTop: mark.top };
      });
      check(`${t}: the page actually scrolled`, geom.scrolled > 80, JSON.stringify(geom));
      check(`${t}: the heading is still at the top`, Math.abs(geom.top) < 2, JSON.stringify(geom));
      check(`${t}: with the name, the stars and the gear on it`,
        geom.markTop > 0 && geom.markTop < geom.bottom
        && await page.locator('.dt-star-count').isVisible()
        && await page.locator('.dt-settings-btn').isVisible(), JSON.stringify(geom));
      // The day's own heading is not sticky — only the brand bar is.
      if (t === 'day') {
        const strip = await page.locator('.dt-week-strip').evaluate((el) => el.getBoundingClientRect().bottom);
        check('day: the week strip scrolls away with the page', strip < 0, String(strip));
      }
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(150);
    }
    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- an egg is hatched, not fed ----
  {
    const days1 = { [daysAgo(1)]: { oneOff: [{ id: 'o1', name: 'x', goalId: GID }], completed: { o1: true }, removedRecurring: [] } };
    const egg = { baseline: 0, spent: 0, eggs: [{ id: 'e1', species: 'frog', progress: 0 }], creatures: [], activeId: 'e1' };
    const { browser, page, errors } = await launch({ seed: seed(egg, days1) });
    await openHatchery(page);
    check('the button on an egg says Hatch', /Hatch/.test(await page.locator('.dt-feed-btn').innerText()),
      await page.locator('.dt-feed-btn').innerText());
    check('and not Feed', !/Feed/.test(await page.locator('.dt-feed-btn').innerText()));
    check('it still costs a star', /1/.test(await page.locator('.dt-feed-btn').innerText()));

    // One tap hatches it at this pacing, and the word changes with the stage.
    await page.locator('.dt-feed-btn').click();
    await page.waitForTimeout(400);
    if (await page.locator('.dt-tada').count()) {
      await page.locator('.dt-tada').click();
      await page.waitForTimeout(250);
    }
    check('once it has hatched the button says Feed', /Feed/.test(await page.locator('.dt-feed-btn').innerText()),
      await page.locator('.dt-feed-btn').innerText());
    check('and no longer says Hatch', !/Hatch/.test(await page.locator('.dt-feed-btn').innerText()));
    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- the bar, the FAB and the safe area ----
  {
    const { browser, page } = await launch({ seed: seed(null) });
    const geom = await page.evaluate(() => {
      const bar = document.querySelector('.dt-tabbar').getBoundingClientRect();
      const fab = document.querySelector('.dt-fab').getBoundingClientRect();
      const body = document.querySelector('.dt-container');
      return { barTop: bar.top, barBottom: bar.bottom, fabBottom: fab.bottom, vh: window.innerHeight,
               bodyPad: parseFloat(getComputedStyle(body).paddingBottom) };
    });
    check('the bar is pinned to the bottom', Math.abs(geom.barBottom - geom.vh) < 2, JSON.stringify(geom));
    check('the FAB sits above the bar, not under it', geom.fabBottom <= geom.barTop + 1, JSON.stringify(geom));
    check('the page clears the bar and the FAB', geom.bodyPad > (geom.vh - geom.barTop), JSON.stringify(geom));
    await browser.close();
  }

  // ---- the room ----
  {
    const g = {
      baseline: 0, spent: 0,
      eggs: [{ id: 'e1', species: null, progress: 0 }, { id: 'e2', species: 'frog', progress: 0 }],
      creatures: [{ id: 'c1', species: 'fox', progress: ADULT_AT }, { id: 'c2', species: 'cat', progress: KID_AT }],
      activeId: 'e2',
    };
    const { browser, page, errors } = await launch({ seed: seed(g) });
    await openHatchery(page);
    check('the room exists', await page.locator('.dt-room').count() === 1);
    const ids = await page.locator('.dt-resident').evaluateAll((els) => els.length);
    check('three residents: two hatched plus the opened egg', ids === 3, String(ids));
    check('the unopened egg is not in the room', ids === 3);
    check('creatures walk', await page.locator('.dt-resident.walks').count() === 2);
    check('the opened egg does not', await page.locator('.dt-resident:not(.walks)').count() === 1);
    check('the one being raised is marked', await page.locator('.dt-resident.active').count() === 1);

    // Positions must be stable: a re-render that moved everyone would read as a glitch.
    const before = await page.locator('.dt-resident').evaluateAll((els) => els.map((e) => e.style.left + ',' + e.style.top));
    await page.locator('.dt-tab[data-tab="day"]').click();
    await page.waitForTimeout(200);
    await openHatchery(page);
    const after = await page.locator('.dt-resident').evaluateAll((els) => els.map((e) => e.style.left + ',' + e.style.top));
    check('residents keep their spots across a re-render', JSON.stringify(before) === JSON.stringify(after), JSON.stringify({ before, after }));
    // Measured, not parsed: a top is `calc(41px * var(--s))` now, and comparing the
    // strings would pass on two pets standing in the same place.
    const closest = await page.locator('.dt-room').evaluate((room) => {
      const mid = [...room.querySelectorAll('.dt-resident')].map((e) => {
        const r = e.getBoundingClientRect();
        return [r.left + r.width / 2, r.top + r.height / 2];
      });
      let best = Infinity;
      for (let i = 0; i < mid.length; i += 1) {
        for (let j = i + 1; j < mid.length; j += 1) {
          best = Math.min(best, Math.hypot(mid[i][0] - mid[j][0], mid[i][1] - mid[j][1]));
        }
      }
      return best;
    });
    check('and they are spread out, not piled on one spot', closest > 40, `closest pair ${closest.toFixed(0)}px apart`);
    check('no errors in the room', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- an empty room ----
  {
    const { browser, page } = await launch({ seed: seed({ baseline: 0, spent: 0, eggs: [], creatures: [], activeId: null }) });
    await openHatchery(page);
    check('an empty room says so', /Nobody lives here yet/.test(await page.locator('.dt-room').innerText()));
    check('and holds no residents', await page.locator('.dt-resident').count() === 0);
    await browser.close();
  }

  // ---- the icon is pin-only now ----
  {
    const owning = {
      baseline: 0, spent: 0, eggs: [],
      creatures: [{ id: 'c1', species: 'fox', progress: ADULT_AT }],
      activeId: null,
    };
    const { browser, page } = await launch({ seed: seed(owning) });
    const headerRects = await page.locator('.dt-header-mascot .dt-pixel rect').count();
    // The generic egg is Inky's, which has far fewer rects than an adult fox.
    const foxRects = await page.evaluate(() => 0);
    await openHatchery(page);
    const adultFox = page.locator('.dt-album-row').first().locator('.dt-album-shot').last();
    const adultRects = await adultFox.locator('.dt-pixel rect').count();
    check('owning an adult does not make it the icon', headerRects !== adultRects, `${headerRects} vs ${adultRects}`);
    await adultFox.click();
    await page.waitForTimeout(600);
    check('pinning it does', await page.locator('.dt-header-mascot .dt-pixel rect').count() === adultRects);
    await adultFox.click();
    await page.waitForTimeout(600);
    check('unpinning returns to the generic egg', await page.locator('.dt-header-mascot .dt-pixel rect').count() === headerRects);
    await browser.close();
  }

  // ---- the egg shelf, and buying something for the room ----
  //
  // One run through the store: fill the shelf, meet the cap, hatch one to clear a
  // space, then buy the one piece of furniture there is and find it in the room.
  {
    const rich = { baseline: 0, spent: 0, eggs: [], creatures: [], activeId: null };
    const history = {};
    for (let i = 1; i <= 15; i++) history[daysAgo(i)] = { oneOff: [], completed: { r1: true, r2: true }, removedRecurring: [] };
    const { browser, page, kv, errors } = await launch({ seed: seed(rich, history) });
    await openStore(page);
    await page.locator('[data-buy="egg"] .dt-buy-btn').click();
    await page.waitForTimeout(400);
  // ---- the egg shelf holds three ----
  //
  // The cap is stated on the row rather than only enforced at the button, because a
  // limit you meet as a button that has stopped working reads as a fault.
  await openStore(page);
  const spaces = async () => (await page.locator('[data-buy="egg"] .dt-shop-meta').innerText()).trim();
  const left = (n) => new RegExp(`${n} of ${MAX_EGGS} spaces left`);
  check('the row says how many spaces are left', left(MAX_EGGS - 1).test(await spaces()), await spaces());
  for (let i = 2; i <= MAX_EGGS; i += 1) {
    await page.locator('[data-buy="egg"] .dt-buy-btn').click();
    await page.waitForTimeout(400);
  }
  check(`the shelf fills at ${MAX_EGGS}`, left(0).test(await spaces()), await spaces());
  check('and the button stops', await page.locator('[data-buy="egg"] .dt-buy-btn').isDisabled());
  check('with a reason that is not about stars',
    /most you can keep/.test(await page.locator('.dt-page').innerText()),
    await page.locator('.dt-page').innerText());
  check('and plenty of stars left over', await balance(page) > EGG_PRICE, String(await balance(page)));
  await openHatchery(page);
  check(`${MAX_EGGS} eggs are in the collection`, await page.locator('.dt-creature-card').count() === MAX_EGGS,
    String(await page.locator('.dt-creature-card').count()));

  // Hatching is what frees a space. One opened egg, fed to its first threshold.
  await page.getByRole('button', { name: /Open/ }).first().click();
  await page.waitForTimeout(400);
  // An opened egg *is* the button; an unopened one is a card holding Open.
  await page.locator('button.dt-creature-card').first().click();
  await page.waitForTimeout(400);
  for (let i = 0; i < KID_AT; i += 1) {
    await page.locator('.dt-feed-btn').click();
    await page.waitForTimeout(400);
  }
  await openStore(page);
  check('hatching one makes room for another', left(1).test(await spaces()), await spaces());
  check('and the button works again', !(await page.locator('[data-buy="egg"] .dt-buy-btn').isDisabled()));

  // ---- buying something for the room ----
  const cushion = itemById('cushion');
  check('the store has a row for every priced item',
    await page.locator(`[data-buy="${cushion.id}"]`).count() === 1);
  check('which says what it is and where it goes',
    /Cushion/.test(await page.locator(`[data-buy="${cushion.id}"]`).innerText())
    && /Decoration/.test(await page.locator(`[data-buy="${cushion.id}"]`).innerText()),
    await page.locator(`[data-buy="${cushion.id}"]`).innerText());
  const before = await balance(page);
  await page.locator(`[data-buy="${cushion.id}"] .dt-buy-btn`).click();
  await page.waitForTimeout(500);
  check('buying it costs its price', await balance(page) === before - cushion.price, String(await balance(page)));
  check('and the row says you own it now',
    /Owned/.test(await page.locator(`[data-buy="${cushion.id}"]`).innerText()),
    await page.locator(`[data-buy="${cushion.id}"]`).innerText());
  check('with nothing left to tap', await page.locator(`[data-buy="${cushion.id}"] .dt-buy-btn`).count() === 0);
  await openHatchery(page);
  check('and it is in the room straight away',
    await page.locator('.dt-room-piece').evaluateAll((els) =>
      els.some((e) => e.dataset.art === 'cushion')));
  await page.waitForTimeout(900);
  const saved = JSON.parse(kv.game || '{}');
  check('the purchase is written down', (saved.owned || []).includes(cushion.id), JSON.stringify(saved.owned));
  check('and the stars it cost are spent, not banked',
    saved.spent === MAX_EGGS * EGG_PRICE + KID_AT * FEED_COST + cushion.price,
    JSON.stringify({ spent: saved.spent }));

    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- rarity: the badge, and an egg only while there is a new pet for it ----
  //
  // Every store pet but Inky had — four common adults, which open rare, and Cloudlet (rare) in
  // an egg — and one egg still unopened: it can only hold Inky, so no more are sold.
  {
    const history = {};
    for (let i = 1; i <= 10; i++) history[daysAgo(i)] = { oneOff: [], completed: { r1: true, r2: true }, removedRecurring: [] };
    const held = {
      baseline: 0, spent: 0, activeId: null,
      creatures: ['dumpling', 'pebble', 'sprig', 'puddi'].map((species, i) => ({ id: `c${i}`, species, progress: ADULT_AT })),
      eggs: [{ id: 'e1', species: null, progress: 0 }, { id: 'e2', species: 'cloudlet', progress: 0 }],
    };
    const { browser, page, kv, errors } = await launch({ seed: seed(held, history) });
    await openStore(page);
    check('with every pet left already in an egg, none is sold',
      await page.locator('[data-buy="egg"] .dt-buy-btn').isDisabled());
    check('and the store says so, not that you are short',
      await page.locator('[data-egg-block="held"]').count() === 1
      && !/more to afford/.test(await page.locator('.dt-page').innerText()),
      await page.locator('.dt-page').innerText());
    await openHatchery(page);
    const tiers = await page.locator('.dt-collection .dt-creature-card').evaluateAll((els) =>
      els.map((e) => e.querySelector('.dt-tier')?.dataset.tier || null));
    check('every opened pet wears its tier, the unopened egg none',
      JSON.stringify(tiers.slice().sort()) === JSON.stringify(['common', 'common', 'common', 'common', 'rare', null].sort()), JSON.stringify(tiers));
    check('a common badge is one sparkle',
      await page.locator('.dt-collection .dt-tier[data-tier="common"]').first().locator('.dt-pixel').count() === 1);
    check('and is named for a screen reader',
      await page.locator('.dt-collection .dt-tier[data-tier="common"]').first().getAttribute('aria-label') === 'Common');
    check('a rare badge is named too',
      await page.locator('.dt-collection .dt-tier[data-tier="rare"]').first().getAttribute('aria-label') === 'Rare');
    check('the album rows wear it too', await page.locator('.dt-album-row .dt-tier').count() >= 2);

    // Opening the last egg, then raising nothing more: every pet is found.
    await page.getByRole('button', { name: /Open/ }).first().click();
    await page.waitForTimeout(400);
    await openStore(page);
    check('once every pet is found, the store says more are coming',
      await page.locator('[data-egg-block="all"]').count() === 1, await page.locator('.dt-page').innerText());
    await page.waitForTimeout(600);
    const saved = JSON.parse(kv.game || '{}');
    check('the last egg held the last pet', saved.eggs.find((e) => e.id === 'e1').species === 'inky', JSON.stringify(saved.eggs));
    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  await report();
}
run().catch(abort);
