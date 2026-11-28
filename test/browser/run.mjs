// Runs every browser suite, one after another, each in its own process with its own
// dev server — so one suite crashing cannot take the others down with it, and none of
// them can see state another left behind. Exits non-zero if any check failed.
//
//   npm run test:browser            all of them
//   npm run test:browser -- room    just the ones whose name contains "room"

import { spawn } from 'child_process';
import { readdirSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const here = dirname(fileURLToPath(import.meta.url));
const only = process.argv[2];
const suites = readdirSync(here)
  .filter((f) => f.endsWith('.test.mjs'))
  .filter((f) => !only || f.includes(only))
  .sort();

let failed = 0;
const tally = [];
for (const suite of suites) {
  process.stdout.write(`\n── ${suite}\n`);
  const code = await new Promise((done) => {
    const child = spawn(process.execPath, [join(here, suite)], { stdio: ['ignore', 'pipe', 'inherit'] });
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
