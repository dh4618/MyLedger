import { useCallback, useMemo } from 'react';
import { useLang } from './i18n/LanguageProvider';
import { useStoredValue, useDurableValue } from './useStore';
import { genId } from './ids';
import { toDateStr, fromDateStr, addDays, formatShortDate } from './dates';
import { computeStreak } from './streak';
import { ALL_DAYS, defaultDay, sameTaskName, isMonthly, monthDaysOf, repeatsOn } from './schedule';
import { totalCompleted } from './game';

// Tasks: the day log, the repeating tasks and the presets, what falls on a given date,
// and everything you can do to a task.
//
// Tasks belong to goals, so this takes the goals: unticking a step of an achieved goal
// reopens it, and only a project with nothing outstanding can be achieved. `ask` opens
// the confirmation dialog.
//
// Nothing here knows about the screen. Handlers that used to close the row's menu on
// the way out leave that to the row, which is the thing that knows a menu is open.
export default function useTasks(store, { todayStr, goals, ask }) {
  const { t, locale } = useLang();
  const recurringStore = useStoredValue(store, {
    key: 'recurring-tasks', backup: 'recurring', label: 'error.label.recurring', empty: () => [], accepts: Array.isArray,
  });
  const presetsStore = useStoredValue(store, {
    key: 'presets', backup: 'presets', label: 'error.label.presets', empty: () => [], accepts: Array.isArray,
  });
  const daysStore = useDurableValue(store, {
    key: 'all-days', backup: 'days', label: 'error.label.days', empty: () => ({}),
    accepts: (v) => !!v && typeof v === 'object',
  });
  const recurring = recurringStore.value;
  const presets = presetsStore.value;
  const days = daysStore.value;
  const saveRecurring = recurringStore.save;
  const savePresets = presetsStore.save;

  // Built on the latest write rather than the last render, so two changes to different
  // days in the same tap cannot overwrite each other.
  const saveDay = (dateStr, next) => daysStore.save({ ...daysStore.peek(), [dateStr]: next });
  const getDay = (dateStr) => days[dateStr] || defaultDay();
  const isDone = (dateStr, taskId) => !!getDay(dateStr).completed[taskId];

  // Which day a task was ticked off on (if any). Used to give keep-until-complete tasks a
  // single, stable home day.
  const completedDayById = useMemo(() => {
    const map = {};
    Object.keys(days).sort().forEach((ds) => {
      const c = days[ds].completed || {};
      Object.keys(c).forEach((id) => {
        if (c[id] && !map[id]) map[id] = ds;
      });
    });
    return map;
  }, [days]);

  // A keep-until-complete task lives on exactly one day: the day it was completed, or — while
  // it's still unfinished — the later of today and the day it was planned for. That's why it
  // leaves the day it was carried from. Taking the later of the two is what lets you plan
  // ahead: without it, a task you put on next Tuesday would be dragged onto today at once,
  // since "carry forward" has nothing to carry until its day arrives.
  const carryHomeDay = useCallback((taskId, plannedDateStr) => {
    const doneOn = completedDayById[taskId];
    if (doneOn) return doneOn;
    return plannedDateStr && plannedDateStr > todayStr ? plannedDateStr : todayStr;
  }, [completedDayById, todayStr]);

  const getTasksForDate = useCallback((dateStr) => {
    const day = days[dateStr] || defaultDay();
    // Its own schedule says whether it falls on this date (see schedule.js, where that
    // rule can be tested); whether it was skipped today is recorded on the day.
    const recurringInstances = recurring
      .filter((r) => !day.removedRecurring.includes(r.id) && repeatsOn(r, dateStr))
      .map((r) => ({
        id: r.id, name: r.name, time: r.time, goalId: r.goalId,
        days: r.days || ALL_DAYS, freq: isMonthly(r) ? 'monthly' : 'weekly', monthDays: monthDaysOf(r),
        createdDate: r.createdDate, endDate: r.endDate, isRecurring: true,
      }));

    // Stored tasks for this day, minus any keep-until-complete ones that have moved on.
    const oneOff = day.oneOff
      .filter((x) => !x.carryOver || carryHomeDay(x.id, dateStr) === dateStr)
      .map((x) => ({ ...x, isRecurring: false }));

    // Keep-until-complete tasks stored on other days whose home day is this one.
    const carried = [];
    Object.keys(days).forEach((ds) => {
      if (ds === dateStr) return;
      (days[ds].oneOff || []).forEach((x) => {
        if (!x.carryOver) return;
        if (carryHomeDay(x.id, ds) !== dateStr) return;
        carried.push({ ...x, isRecurring: false, carriedFrom: ds });
      });
    });

    return [...recurringInstances, ...oneOff, ...carried];
  }, [days, recurring, carryHomeDay]);

  const streak = useMemo(() => computeStreak(days, todayStr), [days, todayStr]);
  // Stars are earned from the task log and never written back to it: the hatchery reads
  // this count, so the report and the streak cannot be moved by anything it does.
  const completedTotal = useMemo(() => totalCompleted(days), [days]);

  // Nothing outstanding under this goal: no repeating task still running, and every
  // one-off ticked. A goal with no tasks at all counts as complete — there is nothing
  // left to do — which is what lets you record something you simply went and did
  // without ever breaking it into steps.
  const stepsComplete = useCallback((goalId) => {
    const hasActiveRecurring = recurring.some((r) => r.goalId === goalId && (!r.endDate || r.endDate >= todayStr));
    if (hasActiveRecurring) return false;
    return !Object.entries(days).some(([ds, day]) => (
      day.oneOff.some((task) => {
        if (task.goalId !== goalId) return false;
        // A keep-until-complete task is stored on the day it was created but is ticked
        // off on its home day, so its own day's `completed` map never learns about it.
        const homeDs = task.carryOver ? carryHomeDay(task.id) : ds;
        return !(days[homeDs] || defaultDay()).completed[task.id];
      })
    ));
  }, [days, recurring, todayStr, carryHomeDay]);
  // Only projects can be achieved, and only once nothing is outstanding.
  const canAchieve = (g) => goals.isProject(g) && !goals.isAchieved(g) && stepsComplete(g.id);

  const toggleComplete = (dateStr, taskId) => {
    const day = getDay(dateStr);
    const wasComplete = !!day.completed[taskId];
    const apply = () => {
      const completed = { ...day.completed, [taskId]: !wasComplete };
      saveDay(dateStr, { ...day, completed });
    };

    // Unticking under an achieved goal means "actually I didn't do that step", so the
    // goal can't still be achieved. Confirm first — the achieved date is a record, and
    // it should never disappear silently.
    if (wasComplete) {
      const task = getTasksForDate(dateStr).find((x) => x.id === taskId);
      const goal = task && goals.byId(task.goalId);
      if (goals.isAchieved(goal)) {
        ask({
          message: t('goal.reopenConfirm', {
            goal: goal.name,
            date: formatShortDate(fromDateStr(goal.achievedDate), locale),
          }),
          confirmLabel: t('goal.reopen'),
          onConfirm: () => { goals.reopen(goal.id); apply(); },
        });
        return;
      }
    }
    apply();
  };

  const skipToday = (dateStr, taskId) => {
    const day = getDay(dateStr);
    saveDay(dateStr, { ...day, removedRecurring: [...day.removedRecurring, taskId] });
  };

  // Ends the repeat the day before `dateStr`, so it is gone from the day you stopped it
  // on and stays in the history of every day before.
  const stopRepeating = (taskId, dateStr) => {
    const endDate = toDateStr(addDays(fromDateStr(dateStr), -1));
    saveRecurring(recurring.map((r) => (r.id === taskId ? { ...r, endDate } : r)));
  };

  const deleteRecurring = (taskId) => ask({
    message: t('task.deleteRepeatingConfirm'),
    onConfirm: () => saveRecurring(recurring.filter((r) => r.id !== taskId)),
  });

  const deleteOneOff = (dateStr, taskId) => {
    // Carried tasks are shown on today but stored on their origin day — delete at the source.
    const sourceDate = (days[dateStr] && days[dateStr].oneOff.some((x) => x.id === taskId))
      ? dateStr
      : Object.keys(days).find((ds) => (days[ds].oneOff || []).some((x) => x.id === taskId));
    if (!sourceDate) return;
    const day = getDay(sourceDate);
    const oneOff = day.oneOff.filter((x) => x.id !== taskId);
    const completed = { ...day.completed };
    delete completed[taskId];
    saveDay(sourceDate, { ...day, oneOff, completed });
  };

  // What the task form saves: a repeat, a preset, or a task on `dateStr` (with a preset
  // alongside it if asked). False when the form is not fit to save — no name, or a repeat
  // that ends before it starts — so the form stays open.
  const saveTask = ({ mode, presetMode, dateStr }, f) => {
    if (!f.name.trim()) return false;
    const time = f.hasTime ? f.time : null;

    if (f.repeats) {
      const weekdays = f.days && f.days.length ? f.days : [...ALL_DAYS];
      const startDate = f.startDate || todayStr;
      const endDate = f.endDate || null;
      if (endDate && endDate < startDate) return false;
      const freq = f.freq === 'monthly' ? 'monthly' : 'weekly';
      // Fall back to the start date's own day of the month rather than refusing to
      // save, so an empty grid can't leave you with a button that does nothing.
      const monthDays = freq === 'monthly'
        ? [...(f.monthDays && f.monthDays.length ? f.monthDays : [Number(startDate.slice(8, 10))])].sort((a, b) => a - b)
        : [];
      const shape = { name: f.name.trim(), time, goalId: f.goalId, freq, days: weekdays, monthDays, createdDate: startDate, endDate };
      if (mode === 'add') {
        saveRecurring([...recurring, { id: genId(), ...shape }]);
      } else {
        saveRecurring(recurring.map((r) => (r.id === f.id ? { ...r, ...shape } : r)));
      }
    } else if (presetMode) {
      const shape = { name: f.name.trim(), time, goalId: f.goalId, carryOver: f.carryOver };
      if (mode === 'add') {
        savePresets([...presets, { id: genId(), ...shape }]);
      } else {
        savePresets(presets.map((p) => (p.id === f.id ? { ...p, ...shape } : p)));
      }
    } else {
      const day = getDay(dateStr);
      const shape = { name: f.name.trim(), time, goalId: f.goalId, carryOver: f.carryOver };
      if (mode === 'add') {
        saveDay(dateStr, { ...day, oneOff: [...day.oneOff, { id: genId(), ...shape }] });
      } else {
        saveDay(dateStr, { ...day, oneOff: day.oneOff.map((x) => (x.id === f.id ? { ...x, ...shape } : x)) });
      }
      if (f.saveAsPreset) {
        savePresets([...presets, { id: genId(), ...shape }]);
      }
    }
    return true;
  };

  const findMatchingPreset = (task) => presets.find(
    (p) => p.name === task.name && (p.time || null) === (task.time || null) && (p.goalId || null) === (task.goalId || null)
  );
  const togglePresetForTask = (task) => {
    const match = findMatchingPreset(task);
    if (match) {
      savePresets(presets.filter((p) => p.id !== match.id));
    } else {
      savePresets([...presets, { id: genId(), name: task.name, time: task.time || null, goalId: task.goalId || null }]);
    }
  };
  const deletePreset = (id) => savePresets(presets.filter((p) => p.id !== id));

  // A preset is a template for a task with no schedule — laundry, say, which happens on
  // whichever days you decide. Putting one on today is the whole workflow, so it gets a
  // single tap rather than the day page plus the task form.
  const addPresetToToday = (preset) => {
    const day = getDay(todayStr);
    const task = { id: genId(), name: preset.name, time: preset.time || null, goalId: preset.goalId || null, carryOver: preset.carryOver };
    saveDay(todayStr, { ...day, oneOff: [...day.oneOff, task] });
  };
  // Guards the tap above against silently adding a second copy. Matching on name alone
  // means re-adding under a different time still reads as already-there, which is the
  // safer way to be wrong: you can always add it from the day page on purpose.
  const presetIsOnToday = (preset) => getTasksForDate(todayStr).some(
    (task) => !task.isRecurring && sameTaskName(task.name, preset.name)
  );

  // Every one-off task that `belongs`, wherever it is stored, newest first: a goal's
  // history. A keep-until-complete task is stored on the day it was created but shown,
  // and ticked off, on its home day, so the date and the tick are read from there —
  // reading the storage day made a task you completed on the day page look untouched.
  // `sourceDateStr` is where it is stored, which is what editing and deleting act on.
  const historyOf = (belongs) => {
    const rows = [];
    Object.entries(days).forEach(([ds, day]) => {
      day.oneOff.forEach((task) => {
        if (!belongs(task)) return;
        const homeDs = task.carryOver ? carryHomeDay(task.id) : ds;
        rows.push({
          ...task,
          dateStr: homeDs,
          sourceDateStr: ds,
          completed: !!(days[homeDs] || defaultDay()).completed[task.id],
        });
      });
    });
    return rows.sort((a, b) => b.dateStr.localeCompare(a.dateStr));
  };

  return {
    todayStr,
    recurring,
    presets,
    getDay,
    isDone,
    getTasksForDate,
    streak,
    completedTotal,
    stepsComplete,
    canAchieve,
    historyOf,

    toggleComplete,
    skipToday,
    stopRepeating,
    deleteRecurring,
    deleteOneOff,
    saveTask,
    findMatchingPreset,
    togglePresetForTask,
    deletePreset,
    addPresetToToday,
    presetIsOnToday,

    stored: [recurringStore.slice, presetsStore.slice, daysStore.slice],
  };
}
