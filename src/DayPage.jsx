import React, { useState } from 'react';
import { Plus, ChevronLeft, ChevronRight, CalendarDays, Flame } from 'lucide-react';
import { useLang } from './i18n/LanguageProvider';
import Pixel from './Pixel';
import ProgressBar from './ProgressBar';
import TaskRow from './TaskRow';
import { GoalIcon, hasGoalIcon } from './goalIcons';
import { toDateStr, fromDateStr, addDays, startOfWeek, formatHeadline } from './dates';
import { PIXEL_STAR_SMALL } from './pixels';
import { NO_GOAL_ID, NO_GOAL_COLOR } from './goals';

// The Day tab: the goal filters, the date and the week strip, then the day's progress,
// the streak and the tasks.
//
// Which day is open and which goal it is filtered to live in Ledger rather than here,
// so they are still as you left them when you come back from another tab. `view` is
// dayView() for that day and filter, which Ledger works out anyway for the header's
// mascot. `tasks` and `goals` are the hooks.
export default function DayPage({
  view, dateStr, onPickDate, filter, onFilter, onOpenCalendar, tasks, goals, faceSprite, starsToday, onTick, onAddTask,
  onEditTask,
}) {
  const { t, locale, weekdayLetters } = useLang();
  const { todayStr, streak } = tasks;
  // One row's menu at a time.
  const [openMenu, setOpenMenu] = useState(null);
  const closeMenu = () => setOpenMenu(null);

  const weekAnchor = startOfWeek(fromDateStr(dateStr));
  const weekDates = Array.from({ length: 7 }, (_, i) => toDateStr(addDays(weekAnchor, i)));
  const headline = formatHeadline(fromDateStr(dateStr), locale);
  const completed = tasks.getDay(dateStr).completed;
  const shiftWeek = (n) => onPickDate(toDateStr(addDays(fromDateStr(dateStr), n * 7)));
  const filterName = filter
    ? (filter === NO_GOAL_ID ? t('common.others') : (goals.byId(filter) || {}).name)
    : null;
  const others = view.perGoal[NO_GOAL_ID];

  return (
    <>
      {/* The goal filters, the date and the week strip belong to the day and only to it;
          the brand, the star count and the gear stay on every tab, above. */}
      <div className="dt-header">
        <div className="dt-goals-row">
          {/* Only goals with something on this day, so a pile of long-term projects
              doesn't crowd the row. The active filter stays visible even once its count
              drops to zero, otherwise you'd have no way to switch it off. */}
          {goals.list.filter((g) => view.perGoal[g.id] || filter === g.id).map((g) => {
            const active = filter === g.id;
            const count = view.perGoal[g.id];
            return (
              <div
                key={g.id}
                className={`dt-goal-pill ${active ? 'active' : ''}`}
                onClick={() => onFilter(active ? null : g.id)}
              >
                {hasGoalIcon(g.icon) ? (
                  <span className="dt-goal-icon">
                    <GoalIcon icon={g.icon} size={13} color={active ? 'var(--bg)' : goals.color(g)} />
                  </span>
                ) : (
                  <span className="dt-goal-dot" style={{ background: active ? 'var(--bg)' : goals.color(g) }} />
                )}
                {g.name}
                {count && <span className="dt-goal-count">{count.done}/{count.total}</span>}
              </div>
            );
          })}
          <div
            className={`dt-goal-pill ${filter === NO_GOAL_ID ? 'active' : ''}`}
            onClick={() => onFilter(filter === NO_GOAL_ID ? null : NO_GOAL_ID)}
          >
            <span className="dt-goal-dot" style={{ background: filter === NO_GOAL_ID ? 'var(--bg)' : NO_GOAL_COLOR }} />
            {t('common.others')}
            {others && <span className="dt-goal-count">{others.done}/{others.total}</span>}
          </div>
        </div>

        <div className="dt-date-row">
          <div className="dt-date-headline" onClick={onOpenCalendar}>{headline}</div>
          {dateStr !== todayStr && (
            <button className="dt-today-btn" onClick={() => onPickDate(todayStr)}>
              <CalendarDays size={12} /> {t('common.today')}
            </button>
          )}
        </div>

        <div className="dt-week-strip">
          <button className="dt-week-arrow" onClick={() => shiftWeek(-1)}>
            <ChevronLeft size={18} />
          </button>
          {weekDates.map((ds, i) => {
            const dTasks = tasks.getTasksForDate(ds);
            const day = tasks.getDay(ds);
            const hasTasks = dTasks.length > 0;
            const dDone = dTasks.filter((x) => day.completed[x.id]).length;
            const allComplete = hasTasks && dDone === dTasks.length;
            // --p drives the dot's conic-gradient, turning it into a tiny progress ring:
            // slate when untouched, gold once finished.
            const pct = hasTasks ? Math.round((dDone / dTasks.length) * 100) : 0;
            return (
              <button
                key={ds}
                className={`dt-day-tab ${ds === dateStr ? 'selected' : ''} ${ds === todayStr ? 'today' : ''}`}
                onClick={() => onPickDate(ds)}
              >
                <span className="letter">{weekdayLetters[i]}</span>
                <span className="num">{fromDateStr(ds).getDate()}</span>
                <span
                  className={`dt-tab-indicator ${allComplete ? 'complete' : hasTasks ? 'has-tasks' : ''}`}
                  style={{ '--p': pct }}
                />
              </button>
            );
          })}
          <button className="dt-week-arrow" onClick={() => shiftWeek(1)}>
            <ChevronRight size={18} />
          </button>
        </div>
      </div>

      <ProgressBar done={view.done} total={view.tasks.length} scopeLabel={filterName} />

      {/* Only on today. The streak is about today whichever day you're looking at, so
          showing it while you browse last Tuesday would read as a fact about that day. */}
      {dateStr === todayStr && streak.current > 0 && (
        <div className={`dt-streak-line ${streak.includesToday ? 'live' : 'open'}`}>
          <Flame size={14} />
          <span className="count">{t('streak.days', { n: streak.current })}</span>
          {!streak.includesToday && <span className="hint">· {t('streak.keepGoing')}</span>}
        </div>
      )}

      <StarsToday today={starsToday} t={t} />

      <div className="dt-body">
        {view.tasks.length === 0 && (
          <div className="dt-empty-state">
            <div className="dt-empty-mascot">
              <Pixel sprite={faceSprite} size={76} label={t('game.faceAria')} />
            </div>
            <div className="headline">{t('task.emptyHeadline')}</div>
            <div>{t('task.emptyBody', { date: headline })}</div>
          </div>
        )}

        {/* `task`, not `t` — `t` is the translate function in this scope. */}
        {view.sections.map((section) => (
          <div key={section.key}>
            <div className="dt-section-label dt-section-label-row">
              {section.goal && (hasGoalIcon(section.goal.icon)
                ? <GoalIcon icon={section.goal.icon} size={11} color={goals.color(section.goal)} />
                : <span className="dt-goal-dot" style={{ background: goals.color(section.goal), width: 6, height: 6 }} />)}
              {section.key === NO_GOAL_ID && (
                <span className="dt-goal-dot" style={{ background: NO_GOAL_COLOR, width: 6, height: 6 }} />
              )}
              {section.label}
            </div>
            {section.tasks.map((task) => (
              <TaskRow
                key={task.id}
                task={task}
                t={t}
                locale={locale}
                goal={goals.withColor(goals.byId(task.goalId))}
                // Inside a goal section the heading already names the goal, so repeating
                // it on every row is noise. The timed section mixes goals, so it keeps
                // the chip.
                hideGoal={!!section.goal}
                completed={!!completed[task.id]}
                menuOpen={openMenu === task.id}
                onToggleMenu={() => setOpenMenu(openMenu === task.id ? null : task.id)}
                onCloseMenu={closeMenu}
                onToggleComplete={(fromRect) => onTick(dateStr, task.id, fromRect)}
                // A carried task is edited where it is stored, not on the day it is shown.
                onEdit={() => { closeMenu(); onEditTask(task, task.carriedFrom ? { dateStr: task.carriedFrom } : {}); }}
                onSkipToday={() => { tasks.skipToday(dateStr, task.id); closeMenu(); }}
                onStopRepeating={() => { tasks.stopRepeating(task.id, dateStr); closeMenu(); }}
                onDelete={() => { tasks.deleteOneOff(dateStr, task.id); closeMenu(); }}
              />
            ))}
          </div>
        ))}
      </div>

      <button className="dt-fab" onClick={() => onAddTask()}><Plus size={26} /></button>
    </>
  );
}

// Today's stars against today's limit: a slot per star a day can earn — filled as they
// are earned, open while there are more to earn, and struck through when one is taken
// back for a task unticked after its star was spent. On every day you look at, not only
// today's page, because ticking last week's tasks still earns today's stars.
function StarsToday({ today, t }) {
  if (!today) return null;
  const { earned, limit, max, takenBack, tomorrowLimit } = today;
  const notes = [];
  if (takenBack > 0) notes.push(t('stars.takenToday', { n: takenBack }));
  else if (limit > 0 && earned >= limit) notes.push(t('stars.full'));
  if (tomorrowLimit < max) notes.push(t('stars.takenTomorrow', { n: max - tomorrowLimit }));
  return (
    <div className={`dt-stars-line ${limit > 0 && earned >= limit ? 'full' : ''}`}>
      <span className="slots" aria-hidden="true">
        {Array.from({ length: max }, (_, i) => {
          const state = i < earned ? 'earned' : i < limit ? 'open' : 'taken';
          return (
            <span key={i} className={`slot ${state}`} data-slot={state}>
              <Pixel sprite={PIXEL_STAR_SMALL} size={12} />
            </span>
          );
        })}
      </span>
      <span className="count">{t('stars.today', { n: earned, max: limit })}</span>
      {notes.map((note) => <span key={note} className="hint">· {note}</span>)}
    </div>
  );
}
