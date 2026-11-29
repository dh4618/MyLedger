import React, { useState } from 'react';
import { X } from 'lucide-react';
import { useLang } from './i18n/LanguageProvider';
import { GoalIcon, hasGoalIcon } from './goalIcons';
import { genId } from './ids';
import { ALL_DAYS, WEEKDAY_ORDER, MONTH_DAYS, isMonthly, monthDaysOf } from './schedule';

// The add/edit task sheet.
//
// A draft is what opening it needs to know: add or edit, whether it is editing a
// template (a repeat or a preset, from a goal's page) rather than a day's task, whether
// the repeats switch is locked, which day it is for, and the form's starting values.
// newTask and editTask make one; the sheet keeps its own copy of the form from there,
// and hands the finished form to `onSave`, which says whether it was fit to save.

export function newTask({ goalId = null, repeats = false, presetMode = false, lockRepeats = false, dateStr, todayStr }) {
  return {
    key: genId(),
    mode: 'add', presetMode, lockRepeats, dateStr,
    form: {
      id: null, name: '', repeats, hasTime: false, time: '09:00', goalId,
      freq: 'weekly', days: [...ALL_DAYS],
      // Seeded from the day being viewed: switching to monthly while looking at the 1st
      // should already mean "the 1st", not make you hunt for it in the grid.
      monthDays: [Number(dateStr.slice(8, 10))],
      startDate: todayStr, endDate: '', saveAsPreset: false, carryOver: false,
    },
  };
}

export function editTask(task, { presetMode = false, dateStr }) {
  return {
    key: genId(),
    mode: 'edit',
    presetMode,
    lockRepeats: false,
    dateStr,
    form: {
      id: task.id,
      name: task.name,
      repeats: task.isRecurring,
      hasTime: !!task.time,
      time: task.time || '09:00',
      goalId: task.goalId || null,
      freq: isMonthly(task) ? 'monthly' : 'weekly',
      days: task.days ? [...task.days] : [...ALL_DAYS],
      monthDays: [...monthDaysOf(task)],
      startDate: task.createdDate || '',
      endDate: task.endDate || '',
      saveAsPreset: false,
      carryOver: !!task.carryOver,
    },
  };
}

// `goals` is the useGoals hook, `presets` the stored presets (for the quick-add row).
export default function TaskForm({ draft, goals, presets, onSave, onClose }) {
  const { t, weekdayLetters } = useLang();
  const { mode, presetMode, lockRepeats } = draft;
  const [form, setFormState] = useState(draft.form);
  // Most of the form's controls change a field or two and leave the rest. The updater
  // form, so two changes in the same event cannot overwrite each other.
  const setForm = (patch) => setFormState((f) => ({ ...f, ...patch }));
  // Shared by the weekday chips and the day-of-month grid: both keep at least one
  // selection, since a repeat that matches nothing would just be an invisible task.
  const toggleIn = (field, value) => setFormState((f) => {
    const cur = f[field];
    if (cur.includes(value)) {
      if (cur.length === 1) return f;
      return { ...f, [field]: cur.filter((x) => x !== value) };
    }
    return { ...f, [field]: [...cur, value] };
  });
  const goalPresets = presets.filter((p) => p.goalId === form.goalId);

  return (
    <div className="dt-modal-overlay" onClick={onClose}>
      <div className="dt-modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="dt-modal-title">
          {mode === 'add' ? t('task.new') : t('task.edit')}
          <button className="dt-icon-btn" onClick={onClose}><X size={20} /></button>
        </div>

        <div className="dt-field">
          <label className="dt-field-label">{t('task.label')}</label>
          <input
            autoFocus
            className="dt-input"
            placeholder={t('task.placeholder')}
            value={form.name}
            onChange={(e) => setForm({ name: e.target.value })}
          />
        </div>

        {!(mode === 'add' && lockRepeats) && (
          <div className="dt-field">
            <label className="dt-field-label">{t('task.repeatsLabel')}</label>
            {mode === 'add' ? (
              <div className="dt-segmented">
                <button
                  className={`dt-segmented-btn ${!form.repeats ? 'active' : ''}`}
                  onClick={() => setForm({ repeats: false })}
                >{presetMode ? t('task.oneOff') : t('task.justToday')}</button>
                <button
                  className={`dt-segmented-btn ${form.repeats ? 'active' : ''}`}
                  onClick={() => setForm({ repeats: true })}
                >{presetMode ? t('task.repeated') : t('task.repeats')}</button>
              </div>
            ) : (
              <div className="dt-hint" style={{ marginTop: 0 }}>
                {form.repeats ? t('task.lockedRepeating') : t('task.lockedOneOff')}
              </div>
            )}
          </div>
        )}

        {form.repeats && (
          <div className="dt-field">
            <label className="dt-field-label">{t('task.repeatEvery')}</label>
            <div className="dt-segmented" style={{ marginBottom: 10 }}>
              {['weekly', 'monthly'].map((fq) => (
                <button
                  key={fq}
                  className={`dt-segmented-btn ${form.freq === fq ? 'active' : ''}`}
                  onClick={() => setForm({ freq: fq })}
                >{t(fq === 'weekly' ? 'task.freqWeekly' : 'task.freqMonthly')}</button>
              ))}
            </div>

            {form.freq === 'monthly' ? (
              <>
                <div className="dt-subfield-label">{t('task.whichDates')}</div>
                <div className="dt-month-chips">
                  {MONTH_DAYS.map((n) => (
                    <button
                      key={n}
                      className={`dt-day-chip ${form.monthDays.includes(n) ? 'active' : ''}`}
                      onClick={() => toggleIn('monthDays', n)}
                    >{n}</button>
                  ))}
                </div>
                <div className="dt-hint" style={{ marginTop: 8, marginBottom: 0 }}>{t('task.monthEndHint')}</div>
              </>
            ) : (
              <>
                <div className="dt-preset-row">
                  <button className="dt-preset-btn" onClick={() => setForm({ days: [...ALL_DAYS] })}>{t('days.everyDay')}</button>
                  <button className="dt-preset-btn" onClick={() => setForm({ days: [1, 2, 3, 4, 5] })}>{t('days.weekdays')}</button>
                  <button className="dt-preset-btn" onClick={() => setForm({ days: [0, 6] })}>{t('days.weekends')}</button>
                </div>
                <div className="dt-day-chips">
                  {WEEKDAY_ORDER.map((dow, i) => (
                    <button
                      key={dow}
                      className={`dt-day-chip ${form.days.includes(dow) ? 'active' : ''}`}
                      onClick={() => toggleIn('days', dow)}
                    >{weekdayLetters[i]}</button>
                  ))}
                </div>
              </>
            )}
            {mode === 'edit' && (
              <div className="dt-hint" style={{ marginTop: 10 }}>{t('task.editAffectsAll')}</div>
            )}
          </div>
        )}

        {form.repeats && (
          <div className="dt-field">
            <label className="dt-field-label">{t('task.activeDates')}</label>
            <div style={{ display: 'flex', gap: 10 }}>
              {[['startDate', 'task.starts'], ['endDate', 'task.ends']].map(([field, label]) => (
                <div key={field} style={{ flex: 1 }}>
                  <div className="dt-subfield-label">{t(label)}</div>
                  <div style={{ display: 'flex', gap: 4 }}>
                    <input
                      type="date"
                      className="dt-input"
                      style={{ flex: 1 }}
                      value={form[field]}
                      onChange={(e) => setForm({ [field]: e.target.value })}
                    />
                    {form[field] && (
                      <button className="dt-icon-btn" onClick={() => setForm({ [field]: '' })}><X size={14} /></button>
                    )}
                  </div>
                </div>
              ))}
            </div>
            <div className="dt-hint" style={{ marginTop: 8, marginBottom: 0 }}>{t('task.datesHint')}</div>
          </div>
        )}

        <div className="dt-field">
          <label className="dt-field-label">{t('task.time')}</label>
          <div className="dt-segmented" style={{ marginBottom: form.hasTime ? 10 : 0 }}>
            <button
              className={`dt-segmented-btn ${!form.hasTime ? 'active' : ''}`}
              onClick={() => setForm({ hasTime: false })}
            >{t('task.anyTime')}</button>
            <button
              className={`dt-segmented-btn ${form.hasTime ? 'active' : ''}`}
              onClick={() => setForm({ hasTime: true })}
            >{t('task.setTime')}</button>
          </div>
          {form.hasTime && (
            <input
              type="time"
              className="dt-input"
              value={form.time}
              onChange={(e) => setForm({ time: e.target.value })}
            />
          )}
        </div>

        <div className="dt-field">
          <label className="dt-field-label">{t('task.goal')}</label>
          <div className="dt-goal-picker">
            <div
              className={`dt-goal-option ${form.goalId === null ? 'active' : ''}`}
              onClick={() => setForm({ goalId: null })}
            >{t('common.others')}</div>
            {/* An achieved goal takes no new work. It stays selectable only when the task
                being edited already belongs to it, so editing can't silently strip a
                task's goal. */}
            {goals.list.filter((g) => !goals.isAchieved(g) || form.goalId === g.id).map((g) => {
              const picked = form.goalId === g.id;
              return (
                <div
                  key={g.id}
                  className={`dt-goal-option ${picked ? 'active' : ''}`}
                  onClick={() => setForm({ goalId: g.id })}
                >
                  {hasGoalIcon(g.icon) ? (
                    <GoalIcon icon={g.icon} size={12} color={picked ? 'var(--bg)' : goals.color(g)} />
                  ) : (
                    <span className="dt-goal-chip-dot" style={{ background: picked ? 'var(--bg)' : goals.color(g), display: 'inline-block' }} />
                  )}
                  {g.name}
                </div>
              );
            })}
          </div>
        </div>

        {!presetMode && mode === 'add' && !form.repeats && form.goalId && goalPresets.length > 0 && (
          <div className="dt-field">
            <label className="dt-field-label">{t('task.quickAdd', { goal: goals.byId(form.goalId)?.name })}</label>
            <div className="dt-goal-picker">
              {goalPresets.map((p) => (
                <div
                  key={p.id}
                  className="dt-goal-option"
                  onClick={() => setForm({ name: p.name, hasTime: !!p.time, time: p.time || form.time, carryOver: !!p.carryOver })}
                >
                  {p.name}{p.time ? ` · ${p.time}` : ''}
                </div>
              ))}
            </div>
          </div>
        )}

        {!form.repeats && (
          <label className="dt-checkbox-row">
            <input
              type="checkbox"
              checked={form.carryOver}
              onChange={(e) => setForm({ carryOver: e.target.checked })}
            />
            {t('task.keepUntilComplete')}
          </label>
        )}

        {!presetMode && !form.repeats && (
          <label className="dt-checkbox-row">
            <input
              type="checkbox"
              checked={form.saveAsPreset}
              onChange={(e) => setForm({ saveAsPreset: e.target.checked })}
            />
            {t('task.saveAsPreset', { goal: form.goalId ? goals.byId(form.goalId)?.name : t('common.others') })}
          </label>
        )}

        <div className="dt-modal-actions">
          <button className="dt-btn-secondary" onClick={onClose}>{t('common.cancel')}</button>
          <button className="dt-btn-primary" onClick={() => onSave(form)}>{t('common.save')}</button>
        </div>
      </div>
    </div>
  );
}
