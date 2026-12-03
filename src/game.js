// The hatchery's rules. Pure: no React, no storage, no randomness it doesn't own.
//
// The game reads the task log and never writes to it. Completing a task is the only
// thing that earns anything, and nothing here can tick a task on your behalf — the
// report and the streak stay true whatever happens in here.

import { SPECIES_IDS, SPECIES_TIERS, SPECIES_FROM, SPECIES_ARCHIVED, SPECIES_NOCTURNAL } from './pixels.js';
import { computeStreak } from './streak.js';
import { SLOTS, ACCESSORIES, itemById, defaultIn } from './items.js';
import { seedFromId } from './seeds.js';

// TESTING VALUE. The real price is 10 stars — enough that the first egg is something
// you work towards, which is what makes buying one worth anything. Turned down to 1 so
// the loop can be walked end to end in a handful of taps. Put it back, along with
// STAGE_STEPS below, before this is used for real.
export const EGG_PRICE = 1;

// How many eggs you can hold at once.
//
// Opened and unopened both count: it is three spaces on a shelf, not a rule about
// what you have looked at. Hatching frees one — an egg that grows into a creature
// leaves the eggs and joins the creatures, which is what settle() does — so the cap
// paces how many you have on the go rather than how many you may ever buy.
export const MAX_EGGS = 3;

// What each stage costs: to hatch, then to young adult, then to adult.
//
// TESTING VALUE. The real pacing is [5, 10, 15] — 30 tasks for a full creature, each
// stage asking more than the last so later growth is actually earned. This is turned
// down to walk the whole loop in a few taps; put it back before shipping for real.
export const STAGE_STEPS = [1, 1, 1];

// Cumulative, derived rather than written out a second time: these two used to be
// separate hand-written lists, so changing the pacing in one left the other quietly
// disagreeing about where a stage begins.
const cumulative = (steps) => steps.reduce((acc, step) => [...acc, acc[acc.length - 1] + step], [0]);
export const STAGE_AT = cumulative(STAGE_STEPS);
const STAGE_NAMES = ['egg', 'kid', 'young', 'adult'];

// ---- rarity ----
//
// Every pet is Common, Rare or Legendary — set beside its drawings, in the Hatchery-iOS
// repository's art/creatures/animations.json, and a pet with none is Common. Rarer pets
// are earned rather than lucky:
//
//   - an egg only ever holds a pet you don't have yet, so there are no repeats;
//   - Rare pets can only come out of an egg once you have raised RARE_AFTER_ADULTS pets
//     to adult, and Legendary ones once you have raised a Rare (or rarer) one;
//   - within what is unlocked, each pet is weighted on its own — TIER_WEIGHT — so commons
//     usually come first, and adding pets to a tier never makes each one more likely;
//   - rarer pets take more meals to grow (TIER_STEPS).
//
// `tiers` is { species: tier }, the art's, unless a test says otherwise.
export const TIERS = ['common', 'rare', 'legendary'];
export const TIER_WEIGHT = { common: 6, rare: 3, legendary: 1 };
export const RARE_AFTER_ADULTS = 2;

// Meals per stage, by tier. TESTING VALUES, like STAGE_STEPS: one meal a stage for every
// tier, so the whole loop can be walked in a few taps. The real pacing, to put back with
// the egg price: common [5, 10, 15], rare [8, 15, 22], legendary [10, 20, 30].
export const TIER_STEPS = { common: STAGE_STEPS, rare: [1, 1, 1], legendary: [1, 1, 1] };

export const tierOf = (species, tiers = SPECIES_TIERS) => {
  const t = tiers && species ? tiers[species] : null;
  return TIERS.includes(t) ? t : 'common';
};
const stageAtOf = (tier) => cumulative(TIER_STEPS[tier] || STAGE_STEPS);

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

export const emptyGame = () => ({
  // The completed-task count when the hatchery first ran. Stars are earned above this
  // line, which is how "start from zero now" works with no migration and no backfill.
  baseline: null,
  spent: 0,
  eggs: [],       // { id, species: null until opened, progress }
  creatures: [],  // { id, species, progress }
  activeId: null, // the one egg or creature on show, and the one food goes to
  // The picture pinned as the app's icon: { species, stage }, or null for the generic
  // egg. The only genuinely new state the album needs — which pictures you own is
  // implied by how far your creatures have got.
  icon: null,
  // ---- the room ----
  // What you have bought, by item id. Free items — the default wall, nest and
  // carpet — are owned by everyone and never listed, so an untouched save
  // furnishes a whole room and nothing has to be backfilled.
  owned: [],
  // Which item fills each slot, when it is not the default: { wallpaper: id, ... }.
  // Empty means "the room as it comes", which is what every save written before
  // any of this existed says.
  room: {},
});

export function normalizeGame(raw) {
  const g = { ...emptyGame(), ...(raw && typeof raw === 'object' ? raw : {}) };
  const withProgress = (x) => ({ ...x, progress: Number.isFinite(x.progress) ? x.progress : 0 });
  g.eggs = (Array.isArray(g.eggs) ? g.eggs : []).map(withProgress);
  g.creatures = (Array.isArray(g.creatures) ? g.creatures : []).map(withProgress);
  g.spent = Number.isFinite(g.spent) ? g.spent : 0;
  // Shapes, not contents: an id naming an item that is not in the catalogue is
  // left in `owned` rather than dropped, because art can leave the app and come
  // back and losing a purchase to a release is worse than carrying a dead id.
  // roomOf() below is where an unknown id stops mattering.
  g.owned = (Array.isArray(g.owned) ? g.owned : []).filter((id) => typeof id === 'string');
  g.room = g.room && typeof g.room === 'object' && !Array.isArray(g.room) ? g.room : {};
  // The daily limit's ledger, kept only once there is something in it, so a save that has
  // never owed a star reads and writes exactly as before. `debts` is { date: stars owed
  // from that day on }; `forgiven` is how many stars those debts stood in for.
  if (g.debts !== undefined) {
    const debts = {};
    if (g.debts && typeof g.debts === 'object' && !Array.isArray(g.debts)) {
      Object.keys(g.debts).forEach((d) => {
        const n = g.debts[d];
        if (DATE_KEY.test(d) && Number.isInteger(n) && n > 0) debts[d] = n;
      });
    }
    if (Object.keys(debts).length) g.debts = debts; else delete g.debts;
  }
  if (g.forgiven !== undefined) {
    if (Number.isInteger(g.forgiven) && g.forgiven > 0) g.forgiven = Math.floor(g.forgiven);
    else delete g.forgiven;
  }
  // The daily quest: the day it began, and the rewards collected, by day. Both kept only
  // once there is something in them, like the debts above.
  if (g.questFrom !== undefined) {
    if (!(typeof g.questFrom === 'string' && DATE_KEY.test(g.questFrom))) delete g.questFrom;
  }
  if (g.claims !== undefined) {
    const claims = {};
    if (g.claims && typeof g.claims === 'object' && !Array.isArray(g.claims)) {
      Object.keys(g.claims).forEach((d) => {
        const list = Array.isArray(g.claims[d]) ? g.claims[d] : [];
        const ats = QUEST.map((m) => m.at).filter((at) => list.includes(at));
        if (DATE_KEY.test(d) && ats.length) claims[d] = ats;
      });
    }
    if (Object.keys(claims).length) g.claims = claims; else delete g.claims;
  }
  // The hidden achievements whose egg has arrived. Any string is kept, as `owned` keeps an
  // item it doesn't know: an achievement from a later version is still one already paid.
  if (g.gifts !== undefined) {
    const gifts = Array.isArray(g.gifts) ? [...new Set(g.gifts.filter((x) => typeof x === 'string' && x))] : [];
    if (gifts.length) g.gifts = gifts; else delete g.gifts;
  }
  // The days whose all-done bonus was collected, in order.
  if (g.bonus !== undefined) {
    const bonus = Array.isArray(g.bonus) ? [...new Set(g.bonus.filter((d) => typeof d === 'string' && DATE_KEY.test(d)))].sort() : [];
    if (bonus.length) g.bonus = bonus; else delete g.bonus;
  }
  // `activeFrom` is deliberately not defaulted here. Growth used to accrue from the
  // task count while something sat in the slot, and that field was where the count
  // stood when it entered. Feeding replaced it, and its absence from emptyGame is what
  // lets migrate() below tell an old save from a new one — see there.
  return g;
}

// Values, not keys. Unticking writes completed[id] = false rather than deleting the
// entry, so counting keys would pay you for work you undid — the trap the streak hit.
export function totalCompleted(days) {
  let n = 0;
  Object.keys(days || {}).forEach((ds) => {
    const c = (days[ds] || {}).completed || {};
    Object.keys(c).forEach((id) => { if (c[id]) n += 1; });
  });
  return n;
}

// ---- the daily limit ----
//
// ---- stars: the daily quest ----
//
// Stars come from the daily quest. Ticking tasks reaches its milestones — QUEST: one task,
// three, five — and each pays its stars once a day, when you collect it. A tick counts on
// the day it was ticked, not the day its task is on, so catching up on last week, or ticking
// tomorrow's tasks today, still counts toward today's quest and no more: a day pays at most
// QUEST_MAX, however many tasks are ticked. `days[date].tickedOn[taskId]` says which day.
//
// A collected reward is kept. Unticking afterwards doesn't take it back, and ticking again
// doesn't pay it twice: what was collected is written down per day (`claims`), and the stars
// are worked out from that list, so two devices collecting the same reward still pay once.
export const QUEST = [{ at: 1, stars: 1 }, { at: 3, stars: 2 }, { at: 5, stars: 2 }];
export const QUEST_MAX = QUEST.reduce((n, m) => n + m.stars, 0);

// Before the quest, every tick earned a star of its own, at most DAILY_STARS a day, with
// unticks after spending owed back from coming days' limits (debts). Those stars are kept:
// ticks from before `questFrom` — the day the quest began for this save — still count under
// those rules, and nothing from that day on does, because the quest pays for those.
export const DAILY_STARS = 5;

// How many completed ticks were ticked on each day, and how many have no day.
export function tickCounts(days) {
  const byDay = {};
  let untimed = 0;
  Object.keys(days || {}).forEach((ds) => {
    const day = days[ds] || {};
    const c = day.completed || {};
    const on = day.tickedOn && typeof day.tickedOn === 'object' ? day.tickedOn : {};
    Object.keys(c).forEach((id) => {
      if (!c[id]) return;
      const d = typeof on[id] === 'string' && on[id] ? on[id] : null;
      if (d) byDay[d] = (byDay[d] || 0) + 1;
      else untimed += 1;
    });
  });
  return { untimed, byDay };
}

const daysBetween = (from, to) => Math.round(
  (Date.UTC(+to.slice(0, 4), +to.slice(5, 7) - 1, +to.slice(8, 10))
    - Date.UTC(+from.slice(0, 4), +from.slice(5, 7) - 1, +from.slice(8, 10))) / 86400000,
);

// How many of `date`'s stars are taken back to pay a debt. A debt is dated the day it
// starts being paid; whatever one day can't take — more than DAILY_STARS owed — carries
// on to the days after, one limit at a time.
export function takenBack(game, date) {
  const debts = normalizeGame(game).debts || {};
  let pending = 0;
  let at = null;
  Object.keys(debts).sort().forEach((d) => {
    if (d > date) return;
    if (at) pending = Math.max(0, pending - DAILY_STARS * daysBetween(at, d));
    pending += debts[d];
    at = d;
  });
  if (at === null) return 0;
  pending = Math.max(0, pending - DAILY_STARS * daysBetween(at, date));
  return Math.min(DAILY_STARS, pending);
}

export const dailyLimit = (game, date) => DAILY_STARS - takenBack(game, date);

// What the ticks earned under the old rules, before the baseline: the ticks with no day, all
// of them, and each day's up to its limit, for days before the quest began. A day still to
// come earns nothing yet — a clock that is ahead on another device can't spend tomorrow's
// stars today.
export function countedTicks(days, game, today) {
  const { untimed, byDay } = tickCounts(days);
  const from = normalizeGame(game).questFrom;
  let n = untimed;
  Object.keys(byDay).forEach((d) => {
    if (d <= today && !(from && d >= from)) n += Math.min(byDay[d], dailyLimit(game, d));
  });
  return n;
}

// One day's quest: how many tasks were ticked that day, and each milestone — reached, and
// collected. `collected` is the stars that day has paid.
export function questDay(days, game, date) {
  const g = normalizeGame(game);
  const ticked = tickCounts(days).byDay[date] || 0;
  const claimed = (g.claims && g.claims[date]) || [];
  const milestones = QUEST.map((m) => ({ ...m, reached: ticked >= m.at, claimed: claimed.includes(m.at) }));
  const collected = milestones.filter((m) => m.claimed).reduce((n, m) => n + m.stars, 0);
  return { date, ticked, milestones, collected, max: QUEST_MAX };
}

// Rewards reached and not yet collected, oldest first: today's, and any left on an earlier
// day since the quest began — ticked on another device, or the app closed before Collect.
// None before the quest has begun, and none for a day still to come.
export function pendingRewards(days, game, today) {
  const g = normalizeGame(game);
  if (!g.questFrom) return [];
  const { byDay } = tickCounts(days);
  const out = [];
  Object.keys(byDay).sort().forEach((d) => {
    if (d < g.questFrom || d > today) return;
    questDay(days, g, d).milestones.forEach((m) => {
      if (m.reached && !m.claimed) out.push({ date: d, at: m.at, stars: m.stars });
    });
  });
  return out;
}

// Collect one reward: null unless it is waiting (pendingRewards).
export function claimReward(game, days, today, date, at) {
  const g = normalizeGame(game);
  if (!pendingRewards(days, g, today).some((r) => r.date === date && r.at === at)) return null;
  const had = (g.claims && g.claims[date]) || [];
  const claims = { ...(g.claims || {}), [date]: QUEST.map((m) => m.at).filter((x) => x === at || had.includes(x)) };
  const sorted = {};
  Object.keys(claims).sort().forEach((d) => { sorted[d] = claims[d]; });
  return { ...g, claims: sorted };
}

// The all-done bonus: finish every task on today's page and a chest pays BONUS_STARS more.
// `allDone` is the caller's — whether today has tasks and every one is ticked — since which
// tasks a day has is the schedule's business, not the game's. It is today's or nothing: a
// bonus not collected by midnight is gone. Like the quest's rewards, once collected it stays.
export const BONUS_STARS = 1;

// 'locked' until every task today is done, then 'ready', then 'claimed'.
export function bonusState(game, today, allDone) {
  const g = normalizeGame(game);
  if ((g.bonus || []).includes(today)) return 'claimed';
  return allDone && g.questFrom ? 'ready' : 'locked';
}

export function claimBonus(game, today, allDone) {
  const g = normalizeGame(game);
  if (bonusState(g, today, allDone) !== 'ready') return null;
  return { ...g, bonus: [...(g.bonus || []), today].sort() };
}

// Every star the quest has paid: its milestones, and the bonuses.
export function questStars(game) {
  const g = normalizeGame(game);
  const claims = g.claims || {};
  const milestones = Object.keys(claims).reduce((n, d) => n + QUEST.filter((m) => claims[d].includes(m.at)).reduce((a, m) => a + m.stars, 0), 0);
  return milestones + (g.bonus || []).length * BONUS_STARS;
}

// Derived, never banked: anything recomputable from `days` is not state. `total` is what
// the ticks earned under the old rules (countedTicks), above the baseline; the quest's
// collected rewards are added to it. `forgiven` is what was let off when an untick had no
// star to take back (settleDebt).
export function stars(game, total) {
  const g = normalizeGame(game);
  const baseline = Number.isFinite(g.baseline) ? g.baseline : total;
  const earned = Math.max(0, total - baseline) + questStars(g);
  const forgiven = g.forgiven || 0;
  return { earned, spent: g.spent, balance: Math.max(0, earned - g.spent + forgiven) };
}

// Unticking a task from before the quest, after its star was spent, leaves the ticks having
// earned less than was spent. The balance stays at zero and the shortfall is let off. (It
// used to come off coming days' limits as a debt; the quest has no limit to take it from,
// and its own rewards are never taken back, so this is the only shortfall there can be.)
// Null when nothing is owed, and before the hatchery has started.
export function settleDebt(game, total) {
  const g = normalizeGame(game);
  if (!Number.isFinite(g.baseline)) return null;
  const owed = g.spent - (g.forgiven || 0) - stars(g, total).earned;
  if (owed <= 0) return null;
  return { ...g, forgiven: (g.forgiven || 0) + owed };
}

// Starting the hatchery and the quest. A new save gets both at once: the quest from today,
// and the baseline at what the old rules count with it, so stars start at zero. A save from
// before the quest gets `questFrom` alone — today's ticks then count toward today's quest
// rather than as stars of their own, and are paid again by collecting it. Null when there
// is nothing to start.
export function startQuest(game, days, today) {
  const g = normalizeGame(game);
  if (g.questFrom && Number.isFinite(g.baseline)) return null;
  const next = { ...g, questFrom: g.questFrom || today };
  if (!Number.isFinite(next.baseline)) next.baseline = countedTicks(days, next, today);
  return next;
}

// ---- hidden achievements ----
//
// Some pets never come out of a store egg: each comes from a hidden achievement instead —
// the art names which (`from`, SPECIES_FROM) — and arrives as an egg of its own the first
// time that achievement is met. Nothing lists them; the collection shows such a pet greyed
// out, with a hint. History counts: a best streak, a project and a long run of an every-day
// task from before any of this still earn their egg.
//
// The numbers are tuning, like the egg price, and expected to change. The ids are names, and
// do not: the art's `from` and every save's `gifts` refer to them, so `streak-5` keeps its id
// if its streak becomes seven days.
export const STREAK_EGGS = [5, 10];
// A project goal with more than this many of its tasks ticked.
export const PROJECT_TASKS = 5;
// Days running that an every-day repeating task is done.
export const DAILY_RUN = 30;
export const ACHIEVEMENTS = [
  { id: 'streak-5', kind: 'streak', at: STREAK_EGGS[0] },
  { id: 'streak-10', kind: 'streak', at: STREAK_EGGS[1] },
  { id: 'project', kind: 'project', at: PROJECT_TASKS },
  { id: 'daily-30', kind: 'daily', at: DAILY_RUN },
];

const dayAfter = (ds) => {
  const t = new Date(Date.UTC(+ds.slice(0, 4), +ds.slice(5, 7) - 1, +ds.slice(8, 10) + 1));
  return t.toISOString().slice(0, 10);
};
const ticked = (days, ds, id) => !!(days[ds] && days[ds].completed && days[ds].completed[id] === true);

// What the achievements are judged on, all of it read from what is already saved:
//   streak    the best run of days with something ticked, ever
//   project   the most ticked tasks under one project goal that has been achieved
//   daily     the longest run of days an every-day repeating task was done, ever — a day it
//             was skipped, or not done, ends the run
export function achievementFacts({ days = {}, recurring = [], goals = [], today }) {
  const streak = computeStreak(days, today).longest;

  // Which goal each task belongs to: one-off tasks by their own goalId, repeating tasks by
  // theirs. A project counts every tick of its tasks.
  const goalOf = {};
  recurring.forEach((r) => { if (r && r.id) goalOf[r.id] = r.goalId || null; });
  Object.values(days).forEach((day) => (day && Array.isArray(day.oneOff) ? day.oneOff : [])
    .forEach((t) => { if (t && t.id) goalOf[t.id] = t.goalId || null; }));
  const projects = new Set(goals.filter((g) => g && g.kind === 'project' && g.achievedDate).map((g) => g.id));
  const perGoal = {};
  Object.values(days).forEach((day) => Object.keys((day && day.completed) || {}).forEach((id) => {
    const goal = goalOf[id];
    if (day.completed[id] === true && goal && projects.has(goal)) perGoal[goal] = (perGoal[goal] || 0) + 1;
  }));
  const project = Math.max(0, ...Object.values(perGoal));

  // Every-day repeats: weekly on all seven days. Walked day by day from when it began to when
  // it ended, or today.
  let daily = 0;
  recurring.forEach((r) => {
    if (!r || r.freq === 'monthly' || typeof r.createdDate !== 'string') return;
    const weekdays = Array.isArray(r.days) && r.days.length ? r.days : [0, 1, 2, 3, 4, 5, 6];
    if (![0, 1, 2, 3, 4, 5, 6].every((d) => weekdays.includes(d))) return;
    const last = r.endDate && r.endDate < today ? r.endDate : today;
    let run = 0;
    for (let ds = r.createdDate; ds <= last; ds = dayAfter(ds)) {
      run = ticked(days, ds, r.id) ? run + 1 : 0;
      if (run > daily) daily = run;
    }
  });
  return { streak, project, daily };
}

// The achievements met, in ACHIEVEMENTS order.
export function earnedAchievements(facts) {
  return ACHIEVEMENTS.filter((a) => (a.kind === 'streak' ? facts.streak >= a.at
    : a.kind === 'project' ? facts.project > a.at
      : facts.daily >= a.at)).map((a) => a.id);
}

// The eggs earned and not yet arrived: an achievement met, a pet drawn that comes from it,
// and its egg not yet given. { id, species }, in ACHIEVEMENTS order.
export function giftsWaiting(game, facts, from = SPECIES_FROM) {
  const g = normalizeGame(game);
  const given = new Set(g.gifts || []);
  return earnedAchievements(facts).filter((id) => !given.has(id)).flatMap((id) => {
    const species = SPECIES_IDS.find((s) => from && from[s] === id);
    return species ? [{ id, species }] : [];
  });
}

// Taking an earned egg in: an opened egg of its pet, from scratch, and the achievement written
// down so it never pays again. Null when it isn't waiting — and when the shelf is full, which
// is how it waits on the doorstep until a hatch makes room.
export function acceptGift(game, id, eggId, facts, from = SPECIES_FROM) {
  const g = normalizeGame(game);
  const gift = giftsWaiting(g, facts, from).find((x) => x.id === id);
  if (!gift || g.eggs.length >= MAX_EGGS) return null;
  return {
    ...g,
    eggs: [...g.eggs, { id: eggId, species: gift.species, progress: 0 }],
    gifts: [...(g.gifts || []), id],
  };
}

// The pets not yet had — no egg of one, no creature — for the collection to show greyed out.
// Each with the hint it shows: its achievement's, or none for a pet from the store's eggs. An
// archived pet is not among them: there is no meeting one any more.
export function undiscovered(game, from = SPECIES_FROM, archived = SPECIES_ARCHIVED) {
  const g = normalizeGame(game);
  const had = new Set([...g.eggs, ...g.creatures].map((x) => x.species).filter(Boolean));
  return SPECIES_IDS.filter((s) => !had.has(s) && !(archived || []).includes(s))
    .map((s) => ({ species: s, from: (from && from[s]) || null }));
}

// Stages are by tier: a Rare pet takes more meals to reach each one.
export const stageOf = (progress, tier = 'common') => {
  const at = stageAtOf(tier);
  let i = 0;
  while (i + 1 < at.length && progress >= at[i + 1]) i += 1;
  return STAGE_NAMES[i];
};

export const isFullyGrown = (progress, tier = 'common') => {
  const at = stageAtOf(tier);
  return progress >= at[at.length - 1];
};

// What the next stage costs and how far along this one is. Returns null once grown,
// which is how the feeding card knows there is nothing left to feed.
export function nextStage(progress, tier = 'common') {
  const at = stageAtOf(tier);
  for (let i = 0; i + 1 < at.length; i += 1) {
    if (progress < at[i + 1]) {
      return { into: STAGE_NAMES[i + 1], from: at[i], to: at[i + 1], done: progress - at[i], need: at[i + 1] - at[i] };
    }
  }
  return null;
}

// How far along something is. Nothing live about it any more: growth is fed, so what
// an entry has eaten is all there is. This used to add everything completed since the
// entry took the slot, which meant progress arrived by itself and the slot was the
// only thing you ever chose.
export const progressOf = (entry) => (entry ? entry.progress || 0 : 0);

export function activeEntry(game) {
  const g = normalizeGame(game);
  if (!g.activeId) return null;
  return g.creatures.find((c) => c.id === g.activeId) || g.eggs.find((e) => e.id === g.activeId) || null;
}

// ---- reducers: each returns a new game, or null when the action isn't allowed ----

export function buyEgg(game, total, newId, tiers = SPECIES_TIERS, from = SPECIES_FROM) {
  const g = normalizeGame(game);
  if (g.eggs.length >= MAX_EGGS) return null;
  if (eggsWaiting(g, tiers, from) <= 0) return null;
  const { balance } = stars(g, total);
  if (balance < EGG_PRICE) return null;
  return { ...g, spent: g.spent + EGG_PRICE, eggs: [...g.eggs, { id: newId, species: null, progress: 0 }] };
}

// How many spaces are left on the egg shelf. The store needs the number rather
// than the yes-or-no so it can say which of the two reasons the button is off.
export const eggsLeft = (game) => Math.max(0, MAX_EGGS - normalizeGame(game).eggs.length);

// What is unlocked: Common always; Rare once RARE_AFTER_ADULTS pets are adults; Legendary
// once a Rare or rarer one is. Adults only ever stay adults, so nothing locks again.
export function unlocks(game, tiers = SPECIES_TIERS) {
  const adults = collection(game, tiers).filter((r) => r.species && r.stage === 'adult');
  return {
    common: true,
    rare: adults.length >= RARE_AFTER_ADULTS,
    legendary: adults.some((r) => r.tier !== 'common'),
    adults: adults.length,
  };
}

// The pets an egg could hold: unlocked, and not one you have — counting opened eggs.
//
// Only the store's pets: one that comes from a hidden achievement (`from`, the art's) never
// comes out of an egg you buy, and nor does one archived — found no more, though one already
// had is kept.
export const storePets = (from = SPECIES_FROM, archived = SPECIES_ARCHIVED) =>
  SPECIES_IDS.filter((s) => !(from && from[s]) && !(archived || []).includes(s));

export function eggPool(game, tiers = SPECIES_TIERS, from = SPECIES_FROM) {
  const g = normalizeGame(game);
  const had = new Set([...g.eggs, ...g.creatures].map((x) => x.species).filter(Boolean));
  const open = unlocks(g, tiers);
  return storePets(from).filter((s) => !had.has(s) && open[tierOf(s, tiers)]);
}

// How many more eggs there are new pets for: the pool, less the unopened eggs already
// waiting for one of them. An egg is only sold while this is above zero, so no egg is
// ever empty and none is ever a repeat.
export function eggsWaiting(game, tiers = SPECIES_TIERS, from = SPECIES_FROM) {
  const g = normalizeGame(game);
  return eggPool(g, tiers, from).length - g.eggs.filter((e) => !e.species).length;
}

// Why no egg can be bought for a new pet, for the store to say what comes next: null
// when one can; `held` when the eggs you have already hold every pet you can find;
// `rare` with how many more adults it takes; `legendary`; or `all` when there is nothing
// left to find.
export function eggBlock(game, tiers = SPECIES_TIERS, from = SPECIES_FROM) {
  const g = normalizeGame(game);
  if (eggsWaiting(g, tiers, from) > 0) return null;
  if (eggPool(g, tiers, from).length > 0) return { reason: 'held' };
  const had = new Set([...g.eggs, ...g.creatures].map((x) => x.species).filter(Boolean));
  const missing = storePets(from).filter((s) => !had.has(s)).map((s) => tierOf(s, tiers));
  const open = unlocks(g, tiers);
  if (!open.rare && missing.includes('rare')) return { reason: 'rare', need: RARE_AFTER_ADULTS - open.adults };
  if (!open.legendary && missing.includes('legendary')) return { reason: 'legendary' };
  return { reason: 'all' };
}

// Rolled once and written down. A collection that re-rolled on render would be
// worthless, so `pick` is called here and the result is stored, never re-derived.
//
// From the pool, each pet weighted by its tier. An egg bought before rarity — when the
// pool may hold less than the eggs waiting — still opens: into any pet you don't have,
// or, with nothing new left at all, any pet.
export function openEgg(game, eggId, pick, tiers = SPECIES_TIERS, from = SPECIES_FROM) {
  const g = normalizeGame(game);
  const egg = g.eggs.find((e) => e.id === eggId);
  if (!egg || egg.species) return null;
  const had = new Set([...g.eggs, ...g.creatures].map((x) => x.species).filter(Boolean));
  const store = storePets(from).length ? storePets(from) : SPECIES_IDS;
  let pool = eggPool(g, tiers, from);
  if (!pool.length) pool = store.filter((s) => !had.has(s));
  if (!pool.length) pool = store;
  const weights = pool.map((s) => TIER_WEIGHT[tierOf(s, tiers)]);
  let r = Math.abs(Math.trunc(pick)) % weights.reduce((a, b) => a + b, 0);
  let i = 0;
  while (r >= weights[i]) { r -= weights[i]; i += 1; }
  const species = pool[i];
  return { ...g, eggs: g.eggs.map((e) => (e.id === eggId ? { ...e, species } : e)) };
}

// Which of your pets is on show, and where food goes. Tapping one in the collection
// is the whole interaction: there is no putting down and nothing to free, because
// choosing another is what moves it.
//
// It used to refuse while anything else was in the slot, and refuse a grown creature
// outright. Both rules existed to protect a queue that no longer exists — progress is
// on the entry and nothing accrues to the slot, so swapping costs nothing. A grown
// creature can be selected like any other; it simply has nothing left to eat.
//
// Still refused: an egg you have not opened. There is nothing to show yet, and the
// card offers you Open instead.
export function selectPet(game, id) {
  const g = normalizeGame(game);
  const target = g.eggs.find((e) => e.id === id) || g.creatures.find((c) => c.id === id);
  if (!target || !target.species) return null;
  return { ...g, activeId: id };
}

// What one meal costs. A star buys a step of growth, which is the whole economy: the
// day's work becomes stars, and stars become either a new egg or a bigger creature.
export const FEED_COST = 1;

// Feed the thing in the slot. This is the only way anything grows.
//
// Completing a task used to grow your pet by itself, which made the whole hatchery
// something that happened to you rather than something you did. Now a task earns a
// star, and you choose what to spend it on.
//
// Returns null when there is nothing to feed, nothing to feed it with, or it is
// already grown — so the caller can leave the button disabled for exactly the reasons
// this refuses.
export function feed(game, total, id, tiers = SPECIES_TIERS) {
  const g = normalizeGame(game);
  const targetId = id || g.activeId;
  if (!targetId) return null;
  const entry = g.creatures.find((c) => c.id === targetId) || g.eggs.find((e) => e.id === targetId);
  if (!entry || !entry.species) return null;
  if (isFullyGrown(progressOf(entry), tierOf(entry.species, tiers))) return null;
  if (stars(g, total).balance < FEED_COST) return null;
  const grow = (x) => (x.id === targetId ? { ...x, progress: progressOf(x) + 1 } : x);
  return settle({
    ...g,
    spent: g.spent + FEED_COST,
    eggs: g.eggs.map(grow),
    creatures: g.creatures.map(grow),
  }, tiers);
}

// Expects a normalized game, and returns it unchanged — same reference — when there
// is nothing to do, so callers can use identity to decide whether to persist.
//
// An egg that reaches its first threshold becomes a creature, keeping its id and so
// its place on show. Growing up used to release the slot as well, on the grounds that
// a grown creature sat in it earning nothing; now the slot is just which pet you are
// looking at, and taking it off screen the moment it finished growing would be the
// opposite of what you asked for.
export function settle(game, tiers = SPECIES_TIERS) {
  const g = game;
  const hatched = g.eggs.filter((e) => e.species && progressOf(e) >= stageAtOf(tierOf(e.species, tiers))[1]);
  if (!hatched.length) return g;
  return {
    ...g,
    eggs: g.eggs.filter((e) => !hatched.includes(e)),
    creatures: [...g.creatures, ...hatched.map((e) => ({ id: e.id, species: e.species, progress: progressOf(e) }))],
  };
}

// One-time, for saves written while growth still came from completing tasks: fold what
// the old rules had accrued into banked progress, so nobody loses a pet's worth of
// growth to the change. Stars are untouched — none were ever spent on growing.
//
// `activeFrom` is the marker. It was in every old save and is in no new one, and
// normalizeGame deliberately does not default it, so its presence is the question
// "has this save been through here yet".
//
// Like settle, it expects an already-normalized game and returns that same reference
// when there is nothing to do. Minting a new object on every call is what turned the
// caller's "persist if it changed" into an infinite render loop once before.
export function migrate(g, total) {
  if (!Number.isFinite(g.activeFrom)) return g;
  const gained = g.activeId ? Math.max(0, total - g.activeFrom) : 0;
  const grow = (x) => (x.id === g.activeId ? { ...x, progress: progressOf(x) + gained } : x);
  const next = { ...g, eggs: g.eggs.map(grow), creatures: g.creatures.map(grow) };
  delete next.activeFrom;
  return settle(next);
}

// Everything you own, most advanced first — the collection view, and what the album and
// the room are both derived from.
// These no longer take the completed-task count. They used to, because progress was
// partly a function of it; now progress is on the entry and nothing here depends on
// the log at all. A `total` they quietly ignored would say the opposite.
export function collection(game, tiers = SPECIES_TIERS) {
  const g = normalizeGame(game);
  const rows = [
    ...g.creatures.map((c) => ({ ...c, kind: 'creature', progress: progressOf(c) })),
    ...g.eggs.map((e) => ({ ...e, kind: 'egg', progress: progressOf(e) })),
  ];
  rows.forEach((r) => {
    r.tier = r.species ? tierOf(r.species, tiers) : null;
    r.stage = r.species ? stageOf(r.progress, r.tier) : 'egg';
  });
  return rows.sort((a, b) => b.progress - a.progress);
}

// Which species you can put a name to.
//
// Opening an egg tells you which creature is inside, but it doesn't tell *you*: the
// name is the payoff for raising it, so until one of a species is fully grown the app
// shows ??? in place of the name — through hatching, kid and young adult alike. Once one
// is grown the species is named for good: it is the same animal either way, so a second
// fox egg has nothing left to hide.
//
// Derived, like everything else here: progress only goes up, so "has one of these ever
// grown up" is just "is any of them an adult".
export function knownSpecies(game) {
  const known = new Set();
  collection(normalizeGame(game)).forEach((row) => {
    if (row.species && row.stage === 'adult') known.add(row.species);
  });
  return known;
}

// ---- the album ----

// Every picture you have collected, grouped by species.
//
// It needs no stored state of its own: progress only ever goes up, so the stages a
// creature has passed through are implied by where it is now. A young adult fox has
// been an egg and a kid; an opened egg that hasn't hatched yet is just an egg; an
// unopened one contributes nothing, because you don't know what it is.
//
// Two creatures of the same species contribute to the same row rather than appearing
// twice — a picture is a picture, however many of that animal you have raised.
export function album(game) {
  const g = normalizeGame(game);
  const bySpecies = new Map();
  collection(g).forEach((row) => {
    if (!row.species) return;
    const reached = STAGE_NAMES.indexOf(row.stage);
    if (reached < 0) return;
    const seen = bySpecies.get(row.species) || new Set();
    for (let i = 0; i <= reached; i += 1) seen.add(STAGE_NAMES[i]);
    bySpecies.set(row.species, seen);
  });
  // Species in sprite-sheet order, stages in growth order, so the album reads the same
  // way every time rather than reshuffling as creatures overtake one another.
  return SPECIES_IDS
    .filter((species) => bySpecies.has(species))
    .map((species) => ({
      species,
      tier: tierOf(species),
      stages: STAGE_NAMES.filter((stage) => bySpecies.get(species).has(stage)),
    }));
}

export const hasPicture = (game, species, stage) =>
  album(game).some((row) => row.species === species && row.stages.includes(stage));

// Pinning is an override, so it needs an undo: without one, the automatic behaviour
// becomes unreachable the moment you pin for the first time.
export function pinIcon(game, species, stage) {
  const g = normalizeGame(game);
  if (!hasPicture(g, species, stage)) return null;
  return { ...g, icon: { species, stage } };
}

export const clearIcon = (game) => ({ ...normalizeGame(game), icon: null });

export const isPinned = (game, species, stage) => {
  const icon = normalizeGame(game).icon;
  return !!icon && icon.species === species && icon.stage === stage;
};

// What the app draws as its face: the picture you pinned, or nothing — in which case
// the caller shows the generic egg.
//
// It used to fall back to whatever you were raising, which meant the icon changed under
// you every time a creature grew. Pinning is the only thing that sets it now, so the
// icon stays put until you say otherwise.
//
// The pin is checked against the album rather than trusted: a pin naming a picture you
// do not own gives the generic egg instead of a creature you never raised. Nothing in
// the app can produce that today, but a hand-edited blob can.
export function iconFor(game) {
  const g = normalizeGame(game);
  if (g.icon && hasPicture(g, g.icon.species, g.icon.stage)) return g.icon;
  return null;
}

// ---- the room ----
//
// Two ideas, kept apart: owning an item, and having it in the room. They are the
// same thing for an accessory — it has one fixed spot, so buying one puts it there
// and there is nothing to arrange — and different for a slot, where owning three
// wallpapers means choosing between them.

// Free items need no buying: they are what the room comes with. Everything else is
// in `owned` or it is not yours.
export function isOwned(game, itemId) {
  const item = itemById(itemId);
  if (!item) return false;
  if (!item.price) return true;
  return normalizeGame(game).owned.includes(itemId);
}

// What furnishes the room: one item per slot, plus every accessory you own.
//
// Resolved rather than read back. A slot you have never chosen falls back to its
// free default, and so does one naming something you do not own or something that
// is no longer in the catalogue — so the room is always drawable, whatever a save
// written by an older or a newer version of the app says.
export function roomOf(game) {
  const g = normalizeGame(game);
  const out = {};
  SLOTS.forEach((slot) => {
    const chosen = itemById(g.room[slot]);
    const usable = chosen && chosen.slot === slot && isOwned(g, chosen.id);
    const fallback = defaultIn(slot);
    out[slot] = usable ? chosen.id : (fallback ? fallback.id : null);
  });
  // In catalogue order, not the order you bought them, so the room does not
  // reshuffle its depth as you add to it.
  out.accessories = ACCESSORIES.filter((it) => g.owned.includes(it.id)).map((it) => it.id);
  return out;
}

// Buy a piece of furniture. Returns null for the four reasons the button is off:
// it does not exist, it is free, you have it, or you cannot afford it.
//
// A slot item is put in its slot by the same act. You bought a wallpaper to look
// at, and one that needed applying afterwards would need a picker — which is worth
// building when there is a second wallpaper to choose between, not before.
export function buyItem(game, total, itemId) {
  const g = normalizeGame(game);
  const item = itemById(itemId);
  if (!item || !item.price) return null;
  if (g.owned.includes(itemId)) return null;
  if (stars(g, total).balance < item.price) return null;
  const next = { ...g, spent: g.spent + item.price, owned: [...g.owned, itemId] };
  if (item.slot !== 'accessory') next.room = { ...g.room, [item.slot]: itemId };
  return next;
}

// Put an owned item in its slot — the undo for the line above, and what a picker
// will call. Nothing calls it yet, because with one item per slot there is nothing
// to choose; the rule belongs here either way rather than inside whatever draws
// the picker later.
export function equip(game, itemId) {
  const g = normalizeGame(game);
  const item = itemById(itemId);
  if (!item || item.slot === 'accessory') return null;
  if (!isOwned(g, itemId)) return null;
  if (roomOf(g)[item.slot] === itemId) return null;
  return { ...g, room: { ...g.room, [item.slot]: itemId } };
}

// Who is in the pet space. Hatched creatures wander; an opened egg that hasn't hatched
// sits in the nest, because an empty room while you are actively incubating something
// would be a strange thing to show. Unopened eggs stay out of it — you don't know what
// is in them yet.
//
// `seed` is derived from the id (see seeds.js) so a resident keeps its spot and its gait
// across re-renders instead of leaping about whenever React repaints.
export function residents(game) {
  const g = normalizeGame(game);
  return collection(g)
    .filter((row) => row.species)
    .map((row) => ({
      id: row.id,
      species: row.species,
      stage: row.stage,
      walks: row.kind === 'creature',
      isActive: g.activeId === row.id,
      seed: seedFromId(row.id),
    }));
}

// ---- sleep ----
//
// With "Pets can sleep" on, a pet sleeps through its sleeping hours: a daytime pet from 21:00
// to 7:00, a nocturnal one (the art says which) from 9:00 to 17:00, by the device's clock.
// Asleep, it shows its blink frame, keeps still, wears a zzz, and a tap does nothing. An egg
// never sleeps: it has no eyes to close. The hours are [from, until), wrapping past midnight.
export const SLEEP_HOURS = { day: [21, 7], nocturnal: [9, 17] };

const within = (hour, [from, until]) => (from < until ? hour >= from && hour < until : hour >= from || hour < until);

export function isAsleep(species, stage, hour, nocturnal = SPECIES_NOCTURNAL) {
  if (!species || stage === 'egg') return false;
  return within(hour, (nocturnal || []).includes(species) ? SLEEP_HOURS.nocturnal : SLEEP_HOURS.day);
}
