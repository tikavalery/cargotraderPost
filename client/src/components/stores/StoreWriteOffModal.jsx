import { useEffect, useState } from 'react';
import { useT } from '../../i18n/LanguageContext';
import { WRITE_OFF_REASONS } from '../../constants/storeWriteOff';

export default function StoreWriteOffModal({
  open,
  lines,
  saving,
  onClose,
  onConfirm,
  title = 'Write off store stock',
  subtitle = 'These units leave the shelf. Inventory value drops by their cost, and that cost is recorded as an Inventory Write-off expense for this store. No cash leaves the business.',
  notePlaceholder = 'Why are these goods leaving the shelf?'
}) {
  const t = useT();
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [qtyById, setQtyById] = useState({});

  useEffect(() => {
    if (!open) return;
    setReason('');
    setNote('');
    setQtyById(Object.fromEntries(lines.map((line) => [line.id, line.onHand])));
    // Reset only when the dialog opens. Later parent renders must not clear the note.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const noteOk = note.trim().length > 0;
  const canSubmit = Boolean(reason) && noteOk && !saving;

  const submit = (event) => {
    event.preventDefault();
    if (!canSubmit) return;
    onConfirm({
      reason,
      note: note.trim(),
      lines: lines.map((line) => ({
        id: line.id,
        qty: Math.min(line.onHand, Math.max(1, Math.floor(Number(qtyById[line.id]) || line.onHand)))
      }))
    });
  };

  return (
    <div className="pos-modal-overlay open" role="presentation" onClick={onClose}>
      <div
        className="pos-modal pos-modal-lg store-writeoff-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="store-writeoff-title"
        onClick={(event) => event.stopPropagation()}
      >
        <form className="pos-modal-form" onSubmit={submit}>
          <div className="pos-modal-header">
            <div>
              <div className="pos-modal-title" id="store-writeoff-title">
                {t(title)}
              </div>
              <div className="pos-modal-sub">
                {t(subtitle)}
              </div>
            </div>
            <button type="button" className="pos-modal-close" onClick={onClose} aria-label={t('Close')}>
              <i className="fas fa-times" />
            </button>
          </div>
          <div className="pos-modal-body">
            <div className="form-group">
              <label className="form-label" htmlFor="store-writeoff-reason">
                {t('Reason')} <span className="req">*</span>
              </label>
              <select
                id="store-writeoff-reason"
                className="form-select"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              >
                <option value="">{t('Select a reason…')}</option>
                {WRITE_OFF_REASONS.map((option) => (
                  <option key={option} value={option}>
                    {t(option)}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="store-writeoff-note">
                {t('Note')} <span className="req">*</span>
              </label>
              <textarea
                id="store-writeoff-note"
                className="form-textarea"
                maxLength={500}
                value={note}
                placeholder={t(notePlaceholder)}
                onChange={(event) => setNote(event.target.value)}
              />
            </div>
            <ul className="store-writeoff-lines">
              {lines.map((line) => (
                <li key={line.id}>
                  <div className="store-writeoff-line-name">
                    <strong>{line.name}</strong>
                    {line.sku ? <span>{line.sku}</span> : null}
                    {line.location ? <span>{line.location}</span> : null}
                  </div>
                  <label className="store-writeoff-qty">
                    <span>{t('Remove')}</span>
                    <input
                      type="number"
                      min="1"
                      max={line.onHand}
                      className="form-input"
                      value={qtyById[line.id] ?? line.onHand}
                      onChange={(event) =>
                        setQtyById((current) => ({ ...current, [line.id]: event.target.value }))
                      }
                      aria-label={t('Quantity to remove')}
                    />
                    <span>{t('of {count}', { count: line.onHand })}</span>
                  </label>
                </li>
              ))}
            </ul>
          </div>
          <div className="pos-modal-footer">
            <button type="button" className="btn-secondary" onClick={onClose} disabled={saving}>
              {t('Cancel')}
            </button>
            <button type="submit" className="store-writeoff-submit" disabled={!canSubmit}>
              {saving ? t('Saving…') : t('Write off')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
