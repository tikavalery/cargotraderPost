import { useEffect, useState } from 'react';
import ModalPortal from '../common/ModalPortal';
import { useT } from '../../i18n/LanguageContext';

export default function ShipmentDecisionModal({
  open,
  mode,
  shipmentLabel,
  count = 1,
  saving,
  onClose,
  onConfirm
}) {
  const t = useT();
  const [reason, setReason] = useState('');

  useEffect(() => {
    if (!open) return;
    setReason('');
  }, [open, mode, shipmentLabel]);

  if (!open) return null;

  const isCancel = mode === 'cancel';
  const isStart = mode === 'start';
  const reasonOk = !isCancel || reason.trim().length > 0;
  const title = isCancel
    ? t('Cancel this shipment?')
    : isStart
      ? t('Start this shipment?')
      : t('Delete this draft?');
  const body = isCancel
    ? t('The shipment will be cancelled and kept in the system. Tracking stops. It stays visible under Cancelled and All.')
    : isStart
      ? t('The shipment will become active and tracking can begin.')
      : count > 1
        ? t('{count} draft shipments will be removed from the list. The records are kept.', { count })
        : t('This draft will be removed from the list. The record is kept.');

  const submit = (event) => {
    event.preventDefault();
    if (!reasonOk || saving) return;
    onConfirm(isCancel ? reason.trim() : '');
  };

  return (
    <ModalPortal>
      <div className="pos-modal-overlay open" role="presentation" onClick={onClose}>
        <div
          className="pos-modal store-writeoff-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ship-decision-title"
          onClick={(event) => event.stopPropagation()}
        >
          <form className="pos-modal-form" onSubmit={submit}>
            <div className="pos-modal-header">
              <div>
                <div className="pos-modal-title" id="ship-decision-title">{title}</div>
                <div className="pos-modal-sub">
                  {shipmentLabel ? `${shipmentLabel}. ` : ''}
                  {body}
                </div>
              </div>
              <button type="button" className="pos-modal-close" onClick={onClose} aria-label={t('Close')}>
                <i className="fas fa-times" />
              </button>
            </div>
            <div className="pos-modal-body">
              {isCancel && (
                <div className="form-group">
                  <label className="form-label" htmlFor="ship-cancel-reason">
                    {t('Reason for cancellation')} <span className="req">*</span>
                  </label>
                  <textarea
                    id="ship-cancel-reason"
                    className="form-textarea"
                    maxLength={500}
                    value={reason}
                    placeholder={t('Why is this shipment being cancelled?')}
                    onChange={(event) => setReason(event.target.value)}
                    autoFocus
                  />
                </div>
              )}
            </div>
            <div className="pos-modal-footer">
              <button type="button" className="btn-secondary" onClick={onClose} disabled={saving}>
                {t('Go back')}
              </button>
              <button
                type="submit"
                className={isStart ? 'btn-primary-green' : 'store-writeoff-submit'}
                disabled={!reasonOk || saving}
              >
                {saving
                  ? t('Saving…')
                  : isCancel
                    ? t('Cancel shipment')
                    : isStart
                      ? t('Start Shipment')
                      : t('Delete draft')}
              </button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}
