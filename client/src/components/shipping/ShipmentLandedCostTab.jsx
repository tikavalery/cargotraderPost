import { useEffect, useMemo, useState } from 'react';
import { shippingApi } from '../../services/shippingApi';
import { fmtCurrency, fromXaf, toXaf } from '../../constants/financeConstants';
import { CURRENCY_SYMBOLS } from '../../theme/authConstants';
import { useCurrency } from '../../context/CurrencyContext';
import {
  DEFAULT_LANDED_RATES,
  applyLandedCostEstimates,
  computeWorksheetTotals,
  itemGoodsTotalXaf,
  lineTotalXaf,
  newExtraFee,
  scalePurchaseCosts
} from '../../utils/landedCostSheet';

function numOrEmpty(v) {
  if (v === '' || v == null) return '';
  const n = Number(v);
  return Number.isFinite(n) ? n : '';
}

function displayTextFromXaf(value, currency) {
  if (value === '' || value == null) return '';
  const n = Number(value);
  if (!Number.isFinite(n)) return '';
  return String(fromXaf(n, currency));
}

/** Amounts are stored in XAF. The field shows and accepts the preferred currency. */
function MoneyInput({ id, valueXaf, onChangeXaf, disabled, ariaLabel, currency }) {
  const [draft, setDraft] = useState(null);
  const code = currency || 'USD';
  const whole = code === 'XAF' || code === 'XOF';
  const shown = draft != null ? draft : displayTextFromXaf(valueXaf, code);
  const symbol = CURRENCY_SYMBOLS[code] || code;

  return (
    <div className="ship-lc-usd">
      <span className="ship-lc-usd-prefix" aria-hidden="true">{symbol}</span>
      <input
        id={id}
        type="number"
        min="0"
        step={whole ? '1' : '0.01'}
        className="ship-lc-input ship-lc-input-usd"
        value={shown}
        disabled={disabled}
        aria-label={ariaLabel}
        onFocus={() => setDraft(displayTextFromXaf(valueXaf, code))}
        onChange={(e) => {
          const raw = e.target.value;
          setDraft(raw);
          if (raw === '' || raw === '.') {
            onChangeXaf('');
            return;
          }
          const n = Number(raw);
          if (!Number.isFinite(n)) return;
          onChangeXaf(toXaf(Math.max(0, n), code));
        }}
        onBlur={() => setDraft(null)}
      />
    </div>
  );
}

export default function ShipmentLandedCostTab({
  shipmentId,
  open,
  readOnly = false,
  canViewCost = true,
  showToast,
  onShipmentUpdated,
  onTotalsChange
}) {
  const { currency } = useCurrency();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [rates, setRates] = useState(DEFAULT_LANDED_RATES);
  const [rows, setRows] = useState([]);
  const [extraFees, setExtraFees] = useState([]);
  const [snapshot, setSnapshot] = useState(null);

  const itemCount = rows.length;
  const unitCount = useMemo(
    () => rows.reduce((s, r) => s + (Number(r.qty) || 0), 0),
    [rows]
  );
  const originalGoodsXaf = useMemo(() => itemGoodsTotalXaf(rows), [rows]);

  const load = () => {
    if (!shipmentId) return;
    setLoading(true);
    shippingApi
      .getLandedCost(shipmentId)
      .then((res) => {
        const data = res.data?.data || {};
        const loadedRows = (data.rows || []).map((r) => ({
          ...r,
          lineTotalXaf: lineTotalXaf(r)
        }));
        const fromItems = itemGoodsTotalXaf(loadedRows);
        const savedGoods = data.rates?.goodsTotalXaf;
        const goodsTotalXaf = savedGoods != null && savedGoods !== ''
          ? Math.round(Number(savedGoods) || 0)
          : (Number(data.totals?.goodsCostXaf) || fromItems);
        setRates({
          ...DEFAULT_LANDED_RATES,
          ...(data.rates || {}),
          goodsTotalXaf
        });
        setRows(loadedRows);
        setExtraFees(data.extraFees || []);
        setSnapshot(null);
        if (data.totals) onTotalsChange?.(data.totals);
      })
      .catch((err) => {
        showToast?.(err.response?.data?.message || 'Could not load landed cost worksheet');
        setRows([]);
        setExtraFees([]);
        setSnapshot(null);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (!open || !shipmentId) return;
    load();
  }, [open, shipmentId]); // eslint-disable-line react-hooks/exhaustive-deps

  const updateRate = (key, value) => {
    setRates((r) => ({ ...r, [key]: value === '' ? '' : Number(value) }));
    setSnapshot(null);
  };

  const handleCalculate = () => {
    if (readOnly || !rows.length) return;
    const goodsTotalXaf = Math.max(0, Math.round(Number(rates.goodsTotalXaf) || 0));
    const scaled = scalePurchaseCosts(rows, goodsTotalXaf);
    const estimated = applyLandedCostEstimates(scaled, rates);
    const nextRates = { ...estimated.rates, goodsTotalXaf };
    const fees = extraFees.map((f) => ({ ...f }));
    const totals = computeWorksheetTotals(estimated.rows, nextRates, fees);
    setSnapshot({
      rates: nextRates,
      rows: estimated.rows,
      extraFees: fees,
      totals
    });
    onTotalsChange?.(totals);
  };

  const handleSave = async () => {
    if (readOnly || !snapshot) return;
    setSaving(true);
    try {
      const payload = {
        rates: {
          insurancePct: Number(snapshot.rates.insurancePct) || 0,
          dutyPct: Number(snapshot.rates.dutyPct) || 0,
          vatPct: Number(snapshot.rates.vatPct) || 0,
          freightTotalXaf: Math.round(Number(snapshot.rates.freightTotalXaf) || 0),
          clearingXaf: Math.round(Number(snapshot.rates.clearingXaf) || 0),
          goodsTotalXaf: Math.round(Number(snapshot.rates.goodsTotalXaf) || 0)
        },
        rows: snapshot.rows.map((r) => ({
          itemKey: r.itemKey,
          purchaseCostXaf: Math.round(Number(r.purchaseCostXaf) || 0),
          freightXaf: Math.round(Number(r.freightXaf) || 0),
          insuranceXaf: Math.round(Number(r.insuranceXaf) || 0),
          dutyXaf: Math.round(Number(r.dutyXaf) || 0),
          vatXaf: Math.round(Number(r.vatXaf) || 0),
          otherXaf: Math.round(Number(r.otherXaf) || 0)
        })),
        extraFees: snapshot.extraFees.map((f) => ({
          id: f.id,
          label: f.label,
          amountXaf: Math.round(Number(f.amountXaf) || 0)
        }))
      };
      const res = await shippingApi.saveLandedCost(shipmentId, payload);
      const data = res.data?.data || {};
      const savedRows = (data.rows || []).map((r) => ({ ...r, lineTotalXaf: lineTotalXaf(r) }));
      const savedGoods = data.rates?.goodsTotalXaf;
      setRates({
        ...DEFAULT_LANDED_RATES,
        ...(data.rates || {}),
        goodsTotalXaf: savedGoods != null && savedGoods !== ''
          ? Math.round(Number(savedGoods) || 0)
          : (Number(data.totals?.goodsCostXaf) || itemGoodsTotalXaf(savedRows))
      });
      setRows(savedRows);
      setExtraFees(data.extraFees || []);
      setSnapshot(null);
      if (data.totals) onTotalsChange?.(data.totals);
      showToast?.(res.data?.message || 'Landed cost saved', 'success');
      onShipmentUpdated?.(res.data?.shipment);
    } catch (err) {
      showToast?.(err.response?.data?.message || 'Could not save landed cost');
    } finally {
      setSaving(false);
    }
  };

  const addFee = () => {
    setExtraFees((prev) => [...prev, newExtraFee()]);
    setSnapshot(null);
  };

  const updateFee = (id, key, value) => {
    setExtraFees((prev) =>
      prev.map((f) => (f.id === id ? { ...f, [key]: key === 'amountXaf' ? numOrEmpty(value) : value } : f))
    );
    setSnapshot(null);
  };

  const removeFee = (id) => {
    setExtraFees((prev) => prev.filter((f) => f.id !== id));
    setSnapshot(null);
  };

  if (!canViewCost) {
    return (
      <div className="ship-lc-empty">
        <i className="fas fa-lock" />
        <p>You do not have permission to view cost details.</p>
      </div>
    );
  }

  if (loading) {
    return (
      <p className="ship-lc-loading">
        <i className="fas fa-spinner fa-spin" /> Loading landed cost…
      </p>
    );
  }

  return (
    <div className="ship-lc-panel">
      <div className="ship-lc-toolbar">
        <div className="ship-lc-toolbar-text">
          <h3 className="ship-lc-title">Landed cost worksheet</h3>
          <p className="ship-lc-sub">
            Goods start from Individual Items
            ({itemCount} line{itemCount === 1 ? '' : 's'} · {unitCount} unit{unitCount === 1 ? '' : 's'}).
            Calculate updates the totals below. Save stores those figures.
          </p>
        </div>
        {!readOnly && (
          <div className="ship-lc-toolbar-actions">
            <button
              type="button"
              className="btn-secondary ship-lc-btn"
              disabled={!itemCount}
              onClick={handleCalculate}
            >
              <i className="fas fa-calculator" />
              Calculate
            </button>
            <button
              type="button"
              className="btn-save-changes ship-lc-btn"
              disabled={saving || !snapshot}
              onClick={handleSave}
            >
              <i className={`fas ${saving ? 'fa-spinner fa-spin' : 'fa-save'}`} />
              {saving ? 'Saving…' : 'Save calculations'}
            </button>
          </div>
        )}
      </div>

      {!itemCount && (
        <div className="ship-lc-empty">
          <i className="fas fa-box-open" />
          <p>No items on this shipment yet. Transfer stock under Individual Items first.</p>
        </div>
      )}

      <div className="ship-lc-rates">
        <div className="ship-lc-rate">
          <label htmlFor="lc-goods">
            Cost of goods ({currency})
            <span className="ship-lc-rate-hint">
              Original from individual items:{' '}
              <strong className="ship-lc-origin-goods">{fmtCurrency(currency, originalGoodsXaf)}</strong>
              . You can change the figure before calculating.
            </span>
          </label>
          <MoneyInput
            id="lc-goods"
            currency={currency}
            valueXaf={rates.goodsTotalXaf}
            disabled={readOnly || !itemCount}
            ariaLabel={`Cost of goods in ${currency}`}
            onChangeXaf={(v) => updateRate('goodsTotalXaf', v)}
          />
        </div>
        <div className="ship-lc-rate">
          <label htmlFor="lc-ins">Insurance %</label>
          <input
            id="lc-ins"
            type="number"
            min="0"
            step="0.1"
            className="ship-lc-input"
            value={rates.insurancePct}
            disabled={readOnly || !itemCount}
            onChange={(e) => updateRate('insurancePct', e.target.value)}
          />
        </div>
        <div className="ship-lc-rate">
          <label htmlFor="lc-duty">Duty %</label>
          <input
            id="lc-duty"
            type="number"
            min="0"
            step="0.1"
            className="ship-lc-input"
            value={rates.dutyPct}
            disabled={readOnly || !itemCount}
            onChange={(e) => updateRate('dutyPct', e.target.value)}
          />
        </div>
        <div className="ship-lc-rate">
          <label htmlFor="lc-vat">VAT %</label>
          <input
            id="lc-vat"
            type="number"
            min="0"
            step="0.1"
            className="ship-lc-input"
            value={rates.vatPct}
            disabled={readOnly || !itemCount}
            onChange={(e) => updateRate('vatPct', e.target.value)}
          />
        </div>
        <div className="ship-lc-rate">
          <label htmlFor="lc-freight">Freight total ({currency})</label>
          <MoneyInput
            id="lc-freight"
            currency={currency}
            valueXaf={rates.freightTotalXaf}
            disabled={readOnly || !itemCount}
            ariaLabel={`Freight total in ${currency}`}
            onChangeXaf={(v) => updateRate('freightTotalXaf', v)}
          />
        </div>
        <div className="ship-lc-rate">
          <label htmlFor="lc-clear">Clearing / handling ({currency})</label>
          <MoneyInput
            id="lc-clear"
            currency={currency}
            valueXaf={rates.clearingXaf}
            disabled={readOnly || !itemCount}
            ariaLabel={`Clearing and handling in ${currency}`}
            onChangeXaf={(v) => updateRate('clearingXaf', v)}
          />
        </div>
      </div>

      <div className="ship-lc-extras">
        <div className="ship-lc-extras-head">
          <h4>Other fees</h4>
          {!readOnly && (
            <button type="button" className="btn-ghost ship-lc-btn" onClick={addFee}>
              <i className="fas fa-plus" /> Add fee
            </button>
          )}
        </div>
        <p className="ship-lc-sub">
          Port storage, agent fees, demurrage, or anything else not covered above. Amounts use your preferred currency.
        </p>
        {!extraFees.length ? (
          <p className="ship-lc-extras-empty">No extra fees yet.</p>
        ) : (
          <ul className="ship-lc-fee-list">
            {extraFees.map((fee) => (
              <li key={fee.id} className="ship-lc-fee-row">
                <input
                  className="form-input ship-lc-fee-label"
                  placeholder="Fee name"
                  value={fee.label}
                  disabled={readOnly}
                  onChange={(e) => updateFee(fee.id, 'label', e.target.value)}
                />
                <MoneyInput
                  currency={currency}
                  valueXaf={fee.amountXaf}
                  disabled={readOnly}
                  ariaLabel={`${fee.label || 'Fee'} amount in ${currency}`}
                  onChangeXaf={(v) => updateFee(fee.id, 'amountXaf', v)}
                />
                {!readOnly && (
                  <button
                    type="button"
                    className="ship-lc-fee-remove"
                    aria-label="Remove fee"
                    onClick={() => removeFee(fee.id)}
                  >
                    <i className="fas fa-trash-alt" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
