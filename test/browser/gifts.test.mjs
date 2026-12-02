import { launch, check, report, todayStr, daysAgo, abort } from './harness.mjs';

// Hidden achievements: an egg of a particular pet, earned rather than bought, arriving in a
// popup that stays until it is taken in — or waiting on the doorstep while the shelf is full —
// and the collection's greyed-out pets, with a hint for the ones an achievement brings.
//
// The drawn pets all come from store eggs, so the suite names its own: the cat from a 5-day
// streak. The dev server reads that in place of the art's; a production build never would, so
// against the build only the parts that need no such pet run.

const AGAINST_BUILD = !!process.env.TEST_BUILD;
const GID = 'g1';
const FROM = { cat: 'streak-5' };
const seed = (game, days = {}) => ({
  goals: JSON.stringify([{ id: GID, name: 'Home', kind: 'ongoing' }]),
  'recurring-tasks': JSON.stringify([]),
  presets: JSON.stringify([]),
  'all-days': JSON.stringify(days),
  groceries: JSON.stringify({ items: [] }),
  game: JSON.stringify(game),
});
const T = todayStr();
const fresh = { baseline: 0, spent: 0, eggs: [], creatures: [], activeId: null, questFrom: T };
// A run of `n` days, each with something ticked, ending a week ago: an old streak, so no quest
// reward from today gets in the way.
const streak = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [daysAgo(7 + i), {
  oneOff: [{ id: `o${i}`, name: 'x', goalId: GID }], completed: { [`o${i}`]: true }, removedRecurring: [],
}]));
const popup = (page) => page.locator('.dt-gift');
const openPet = async (page) => { await page.locator('.dt-tab[data-tab="pet"]').click(); await page.waitForSelector('.dt-room'); };

async function run() {
  // ---- the pets not yet met ----
  {
    const g = { ...fresh, creatures: [{ id: 'c1', species: 'fox', progress: 3 }] };
    const { browser, page, errors } = await launch({ seed: seed(g), from: AGAINST_BUILD ? null : FROM });
    await openPet(page);
    const dex = page.locator('.dt-dex-card');
    check('every pet not yet met is in the collection, greyed out', await dex.count() === 3, String(await dex.count()));
    check('after the pets you have', await page.locator('.dt-collection > *').last().evaluate((el) => el.classList.contains('dt-dex-card')));
    check('drawn as a silhouette: one colour', await dex.first().evaluate((el) => new Set([...el.querySelectorAll('rect')].map((r) => getComputedStyle(r).fill)).size === 1));
    check('and nameless', !/Frog|Tabby|Inky/.test(await page.locator('.dt-collection').innerText()));
    await page.locator('.dt-dex-card[data-dex="frog"]').click();
    check('tapping one says it is not met yet', /\?\?\?/.test(await page.locator('.dt-dex-sheet').innerText()));
    check('a store pet might be in a mystery egg', await page.locator('.dt-dex-hint[data-hint="egg"]').count() === 1);
    await page.locator('.dt-dex-sheet .dt-btn-secondary').click();
    if (!AGAINST_BUILD) {
      await page.locator('.dt-dex-card[data-dex="cat"]').click();
      check('an achievement pet gives its hint', /likes flames/.test(await page.locator('.dt-dex-hint').innerText()), await page.locator('.dt-dex-hint').innerText());
      await page.locator('.dt-dex-sheet .dt-btn-secondary').click();
    }
    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  if (!AGAINST_BUILD) {
    // ---- an earned egg arrives ----
    {
      const { browser, page, kv, errors } = await launch({ seed: seed(fresh, streak(6)), from: FROM, rewards: 'manual' });
      await popup(page).waitFor();
      check('a 6-day streak brings an egg', /A visitor!/.test(await popup(page).innerText()), await popup(page).innerText());
      check('without saying what for', !/streak|flame/i.test(await popup(page).innerText()));
      await page.mouse.click(10, 10);
      await page.keyboard.press('Escape');
      check('it stays until it is taken in', await popup(page).count() === 1);
      await page.locator('.dt-gift .dt-reward-collect').click();
      check('taking it in closes it', await popup(page).count() === 0);
      await page.waitForTimeout(600);
      const game = JSON.parse(kv.game);
      check('an opened egg of the cat', game.eggs.length === 1 && game.eggs[0].species === 'cat' && game.eggs[0].progress === 0, JSON.stringify(game.eggs));
      check('the achievement is written down', JSON.stringify(game.gifts) === '["streak-5"]');
      await openPet(page);
      check('the cat is no longer greyed out', await page.locator('.dt-dex-card[data-dex="cat"]').count() === 0);
      check('and it is not named until it hatches', !/Tabby/.test(await page.locator('.dt-collection').innerText()));
      await page.reload();
      await page.waitForTimeout(800);
      check('it never comes again', await popup(page).count() === 0);
      check('no errors', errors.length === 0, errors.join(' | '));
      await browser.close();
    }

    // ---- a full shelf: on the doorstep ----
    {
      const full = { ...fresh, eggs: ['a', 'b', 'c'].map((id) => ({ id, species: 'fox', progress: 0 })), activeId: 'a' };
      const { browser, page, kv, errors } = await launch({ seed: seed(full, streak(6)), from: FROM, rewards: 'manual' });
      await page.waitForTimeout(800);
      check('no popup while the shelf is full', await popup(page).count() === 0);
      await openPet(page);
      check('the Pet page says one is waiting', /waiting at your door/.test(await page.locator('.dt-doorstep').innerText()));
      // Hatch the one on show: a star first, then a meal.
      kv.game = JSON.stringify({ ...full, baseline: -5 });
      await page.reload();
      await page.waitForTimeout(600);
      await openPet(page);
      await page.locator('.dt-feed-btn').click();
      await popup(page).waitFor({ timeout: 4000 }).catch(() => {});
      check('a hatch makes room, and it arrives', await popup(page).count() === 1);
      await page.locator('.dt-gift .dt-reward-collect').click();
      await page.waitForTimeout(600);
      check('into the space', JSON.parse(kv.game).eggs.some((e) => e.species === 'cat'));
      check('no errors', errors.length === 0, errors.join(' | '));
      await browser.close();
    }
  }

  // ---- the chest no longer mentions midnight ----
  {
    const { browser, page, errors } = await launch({ seed: seed(fresh) });
    await page.locator('.dt-star-count').click();
    await page.locator('.dt-quest-sheet').waitFor();
    check('the bonus row says nothing about midnight', !/midnight/i.test(await page.locator('.dt-quest-row[data-milestone="all"]').innerText()));
    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  await report();
}
run().catch(abort);
