import React from 'react';
import { useLang } from './i18n/LanguageProvider';

// The one question the app asks before something that cannot be undone: deleting,
// restoring, signing out, reopening an achieved goal. `dialog` is
// { message, confirmLabel?, onConfirm }; the label defaults to Delete.
export default function ConfirmDialog({ dialog, onClose }) {
  const { t } = useLang();
  return (
    <div className="dt-modal-overlay" style={{ zIndex: 70 }} onClick={onClose}>
      {/* An alertdialog: it interrupts to ask before something that cannot be undone,
          which is the role's whole definition, and it is how assistive tech knows to
          announce it and keep focus in it. It also names the thing for anyone looking
          for it — it sits *over* the sheet that opened it but comes before that sheet in
          the markup, so "the last dialog" is the wrong one. */}
      <div className="dt-modal-sheet" role="alertdialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div style={{ fontSize: 15, color: 'var(--ink)', marginBottom: 20, lineHeight: 1.4 }}>{dialog.message}</div>
        <div className="dt-modal-actions">
          <button className="dt-btn-secondary" onClick={onClose}>{t('common.cancel')}</button>
          <button
            className="dt-btn-primary"
            style={{ background: 'var(--danger)' }}
            onClick={() => { dialog.onConfirm(); onClose(); }}
          >{dialog.confirmLabel || t('common.delete')}</button>
        </div>
      </div>
    </div>
  );
}
