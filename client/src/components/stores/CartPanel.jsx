import { useState } from 'react';
import { formatXaf } from '../../utils/format';
import { cartLineKey } from '../../hooks/usePosCart';
import { posApi } from '../../services/posApi';
import PosProductThumb from './PosProductThumb';
import { useT } from '../../i18n/LanguageContext';
import { useCurrency } from '../../context/CurrencyContext';
import { fromXaf, toXaf } from '../../constants/financeConstants';
import { priceRangeLabel } from '../../utils/priceRange';
import { useToast } from '../../context/ToastContext';

function SalePriceEditor({ line, onCommit }) {
  const t = useT();
  const { currency } = useCurrency();
  const { showToast } = useToast();
  const [draft, setDraft] = useState('');
  const [focused, setFocused] = useState(false);
  const display = fromXaf(line.price, currency);
  const range = priceRangeLabel(line.minimumPrice, line.targetPrice || line.price, t);
  const canBargain = Number(line.minimumPrice) > 0
    && Number(line.targetPrice || line.price) > Number(line.minimumPrice);

  const commit = () => {
    setFocused(false);
    const typed = Number(draft);
    if (!draft || !Number.isFinite(typed) || typed <= 0) return;
    const target = Number(line.targetPrice) || Number(line.price) || 0;
    const minimum = Number(line.minimumPrice) || 0;
    let xaf = Math.round(Number(toXaf(typed, currency)) || 0);
    if (target > 0 && xaf > target) {
      xaf = target;
      showToast(t('Selling price cannot be higher than the target price'));
    } else if (minimum > 0 && xaf < minimum) {
      xaf = minimum;
      showToast(t('Selling price cannot be lower than the minimum price'));
    }
    onCommit(xaf);
  };

  return (
    <>
      {range && <div className="pos-price-range">{range}</div>}
      {canBargain ? (
        <label className="pos-sale-price">
          <span>{t('Selling price')}</span>
          <input
            className="pos-sale-price-input"
            type="number"
            min="0"
            step="any"
            value={focused ? draft : display}
            onFocus={() => {
              setFocused(true);
              setDraft(display == null ? '' : String(display));
            }}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
            }}
            aria-label={t('Selling price')}
          />
        </label>
      ) : (
        <div className="pos-cart-line-price">{formatXaf(line.price)}</div>
      )}
    </>
  );
}

export default function CartPanel({
  lines,
  totals,
  discType,
  discVal,
  promoCode,
  onDiscTypeChange,
  onDiscValChange,
  onPromoApply,
  onPromoClear,
  onUpdateQty,
  onUpdatePrice,
  onRemoveLine,
  onHold,
  onCancel
}) {
  const t = useT();
  const { currency } = useCurrency();
  const [promoInput, setPromoInput] = useState('');
  const [applying, setApplying] = useState(false);

  const applyPromo = async () => {
    if (!promoInput.trim()) return;
    setApplying(true);
    try {
      const res = await posApi.validatePromo(promoInput.trim());
      if (res.data?.valid) {
        onPromoApply(promoInput.trim().toUpperCase(), res.data.discountPct);
        setPromoInput('');
      } else {
        onPromoApply('', 0);
        alert(t('Invalid promo code'));
      }
    } catch {
      const code = promoInput.trim().toUpperCase();
      const pct = code === 'THRIFT10' ? 10 : code === 'WELCOME5' ? 5 : 0;
      if (pct) onPromoApply(code, pct);
      else alert(t('Invalid promo code'));
    } finally {
      setApplying(false);
    }
  };

  return (
    <div className="pos-card pos-cart-card">
      <div className="pos-card-header">
        <div className="pos-card-title">
          <i className="fas fa-shopping-cart" /> {t('Current Sale')}
        </div>
        <div className="pos-card-actions">
          <button type="button" className="pos-btn-outline" onClick={onHold}>
            {t('Hold')}
          </button>
          <button type="button" className="pos-btn-text-danger" onClick={onCancel}>
            {t('Cancel')}
          </button>
        </div>
      </div>
      <div className="pos-card-body">
        {lines.length === 0 ? (
          <div className="pos-cart-empty">
            <i className="fas fa-shopping-basket" />
            <p>{t('Cart is empty')}</p>
            <span>{t('Tap a product to add items')}</span>
          </div>
        ) : (
          <div className="pos-cart-lines">
            {lines.map((line) => (
              <div key={cartLineKey(line)} className="pos-cart-line">
                <div className="pos-cart-line-main">
                  <div
                    className="pos-cart-thumb"
                    style={{ background: line.image ? 'var(--bg)' : `${line.color || '#E8ECF0'}33` }}
                  >
                    <PosProductThumb
                      image={line.image}
                      icon={line.icon}
                      color={line.color}
                      className="pos-cart-photo"
                      iconClassName="pos-cart-icon"
                    />
                  </div>
                  <div className="pos-cart-line-info">
                    <div className="pos-cart-line-name" title={line.name}>
                      {line.name}
                    </div>
                    <div className="pos-cart-line-meta">
                      {t(line.catLabel || line.category || '')}
                    </div>
                    <SalePriceEditor
                      line={line}
                      onCommit={(priceXaf) => onUpdatePrice?.(cartLineKey(line), priceXaf)}
                    />
                  </div>
                  <button
                    type="button"
                    className="pos-line-delete"
                    onClick={() => onRemoveLine(cartLineKey(line))}
                    aria-label={t('Remove')}
                  >
                    <i className="fas fa-trash" />
                  </button>
                </div>
                <div className="pos-cart-line-actions">
                  <div className="pos-qty-stepper">
                    <button
                      type="button"
                      className="pos-qty-btn"
                      onClick={() => onUpdateQty(cartLineKey(line), -1)}
                      aria-label={t('Decrease quantity')}
                    >
                      −
                    </button>
                    <span className="pos-qty-val">{line.qty}</span>
                    <button
                      type="button"
                      className="pos-qty-btn"
                      onClick={() => onUpdateQty(cartLineKey(line), 1)}
                      aria-label={t('Increase quantity')}
                    >
                      +
                    </button>
                  </div>
                  <div className="pos-line-total">{formatXaf(line.price * line.qty)}</div>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="pos-discount-section">
          <div className="pos-disc-toggle">
            <button
              type="button"
              className={discType === 'pct' ? 'active' : ''}
              onClick={() => onDiscTypeChange('pct')}
            >
              %
            </button>
            <button
              type="button"
              className={discType === 'xaf' ? 'active' : ''}
              onClick={() => onDiscTypeChange('xaf')}
            >
              {currency}
            </button>
          </div>
          <div className="pos-disc-row">
            <input
              type="number"
              className="pos-disc-input"
              value={discVal}
              min={0}
              step={discType === 'pct' ? 1 : (currency === 'XAF' || currency === 'XOF' ? 100 : 0.01)}
              placeholder="0"
              onChange={(e) => onDiscValChange(Number(e.target.value) || 0)}
            />
            <span className="pos-disc-applied">
              {t('Applied: −{amount}', { amount: formatXaf(totals.discount) })}
            </span>
          </div>
          {Number(totals.discount) > 0 && (
            <div className="pos-discount-warning" role="status">
              <i className="fas fa-exclamation-triangle" />
              {t('Discount of {amount} is active on this sale', {
                amount: formatXaf(totals.discount)
              })}
            </div>
          )}
          <div className="pos-promo-row">
            <input
              type="text"
              className="pos-promo-input"
              placeholder={t('Promo code')}
              value={promoInput}
              onChange={(e) => setPromoInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && applyPromo()}
            />
            <button
              type="button"
              className="pos-btn-scan pos-promo-apply"
              onClick={applyPromo}
              disabled={applying}
            >
              {t('Apply')}
            </button>
          </div>
          {promoCode && (
            <span className="pos-promo-chip">
              {promoCode}
              <button
                type="button"
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit' }}
                onClick={onPromoClear}
                aria-label={t('Clear promo')}
              >
                ×
              </button>
            </span>
          )}
        </div>

        <div className="pos-summary">
          <div className="pos-summary-row">
            <span>{t('Subtotal')}</span>
            <span>{formatXaf(totals.subtotal)}</span>
          </div>
          <div className="pos-summary-row discount">
            <span>{t('Discount')}</span>
            <span>−{formatXaf(totals.discount)}</span>
          </div>
          <div className="pos-summary-row">
            <span>{t('Tax')}</span>
            <span>{formatXaf(totals.tax)}</span>
          </div>
          <div className="pos-grand-total">
            <div className="pos-grand-num">{formatXaf(totals.total)}</div>
          </div>
        </div>
      </div>
    </div>
  );
}
