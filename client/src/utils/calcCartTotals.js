import { fromXaf, toXaf } from '../constants/financeConstants';

/** True when the cash entered covers the sale in the currency the cashier sees. */
export function displayTenderedCovers(tenderedXaf, totalXaf, currency) {
  if (!(Number(totalXaf) > 0)) return false;
  const due = fromXaf(totalXaf, currency);
  const paid = fromXaf(tenderedXaf, currency);
  return paid + 0.001 >= due;
}

/**
 * Store a typed tender amount as XAF.
 * If it matches the displayed total but rounds a few XAF short, keep the exact total.
 */
export function xafFromTenderInput(displayAmount, currency, totalXaf) {
  const paid = Number(displayAmount);
  if (!Number.isFinite(paid) || paid <= 0) return 0;
  const xaf = toXaf(paid, currency);
  const due = Number(totalXaf) || 0;
  if (displayTenderedCovers(xaf, due, currency) && xaf < due) return due;
  return xaf;
}

export function calcCartTotals(lines, discType = 'pct', discVal = 0, promoPct = 0) {
  const subtotal = (lines || []).reduce((s, l) => s + (l.price || 0) * (l.qty || 1), 0);
  let discount =
    discType === 'pct'
      ? Math.round(subtotal * (Number(discVal) || 0) / 100)
      : Math.min(subtotal, Number(discVal) || 0);
  if (promoPct > 0) {
    discount += Math.round((subtotal - discount) * promoPct / 100);
  }
  const total = Math.max(0, subtotal - discount);
  const itemCount = (lines || []).reduce((s, l) => s + (l.qty || 1), 0);
  return { subtotal, discount, tax: 0, total, itemCount };
}

export function calcChange(tendered, total) {
  return Math.max(0, (Number(tendered) || 0) - total);
}
