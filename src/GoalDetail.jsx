import React, { useState } from 'react';
import {
  Check, ChevronDown, ChevronLeft, MoreVertical, Pencil, Plus, RotateCcw, Sparkles, Trash2, Trophy,
} from 'lucide-react';
import { GoalIcon } from './goalIcons';
import { fromDateStr, formatShortDate } from './dates';
import { summarizeRepeat } from './schedule';

// One goal, opened from Settings: its kind, whether it can be achieved, what repeats
// under it, its templates, and the history of everything done for it.
//
// Every action arrives as a prop, because every piece of state it acts on belongs to
// Ledger. That is also why there are so many of them — see the README's note on
// Ledger.jsx for where that is headed.

export default function GoalDetail({
  goal, isNoGoal, goalKind, achievedDate, canAchieve, onSetKind, onAchieve, onReopen,
  todayStr, t, locale, weekdayAbbr, recurringTasks, dayTaskRows, presetTasks, findMatchingPreset, onTogglePresetForTask, onToggleTaskComplete,
  onAddPresetToToday, presetIsOnToday,
  openMenuTaskId, onToggleRowMenu, onCloseRowMenu, onEditTaskInstance, onDeleteTaskInstance,
  editingGoalId, editingGoalName, setEditingGoalName,
  onBack, onCycleColor, onStartRename, onCommitRename, onCancelRename,
  onEditRecurring, onDeleteRecurring,
  onEditPreset, onDeletePreset, onAddPreset,
}) {
  const shortDate = (ds) => formatShortDate(fromDateStr(ds), locale);
  const [openGroups, setOpenGroups] = useState({});
  const toggleGroup = (key) => setOpenGroups((prev) => ({ ...prev, [key]: !prev[key] }));

  // Every time a task ran, folded into one row per activity. dayTaskRows arrives sorted
  // newest first, so insertion order already puts the most recent group at the top and
  // each group's own instances in date order — no second sort needed.
  const historyGroups = [];
  const groupIndex = new Map();
  dayTaskRows.forEach((row) => {
    const key = String(row.name || '').trim().toLowerCase();
    if (!groupIndex.has(key)) {
      groupIndex.set(key, historyGroups.length);
      historyGroups.push({ key, name: row.name, rows: [] });
    }
    historyGroups[groupIndex.get(key)].rows.push(row);
  });

  return (
    <div>
      <div className="dt-goal-detail-head">
        <button className="dt-icon-btn" onClick={onBack}><ChevronLeft size={20} /></button>
        {isNoGoal ? (
          <span className="dt-goal-badge-btn" style={{ background: goal.color }} />
        ) : (
          <button className="dt-goal-badge-btn" style={{ background: goal.color }} onClick={onCycleColor} title={t('manage.changeColour')}>
            <GoalIcon icon={goal.icon} size={14} color="currentColor" />
          </button>
        )}
        {!isNoGoal && editingGoalId === goal.id ? (
          <input
            autoFocus
            className="dt-goal-name-input"
            style={{ fontSize: 17, fontFamily: 'var(--font-display)', fontWeight: 600 }}
            value={editingGoalName}
            onChange={(e) => setEditingGoalName(e.target.value)}
            onBlur={onCommitRename}
            onKeyDown={(e) => { if (e.key === 'Enter') onCommitRename(); if (e.key === 'Escape') onCancelRename(); }}
          />
        ) : (
          <div
            className="dt-goal-detail-name"
            style={{ cursor: isNoGoal ? 'default' : 'pointer' }}
            onClick={isNoGoal ? undefined : onStartRename}
          >{goal.name}</div>
        )}
        {achievedDate && <span className="dt-done-badge"><Check size={10} strokeWidth={3} /> {t('goal.achieved')}</span>}
      </div>

      {!isNoGoal && (
        <>
          <div className="dt-segmented">
            {['ongoing', 'project'].map((k) => (
              <button
                key={k}
                className={`dt-segmented-btn ${goalKind === k ? 'active' : ''}`}
                onClick={() => onSetKind(k)}
              >{t(k === 'ongoing' ? 'goal.kindOngoing' : 'goal.kindProject')}</button>
            ))}
          </div>
          <div className="dt-kind-hint">{t('goal.kindHint')}</div>

          {/* Achieving is gated on there being nothing outstanding, so this is an
              offer that appears rather than a button you can press at any time. */}
          {canAchieve && (
            <button className="dt-achieve-prompt" onClick={onAchieve}>
              <Sparkles size={16} color="var(--accent)" />
              {t('goal.stepsDone')}
            </button>
          )}
          {achievedDate && (
            <div className="dt-achieved-banner">
              <Trophy size={16} color="var(--accent)" />
              <span className="when">{t('goal.achievedOn', { date: formatShortDate(fromDateStr(achievedDate), locale) })}</span>
              <button className="dt-preset-btn" style={{ marginLeft: 'auto', flex: 'none', padding: '6px 10px' }} onClick={onReopen}>
                <RotateCcw size={13} /> {t('goal.reopen')}
              </button>
            </div>
          )}
        </>
      )}

      <div className="dt-section-label" style={{ margin: '0 0 8px' }}>{t('manage.repeatedSection')}</div>
      {recurringTasks.length === 0 && <div className="dt-empty-manage" style={{ padding: '8px 0' }}>{t('common.noneYet')}</div>}
      {recurringTasks.map((r) => (
        <div key={r.id} className="dt-recurring-row">
          <div className="dt-recurring-top">
            <div className="dt-recurring-name">{r.name}</div>
            <div className="dt-recurring-actions">
              <button className="dt-icon-btn" onClick={() => onEditRecurring(r)}><Pencil size={15} /></button>
              <button className="dt-icon-btn" onClick={() => onDeleteRecurring(r.id)}><Trash2 size={15} /></button>
            </div>
          </div>
          <div className="dt-recurring-meta">
            <span>{summarizeRepeat(r, t, weekdayAbbr, locale)}</span>
            {r.time && <span className="dt-time-badge">{r.time}</span>}
            {r.createdDate > todayStr && <span>{t('manage.fromDate', { date: shortDate(r.createdDate) })}</span>}
            {r.endDate && <span>{t('manage.untilDate', { date: shortDate(r.endDate) })}</span>}
          </div>
        </div>
      ))}

      {/* Presets are templates, so they stay listed however often they are used — the
          old screen hid a preset as soon as a day row matched it, which made the thing
          you reach for most often the one thing you could not see. */}
      <div className="dt-section-label">{t('manage.readyToAdd')}</div>
      {presetTasks.length === 0 && <div className="dt-empty-manage" style={{ padding: '8px 0' }}>{t('common.noneYet')}</div>}
      {presetTasks.map((p) => {
        const onToday = presetIsOnToday(p);
        return (
          <div key={p.id} className="dt-template-row">
            <div className="dt-template-row-main">
              <div className="dt-template-row-name">{p.name}</div>
              {p.time && <span className="dt-time-badge">{p.time}</span>}
            </div>
            <button
              className={`dt-add-today-btn ${onToday ? 'on' : ''}`}
              disabled={onToday}
              onClick={() => onAddPresetToToday(p)}
            >
              {onToday ? <><Check size={13} strokeWidth={3} /> {t('manage.onToday')}</> : <><Plus size={13} /> {t('manage.addToToday')}</>}
            </button>
            <button className="dt-icon-btn" onClick={() => onEditPreset(p)}><Pencil size={15} /></button>
            <button className="dt-icon-btn" onClick={() => onDeletePreset(p.id)}><Trash2 size={15} /></button>
          </div>
        );
      })}

      {/* A log of days a thing happened, not a to-do list: no strike-through, because
          "Laundry, crossed out" reads as finished forever when it is due again next week. */}
      <div className="dt-section-label">{t('manage.history')}</div>
      {historyGroups.length === 0 && <div className="dt-empty-manage" style={{ padding: '8px 0' }}>{t('common.noneYet')}</div>}
      {historyGroups.map((group) => {
        const notDone = group.rows.filter((row) => !row.completed).length;
        const single = group.rows.length === 1;
        const open = single || !!openGroups[group.key];

        const instanceRow = (row) => {
          const isPreset = !!findMatchingPreset(row);
          const menuKey = `${row.dateStr}-${row.id}`;
          return (
            <div key={menuKey} className={`dt-history-instance ${single ? 'flat' : ''}`} style={{ position: 'relative' }}>
              <div className={`dt-checkbox ${row.completed ? 'checked' : ''}`} style={{ width: 18, height: 18 }} onClick={() => onToggleTaskComplete(row)}>
                {row.completed && <Check size={11} color="currentColor" strokeWidth={3} />}
              </div>
              {single && <div className="dt-history-instance-name">{row.name}</div>}
              <span className="dt-history-when">{shortDate(row.dateStr)}</span>
              {row.time && <span className="dt-time-badge">{row.time}</span>}
              {!row.completed && <span className="dt-notdone-chip">{t('manage.notDone')}</span>}
              <button className="dt-menu-btn" style={{ marginLeft: 'auto' }} onClick={() => onToggleRowMenu(menuKey)}><MoreVertical size={16} /></button>
              {openMenuTaskId === menuKey && (
                <>
                  <div className="dt-menu-overlay" onClick={onCloseRowMenu} />
                  <div className="dt-menu">
                    <button className="dt-menu-item" onClick={() => onEditTaskInstance(row)}>{t('common.edit')}</button>
                    <button className="dt-menu-item" onClick={() => { onTogglePresetForTask(row); onCloseRowMenu(); }}>
                      {t(isPreset ? 'manage.unmakePreset' : 'manage.makePreset')}
                    </button>
                    <button className="dt-menu-item danger" onClick={() => onDeleteTaskInstance(row)}>{t('common.delete')}</button>
                  </div>
                </>
              )}
            </div>
          );
        };

        // One instance needs no folding, so it renders as a plain dated row.
        if (single) return <div key={group.key} className="dt-history-group">{instanceRow(group.rows[0])}</div>;

        return (
          <div key={group.key} className="dt-history-group">
            <button className="dt-history-header" onClick={() => toggleGroup(group.key)}>
              <ChevronDown size={14} style={{ transform: open ? 'none' : 'rotate(-90deg)', flexShrink: 0 }} />
              <span className="dt-history-name">{group.name}</span>
              <span className="dt-history-summary">
                {t('manage.historySummary', { n: group.rows.length, date: shortDate(group.rows[0].dateStr) })}
                {notDone > 0 && <span className="sep"> · {t('manage.notDoneCount', { n: notDone })}</span>}
              </span>
            </button>
            {open && group.rows.map(instanceRow)}
          </div>
        );
      })}

      {achievedDate ? (
        <div className="dt-hint" style={{ margin: '14px 0 0' }}>{t('goal.lockedHint')}</div>
      ) : (
        <button className="dt-preset-btn" style={{ width: '100%', marginTop: 14, padding: '10px' }} onClick={onAddPreset}>
          <Plus size={14} /> {t('manage.addTask')}
        </button>
      )}
    </div>
  );
}
