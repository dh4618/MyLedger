// How the day page orders and counts its tasks, and what a goal's colour and kind are.
// Both used to be worked out inline in Ledger.jsx's render, where only a browser could
// reach them; dayView.js and goals.js are pure, so the rules are checked here.

import { dayView } from '../src/dayView.js';
import {
  NO_GOAL_ID, NO_GOAL_COLOR, GOAL_SLOTS, goalColorAt, colorOf, goalById, isAchieved, isProject,
} from '../src/goals.js';

let pass = 0; let fail = 0;
const check = (n, c, d = '') => { if (c) { pass += 1; console.log('PASS  ' + n); } else { fail += 1; console.log('FAIL  ' + n + '  -- ' + d); } };

const t = (k) => k; // section names come back as their keys
const HOME = { id: 'g1', name: 'Home' };
const WORK = { id: 'g2', name: 'Work' };
const goals = [HOME, WORK];
const task = (id, extra = {}) => ({ id, name: id, goalId: null, time: null, ...extra });
const names = (list) => list.map((x) => x.id).join(',');

// ---- sections ----
{
  const tasks = [
    task('late', { time: '18:00', goalId: 'g2' }),
    task('w1', { goalId: 'g2' }),
    task('h1', { goalId: 'g1' }),
    task('early', { time: '07:00' }),
    task('h2', { goalId: 'g1' }),
    task('loose'),
    task('orphan', { goalId: 'deleted' }),
  ];
  const v = dayView({ tasks, completed: {}, goals, filter: null, t });
  check('timed first, then each goal in list order, then others',
    v.sections.map((s) => s.key).join(',') === `__timed__,g1,g2,${NO_GOAL_ID}`, v.sections.map((s) => s.key).join(','));
  check('the timed section is in time order whatever the goal', names(v.sections[0].tasks) === 'early,late');
  check('a goal section keeps the order tasks were added', names(v.sections[1].tasks) === 'h1,h2');
  check('a goal section carries its goal, for its dot', v.sections[1].goal === HOME);
  check('others holds a task whose goal was deleted', names(v.sections[3].tasks) === 'loose,orphan');
  check('the fixed sections are named through t',
    v.sections[0].label === 'task.timedSection' && v.sections[3].label === 'common.others');
  check('a goal section is named after the goal', v.sections[2].label === 'Work');
  check('an empty section is left out',
    dayView({ tasks: [task('a', { goalId: 'g1' })], completed: {}, goals, filter: null, t }).sections.length === 1);
}

// ---- done sinks, within its own section ----
{
  const tasks = [task('a', { goalId: 'g1' }), task('b', { goalId: 'g1' }), task('c', { goalId: 'g1' })];
  const v = dayView({ tasks, completed: { a: true }, goals, filter: null, t });
  check('a done task sinks to the bottom of its section', names(v.sections[0].tasks) === 'b,c,a', names(v.sections[0].tasks));
  check('and stays in it', v.sections.length === 1);
  const timed = [task('x', { time: '08:00' }), task('y', { time: '09:00' })];
  const vt = dayView({ tasks: timed, completed: { x: true }, goals, filter: null, t });
  check('in the timed section done beats time', names(vt.sections[0].tasks) === 'y,x', names(vt.sections[0].tasks));
  check('an untick written as false does not count as done',
    names(dayView({ tasks, completed: { a: false }, goals, filter: null, t }).sections[0].tasks) === 'a,b,c');
}

// ---- the filter and the counts ----
{
  const tasks = [
    task('h1', { goalId: 'g1' }), task('h2', { goalId: 'g1' }), task('w1', { goalId: 'g2' }),
    task('loose'), task('orphan', { goalId: 'deleted' }),
  ];
  const completed = { h1: true, loose: true };
  const all = dayView({ tasks, completed, goals, filter: null, t });
  check('no filter shows everything', all.tasks.length === 5);
  check('and counts everything done', all.done === 2);
  const home = dayView({ tasks, completed, goals, filter: 'g1', t });
  check('a goal filter shows only that goal', names(home.tasks) === 'h1,h2');
  check('and the count follows it', home.done === 1);
  check('while the pills still count the whole day',
    home.perGoal.g1.total === 2 && home.perGoal.g2.total === 1 && home.perGoal[NO_GOAL_ID].total === 1, JSON.stringify(home.perGoal));
  const others = dayView({ tasks, completed, goals, filter: NO_GOAL_ID, t });
  // Narrower than the "others" section: a task naming a deleted goal still has a goalId,
  // so the filter leaves it out, and its pill count sits under that id rather than here.
  check('the others filter is tasks with no goal id', names(others.tasks) === 'loose', names(others.tasks));
  check('a deleted goal\'s task counts under its own id', all.perGoal.deleted && all.perGoal.deleted.total === 1);
  check('a pill counts done and total', all.perGoal.g1.done === 1 && all.perGoal.g1.total === 2);
  check('an empty day has nothing to count',
    (() => { const v = dayView({ tasks: [], completed: {}, goals, filter: null, t }); return v.done === 0 && v.tasks.length === 0 && Object.keys(v.perGoal).length === 0; })());
}

// ---- goals ----
{
  check('colour slots are the five palette goals', goalColorAt(0) === 'var(--goal-1)' && goalColorAt(4) === 'var(--goal-5)');
  check('a sixth goal wraps round', goalColorAt(GOAL_SLOTS) === 'var(--goal-1)');
  check('and a negative slot does not escape the palette', goalColorAt(-1) === 'var(--goal-5)');
  const list = [{ id: 'a' }, { id: 'b' }, { id: 'c', colorSlot: 0 }];
  check('a goal\'s colour is its place in the list', colorOf(list, list[1]) === 'var(--goal-2)');
  check('unless it was cycled by hand', colorOf(list, list[2]) === 'var(--goal-1)');
  check('no goal is muted', colorOf(list, null) === NO_GOAL_COLOR && colorOf(list, { id: null }) === NO_GOAL_COLOR);
  check('a goal not in the list takes the first slot', colorOf(list, { id: 'zz' }) === 'var(--goal-1)');
  check('goals are found by id', goalById(list, 'b') === list[1] && goalById(list, 'nope') === undefined);
  check('achieved means it has a date', isAchieved({ achievedDate: '2026-01-01' }) && !isAchieved({ achievedDate: null }) && !isAchieved(undefined));
  check('a goal with no kind is ongoing', !isProject({}) && isProject({ kind: 'project' }) && !isProject(null));
}

console.log(`\n${pass}/${pass + fail} passed`);
if (fail) process.exitCode = 1;
