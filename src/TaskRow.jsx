import React, { useRef } from 'react';
import { Check, CornerDownRight, MoreVertical, Repeat } from 'lucide-react';
import { GoalIcon, hasGoalIcon } from './goalIcons';
import { fromDateStr, formatShortDate } from './dates';

// One task on the day page: the box, the name, what it belongs to and when, and a menu.
// `goal` arrives with its colour on it — stored goals carry no colour of their own.

export default function TaskRow({ task, goal, completed, hideGoal, t, locale, menuOpen, onToggleMenu, onCloseMenu, onToggleComplete, onEdit, onSkipToday, onStopRepeating, onDelete }) {
  const boxRef = useRef(null);
  // The star flies from the checkbox whichever half of the row you tapped — the box is
  // the thing you just filled in, so it reads as the source wherever the finger landed.
  const toggle = () => onToggleComplete(boxRef.current ? boxRef.current.getBoundingClientRect() : null);

  return (
    <div className="dt-task-row">
      {/* The tick inherits currentColor from .dt-checkbox so it stays legible on
          whatever the theme uses for a filled control. */}
      <div ref={boxRef} className={`dt-checkbox ${completed ? 'checked' : ''}`} onClick={toggle}>
        {completed && <Check size={13} color="currentColor" strokeWidth={3} />}
      </div>
      <div className="dt-task-main" onClick={toggle}>
        <div className={`dt-task-name ${completed ? 'done' : ''}`}>{task.name}</div>
        <div className="dt-task-meta">
          {task.time && <span className="dt-time-badge">{task.time}</span>}
          {goal && !hideGoal && (
            <span className="dt-goal-chip">
              {hasGoalIcon(goal.icon)
                ? <GoalIcon icon={goal.icon} size={11} color={goal.color} />
                : <span className="dt-goal-chip-dot" style={{ background: goal.color }} />}
              {goal.name}
            </span>
          )}
          {task.isRecurring && <Repeat size={11} className="dt-repeat-icon" />}
          {task.carryOver && <CornerDownRight size={11} className="dt-repeat-icon" />}
          {task.carriedFrom && <span className="dt-meta-note">{t('task.carriedFrom', { date: formatShortDate(fromDateStr(task.carriedFrom), locale) })}</span>}
        </div>
      </div>
      <button className="dt-menu-btn" onClick={onToggleMenu}><MoreVertical size={18} /></button>
      {menuOpen && (
        <>
          <div className="dt-menu-overlay" onClick={onCloseMenu} />
          <div className="dt-menu">
            <button className="dt-menu-item" onClick={onEdit}>{t('common.edit')}</button>
            {task.isRecurring ? (
              <>
                <button className="dt-menu-item" onClick={onSkipToday}>{t('task.skipToday')}</button>
                <button className="dt-menu-item danger" onClick={onStopRepeating}>{t('task.stopRepeating')}</button>
              </>
            ) : (
              <button className="dt-menu-item danger" onClick={onDelete}>{t('common.delete')}</button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
