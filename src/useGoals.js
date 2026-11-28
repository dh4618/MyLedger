import { useLang } from './i18n/LanguageProvider';
import { useStoredValue } from './useStore';
import { genId } from './ids';
import { GOAL_SLOTS, goalById, colorOf, isAchieved, isProject } from './goals';

// The goals: their colours, kinds and achievements, and adding, renaming and removing
// them. Nothing here reads the task log — whether a project's steps are all done is a
// question about its tasks, so it is useTasks that answers it.
//
// `ask` opens the confirmation dialog. `onRemove` hears about a goal once it has gone,
// for view state elsewhere that pointed at it (the day page's filter).
export default function useGoals(store, { todayStr, ask, onRemove }) {
  const { t } = useLang();
  const stored = useStoredValue(store, {
    key: 'goals', backup: 'goals', label: 'error.label.goals', empty: () => [], accepts: Array.isArray,
  });
  const goals = stored.value;
  const save = stored.save;
  const update = (id, change) => save(goals.map((g) => (g.id === id ? { ...g, ...change(g) } : g)));

  const byId = (id) => goalById(goals, id);
  // Every goal colour in the UI comes through here, so a theme switch recolours the
  // whole app without touching stored data.
  const color = (g) => colorOf(goals, g);
  // A goal as a component wants it: with its colour on it, since the stored goal does
  // not carry one. Three places hand goals down to components and each used to decorate
  // them itself — the task row's chip was the one that forgot, and its dot painted
  // nothing for any goal created after colours moved to the palette.
  const withColor = (g) => (g ? { ...g, color: color(g) } : g);

  return {
    list: goals,
    byId,
    color,
    withColor,
    isAchieved,
    isProject,
    // Newest first — the most recent achievement is the one you want to see.
    achieved: goals
      .filter(isAchieved)
      .sort((a, b) => (b.achievedDate || '').localeCompare(a.achievedDate || '')),

    achieve: (id) => update(id, () => ({ achievedDate: todayStr })),
    reopen: (id) => update(id, () => ({ achievedDate: null })),
    // Dropping back to a category clears the achievement — a category has nothing to
    // achieve, so leaving the date behind would strand it.
    setKind: (id, kind) => update(id, (g) => ({ kind, achievedDate: kind === 'project' ? g.achievedDate || null : null })),

    // False when there is no name, so the caller knows to leave its field open.
    add: (name, kind) => {
      if (!name.trim()) return false;
      save([...goals, { id: genId(), name: name.trim(), kind, achievedDate: null }]);
      return true;
    },
    rename: (id, name) => { if (name.trim()) update(id, () => ({ name: name.trim() })); },
    remove: (id) => ask({
      message: t('manage.goalDeleteConfirm'),
      onConfirm: () => {
        save(goals.filter((g) => g.id !== id));
        if (onRemove) onRemove(id);
      },
    }),
    cycleColor: (id) => update(id, (g) => {
      const current = Number.isInteger(g.colorSlot) ? g.colorSlot : goals.findIndex((x) => x.id === id);
      return { colorSlot: (current + 1) % GOAL_SLOTS };
    }),
    // Tapping the same icon again clears it, so a goal can always go back to being just
    // a coloured dot.
    setIcon: (id, icon) => update(id, (g) => ({ icon: g.icon === icon ? null : icon })),

    stored: [stored.slice],
  };
}
