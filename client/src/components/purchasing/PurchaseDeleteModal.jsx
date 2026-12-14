import { useEffect, useState } from 'react';
import { useT } from '../../i18n/LanguageContext';
import { PURCHASE_DELETE_REASONS } from '../../constants/purchaseDelete';

function statusLabel(status) {
  if (status === 'saved') return 'Saved';
  if (status === 'draft') return 'Draft';
  return status || '';
}

export default function PurchaseDeleteModal({
  open,
  lines,
  saving,
  onClose,
  onConfirm
}) {
  const t = useT();
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');

  useEffect(() => {
    if (!open) return;
    setReason('');
    setNote('');
  }, [open]);

  if (!open) return null;

  const noteOk = note.trim().length > 0;
  const canSubmit = Boolean(reason) && noteOk && !saving && lines.length > 0;
  const many = lines.length !== 1;

  const submit = (event) => {
    event.preventDefault();
    if (!canSubmit) return;
    onConfirm({
      reason,
      note: note.trim(),
      ids: lines.map((line) => line.id)
    });
  };

  return (
    <div className="pos-modal-overlay open" role="presentation" onClick={onClose}>
      <div
        className="pos-modal pos-modal-lg store-writeoff-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="purchase-delete-title"
        onClick={(event) => event.stopPropagation()}
      >
        <form className="pos-modal-form" onSubmit={submit}>
          <div className="pos-modal-header">
            <div>
              <div className="pos-modal-title" id="purchase-delete-title">
                {t(many ? 'Delete purchases' : 'Delete purchase')}
              </div>
              <div className="pos-modal-sub">
                {t('The purchase record is removed. A saved purchase also takes its units back out of inventory and removes the expense recorded with it.')}
              </div>
            </div>
            <button type="button" className="pos-modal-close" onClick={onClose} aria-label={t('Close')} disabled={saving}>
              <i className="fas fa-times" />
            </button>
          </div>
          <div className="pos-modal-body">
            <div className="form-group">
              <label className="form-label" htmlFor="purchase-delete-reason">
                {t('Reason')} <span className="req">*</span>
              </label>
              <select
                id="purchase-delete-reason"
                className="form-select"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              >
                <option value="">{t('Select a reason…')}</option>
                {PURCHASE_DELETE_REASONS.map((option) => (
                  <option key={option} value={option}>
                    {t(option)}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="purchase-delete-note">
                {t('Note')} <span className="req">*</span>
              </label>
              <textarea
                id="purchase-delete-note"
                className="form-textarea"
                maxLength={500}
                value={note}
                placeholder={t('Why is this purchase record being removed?')}
                onChange={(event) => setNote(event.target.value)}
              />
            </div>
            <ul className="store-writeoff-lines">
              {lines.map((line) => (
                <li key={line.id}>
                  <div className="store-writeoff-line-name">
                    <strong>{line.name}</strong>
                    <span>{[line.sku, line.supplier].filter(Boolean).join(' · ')}</span>
                  </div>
                  <div className="store-writeoff-qty">
                    <span>{t('Qty {qty}', { qty: line.qty })}</span>
                    {line.status ? <span>{t(statusLabel(line.status))}</span> : null}
                  </div>
                </li>
              ))}
            </ul>
          </div>
          <div className="pos-modal-footer">
            <button type="button" className="btn-secondary" onClick={onClose} disabled={saving}>
              {t('Cancel')}
            </button>
            <button type="submit" className="store-writeoff-submit" disabled={!canSubmit}>
              {saving ? t('Deleting…') : t(many ? 'Delete purchases' : 'Delete purchase')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
