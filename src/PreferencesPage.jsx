import React from 'react';
import { ChevronLeft, ChevronRight, Check } from 'lucide-react';
import { useLang } from './i18n/LanguageProvider';
import { useTheme } from './ThemeProvider';

// Preferences live on a page of their own, as the language does: the theme, whether the
// time of day chooses it, and whether pets sleep. The row in Settings says which theme is
// on screen; the page is where it changes. The phone apps have the same page.

export function PreferencesRow({ onOpen }) {
  const { t } = useLang();
  const { theme } = useTheme();
  return (
    <button className="dt-setting-row" data-setting="preferences" onClick={onOpen}>
      <span className="dt-setting-row-name">{t('manage.preferences')}</span>
      <span className="dt-setting-row-value">{t(theme.nameKey)}</span>
      <ChevronRight size={16} color="var(--muted)" />
    </button>
  );
}

// A switch with its words, and a line saying what it does.
function SwitchRow({ name, title, hint, on, onChange }) {
  return (
    <label className="dt-switch-row" data-pref={name}>
      <span className="dt-switch-row-text">
        <span className="dt-switch-row-title">{title}</span>
        <span className="dt-switch-row-hint">{hint}</span>
      </span>
      <input type="checkbox" role="switch" className="dt-switch" checked={on} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

export default function PreferencesPage({ onBack }) {
  const { t } = useLang();
  const { themeId, setThemeId, themes, byTime, setByTime, petsSleep, setPetsSleep } = useTheme();
  return (
    <div className="dt-language-page dt-prefs-page">
      <div className="dt-goal-detail-head">
        <button className="dt-icon-btn" onClick={onBack} aria-label={t('common.back')}><ChevronLeft size={20} /></button>
        <span className="dt-language-title">{t('manage.preferences')}</span>
      </div>
      <div className="dt-subfield-label">{t('prefs.theme')}</div>
      {/* With the time of day choosing, the cards show which it has chosen and can't be
          picked. */}
      <div className={`dt-theme-grid ${byTime ? 'by-time' : ''}`}>
        {/* `th`, not `t` — `t` is the translate function in this scope. */}
        {themes.map((th) => {
          const active = th.id === themeId;
          return (
            <button
              key={th.id}
              className={`dt-theme-card ${active ? 'active' : ''}`}
              disabled={byTime}
              onClick={() => setThemeId(th.id)}
            >
              {/* data-theme on the preview itself, so each card paints in its own
                  palette straight from theme.css. */}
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
      <SwitchRow name="byTime" title={t('prefs.byTime')} hint={t('prefs.byTimeHint')} on={byTime} onChange={setByTime} />
      <SwitchRow name="petsSleep" title={t('prefs.petsSleep')} hint={t('prefs.petsSleepHint')} on={petsSleep} onChange={setPetsSleep} />
    </div>
  );
}
