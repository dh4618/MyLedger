// What a goal is, without React: its colour, its kind and whether it has been achieved.
// Pure, so the rules can be checked in node and shared by the day page's view.

// Goal colours are not stored on the goal: they come from the palette, so they change
// with the theme instead of being frozen hex from whenever the goal was created. A
// goal's slot is its position in the list, which is what makes the first five goals
// read as goal-1..goal-5; `colorSlot` overrides that once you cycle a goal's colour by
// hand, and a sixth goal wraps back to the first slot.
export const GOAL_SLOTS = 5;
export const goalColorAt = (slot) => `var(--goal-${(((slot % GOAL_SLOTS) + GOAL_SLOTS) % GOAL_SLOTS) + 1})`;

// "Others" — tasks with no goal — is a pseudo-goal everywhere goals are listed.
export const NO_GOAL_ID = '__no_goal__';
export const NO_GOAL_COLOR = 'var(--muted)';

export const goalById = (goals, id) => goals.find((g) => g.id === id);

export function colorOf(goals, g) {
  if (!g || !g.id) return NO_GOAL_COLOR;
  if (Number.isInteger(g.colorSlot)) return goalColorAt(g.colorSlot);
  const index = goals.findIndex((x) => x.id === g.id);
  return goalColorAt(index < 0 ? 0 : index);
}

// Durable: the date is what drives the achieved badge and the Achieved section, so an
// achievement survives tasks added under the goal later.
export const isAchieved = (g) => !!(g && g.achievedDate);
// An absent kind means 'ongoing', so goals stored before kinds existed need no migration
// and simply keep behaving as categories.
export const isProject = (g) => !!g && g.kind === 'project';
