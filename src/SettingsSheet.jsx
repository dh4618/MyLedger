import React, { useState } from 'react';
import {
  Plus, X, ChevronRight, Check, Trash2, Pencil, Download, Upload, LogOut, Smile, Sparkles, ChevronDown,
} from 'lucide-react';
import { useTheme } from './ThemeProvider';
import { useLang } from './i18n/LanguageProvider';
import GoalDetail from './GoalDetail';
import PasswordSetting from './PasswordSetting';
import LanguagePage, { LanguageRow } from './LanguagePicker';
import { GOAL_ICONS, GoalIcon } from './goalIcons';
import { fromDateStr, formatShortDate } from './dates';
import { NO_GOAL_ID, NO_GOAL_COLOR } from './goals';

// Settings, behind the header gear: the goals, then language, appearance, backup and
// the account. Opening a goal swaps the list for that goal's page.
//
// Mounted only while open, so it opens fresh each time — on the list, with nothing
// half-typed. Backup and sign-out are handed in: both act on every stored key, which
// is Ledger's to walk, and their sheets sit over this one.
export default function SettingsSheet({ goals, tasks, onClose, onAddTask, onEditTask, onExport, onImport, onSignOut }) {
  const { themeId, setThemeId, themes } = useTheme();
  const { t, locale } = useLang();
  const [openGoalId, setOpenGoalId] = useState(null);
  const [showLanguages, setShowLanguages] = useState(false);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [newKind, setNewKind] = useState('ongoing');
  const [renaming, setRenaming] = useState(null); // { id, name }
  const [iconPickerId, setIconPickerId] = useState(null);
  const [showAchieved, setShowAchieved] = useState(false);

  const addGoal = () => {
    if (!goals.add(newName, newKind)) return;
    setNewName('');
    setNewKind('ongoing');
    setAdding(false);
  };
  const commitRename = () => {
    goals.rename(renaming.id, renaming.name);
    setRenaming(null);
  };

  return (
    <div className="dt-manage-panel" onClick={onClose}>
      <div className="dt-manage-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="dt-modal-title">
          {t('manage.title')}
          <button className="dt-icon-btn" onClick={onClose}><X size={20} /></button>
        </div>

        {showLanguages ? (
          <LanguagePage onBack={() => setShowLanguages(false)} />
        ) : openGoalId ? (
          <GoalDetail
            /* Keyed by goal so the expanded-history state starts fresh when you switch
               goals, instead of carrying one goal's open rows into another. */
            key={openGoalId}
            goalId={openGoalId}
            goals={goals}
            tasks={tasks}
            onBack={() => setOpenGoalId(null)}
            onAddTask={onAddTask}
            onEditTask={onEditTask}
          />
        ) : (
          <>
            {goals.list.length === 0 && <div className="dt-empty-manage">{t('manage.noGoals')}</div>}
            {goals.list.filter((g) => !goals.isAchieved(g)).map((g) => (
              <div key={g.id}>
                <div className="dt-goal-edit-row">
                  <button
                    className="dt-goal-badge-btn"
                    style={{ background: goals.color(g) }}
                    onClick={() => goals.cycleColor(g.id)}
                    title={t('manage.changeColour')}
                  >
                    <GoalIcon icon={g.icon} size={13} color="currentColor" />
                  </button>
                  {renaming && renaming.id === g.id ? (
                    <input
                      autoFocus
                      className="dt-goal-name-input"
                      value={renaming.name}
                      onChange={(e) => setRenaming({ id: g.id, name: e.target.value })}
                      onBlur={commitRename}
                      onKeyDown={(e) => { if (e.key === 'Enter') commitRename(); if (e.key === 'Escape') setRenaming(null); }}
                    />
                  ) : (
                    <div className="dt-goal-name-text" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }} onClick={() => setOpenGoalId(g.id)}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        {g.name}
                        {tasks.canAchieve(g) && <span className="dt-ready-chip"><Sparkles size={9} /> {t('goal.ready')}</span>}
                      </span>
                      <ChevronRight size={16} color="var(--muted)" />
                    </div>
                  )}
                  <button
                    className="dt-icon-btn"
                    title={t('manage.pickIcon')}
                    onClick={() => setIconPickerId(iconPickerId === g.id ? null : g.id)}
                  >
                    <Smile size={16} />
                  </button>
                  <button className="dt-icon-btn" title={t('manage.rename')} onClick={() => setRenaming({ id: g.id, name: g.name })}><Pencil size={15} /></button>
                  <button className="dt-icon-btn danger" title={t('common.delete')} onClick={() => goals.remove(g.id)}><Trash2 size={16} /></button>
                </div>
                {iconPickerId === g.id && (
                  <div className="dt-icon-grid" style={{ padding: '10px 0 12px' }}>
                    {GOAL_ICONS.map(({ id, Icon }) => (
                      <button
                        key={id}
                        className={`dt-icon-option ${g.icon === id ? 'active' : ''}`}
                        title={t(`goalIcon.${id}`)}
                        onClick={() => goals.setIcon(g.id, id)}
                      >
                        <Icon size={16} strokeWidth={2.2} />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}

            <div className="dt-goal-edit-row" style={{ marginTop: 8 }}>
              <span style={{ width: 18, height: 18, borderRadius: '50%', background: NO_GOAL_COLOR, display: 'inline-block', flexShrink: 0 }} />
              <div className="dt-goal-name-text" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }} onClick={() => setOpenGoalId(NO_GOAL_ID)}>
                <span>{t('common.others')}</span>
                <ChevronRight size={16} color="var(--muted)" />
              </div>
            </div>

            {adding ? (
              <div style={{ marginTop: 12 }}>
                <div className="dt-segmented" style={{ marginBottom: 8 }}>
                  {['ongoing', 'project'].map((k) => (
                    <button
                      key={k}
                      className={`dt-segmented-btn ${newKind === k ? 'active' : ''}`}
                      onClick={() => setNewKind(k)}
                    >{t(k === 'ongoing' ? 'goal.kindOngoing' : 'goal.kindProject')}</button>
                  ))}
                </div>
                <div className="dt-kind-hint" style={{ marginBottom: 10 }}>{t('goal.kindHint')}</div>
                <div className="dt-add-goal-row" style={{ marginTop: 0 }}>
                  <input
                    autoFocus
                    className="dt-input"
                    placeholder={t('manage.newGoalName')}
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') addGoal(); if (e.key === 'Escape') { setAdding(false); setNewName(''); } }}
                  />
                  <button className="dt-goal-add" onClick={addGoal}><Check size={14} /></button>
                </div>
              </div>
            ) : (
              <button className="dt-preset-btn" style={{ width: '100%', marginTop: 12, padding: '10px' }} onClick={() => setAdding(true)}>
                <Plus size={14} /> {t('manage.addGoal')}
              </button>
            )}

            {goals.achieved.length > 0 && (
              <>
                <button className="dt-done-header" onClick={() => setShowAchieved(!showAchieved)}>
                  <span className="rule" />
                  {t('manage.achievedSection', { n: goals.achieved.length })}
                  <ChevronDown size={14} style={{ transform: showAchieved ? 'none' : 'rotate(-90deg)' }} />
                  <span className="rule" />
                </button>
                {showAchieved && goals.achieved.map((g) => (
                  <div key={g.id} className="dt-goal-edit-row">
                    <span className="dt-goal-badge-btn" style={{ background: goals.color(g), opacity: 0.55 }}>
                      <GoalIcon icon={g.icon} size={13} color="currentColor" />
                    </span>
                    <div
                      className="dt-goal-name-text"
                      style={{ color: 'var(--muted)' }}
                      onClick={() => setOpenGoalId(g.id)}
                    >{g.name}</div>
                    <span className="dt-done-date">{formatShortDate(fromDateStr(g.achievedDate), locale)}</span>
                    <ChevronRight size={16} color="var(--muted)" />
                  </div>
                ))}
              </>
            )}

            <div className="dt-manage-section">
              <LanguageRow onOpen={() => setShowLanguages(true)} />
            </div>

            <div className="dt-manage-section">
              <div className="dt-field-label" style={{ marginBottom: 10 }}>{t('manage.appearance')}</div>
              <div className="dt-subfield-label">{t('manage.colourTheme')}</div>
              <div className="dt-theme-grid">
                {/* `th`, not `t` — `t` is the translate function in this scope. */}
                {themes.map((th) => {
                  const active = th.id === themeId;
                  return (
                    <button
                      key={th.id}
                      className={`dt-theme-card ${active ? 'active' : ''}`}
                      onClick={() => setThemeId(th.id)}
                    >
                      {/* data-theme on the preview itself, so each card paints in its own
                          palette straight from theme.css. Repeating the hex here in JS
                          would be a second copy to keep in step. */}
                      <div className="dt-theme-preview" data-theme={th.id}>
                        <div className="dt-theme-preview-card">
                          <span className="dt-theme-preview-dot" />
                          <span className="dt-theme-preview-line ink" />
                          <span className="dt-theme-preview-line muted" />
                        </div>
                      </div>
                      <div className="dt-theme-name">
                        {t(th.nameKey)}
                        {active && <Check size={12} strokeWidth={3} />}
                      </div>
                      <div className="dt-theme-goals" data-theme={th.id}>
                        {[1, 2, 3, 4, 5].map((n) => (
                          <span key={n} className="dt-theme-goal-dot" style={{ background: `var(--goal-${n})` }} />
                        ))}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="dt-manage-section">
              <div className="dt-field-label" style={{ marginBottom: 10 }}>{t('manage.backup')}</div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="dt-preset-btn" style={{ flex: 1, padding: '10px' }} onClick={onExport}>
                  <Download size={14} /> {t('backup.export')}
                </button>
                <button className="dt-preset-btn" style={{ flex: 1, padding: '10px' }} onClick={onImport}>
                  <Upload size={14} /> {t('backup.restore')}
                </button>
              </div>
            </div>

            <div className="dt-manage-section">
              <div className="dt-field-label" style={{ marginBottom: 10 }}>{t('manage.account')}</div>
              <PasswordSetting />
              <div className="dt-hint" style={{ margin: '8px 0 12px' }}>
                {t('password.hint')}
              </div>
              <button className="dt-preset-btn danger" style={{ width: '100%', padding: '10px' }} onClick={onSignOut}>
                <LogOut size={14} /> {t('account.signOut')}
              </button>
              <div className="dt-hint" style={{ margin: '8px 0 0' }}>
                {t('account.signOutHint')}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
