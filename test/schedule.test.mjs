// When a repeating task happens, and the stable random numbers behind a pet's habits.
// Both used to live where nothing could test them: the first inside a React callback in
// Ledger.jsx, the second inside the hatchery's rules.
//
// Expectations about weekdays are worked out from Date here rather than written in, so
// the suite says "a Monday" and means one, whatever the dates below happen to fall on.

import {
  repeatsOn, isMonthly, monthDaysOf, sameTaskName, summarizeDays, summarizeRepeat,
  ordinal, defaultDay, ALL_DAYS, WEEKDAY_ORDER, MONTH_DAYS,
} from '../src/schedule.js';
import { daysInMonth } from '../src/dates.js';
import { seedAt, seedFromId } from '../src/seeds.js';

let pass = 0; let fail = 0;
const check = (n, c, d = '') => { if (c) { pass += 1; console.log('PASS  ' + n); } else { fail += 1; console.log('FAIL  ' + n + '  -- ' + d); } };

const pad = (n) => String(n).padStart(2, '0');
const ds = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
const dow = (s) => new Date(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10))).getDay();
// The first date on or after `from` that falls on weekday `want`.
const nextOn = (from, want) => {
  const d = new Date(Number(from.slice(0, 4)), Number(from.slice(5, 7)) - 1, Number(from.slice(8, 10)));
  while (d.getDay() !== want) d.setDate(d.getDate() + 1);
  return ds(d.getFullYear(), d.getMonth() + 1, d.getDate());
};

// ---- weekly ----
{
  const mwf = { createdDate: '2020-01-01', freq: 'weekly', days: [1, 3, 5] };
  const monday = nextOn('2026-11-01', 1);
  const tuesday = nextOn('2026-11-01', 2);
  check('a weekly task is on one of its days', repeatsOn(mwf, monday), monday);
  check('and not on the others', !repeatsOn(mwf, tuesday), tuesday);
  check('every day of the week it names, and no other',
    [0, 1, 2, 3, 4, 5, 6].every((w) => repeatsOn(mwf, nextOn('2026-11-01', w)) === [1, 3, 5].includes(w)));

  // Stored before `freq` existed, and with no days at all: both mean what they always did.
  const legacy = { createdDate: '2020-01-01', days: [2] };
  check('an absent freq means weekly', repeatsOn(legacy, tuesday) && !repeatsOn(legacy, monday));
  const anyDay = { createdDate: '2020-01-01', freq: 'weekly', days: [] };
  check('no days at all means every day', [0, 1, 2, 3, 4, 5, 6].every((w) => repeatsOn(anyDay, nextOn('2026-11-01', w))));
}

// ---- its dates ----
{
  const daily = { createdDate: '2026-11-10', endDate: '2026-11-20', freq: 'weekly', days: ALL_DAYS };
  check('nothing before it starts', !repeatsOn(daily, '2026-11-09'));
  check('from the day it starts', repeatsOn(daily, '2026-11-10'));
  check('up to and including the day it ends', repeatsOn(daily, '2026-11-20'));
  check('and nothing after', !repeatsOn(daily, '2026-11-21'));
  check('no end date means it keeps going', repeatsOn({ ...daily, endDate: null }, '2031-06-01'));
}

// ---- monthly, and the short months ----
//
// A date the month does not have falls back to its last day. That is the rule with the
// most ways to go quietly wrong, and it had no test anywhere.
{
  const on = (n) => ({ createdDate: '2020-01-01', freq: 'monthly', monthDays: [n] });
  check('the 15th is on the 15th', repeatsOn(on(15), '2026-11-15'));
  check('and not on the 14th', !repeatsOn(on(15), '2026-11-14'));

  check('the 31st happens on the 30th of a thirty-day month', repeatsOn(on(31), '2026-11-30'));
  check('and only then', !repeatsOn(on(31), '2026-11-29'));
  check('the 31st happens on the 28th of a short February', repeatsOn(on(31), '2026-02-28'));
  check('the 30th does too', repeatsOn(on(30), '2026-02-28'));
  check('and the 29th', repeatsOn(on(29), '2026-02-28'));
  check('but in a leap year the 29th is itself', repeatsOn(on(29), '2028-02-29') && !repeatsOn(on(29), '2028-02-28'));
  check('and the 31st lands on the 29th', repeatsOn(on(31), '2028-02-29'));
  check('a month that has the date does not clamp', !repeatsOn(on(31), '2026-12-30') && repeatsOn(on(31), '2026-12-31'));

  // Every date of every month of a year: each month-day template happens exactly once a
  // month, never twice and never not at all.
  const y = 2026;
  const misses = [];
  for (const n of MONTH_DAYS) {
    for (let m = 1; m <= 12; m += 1) {
      const last = daysInMonth(ds(y, m, 1));
      let hits = 0;
      for (let d = 1; d <= last; d += 1) if (repeatsOn(on(n), ds(y, m, d))) hits += 1;
      if (hits !== 1) misses.push(`${n} in ${m}: ${hits}`);
    }
  }
  check('every date of the month happens exactly once in every month of a year', misses.length === 0,
    misses.slice(0, 5).join('; '));

  const several = { createdDate: '2020-01-01', freq: 'monthly', monthDays: [1, 15, 31] };
  check('several dates in one month each happen', ['2026-11-01', '2026-11-15', '2026-11-30'].every((d) => repeatsOn(several, d)));
  check('an empty date list means the 1st', repeatsOn({ createdDate: '2020-01-01', freq: 'monthly', monthDays: [] }, '2026-11-01'));
  check('monthDaysOf says the same', JSON.stringify(monthDaysOf({ freq: 'monthly' })) === '[1]');
  check('isMonthly reads only freq', isMonthly({ freq: 'monthly' }) && !isMonthly({ freq: 'weekly' }) && !isMonthly({}) && !isMonthly(null));
}

// ---- the small things ----
{
  check('the same activity, whatever the case and the spacing', sameTaskName('  Laundry ', 'laundry'));
  check('but not a different one', !sameTaskName('Laundry', 'Laundry day'));
  check('and missing names do not throw', sameTaskName(null, undefined) && sameTaskName('', null));
  const day = defaultDay();
  check('an untouched day is empty', day.oneOff.length === 0 && Object.keys(day.completed).length === 0 && day.removedRecurring.length === 0);
  check('and a fresh one every time', defaultDay() !== defaultDay());
  check('the week starts on Monday', WEEKDAY_ORDER[0] === 1 && WEEKDAY_ORDER[6] === 0);
  check('ordinals in English', ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '23rd', '31st']
    .join() === [1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 31].map((n) => ordinal(n, 'en')).join());
  check('and bare numbers in Chinese, whose pattern adds its own marker', ordinal(3, 'zh-CN') === '3');
}

// ---- saying it ----
{
  // A stand-in for the translate function: the key, and whatever it was given.
  const t = (k, v) => (v ? `${k}${JSON.stringify(v)}` : k === 'common.listSep' ? ', ' : k);
  const abbr = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  check('every day reads as every day', summarizeDays(ALL_DAYS, t, abbr) === 'days.everyDay');
  check('Monday to Friday reads as weekdays', summarizeDays([1, 2, 3, 4, 5], t, abbr) === 'days.weekdays');
  check('Saturday and Sunday read as weekends', summarizeDays([6, 0], t, abbr) === 'days.weekends');
  check('anything else is listed Monday-first', summarizeDays([5, 1, 3], t, abbr) === 'Mon, Wed, Fri',
    summarizeDays([5, 1, 3], t, abbr));
  const monthly = summarizeRepeat({ freq: 'monthly', monthDays: [31, 1] }, t, abbr, 'en');
  check('monthly dates are listed in order, and the 31st is the end of the month',
    /days\.dayOfMonth.*1st.*days\.monthEnd/.test(monthly), monthly);
}

// ---- seeds ----
//
// A pet's spot, gait and blink all come from its id. Same id, same numbers, always —
// and ids that differ by one character, as two bought in the same minute do, must not
// give numbers that differ by one either, or a room's worth of pets stands in a pile.
{
  check('the same id gives the same seed', seedFromId('m3k9x2abc') === seedFromId('m3k9x2abc'));
  check('a seed is an unsigned 32-bit number', [seedFromId(''), seedFromId('a'), seedFromId('zzzzzzzzzz')]
    .every((n) => Number.isInteger(n) && n >= 0 && n < 2 ** 32));
  const bits = (n) => { let c = 0; while (n) { c += n & 1; n >>>= 1; } return c; };
  const base = 'mi4k2x1';
  const neighbours = 'abcdefghij'.split('').map((ch) => seedFromId(base + ch));
  const closest = Math.min(...neighbours.flatMap((a, i) => neighbours.slice(i + 1).map((b) => bits(a ^ b))));
  check('ids a character apart give seeds far apart', closest >= 6, `closest pair differs in ${closest} bits`);
  const s = seedFromId('pet');
  check('each quantity re-mixes on its own', new Set([0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => seedAt(s, i))).size === 9);
  check('and is stable too', seedAt(s, 3) === seedAt(seedFromId('pet'), 3));
}

console.log(`\n${pass}/${pass + fail} passed`);
if (fail) process.exitCode = 1;
