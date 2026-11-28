// Runs every suite in a directory, one after another, each in its own process — so one
// suite crashing cannot take the others down with it, and none of them can see state
// another left behind (in the browser suites, that includes a dev server each). Exits
// non-zero if any check failed.
//
//   npm test                        every rules suite in test/
//   npm run test:browser            every browser suite in test/browser/
//   npm run test:browser -- room    just the ones whose name contains "room"
//   npm run test:browser:build      every browser suite, against a production build

import { spawn } from 'child_process';
import { readdirSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const root = dirname(fileURLToPath(import.meta.url));
const here = join(root, process.argv[2] || '.');
const rest = process.argv.slice(3);
// --build runs the browser suites against a production build rather than the dev
// server (see harness.mjs). Passed down as an environment variable, which works the
// same on every shell — `VAR=1 cmd` in a package script does not on Windows.
const againstBuild = rest.includes('--build');
const only = rest.find((a) => a !== '--build');
const suites = readdirSync(here)
  .filter((f) => f.endsWith('.test.mjs'))
  .filter((f) => !only || f.includes(only))
  .sort();

let failed = 0;
const tally = [];
for (const suite of suites) {
  process.stdout.write(`\n── ${suite}\n`);
  const code = await new Promise((done) => {
    const env = againstBuild ? { ...process.env, TEST_BUILD: '1' } : process.env;
    const child = spawn(process.execPath, [join(here, suite)], { stdio: ['ignore', 'pipe', 'inherit'], env });
    let out = '';
    child.stdout.on('data', (chunk) => {
      out += chunk;
      // Failures in full, passes as a count: four suites of a few hundred PASS lines
      // each is a wall nobody reads.
      String(chunk).split('\n').forEach((line) => { if (line.startsWith('FAIL')) console.log(line); });
    });
    child.on('close', (c) => {
      const summary = (out.match(/(\d+)\/(\d+) passed/g) || []).pop() || 'did not finish';
      console.log(`   ${summary}`);
      tally.push([suite, summary]);
      done(c);
    });
  });
  if (code !== 0) failed += 1;
}

console.log('\n' + tally.map(([s, r]) => `${r.padEnd(18)} ${s}`).join('\n'));
if (failed) {
  console.log(`\n${failed} suite${failed === 1 ? '' : 's'} failed`);
  process.exitCode = 1;
}
