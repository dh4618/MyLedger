import { launch, check, report, todayStr, daysAgo, abort } from './harness.mjs';

const GID = 'g1';
const seed = (game, extraDays = {}) => ({
  goals: JSON.stringify([{ id: GID, name: 'Home', kind: 'ongoing' }]),
  'recurring-tasks': JSON.stringify([
    { id: 'r1', name: 'Water plants', goalId: GID, freq: 'weekly', days: [0,1,2,3,4,5,6], createdDate: daysAgo(60) },
    { id: 'r2', name: 'Stretch', goalId: GID, freq: 'weekly', days: [0,1,2,3,4,5,6], createdDate: daysAgo(60) },
  ]),
  presets: JSON.stringify([]),
  'all-days': JSON.stringify(extraDays),
  groceries: JSON.stringify({ items: [] }),
  game: JSON.stringify(game || { baseline: 0, spent: 0, eggs: [], creatures: [], activeId: null, activeFrom: 0 }),
});
const counter = (page) => page.locator('.dt-star-count');
const row = (page, name) => page.locator('.dt-task-row', { hasText: name });
// Stars come from the daily quest now: ticking reaches a milestone, and collecting it throws
// its stars from the Collect button to the counter.
const collectBtn = (page) => page.locator('.dt-reward-collect');
const tickAndCollect = async (page, name) => {
  await row(page, name).locator('.dt-checkbox').click();
  await collectBtn(page).waitFor();
  await collectBtn(page).click();
};

async function run() {
  // ---- the counter ----
  {
    const past = {};
    for (let i = 1; i <= 4; i++) past[daysAgo(i)] = { oneOff: [{ id: 'o' + i, name: 'x', goalId: GID }], completed: { ['o' + i]: true }, removedRecurring: [] };
    const { browser, page, errors } = await launch({ rewards: 'manual', seed: seed({ baseline: 0, spent: 0, eggs: [], creatures: [], activeId: null, activeFrom: 0 }, past) });
    check('the header shows a star total', await counter(page).count() === 1);
    check('and it matches the balance', (await counter(page).innerText()).trim() === '4', await counter(page).innerText());
    check('it is visible on the day page without opening anything', await counter(page).isVisible());

    // It lives in the header, so it should survive switching tabs.
    await page.locator('.dt-tab[data-tab="pet"]').click();
    await page.waitForSelector(".dt-room");
    check('and stays visible on another tab', await counter(page).isVisible());
    await page.locator('.dt-tab[data-tab="day"]').click();
    await page.waitForTimeout(200);
    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- collecting: the flight, the +1, and the count ----
  {
    const { browser, page, errors } = await launch({ rewards: 'manual', seed: seed() });
    check('starts at zero', (await counter(page).innerText()).trim() === '0');

    await row(page, 'Water plants').locator('.dt-checkbox').click();
    check('a tick throws no star of its own', await page.locator('.dt-star-flight').count() === 0);
    await collectBtn(page).waitFor();
    await collectBtn(page).click();
    // Catch the flight mid-air before its animation ends and it removes itself.
    const inFlight = await page.locator('.dt-star-flight').count();
    check('a star takes off when you collect', inFlight === 1, String(inFlight));
    // The +1 is drawn now, not typeset, so there is no text to match — the sprite is.
    check('and it carries a drawn +1', await page.locator('.dt-star-flight .dt-star-plus').count() === 1);

    check('the counter holds until the star lands',
      (await counter(page).innerText()).trim() === '0', await counter(page).innerText());

    const geom = await page.locator('.dt-star-flight').evaluate((el) => {
      const s = getComputedStyle(el);
      return { dx: s.getPropertyValue('--dx').trim(), dy: s.getPropertyValue('--dy').trim(),
               pointer: s.pointerEvents, pos: s.position };
    });
    check('it is aimed at the counter', geom.dx !== '' && geom.dy !== '', JSON.stringify(geom));
    check('it travels upward to the header', parseFloat(geom.dy) < 0, JSON.stringify(geom));
    check('it cannot swallow a tap on the way', geom.pointer === 'none', JSON.stringify(geom));

    // ---- it is pixel art, not an icon ----
    const art = await page.locator('.dt-star-flight').evaluate((el) => ({
      rects: el.querySelectorAll('rect').length,
      paths: el.querySelectorAll('path, circle, polygon, polyline').length,
      crisp: el.querySelector('svg').getAttribute('shape-rendering'),
      // currentColor and var() have to actually resolve: a palette entry that fails to
      // parse paints black, and the star would be a black blob on every theme.
      starFill: getComputedStyle(el.querySelector('.dt-pixel rect')).fill,
      ink: getComputedStyle(el.querySelector('.dt-star-sprite')).color,
    }));
    check('the flying star is drawn from pixels', art.rects > 0, JSON.stringify(art));
    check('and carries no vector icon', art.paths === 0, JSON.stringify(art));
    check('its pixels stay square', art.crisp === 'crispEdges', String(art.crisp));
    check('it takes the theme colour rather than painting black',
      art.starFill === art.ink && art.starFill !== 'rgb(0, 0, 0)', JSON.stringify(art));

    const header = await page.locator('.dt-star-count').evaluate((el) => ({
      rects: el.querySelectorAll('rect').length,
      // The quest's ring round the star is drawn as arcs; the star inside it is pixels.
      paths: [...el.querySelectorAll('path, circle, polygon, polyline')].filter((n) => !n.closest('.dt-quest-ring > svg')).length,
    }));
    check('the counter it lands in is made of the same pixels', header.rects > 0 && header.paths === 0,
      JSON.stringify(header));

    // ---- it is thrown, not dragged ----
    // Animations are paused and scrubbed rather than sampled by timer: the flight is
    // 750ms and a sleep lands wherever the machine feels like.
    const arc = await page.locator('.dt-star-flight').evaluate((el) => {
      const sprite = el.querySelector('.dt-star-sprite');
      // Fractions of the flight, not milliseconds: the duration is a tuning knob and
      // a hard-coded 375ms stopped being the apex the moment it moved.
      const scrub = (f) => [el, el.querySelector('.dt-star-arc'), sprite]
        .forEach((n) => n.getAnimations().forEach((a) => {
          a.pause();
          a.currentTime = a.effect.getComputedTiming().duration * f;
        }));
      const centre = () => { const r = sprite.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
      const s = getComputedStyle(el);
      const lift = parseFloat(s.getPropertyValue('--lift'));
      const dx = parseFloat(s.getPropertyValue('--dx'));
      const dy = parseFloat(s.getPropertyValue('--dy'));
      scrub(0);
      const start = centre();
      scrub(0.46);          // the apex keyframe
      const mid = centre();
      scrub(0.99);          // landed and holding
      const end = centre();
      // Let them run on, or the flight never ends and never clears itself.
      [el, el.querySelector('.dt-star-arc'), sprite]
        .forEach((n) => n.getAnimations().forEach((a) => a.play()));
      return {
        lift, dx, dy, start, mid, end,
        timing: s.animationTimingFunction,
        arcAnim: getComputedStyle(el.querySelector('.dt-star-arc')).animationName,
      };
    });
    check('the flight has a lift', arc.lift > 0, JSON.stringify(arc));
    check('the lift scales with the distance thrown', arc.lift > 36 && arc.lift <= 130, String(arc.lift));
    check('and an arc animation carries it', arc.arcAnim === 'dt-star-arc', arc.arcAnim);
    check('it still arrives at the counter',
      Math.abs(arc.end.x - (arc.start.x + arc.dx)) < 4 && Math.abs(arc.end.y - (arc.start.y + arc.dy)) < 4,
      JSON.stringify(arc));
    // The point of the change: at the halfway mark the star is well above the straight
    // line between the two points. Measured against the chord at the x it has actually
    // reached, so the stepped travel can't skew it.
    const t = (arc.mid.x - arc.start.x) / arc.dx;
    const chordY = arc.start.y + t * arc.dy;
    const above = chordY - arc.mid.y;
    check('mid-flight it is above the straight line, not on it', above > arc.lift * 0.6,
      JSON.stringify({ above, lift: arc.lift, t }));
    check('and by about the lift it was given', Math.abs(above - arc.lift) < 12,
      JSON.stringify({ above, lift: arc.lift }));
    check('it hops in whole steps rather than gliding', /^steps\(\d+/.test(arc.timing), arc.timing);

    await page.waitForTimeout(1600);
    check('the star is cleaned up after it lands', await page.locator('.dt-star-flight').count() === 0);
    check('the counter went up', (await counter(page).innerText()).trim() === '1', await counter(page).innerText());
    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- a reward of two: both in the air at once ----
  {
    // Two ticked already, and the first milestone collected: the third tick reaches the
    // second, which pays two.
    const T = todayStr();
    const days = { [T]: { oneOff: [{ id: 'a', name: 'A', goalId: GID }, { id: 'b', name: 'B', goalId: GID }],
      completed: { a: true, b: true }, tickedOn: { a: T, b: T }, removedRecurring: [] } };
    const { browser, page } = await launch({ rewards: 'manual', seed: seed({ baseline: 0, spent: 1, eggs: [], creatures: [], activeId: null, questFrom: T, claims: { [T]: [1] } }, days) });
    check('one collected and spent: zero', (await counter(page).innerText()).trim() === '0');
    await tickAndCollect(page, 'Water plants');
    check('two stars can be in the air at once', await page.locator('.dt-star-flight').count() === 2,
      String(await page.locator('.dt-star-flight').count()));
    check('and the counter holds back both', (await counter(page).innerText()).trim() === '0', await counter(page).innerText());
    await page.waitForTimeout(1400);
    check('both land and clear', await page.locator('.dt-star-flight').count() === 0);
    check('and both counted', (await counter(page).innerText()).trim() === '2', await counter(page).innerText());
    await browser.close();
  }

  // ---- unticking: quiet, and what was collected stays ----
  {
    const { browser, page } = await launch({ rewards: 'manual', seed: seed() });
    await tickAndCollect(page, 'Water plants');
    await page.waitForTimeout(900);
    check('one star earned', (await counter(page).innerText()).trim() === '1');
    await row(page, 'Water plants').locator('.dt-checkbox').click();
    check('unticking launches nothing', await page.locator('.dt-star-flight').count() === 0);
    await page.waitForTimeout(400);
    check('and the collected star stays', (await counter(page).innerText()).trim() === '1', await counter(page).innerText());
    await row(page, 'Water plants').locator('.dt-checkbox').click();
    await page.waitForTimeout(400);
    check('ticking it again pays nothing twice', await collectBtn(page).count() === 0);
    await browser.close();
  }

  // ---- reduced motion ----
  {
    const { browser: b, page: p } = await launch({ rewards: 'manual', seed: seed(), reducedMotion: true });
    await tickAndCollect(p, 'Water plants');
    check('reduced motion launches no flight', await p.locator('.dt-star-flight').count() === 0);
    await p.waitForTimeout(400);
    check('but the star is still counted', (await p.locator('.dt-star-count').innerText()).trim() === '1',
      await p.locator('.dt-star-count').innerText());
    await b.close();
  }

  // ---- layout and i18n ----
  {
    for (const [lang, theme] of [['en', 'rose-pine-dawn'], ['zh-CN', 'dracula']]) {
      const { browser, page, errors } = await launch({ rewards: 'manual', seed: { ...seed(), theme }, lang });
      check(`${lang}/${theme}: the counter renders`, await counter(page).isVisible());
      for (const w of [402, 440]) {
        await page.setViewportSize({ width: w, height: 874 });
        await page.waitForTimeout(150);
        check(`${lang}/${theme}: no horizontal overflow at ${w}px`,
          !(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)));
      }
      check(`${lang}: no errors`, errors.length === 0, errors.join(' | '));
      await browser.close();
    }
  }

  await report();
}
run().catch(abort);
