import { NO_GOAL_ID, goalById } from './goals.js';

// The day page as data: which tasks show under the goal filter, the sections they fall
// into and in what order, and the counts on the goal pills. Pure — it is handed the
// day's tasks and ticks rather than reading them — so the ordering rules are checked in
// node (test/day.test.mjs), and the header's mascot can ask whether the day is done
// without rendering the page.
//
// `t` is the translate function, for the two section names that are not goal names.
export function dayView({ tasks: all, completed, goals, filter, t }) {
  // The filter's "others" is tasks with no goal at all; the section of that name below
  // is wider — no goal *we can find* — so a task whose goal was deleted is still shown.
  const tasks = filter
    ? (filter === NO_GOAL_ID ? all.filter((x) => !x.goalId) : all.filter((x) => x.goalId === filter))
    : all;

  // Everything with a time first in time order, then a group per goal, then anything
  // without a goal. Completed tasks sink to the bottom of their own section rather than
  // leaving it, so sections keep a stable size and the counts on the pills stay easy to
  // reconcile with what's on screen. Sort is stable, so tasks that tie keep the order
  // they were added in — nothing reshuffles when you rename something.
  const doneLast = (a, b) => {
    const aDone = !!completed[a.id];
    const bDone = !!completed[b.id];
    if (aDone === bDone) return 0;
    return aDone ? 1 : -1;
  };
  const sections = [];
  const timed = tasks
    .filter((x) => x.time)
    .sort((a, b) => doneLast(a, b) || a.time.localeCompare(b.time));
  if (timed.length) sections.push({ key: '__timed__', label: t('task.timedSection'), tasks: timed });

  const untimed = tasks.filter((x) => !x.time);
  // Goal order follows the pills row, so the page and the filter agree.
  goals.forEach((g) => {
    const items = untimed.filter((x) => x.goalId === g.id).sort(doneLast);
    if (items.length) sections.push({ key: g.id, label: g.name, goal: g, tasks: items });
  });
  // Deleting a goal leaves its tasks with a goalId that no longer resolves, so "no goal"
  // here has to mean "no goal we can find", not just a missing id.
  const others = untimed.filter((x) => !goalById(goals, x.goalId)).sort(doneLast);
  if (others.length) sections.push({ key: NO_GOAL_ID, label: t('common.others'), tasks: others });

  // From `tasks`, not `all`, so the progress bar follows the filter: filter to one goal
  // and you see that goal's ratio, which is what you're looking at on screen.
  const done = tasks.filter((x) => completed[x.id]).length;

  // Per-goal counts for the pills, always from the unfiltered day so every pill keeps
  // showing its own total while one of them is selected.
  const perGoal = {};
  all.forEach((x) => {
    const key = x.goalId || NO_GOAL_ID;
    if (!perGoal[key]) perGoal[key] = { done: 0, total: 0 };
    perGoal[key].total += 1;
    if (completed[x.id]) perGoal[key].done += 1;
  });

  return { tasks, sections, done, perGoal };
}
