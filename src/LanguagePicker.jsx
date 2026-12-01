import React from 'react';
import { ChevronLeft, ChevronRight, Check } from 'lucide-react';
import { useLang } from './i18n/LanguageProvider';

// Language lives on a page of its own: a row in Settings says which one is on, and opens
// the list. A row of buttons held two languages; a list holds however many there come to
// be. Each name is written in its own language and is never translated — a language you
// can't currently read is exactly the one you're looking for.

// The row in Settings.
export function LanguageRow({ onOpen }) {
  const { t, langId, languages } = useLang();
  const current = languages.find((l) => l.id === langId) || languages[0];
  return (
    <button className="dt-setting-row" data-setting="language" onClick={onOpen}>
      <span className="dt-setting-row-name">{t('manage.language')}</span>
      <span className="dt-setting-row-value" lang={current.id}>{current.label}</span>
      <ChevronRight size={16} color="var(--muted)" />
    </button>
  );
}

// The page: every language, the current one ticked. Choosing one switches to it and goes
// back, so the Settings you return to is already in the new language.
export default function LanguagePage({ onBack }) {
  const { t, langId, setLangId, languages } = useLang();
  return (
    <div className="dt-language-page">
      <div className="dt-goal-detail-head">
        <button className="dt-icon-btn" onClick={onBack} aria-label={t('common.back')}><ChevronLeft size={20} /></button>
        <span className="dt-language-title">{t('manage.language')}</span>
      </div>
      <div className="dt-language-list" role="radiogroup" aria-label={t('manage.language')}>
        {languages.map((l) => {
          const on = l.id === langId;
          return (
            <button
              key={l.id}
              className={`dt-language-option ${on ? 'active' : ''}`}
              role="radio"
              aria-checked={on}
              data-lang={l.id}
              lang={l.id}
              onClick={() => { setLangId(l.id); onBack(); }}
            >
              <span>{l.label}</span>
              {on && <Check size={18} color="var(--accent)" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
