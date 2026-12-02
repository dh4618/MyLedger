// Shared by every browser suite: a dev server, a signed-in browser against a mocked
// Supabase, and the pass/fail bookkeeping.
//
// Self-contained on purpose. The suites used to need a Vite server already running on
// a fixed port, a `.env` file created by hand for the run and deleted afterwards, and a
// Chromium at one particular path — three things to set up that had nothing to do with
// what was being tested, and one of them (a stray `.env`) a thing that must never be
// committed. Now the harness starts Vite itself, in this process, and hands it mock
// credentials through the environment.
//
// The environment beats any `.env` on disk — Vite gives VITE_* variables from the
// process priority over its env files — which is the property that matters most here:
// a test run cannot point the app at a real Supabase project, even on a machine that
// has one configured. Every request it makes to the mock host is answered below.
//
// Needs Playwright with a Chromium it can launch. On a fresh machine:
//   npm i -D playwright && npx playwright install chromium

import { chromium } from 'playwright';
import { createServer, build, preview } from 'vite';
import { fileURLToPath } from 'url';
import { dirname, resolve, join } from 'path';
import { tmpdir } from 'os';
import { rmSync } from 'fs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
// The signed-in account. Exported because the write-ahead mirror is keyed to it, and a
// suite that plants an unflushed write has to plant it under the right owner.
export const USER = '00000000-0000-0000-0000-000000000001';

process.env.VITE_SUPABASE_URL = 'https://mock.supabase.co';
process.env.VITE_SUPABASE_ANON_KEY = 'mock-anon-key';
process.env.VITE_SUPABASE_PUBLISHABLE_KEY = 'mock-anon-key';

// supabase-js names its localStorage entry after the first label of the project
// host, so the session is seeded under this key for the mock URL above.
const AUTH_STORAGE_KEY = 'sb-mock-auth-token';

let server = null;
let builtTo = null;
// The app's address, once the server is up. A live binding: suites that import it read
// the current value at the time they use it.
export let BASE = null;

// Which app the suites run against: the dev server, or the production build.
//
// The dev server by default, because it is the quick one. But it neither bundles nor
// minifies, so it says nothing about what is actually shipped — and a change to the
// bundler or the CSS minifier touches *only* what is shipped. TEST_BUILD=1 (which
// `npm run test:browser:build` sets) builds the app with the mock credentials into a
// temporary directory and serves that instead, so the same checks run against the
// artefact a deploy would serve.
const AGAINST_BUILD = !!process.env.TEST_BUILD;
const port = () => 5300 + Math.floor(Math.random() * 600);

// Started on first use and shared by every launch in the run. Idempotent.
export async function serve() {
  if (server) return BASE;
  if (AGAINST_BUILD) {
    builtTo = join(tmpdir(), `ledger-test-build-${process.pid}`);
    await build({ root: ROOT, logLevel: 'error', build: { outDir: builtTo, emptyOutDir: true } });
    server = await preview({
      root: ROOT,
      logLevel: 'error',
      build: { outDir: builtTo },
      preview: { port: port(), strictPort: false, host: '127.0.0.1' },
    });
  } else {
    server = await createServer({
      root: ROOT,
      logLevel: 'error',
      server: { port: port(), strictPort: false, host: '127.0.0.1' },
    });
    await server.listen();
  }
  BASE = `http://127.0.0.1:${server.httpServer.address().port}`;
  return BASE;
}

// Shuts the server down and clears away a build made for the run.
async function stop() {
  if (server) { await server.close().catch(() => {}); server = null; }
  if (builtTo) { try { rmSync(builtTo, { recursive: true, force: true }); } catch (e) { /* tmp is tmp */ } builtTo = null; }
}

// A browser of the run's own. Where Playwright's default Chromium is not the one to
// use, PW_CHROMIUM names another.
export const newBrowser = () =>
  chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});

const pad = (n) => String(n).padStart(2, '0');
export const todayStr = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const daysAgo = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return todayStr(d); };

// Answers the app's Supabase traffic from an in-memory kv table, one per page, so a
// test can seed it and read back what the app wrote — which is how the persistence
// assertions are checked. Exported so a suite that builds its own context (for reduced
// motion, say) gets exactly the same backend.
export async function mockSupabase(ctx, kv, { hold = 0 } = {}) {
  await ctx.route('**/auth/v1/**', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ user: { id: USER } }) }));

  await ctx.route('**/rest/v1/kv**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const json = (b) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) });
    if (req.method() === 'GET') {
      if (hold) await new Promise((r) => setTimeout(r, hold));
      const sel = url.searchParams.get('key') || '';
      if (sel.startsWith('eq.')) { const k = sel.slice(3); return json(k in kv ? [{ key: k, value: kv[k] }] : []); }
      if (sel.startsWith('like.')) {
        const pre = sel.slice(5).replace(/%$/, '');
        return json(Object.keys(kv).filter((k) => k.startsWith(pre)).map((k) => ({ key: k })));
      }
      return json([]);
    }
    if (req.method() === 'POST') {
      const rows = JSON.parse(req.postData() || '[]');
      (Array.isArray(rows) ? rows : [rows]).forEach((r) => { kv[r.key] = r.value; });
      return json(Array.isArray(rows) ? rows : [rows]);
    }
    if (req.method() === 'DELETE') {
      const sel = url.searchParams.get('key') || '';
      if (sel.startsWith('eq.')) delete kv[sel.slice(3)];
      return json([]);
    }
    return json([]);
  });
}

// A signed-in session, before the app's first script runs. Exported for the same
// reason as mockSupabase.
export const signIn = (page, { lang = 'en', local = {} } = {}) => page.addInitScript(([user, key, langId, localEntries]) => {
  const session = {
    access_token: 't', refresh_token: 'r', token_type: 'bearer',
    // A year, not an hour: a suite may open the app later in the day (launch's `time`).
    expires_in: 31536000, expires_at: Math.floor(Date.now() / 1000) + 31536000,
    user: { id: user, email: 'test@example.com', aud: 'authenticated', role: 'authenticated' },
  };
  localStorage.setItem(key, JSON.stringify(session));
  localStorage.setItem('ledger-lang', langId);
  Object.entries(localEntries).forEach(([k, v]) => localStorage.setItem(k, v));
}, [USER, AUTH_STORAGE_KEY, lang, local]);

// `hold` delays every kv read by that many ms, which is the only way to photograph the
// loading screen: against a mock it is otherwise gone in one frame.
//
// `reducedMotion` is the one context option a suite has needed that a page cannot set
// for itself afterwards. Two suites used to build their own browser for it, each with
// a hand-copied mock backend, and one copy drifted and crashed on a single-row upsert.
export async function launch({
  seed = {}, lang = 'en', local = {}, hold = 0, reducedMotion = false, rewards = 'auto',
  viewport = { width: 402, height: 874 }, time = null,
} = {}) {
  await serve();
  const browser = await newBrowser();
  const ctx = await browser.newContext({ viewport, ...(reducedMotion ? { reducedMotion: 'reduce' } : {}) });
  const kv = { lang, ...seed };
  await mockSupabase(ctx, kv, { hold });

  const page = await ctx.newPage();
  // A reached quest milestone covers the app until it is collected. Suites about something
  // else collect it whenever it gets in the way; the quest's own suites pass
  // rewards: 'manual' to see it.
  if (rewards === 'auto') {
    await page.addLocatorHandler(page.locator('.dt-reward-collect'), async (button) => { await button.click(); });
  }
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const noise = /Failed to load resource|ERR_CONNECTION|WebSocket|net::|fonts\.googleapis/i;
  page.on('console', (m) => { if (m.type() === 'error' && !noise.test(m.text())) errors.push(m.text()); });

  await signIn(page, { lang, local });
  // A time of day to open at (`time`, a Date), for what follows the clock: the theme with
  // the time of day, pets asleep. Set before the page loads, and left running.
  if (time) {
    await page.clock.install({ time });
    await page.clock.resume();
  }
  await page.goto(BASE);
  // With `hold` the caller wants the loading screen, so waiting for the app would wait
  // it out. They wait for what they came for themselves.
  if (!hold) await page.waitForSelector('.dt-app', { timeout: 20000 });
  else await page.waitForSelector('.dt-loading', { timeout: 20000 });
  return { browser, ctx, page, kv, errors };
}

// Settings, then its Preferences page, where the themes and the other switches are.
export const openAppearance = async (page) => {
  await page.locator('.dt-settings-btn').first().click();
  await page.locator('.dt-setting-row[data-setting="preferences"]').click();
  await page.waitForSelector('.dt-theme-grid');
};

export const results = [];
export function check(name, cond, detail = '') {
  results.push({ name, ok: !!cond });
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  -- ' + detail}`);
}

// Prints the tally and shuts the server down, which is what lets the process exit: an
// in-process Vite holds the event loop open for as long as it is listening.
export async function report() {
  const bad = results.filter((r) => !r.ok);
  console.log(`\n${results.length - bad.length}/${results.length} passed`);
  if (bad.length) process.exitCode = 1;
  await stop();
}

// For a suite that dies part-way: say what it got through, close the server, and exit.
//
// Exit rather than return. A suite that throws has a browser still open somewhere in
// it, and an open browser holds the process alive indefinitely — so a regression that
// crashed a suite used to look like a hang, which is a worse report than a failure.
export async function abort(e) {
  console.error(e);
  const bad = results.filter((r) => !r.ok);
  console.log(`\n${results.length - bad.length}/${results.length} passed before it stopped`);
  await stop();
  process.exit(1);
}
