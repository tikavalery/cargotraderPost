import { formatXaf } from '../../utils/format';
import { useLocale, useT } from '../../i18n/LanguageContext';
import { receiptLines, saleReceiptDocument } from '../../utils/saleReceipt';

export default function SaleSuccessModal({ open, onClose, receipt }) {
  const t = useT();
  const locale = useLocale();

  if (!receipt) return null;

  const lines = receiptLines(receipt);
  const when = receipt.date ? new Date(receipt.date) : new Date();
  const whenText = Number.isNaN(when.getTime())
    ? ''
    : when.toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
  const itemLabel = lines.reduce((sum, line) => sum + line.qty, 0) === 1
    ? t('1 item')
    : t('{count} items', { count: receipt.itemCount || lines.reduce((sum, line) => sum + line.qty, 0) });

  const handlePrint = () => {
    const win = window.open('', '_blank', 'width=360,height=640');
    if (!win) return;
    win.document.write(saleReceiptDocument(receipt, { t, locale }));
    win.document.close();
    win.focus();
    win.print();
    win.close();
  };

  return (
    <div className={`pos-modal-overlay${open ? ' open' : ''}`} onClick={onClose} role="presentation">
      <div className="pos-modal pos-modal-lg" onClick={(e) => e.stopPropagation()} role="dialog" aria-labelledby="pos-sale-complete">
        <div className="pos-modal-body pos-success-body">
          <div className="pos-success-icon">
            <i className="fas fa-check" />
          </div>
          <h2 id="pos-sale-complete">{t('Sale Complete!')}</h2>
          <div className="pos-receipt">
            <div className="pos-receipt-brand">
              <strong>{receipt.businessName || 'CargoTrader'}</strong>
              {receipt.storeName ? <div>{receipt.storeName}</div> : null}
              {receipt.storeAddress ? <div>{receipt.storeAddress}</div> : null}
              {receipt.storePhone ? <div>{receipt.storePhone}</div> : null}
              {receipt.taxId ? <div>{receipt.taxId}</div> : null}
            </div>
            <hr className="pos-receipt-rule" />
            <div className="pos-receipt-meta">
              <div className="pos-receipt-row">
                <span>{t('Receipt')}</span>
                <strong>{receipt.transactionId}</strong>
              </div>
              {whenText ? (
                <div className="pos-receipt-row">
                  <span>{t('Date')}</span>
                  <span>{whenText}</span>
                </div>
              ) : null}
              {receipt.cashierName ? (
                <div className="pos-receipt-row">
                  <span>{t('Cashier')}</span>
                  <span>{receipt.cashierName}</span>
                </div>
              ) : null}
              <div className="pos-receipt-row">
                <span>{t('Customer')}</span>
                <span>{t(receipt.customerName || 'Walk-in Customer')}</span>
              </div>
            </div>
            <hr className="pos-receipt-rule" />
            <div className="pos-receipt-items">
              {lines.map((line, index) => (
                <div className="pos-receipt-item" key={`${line.sku || line.name}-${index}`}>
                  <div className="pos-receipt-item-name">{line.name}</div>
                  {line.sku ? <div className="pos-receipt-sku">{line.sku}</div> : null}
                  <div className="pos-receipt-item-row">
                    <span>{line.qty} × {formatXaf(line.price)}</span>
                    <span>{formatXaf(line.lineTotal)}</span>
                  </div>
                </div>
              ))}
            </div>
            <hr className="pos-receipt-rule" />
            <div className="pos-receipt-totals">
              <div className="pos-receipt-row">
                <span>{t('Subtotal')}</span>
                <span>{formatXaf(receipt.subtotal)}</span>
              </div>
              {Number(receipt.discount) > 0 ? (
                <div className="pos-receipt-row">
                  <span>
                    {t('Discount')}
                    {receipt.promoCode ? ` (${receipt.promoCode})` : ''}
                  </span>
                  <span>−{formatXaf(receipt.discount)}</span>
                </div>
              ) : null}
              {Number(receipt.tax) > 0 ? (
                <div className="pos-receipt-row">
                  <span>{t('Tax')}</span>
                  <span>{formatXaf(receipt.tax)}</span>
                </div>
              ) : null}
              <div className="pos-receipt-row pos-receipt-total">
                <span>{t('Total')}</span>
                <span>{formatXaf(receipt.total)}</span>
              </div>
              <div className="pos-receipt-row">
                <span>{t(receipt.payment || 'Cash')}</span>
                <span>{itemLabel}</span>
              </div>
              <div className="pos-receipt-row">
                <span>{t('Tendered')}</span>
                <span>{formatXaf(receipt.tendered)}</span>
              </div>
              <div className="pos-receipt-row">
                <span>{t('Change')}</span>
                <span>{formatXaf(receipt.change)}</span>
              </div>
            </div>
            <p className="pos-receipt-thanks">{t('Thank you for your purchase')}</p>
          </div>
          <div className="pos-success-actions">
            <button type="button" className="btn-ghost pos-print-btn" onClick={handlePrint}>
              <i className="fas fa-print" /> {t('Print Receipt')}
            </button>
            <button type="button" className="btn-new-sale" onClick={onClose}>
              {t('New Sale')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
