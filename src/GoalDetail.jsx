import React, { useState } from 'react';
import {
  Check, ChevronDown, ChevronLeft, MoreVertical, Pencil, Plus, RotateCcw, Sparkles, Trash2, Trophy,
} from 'lucide-react';
import { useLang } from './i18n/LanguageProvider';
import { GoalIcon } from './goalIcons';
import { fromDateStr, formatShortDate } from './dates';
import { summarizeRepeat } from './schedule';
import { NO_GOAL_ID, NO_GOAL_COLOR } from './goals';

// One goal, opened from Settings: its kind, whether it can be achieved, what repeats
// under it, its templates, and the history of everything done for it. `goalId` may be
// NO_GOAL_ID, for "Others" — the tasks with no goal we can find.
//
// It takes the goals and tasks hooks and asks them directly, rather than being handed
// some forty props of state that all lived in Ledger. The task form is the one thing it
// cannot open itself, because the sheet sits over this one: `onAddTask` and
// `onEditTask` ask Ledger to open it.
export default function GoalDetail({ goalId, goals, tasks, onBack, onAddTask, onEditTask }) {
  const { t, locale, weekdayAbbr } = useLang();
  const { todayStr } = tasks;
  const shortDate = (ds) => formatShortDate(fromDateStr(ds), locale);
  const [openGroups, setOpenGroups] = useState({});
  const toggleGroup = (key) => setOpenGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  const [openMenu, setOpenMenu] = useState(null);
  const closeMenu = () => setOpenMenu(null);
  const [renaming, setRenaming] = useState(null);

  const isNoGoal = goalId === NO_GOAL_ID;
  const stored = isNoGoal ? null : goals.byId(goalId);
  const goal = isNoGoal ? { id: null, name: t('common.others'), color: NO_GOAL_COLOR } : goals.withColor(stored);
  const goalKind = !isNoGoal && goals.isProject(stored) ? 'project' : 'ongoing';
  const achievedDate = isNoGoal ? null : (stored || {}).achievedDate;
  const canAchieve = !isNoGoal && tasks.canAchieve(stored);

  // "Others" means "no goal we can find" — the same rule the day page groups by — so a
  // task whose goal was deleted is reachable here instead of belonging nowhere.
  const belongs = (item) => (isNoGoal ? !goals.byId(item.goalId) : (item.goalId || null) === goalId);
  const recurringTasks = tasks.recurring.filter((r) => belongs(r) && (!r.endDate || r.endDate >= todayStr));
  const presetTasks = tasks.presets.filter(belongs);

  // Every time a task ran, folded into one row per activity. The history arrives sorted
  // newest first, so insertion order already puts the most recent group at the top and
  // each group's own instances in date order — no second sort needed.
  const historyGroups = [];
  const groupIndex = new Map();
  tasks.historyOf(belongs).forEach((row) => {
    const key = String(row.name || '').trim().toLowerCase();
    if (!groupIndex.has(key)) {
      groupIndex.set(key, historyGroups.length);
      historyGroups.push({ key, name: row.name, rows: [] });
    }
    historyGroups[groupIndex.get(key)].rows.push(row);
  });

  const commitRename = () => {
    goals.rename(goalId, renaming);
    setRenaming(null);
  };

  return (
    <div>
      <div className="dt-goal-detail-head">
        <button className="dt-icon-btn" onClick={onBack}><ChevronLeft size={20} /></button>
        {isNoGoal ? (
          <span className="dt-goal-badge-btn" style={{ background: goal.color }} />
        ) : (
          <button className="dt-goal-badge-btn" style={{ background: goal.color }} onClick={() => goals.cycleColor(goalId)} title={t('manage.changeColour')}>
            <GoalIcon icon={goal.icon} size={14} color="currentColor" />
          </button>
        )}
        {!isNoGoal && renaming !== null ? (
          <input
            autoFocus
            className="dt-goal-name-input"
            style={{ fontSize: 17, fontFamily: 'var(--font-display)', fontWeight: 600 }}
            value={renaming}
            onChange={(e) => setRenaming(e.target.value)}
            onBlur={commitRename}
            onKeyDown={(e) => { if (e.key === 'Enter') commitRename(); if (e.key === 'Escape') setRenaming(null); }}
          />
        ) : (
          <div
            className="dt-goal-detail-name"
            style={{ cursor: isNoGoal ? 'default' : 'pointer' }}
            onClick={isNoGoal ? undefined : () => setRenaming(goal.name)}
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
                onClick={() => goals.setKind(goalId, k)}
              >{t(k === 'ongoing' ? 'goal.kindOngoing' : 'goal.kindProject')}</button>
            ))}
          </div>
          <div className="dt-kind-hint">{t('goal.kindHint')}</div>

          {/* Achieving is gated on there being nothing outstanding, so this is an offer
              that appears rather than a button you can press at any time. */}
          {canAchieve && (
            <button className="dt-achieve-prompt" onClick={() => goals.achieve(goalId)}>
              <Sparkles size={16} color="var(--accent)" />
              {t('goal.stepsDone')}
            </button>
          )}
          {achievedDate && (
            <div className="dt-achieved-banner">
              <Trophy size={16} color="var(--accent)" />
              <span className="when">{t('goal.achievedOn', { date: shortDate(achievedDate) })}</span>
              <button className="dt-preset-btn" style={{ marginLeft: 'auto', flex: 'none', padding: '6px 10px' }} onClick={() => goals.reopen(goalId)}>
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
              <button
                className="dt-icon-btn"
                onClick={() => onEditTask({
                  id: r.id, name: r.name, time: r.time, goalId: r.goalId, freq: r.freq, days: r.days,
                  monthDays: r.monthDays, createdDate: r.createdDate, endDate: r.endDate, isRecurring: true,
                }, { presetMode: true })}
              ><Pencil size={15} /></button>
              <button className="dt-icon-btn" onClick={() => tasks.deleteRecurring(r.id)}><Trash2 size={15} /></button>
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

      {/* Presets are templates, so they stay listed however often they are used — the old
          screen hid a preset as soon as a day row matched it, which made the thing you
          reach for most often the one thing you could not see. */}
      <div className="dt-section-label">{t('manage.readyToAdd')}</div>
      {presetTasks.length === 0 && <div className="dt-empty-manage" style={{ padding: '8px 0' }}>{t('common.noneYet')}</div>}
      {presetTasks.map((p) => {
        const onToday = tasks.presetIsOnToday(p);
        return (
          <div key={p.id} className="dt-template-row">
            <div className="dt-template-row-main">
              <div className="dt-template-row-name">{p.name}</div>
              {p.time && <span className="dt-time-badge">{p.time}</span>}
            </div>
            <button
              className={`dt-add-today-btn ${onToday ? 'on' : ''}`}
              disabled={onToday}
              onClick={() => tasks.addPresetToToday(p)}
            >
              {onToday ? <><Check size={13} strokeWidth={3} /> {t('manage.onToday')}</> : <><Plus size={13} /> {t('manage.addToToday')}</>}
            </button>
            <button
              className="dt-icon-btn"
              onClick={() => onEditTask({ id: p.id, name: p.name, time: p.time, goalId: p.goalId, isRecurring: false }, { presetMode: true })}
            ><Pencil size={15} /></button>
            <button className="dt-icon-btn" onClick={() => tasks.deletePreset(p.id)}><Trash2 size={15} /></button>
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
          const isPreset = !!tasks.findMatchingPreset(row);
          const menuKey = `${row.dateStr}-${row.id}`;
          return (
            <div key={menuKey} className={`dt-history-instance ${single ? 'flat' : ''}`} style={{ position: 'relative' }}>
              <div className={`dt-checkbox ${row.completed ? 'checked' : ''}`} style={{ width: 18, height: 18 }} onClick={() => tasks.toggleComplete(row.dateStr, row.id)}>
                {row.completed && <Check size={11} color="currentColor" strokeWidth={3} />}
              </div>
              {single && <div className="dt-history-instance-name">{row.name}</div>}
              <span className="dt-history-when">{shortDate(row.dateStr)}</span>
              {row.time && <span className="dt-time-badge">{row.time}</span>}
              {!row.completed && <span className="dt-notdone-chip">{t('manage.notDone')}</span>}
              <button className="dt-menu-btn" style={{ marginLeft: 'auto' }} onClick={() => setOpenMenu(openMenu === menuKey ? null : menuKey)}><MoreVertical size={16} /></button>
              {openMenu === menuKey && (
                <>
                  <div className="dt-menu-overlay" onClick={closeMenu} />
                  <div className="dt-menu">
                    {/* Edit and delete act on where the task is stored, which is not where
                        a carried task is shown — hence sourceDateStr rather than dateStr. */}
                    <button
                      className="dt-menu-item"
                      onClick={() => {
                        closeMenu();
                        onEditTask({
                          id: row.id, name: row.name, time: row.time, goalId: row.goalId, carryOver: row.carryOver, isRecurring: false,
                        }, { presetMode: false, dateStr: row.sourceDateStr });
                      }}
                    >{t('common.edit')}</button>
                    <button className="dt-menu-item" onClick={() => { tasks.togglePresetForTask(row); closeMenu(); }}>
                      {t(isPreset ? 'manage.unmakePreset' : 'manage.makePreset')}
                    </button>
                    <button className="dt-menu-item danger" onClick={() => { tasks.deleteOneOff(row.sourceDateStr, row.id); closeMenu(); }}>{t('common.delete')}</button>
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
        <button
          className="dt-preset-btn"
          style={{ width: '100%', marginTop: 14, padding: '10px' }}
          // Under "Others" this adds a preset with no goal; under a goal, a task on today.
          onClick={() => onAddTask({ goalId: isNoGoal ? null : goalId, repeats: false, presetMode: isNoGoal, dateStr: todayStr })}
        >
          <Plus size={14} /> {t('manage.addTask')}
        </button>
      )}
    </div>
  );
}
