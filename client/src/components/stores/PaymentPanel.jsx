import { useEffect, useState } from 'react';
import { formatXaf } from '../../utils/format';
import { groupDigits } from '../../utils/numberFormat';
import { calcChange, displayTenderedCovers, xafFromTenderInput } from '../../utils/calcCartTotals';
import { fromXaf } from '../../constants/financeConstants';
import { useCurrency } from '../../context/CurrencyContext';
import { useT } from '../../i18n/LanguageContext';

function quickCashAmounts(currency) {
  const code = String(currency || 'USD').toUpperCase();
  if (code === 'XAF' || code === 'XOF') return [5000, 10000, 20000, 50000, 100000];
  return [5, 10, 20, 50, 100];
}

export default function PaymentPanel({
  payment,
  onPaymentChange,
  tendered,
  onTenderedChange,
  total,
  onComplete,
  completing
}) {
  const t = useT();
  const { currency } = useCurrency();
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState(false);

  // Cash is the only accepted method for now
  useEffect(() => {
    if (payment !== 'Cash') onPaymentChange?.('Cash');
  }, [payment, onPaymentChange]);

  const displayTendered = fromXaf(tendered, currency);
  const change = calcChange(tendered, total);
  const canComplete = !completing && displayTenderedCovers(tendered, total, currency);
  const shownTendered = editing ? draft : String(displayTendered);

  const commitTendered = (displayAmount) => {
    onTenderedChange(xafFromTenderInput(displayAmount, currency, total));
  };

  return (
    <div className="pos-card pos-right-col">
      <div className="pos-card-header">
        <div className="pos-card-title">
          <i className="fas fa-money-bill-wave" /> {t('Payment')}
        </div>
      </div>
      <div className="pos-card-body">
        <p className="pos-pay-note" role="status">
          {t('Only cash is accepted for now. Mobile Money and Card/POS are coming soon.')}
        </p>

        <div className="pos-pay-methods">
          <button
            type="button"
            className="pos-pay-btn active-cash"
            onClick={() => onPaymentChange('Cash')}
          >
            <i className="fas fa-money-bill-wave" /> {t('Cash')}
          </button>
          <button
            type="button"
            className="pos-pay-btn pos-pay-coming-soon"
            disabled
            title={t('Mobile Money payments coming soon')}
            aria-disabled="true"
          >
            <span className="pos-pay-btn-main">
              <i className="fas fa-mobile-alt" /> {t('Mobile Money')}
            </span>
            <span className="pos-pay-soon-badge">{t('Coming soon')}</span>
          </button>
          <button
            type="button"
            className="pos-pay-btn pos-pay-coming-soon"
            disabled
            title={t('Card / POS payments coming soon')}
            aria-disabled="true"
          >
            <span className="pos-pay-btn-main">
              <i className="fas fa-credit-card" /> {t('Card / POS')}
            </span>
            <span className="pos-pay-soon-badge">{t('Coming soon')}</span>
          </button>
        </div>

        <div className="pos-cash-section">
          <label htmlFor="tendered">{t('AMOUNT TENDERED')} ({currency})</label>
          <input
            id="tendered"
            type="number"
            inputMode="decimal"
            min="0"
            step={currency === 'XAF' || currency === 'XOF' ? '1' : '0.01'}
            className="pos-tendered-input"
            value={shownTendered}
            onFocus={() => {
              setEditing(true);
              setDraft(String(displayTendered));
            }}
            onBlur={() => setEditing(false)}
            onChange={(e) => {
              setDraft(e.target.value);
              commitTendered(e.target.value);
            }}
          />
          <div className="pos-change-box">
            <div className="pos-change-label">{t('CHANGE DUE')}</div>
            <div className="pos-change-val">{formatXaf(change)}</div>
          </div>
          <div className="pos-quick-amounts">
            {quickCashAmounts(currency).map((amt) => (
              <button
                key={amt}
                type="button"
                className="pos-quick-amt"
                onClick={() => {
                  setEditing(false);
                  commitTendered(amt);
                }}
              >
                {groupDigits(amt)}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          className="pos-complete-btn"
          disabled={!canComplete}
          onClick={onComplete}
        >
          <i className="fas fa-check" /> {t('COMPLETE SALE')}
        </button>

        <div className="pos-pay-footer">
          <button
            type="button"
            onClick={() => {
              setEditing(false);
              onTenderedChange(total);
            }}
          >
            {t('Full Payment')}
          </button>
        </div>
      </div>
    </div>
  );
}
