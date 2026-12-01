// What the task log says: which tasks fall on a date, where a keep-until-complete task
// lives, and what is still outstanding under a goal. Pure — handed the stored values,
// never reading or writing them — so node can check it, and so the Swift port has a
// reference to be checked against (ios/HatcheryCore). useTasks wraps it in React state.

import { ALL_DAYS, defaultDay, isMonthly, monthDaysOf, repeatsOn } from './schedule.js';

// `days` is the stored day log, `recurring` the repeating tasks, `todayStr` today's key.
export function taskLog({ days, recurring, todayStr }) {
  const dayOf = (dateStr) => days[dateStr] || defaultDay();

  // Which day a task was ticked off on (if any): the first, in date order. Used to give
  // keep-until-complete tasks a single, stable home day.
  const doneOn = {};
  Object.keys(days).sort().forEach((ds) => {
    const c = days[ds].completed || {};
    Object.keys(c).forEach((id) => {
      if (c[id] && !doneOn[id]) doneOn[id] = ds;
    });
  });

  // A keep-until-complete task lives on exactly one day: the day it was completed, or —
  // while it's still unfinished — the later of today and the day it was planned for.
  // That's why it leaves the day it was carried from. Taking the later of the two is what
  // lets you plan ahead: without it, a task you put on next Tuesday would be dragged onto
  // today at once, since "carry forward" has nothing to carry until its day arrives.
  const homeDay = (taskId, plannedDateStr) => {
    if (doneOn[taskId]) return doneOn[taskId];
    return plannedDateStr && plannedDateStr > todayStr ? plannedDateStr : todayStr;
  };

  const tasksOn = (dateStr) => {
    const day = dayOf(dateStr);
    // Its own schedule says whether it falls on this date (see schedule.js); whether it
    // was skipped that day is recorded on the day.
    const repeating = recurring
      .filter((r) => !day.removedRecurring.includes(r.id) && repeatsOn(r, dateStr))
      .map((r) => ({
        id: r.id, name: r.name, time: r.time, goalId: r.goalId,
        days: r.days || ALL_DAYS, freq: isMonthly(r) ? 'monthly' : 'weekly', monthDays: monthDaysOf(r),
        createdDate: r.createdDate, endDate: r.endDate, isRecurring: true,
      }));

    // Stored tasks for this day, minus any keep-until-complete ones that have moved on.
    const oneOff = day.oneOff
      .filter((x) => !x.carryOver || homeDay(x.id, dateStr) === dateStr)
      .map((x) => ({ ...x, isRecurring: false }));

    // Keep-until-complete tasks stored on other days whose home day is this one.
    const carried = [];
    Object.keys(days).forEach((ds) => {
      if (ds === dateStr) return;
      (days[ds].oneOff || []).forEach((x) => {
        if (!x.carryOver) return;
        if (homeDay(x.id, ds) !== dateStr) return;
        carried.push({ ...x, isRecurring: false, carriedFrom: ds });
      });
    });

    return [...repeating, ...oneOff, ...carried];
  };

  // Nothing outstanding under this goal: no repeating task still running, and every
  // one-off ticked. A goal with no tasks at all counts as complete — there is nothing
  // left to do — which is what lets you record something you simply went and did
  // without ever breaking it into steps.
  const stepsComplete = (goalId) => {
    const running = recurring.some((r) => r.goalId === goalId && (!r.endDate || r.endDate >= todayStr));
    if (running) return false;
    return !Object.entries(days).some(([ds, day]) => (
      day.oneOff.some((task) => {
        if (task.goalId !== goalId) return false;
        // A keep-until-complete task is stored on the day it was created but is ticked
        // off on its home day, so its own day's `completed` map never learns about it.
        const home = task.carryOver ? homeDay(task.id) : ds;
        return !dayOf(home).completed[task.id];
      })
    ));
  };

  // Every one-off task that `belongs`, wherever it is stored, newest first: a goal's
  // history. A keep-until-complete task is read on its home day, where it is shown and
  // ticked. `sourceDateStr` is where it is stored, which is what editing acts on.
  const history = (belongs) => {
    const rows = [];
    Object.entries(days).forEach(([ds, day]) => {
      day.oneOff.forEach((task) => {
        if (!belongs(task)) return;
        const home = task.carryOver ? homeDay(task.id) : ds;
        rows.push({ ...task, dateStr: home, sourceDateStr: ds, completed: !!dayOf(home).completed[task.id] });
      });
    });
    return rows.sort((a, b) => b.dateStr.localeCompare(a.dateStr));
  };

  return { dayOf, doneOn, homeDay, tasksOn, stepsComplete, history };
}

// A day with a task ticked or unticked. A tick remembers the day it was made on —
// `tickedOn[taskId]`, today's key — which is the day its star counts toward under the
// daily limit (game.js). Unticking forgets it, and a day that ticked nothing new carries
// no `tickedOn` at all, so a day saved before this existed is saved as it was.
export function withTick(day, taskId, done, todayStr) {
  const completed = { ...(day.completed || {}), [taskId]: done };
  const tickedOn = { ...(day.tickedOn || {}) };
  if (done) tickedOn[taskId] = todayStr; else delete tickedOn[taskId];
  const next = { ...day, completed };
  if (Object.keys(tickedOn).length) next.tickedOn = tickedOn; else delete next.tickedOn;
  return next;
}

// A day with no trace of a task: deleting one takes its tick, and the tick's day, with it.
export function withoutTask(day, taskId) {
  const completed = { ...(day.completed || {}) };
  delete completed[taskId];
  const tickedOn = { ...(day.tickedOn || {}) };
  delete tickedOn[taskId];
  const next = { ...day, completed };
  if (Object.keys(tickedOn).length) next.tickedOn = tickedOn; else delete next.tickedOn;
  return next;
}
