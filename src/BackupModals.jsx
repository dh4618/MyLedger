import React, { useState } from 'react';
import { X } from 'lucide-react';
import { useLang } from './i18n/LanguageProvider';

// Export and Restore, opened from Settings. What goes into a backup and what a restore
// writes back is decided by the store (backupOf and restoreInto in useStore.js); these
// are only the text box, the buttons and what they say.

// `makeBackup` is called once, as the sheet opens, so the text is a snapshot of that
// moment rather than something that changes under you while you copy it.
export function ExportModal({ makeBackup, todayStr, onClose }) {
  const { t } = useLang();
  const [json] = useState(() => {
    try { return JSON.stringify(makeBackup(), null, 2); } catch (e) { return t('backup.exportFailed'); }
  });
  const [copyStatus, setCopyStatus] = useState('');

  const download = () => {
    try {
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ledger-backup-${todayStr}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (e) { /* download not available; the text above can still be copied */ }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(json);
      setCopyStatus(t('backup.copied'));
    } catch (e) {
      setCopyStatus(t('backup.copyManually'));
    }
    setTimeout(() => setCopyStatus(''), 2500);
  };

  return (
    <div className="dt-modal-overlay" onClick={onClose}>
      <div className="dt-modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="dt-modal-title">
          {t('backup.exportTitle')}
          <button className="dt-icon-btn" onClick={onClose}><X size={20} /></button>
        </div>
        <div className="dt-hint" style={{ marginTop: 0 }}>{t('backup.exportHint')}</div>
        <textarea
          className="dt-backup-textarea"
          readOnly
          value={json}
          onClick={(e) => e.target.select()}
          style={{ marginBottom: 14 }}
        />
        <div className="dt-modal-actions">
          <button className="dt-btn-secondary" onClick={copy}>{copyStatus || t('backup.copyText')}</button>
          <button className="dt-btn-primary" onClick={download}>{t('backup.downloadFile')}</button>
        </div>
      </div>
    </div>
  );
}

// `restore` writes a parsed backup back. It is asked for only after the confirmation,
// and the sheet closes only once it has finished.
export function ImportModal({ ask, restore, onClose }) {
  const { t } = useLang();
  const [text, setText] = useState('');
  const [status, setStatus] = useState('');

  const submit = () => {
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch (e) {
      setStatus(t('backup.invalidJson'));
      return;
    }
    ask({
      message: t('backup.restoreConfirm'),
      confirmLabel: t('common.restore'),
      onConfirm: async () => {
        try {
          await restore(parsed);
          onClose();
        } catch (e) {
          setStatus(t('backup.restoreFailed'));
        }
      },
    });
  };

  return (
    <div className="dt-modal-overlay" onClick={onClose}>
      <div className="dt-modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="dt-modal-title">
          {t('backup.restoreTitle')}
          <button className="dt-icon-btn" onClick={onClose}><X size={20} /></button>
        </div>
        <div className="dt-hint" style={{ marginTop: 0 }}>{t('backup.restoreHint')}</div>
        <textarea
          className="dt-backup-textarea"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t('backup.pastePlaceholder')}
          style={{ height: 140, marginBottom: 10 }}
        />
        {status && <div className="dt-hint" style={{ marginTop: 0, color: 'var(--danger)' }}>{status}</div>}
        <div className="dt-modal-actions">
          <button className="dt-btn-secondary" onClick={onClose}>{t('common.cancel')}</button>
          <button className="dt-btn-primary" onClick={submit}>{t('common.restore')}</button>
        </div>
      </div>
    </div>
  );
}
