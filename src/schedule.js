// When a repeating task happens, and how to say so. Pure: no React, no storage — which
// is the point of it being here. These lived at the top of Ledger.jsx and the one rule
// that matters most, whether a repeating task falls on a given date, lived inside a React
// callback there, where nothing could test it. Its trickiest part — "the 31st" in a
// thirty-day month — had no test at all.

import { fromDateStr, daysInMonth } from './dates.js';

export const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
export const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0]; // Monday-first, values match JS Date.getDay()
export const MONTH_DAYS = Array.from({ length: 31 }, (unused, i) => i + 1);

// A day nobody has touched yet. Days are stored only once something happens on them.
export const defaultDay = () => ({ oneOff: [], completed: {}, removedRecurring: [] });

// Two tasks are "the same activity" if their names match once trimmed and case-folded.
// Deliberately not comparing time: laundry at 09:00 and laundry with no time are the
// same thing done at different hours, and the hour still shows on each instance.
export const sameTaskName = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

// An absent `freq` means weekly, so templates stored before monthly existed need no
// migration — they keep matching on `days` exactly as they did.
export const isMonthly = (r) => !!r && r.freq === 'monthly';
export const monthDaysOf = (r) => (r && r.monthDays && r.monthDays.length ? r.monthDays : [1]);

// Whether a repeating task falls on a date, by its own schedule alone: inside its
// start and end dates, and on one of its weekdays or dates of the month. Whether it was
// skipped that one day is not this function's business — that is recorded on the day,
// and the caller checks it.
//
// A monthly date the month does not have falls back to the month's last day, so "the
// 31st" still happens in February instead of being silently skipped that month.
export function repeatsOn(r, dateStr) {
  if (r.createdDate > dateStr) return false;
  if (r.endDate && dateStr > r.endDate) return false;
  const date = fromDateStr(dateStr);
  if (isMonthly(r)) {
    const dom = date.getDate();
    const lastDom = daysInMonth(dateStr);
    return monthDaysOf(r).some((n) => n === dom || (n > lastDom && dom === lastDom));
  }
  const activeDays = r.days && r.days.length ? r.days : ALL_DAYS;
  return activeDays.includes(date.getDay());
}

// ---- saying it ----

// Takes t and the localised abbreviations so the summary reads naturally in both
// languages — including the separator, which is 、rather than a comma in Chinese.
export const summarizeDays = (days, t, weekdayAbbr) => {
  const d = days && days.length ? days : ALL_DAYS;
  const set = new Set(d);
  if (set.size === 7) return t('days.everyDay');
  if (set.size === 5 && [1, 2, 3, 4, 5].every((x) => set.has(x))) return t('days.weekdays');
  if (set.size === 2 && set.has(0) && set.has(6)) return t('days.weekends');
  return WEEKDAY_ORDER
    .filter((x) => set.has(x))
    .map((x) => weekdayAbbr[WEEKDAY_ORDER.indexOf(x)])
    .join(t('common.listSep'));
};

// "1st" reads better than "1" in English and needs the plural rules to get right;
// languages that don't inflect ordinals get the bare number, and their `days.monthlyOn`
// pattern supplies whatever marker they need (Chinese puts 日 after the list).
const ordinalCache = new Map();
export const ordinal = (n, locale) => {
  if (!String(locale).startsWith('en')) return String(n);
  let pr = ordinalCache.get(locale);
  if (!pr) { pr = new Intl.PluralRules(locale, { type: 'ordinal' }); ordinalCache.set(locale, pr); }
  return `${n}${{ one: 'st', two: 'nd', few: 'rd' }[pr.select(n)] || 'th'}`;
};

// 31 is always the last day of the month, since shorter months clamp onto it, so it
// reads better named than as a date most months don't have.
const monthDayLabel = (n, t, locale) => (
  n === 31 ? t('days.monthEnd') : t('days.dayOfMonth', { day: ordinal(n, locale) })
);

export const summarizeRepeat = (r, t, weekdayAbbr, locale) => {
  if (!isMonthly(r)) return summarizeDays(r.days, t, weekdayAbbr);
  const list = [...monthDaysOf(r)].sort((a, b) => a - b)
    .map((n) => monthDayLabel(n, t, locale))
    .join(t('common.listSep'));
  return t('days.monthlyOn', { days: list });
};
