import { launch, check, report, todayStr, abort } from './harness.mjs';

// Pets asleep. With "Pets can sleep" on, a pet in its sleeping hours — a daytime pet from
// 21:00 to 7:00, a nocturnal one (Moonmoth) from 9:00 to 17:00 — shows its blink frame and
// nothing else, stops walking, wears the zzz, and a tap does nothing. Off, nobody sleeps.
// Eggs never do.

const T = todayStr();
const game = {
  baseline: -10, spent: 0, questFrom: T, activeId: 'c1', gifts: ['streak-5', 'streak-10', 'project', 'daily-30'],
  eggs: [{ id: 'e1', species: 'ember', progress: 0 }],
  creatures: [
    { id: 'c1', species: 'dumpling', progress: 40 },
    { id: 'c2', species: 'sprig', progress: 40 },
    { id: 'c3', species: 'moonmoth', progress: 40 },
  ],
};
const seed = {
  goals: '[]', 'recurring-tasks': '[]', presets: '[]', 'all-days': '{}', groceries: JSON.stringify({ items: [] }),
  game: JSON.stringify(game),
};
const at = (h) => new Date(`${T}T${String(h).padStart(2, '0')}:30:00`);
const openPet = async (page) => { await page.locator('.dt-tab[data-tab="pet"]').click(); await page.waitForSelector('.dt-room'); };
const pet = (page, id) => page.locator(`.dt-resident[data-pet="${id}"]`);

async function run() {
  // ---- at night, with Pets can sleep on ----
  {
    const { browser, page, errors } = await launch({ seed, local: { 'ledger-pets-sleep': 'on' }, time: at(6) });
    await openPet(page);
    check('the daytime pets are asleep', await pet(page, 'c1').getAttribute('data-asleep') === '1'
      && await pet(page, 'c2').getAttribute('data-asleep') === '1');
    check('the nocturnal one is awake', await pet(page, 'c3').getAttribute('data-asleep') === null);
    check('an egg never sleeps', await pet(page, 'e1').getAttribute('data-asleep') === null);
    check('a sleeper does not walk', !(await pet(page, 'c2').getAttribute('class')).includes('walks'));
    check('the awake one still does', (await pet(page, 'c3').getAttribute('class')).includes('walks'));
    check('a sleeper shows its blink frame, held',
      await pet(page, 'c2').locator('.dt-blink-frame').evaluate((el) => getComputedStyle(el).opacity) === '1');
    check('and wears the zzz', await pet(page, 'c2').locator('.dt-pet-zzz').count() === 1
      && await pet(page, 'c3').locator('.dt-pet-zzz').count() === 0);
    check('the zzz is the four-frame picture', /url\(/.test(await pet(page, 'c2').locator('.dt-pet-zzz').evaluate((el) => getComputedStyle(el).backgroundImage)));
    check('it is announced as asleep', /asleep/.test(await pet(page, 'c2').getAttribute('aria-label')));
    await pet(page, 'c2').click({ force: true });
    await page.waitForTimeout(200);
    check('a tap does nothing: no heart, no hop', await page.locator('.dt-pet-heart').count() === 0
      && await page.locator('.dt-pet-frames.is-happy').count() === 0);
    await pet(page, 'c3').click({ force: true });
    await page.waitForTimeout(200);
    check('the one awake still takes a pat', await pet(page, 'c3').locator('.dt-pet-heart').count() === 1);
    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- by day: the nocturnal one sleeps ----
  {
    const { browser, page, errors } = await launch({ seed, local: { 'ledger-pets-sleep': 'on' }, time: at(10) });
    await openPet(page);
    check('at 10, Moonmoth is asleep', await pet(page, 'c3').getAttribute('data-asleep') === '1');
    check('and the daytime pets are up', await page.locator('.dt-resident[data-asleep]').count() === 1);
    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- off: nobody sleeps ----
  {
    const { browser, page, errors } = await launch({ seed, time: at(6) });
    await openPet(page);
    check('with Pets can sleep off, nobody sleeps', await page.locator('.dt-resident[data-asleep]').count() === 0
      && await page.locator('.dt-pet-zzz').count() === 0);
    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- reduced motion: frame 2 of the zzz, held ----
  {
    const { browser, page } = await launch({ seed, local: { 'ledger-pets-sleep': 'on' }, time: at(6), reducedMotion: true });
    await openPet(page);
    const z = await pet(page, 'c2').locator('.dt-pet-zzz').evaluate((el) => ({ a: getComputedStyle(el).animationName, p: getComputedStyle(el).backgroundPosition }));
    check('reduced motion: the zzz holds z z Z', z.a === 'none' && /66\.66/.test(z.p), JSON.stringify(z));
    await browser.close();
  }

  await report();
}
run().catch(abort);
