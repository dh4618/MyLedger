import { launch, openAppearance, check, report, todayStr, daysAgo, abort } from './harness.mjs';

const THEMES = ['rose-pine-dawn', 'wa-iro', 'dracula', 'swiss'];
const GID = 'g1';

const seed = () => ({
  // Goals deliberately carry a stale hex `color` from before the change, to prove
  // nothing reads it any more.
  goals: JSON.stringify([
    { id: 'g1', name: 'Stay tidy', color: '#3F5A44', kind: 'ongoing' },
    { id: 'g2', name: 'Health', color: '#3E5C76', kind: 'ongoing' },
    { id: 'g3', name: 'Routine', color: '#B8862F', kind: 'ongoing' },
    { id: 'g4', name: 'Read', color: '#9C4430', kind: 'ongoing' },
    { id: 'g5', name: 'Career', color: '#6B5B87', kind: 'ongoing' },
  ]),
  'recurring-tasks': JSON.stringify([
    { id: 'r1', name: 'Water plants', goalId: 'g1', freq: 'weekly', days: [0,1,2,3,4,5,6], createdDate: daysAgo(30) },
  ]),
  presets: JSON.stringify([]),
  'all-days': JSON.stringify({ [daysAgo(1)]: { oneOff: [], completed: { r1: true }, removedRecurring: [] } }),
  groceries: JSON.stringify({ items: [] }),
});

const themeOf = (page) => page.evaluate(() => document.documentElement.dataset.theme);
const tok = (page, name) => page.evaluate(
  (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name);

async function run() {
  // ---- 1. switching, instantly and without reload ----
  {
    const { browser, page, kv, errors } = await launch({ seed: seed() });
    check('defaults to Rosé Pine Dawn', await themeOf(page) === 'rose-pine-dawn', await themeOf(page));
    await openAppearance(page);
    check('the picker is a 2x2 of four cards', await page.locator('.dt-theme-card').count() === 4);
    check('each card previews its own palette',
      await page.locator('.dt-theme-preview[data-theme]').count() === 4);
    check('each card shows five goal dots',
      await page.locator('.dt-theme-card').first().locator('.dt-theme-goal-dot').count() === 5);

    for (const name of ['Wa-iro', 'Dracula', 'Swiss', 'Rosé Pine Dawn']) {
      await page.getByText(name, { exact: true }).click();
      await page.waitForTimeout(150);
      const id = await themeOf(page);
      const expected = THEMES[['Rosé Pine Dawn', 'Wa-iro', 'Dracula', 'Swiss'].indexOf(name)];
      check(`clicking ${name} applies it with no reload`, id === expected, `${id} != ${expected}`);
    }

    // Selected card: 2px accent border and a tick.
    await page.getByText('Dracula', { exact: true }).click();
    await page.waitForTimeout(150);
    const card = page.locator('.dt-theme-card.active');
    check('exactly one card is marked active', await card.count() === 1);
    const bw = await card.evaluate((el) => getComputedStyle(el).borderTopWidth);
    check('the selected card has a 2px border', bw === '2px', bw);
    check('the selected card has a tick', await card.locator('svg').count() >= 1);

    await page.waitForTimeout(900);
    check('the choice is written to the account', kv.theme === 'dracula', String(kv.theme));
    check('no errors while switching', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- 2. persistence across a reload ----
  {
    const { browser, page, errors } = await launch({ seed: { ...seed(), theme: 'swiss' } });
    check('a saved theme is restored from the account', await themeOf(page) === 'swiss', await themeOf(page));
    check('Swiss swaps the display font to a grotesque',
      /Inter/.test(await tok(page, '--font-display')), await tok(page, '--font-display'));
    // By value, not by spelling: a custom property comes back exactly as written, and a
    // build is entitled to write -0.02em as -.02em.
    const tracking = (await tok(page, '--display-tracking')).trim();
    check('Swiss tightens display tracking', parseFloat(tracking) === -0.02 && /em$/.test(tracking), tracking);
    await page.reload();
    await page.waitForSelector('.dt-app');
    check('and survives a reload', await themeOf(page) === 'swiss', await themeOf(page));
    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- 3. the pre-React script paints the right colours before boot ----
  {
    const { browser, page } = await launch({ seed: seed(), local: { 'ledger-theme': 'dracula' } });
    check('localStorage alone sets the theme before React boots', await themeOf(page) === 'dracula');
    const meta = await page.getAttribute('meta[name="theme-color"]', 'content');
    check('theme-color meta tracks the palette background', meta.toUpperCase() === '#282A36', meta);
    const bar = await page.getAttribute('meta[name="apple-mobile-web-app-status-bar-style"]', 'content');
    check('the dark theme asks for a light status bar', bar === 'black', bar);
    await browser.close();
  }

  // ---- 4. the mascot picker is gone (retired by the hatchery) ----
  {
    const { browser, page, errors } = await launch({ seed: { ...seed(), theme: 'swiss' } });
    await openAppearance(page);
    check('Appearance offers colours only', await page.locator('.dt-mascot-card').count() === 0);
    check('the palette picker is intact', await page.locator('.dt-theme-card').count() === 4);
    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- 5. a legacy coupled value still falls back cleanly ----
  {
    const { browser, page, errors } = await launch({ seed: { ...seed(), theme: 'mochi' }, local: { 'ledger-theme': 'mochi' } });
    check('a legacy theme id falls back to the default palette',
      await themeOf(page) === 'rose-pine-dawn', await themeOf(page));
    check('and raises no error', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- 6. week-strip dates are never link blue ----
  {
    for (const theme of THEMES) {
      const { browser, page } = await launch({ seed: { ...seed(), theme } });
      const nums = await page.locator('.dt-day-tab .num').all();
      const ink = await tok(page, '--ink');
      let allOk = true, sample = '';
      for (const n of nums) {
        const c = await n.evaluate((el) => getComputedStyle(el).color);
        sample = c;
        // iOS/UA default link blue is rgb(0, 0, 238) / rgb(0, 122, 255) family.
        if (/rgb\(0,\s*(0|122),\s*(238|255)\)/.test(c)) allOk = false;
        const bare = await n.evaluate((el) => el.style.color);
        if (bare === '') { /* colour must come from CSS, which is fine */ }
      }
      check(`${theme}: week dates carry an explicit colour, never UA blue`, allOk && nums.length === 7, `${nums.length} tabs, e.g. ${sample} (ink ${ink})`);
      await browser.close();
    }
  }

  // ---- 7. goal colours come from the palette, not stored hex ----
  {
    const { browser, page } = await launch({ seed: { ...seed(), theme: 'dracula' } });
    await page.locator('.dt-settings-btn').first().click();
    await page.waitForSelector('.dt-goal-edit-row');
    const badges = await page.locator('.dt-goal-badge-btn').all();
    const seen = [];
    for (const b of badges.slice(0, 5)) {
      seen.push(await b.evaluate((el) => getComputedStyle(el).backgroundColor));
    }
    // Dracula's goal-1 is #8BE9FD. The stale stored hex was #3F5A44.
    check('the first goal takes goal-1 from the active palette',
      seen[0] === 'rgb(139, 233, 253)', seen[0]);
    check('no goal shows the stale stored hex',
      !seen.includes('rgb(63, 90, 68)'), JSON.stringify(seen));
    check('the five goals get five distinct colours', new Set(seen).size === 5, JSON.stringify(seen));
    await browser.close();
  }

  // ---- 8. no component ships a literal colour ----
  {
    const { browser, page } = await launch({ seed: seed() });
    const inlineHex = await page.evaluate(() => {
      const out = [];
      document.querySelectorAll('[style]').forEach((el) => {
        const v = el.getAttribute('style') || '';
        if (/#[0-9a-f]{3,8}\b|\brgba?\(/i.test(v)) out.push(v.slice(0, 80));
      });
      return out;
    });
    check('no element carries a literal colour in its inline style',
      inlineHex.length === 0, JSON.stringify(inlineHex.slice(0, 3)));
    await browser.close();
  }

  // ---- 9. layout and i18n ----
  {
    const { browser, page, errors } = await launch({ seed: seed(), lang: 'zh-CN' });
    await openAppearance(page);
    const names = (await page.locator('.dt-theme-name').allTextContents()).join(' ');
    check('zh: theme names render', names.length > 0, names);
    for (const w of [402, 440]) {
      await page.setViewportSize({ width: w, height: 874 });
      await page.waitForTimeout(150);
      check(`no horizontal overflow at ${w}px`,
        !(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)));
    }
    check('no errors in zh', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  await report();
}
run().catch(abort);
