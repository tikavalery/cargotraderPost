/** Client helpers for shipment landed-cost worksheet (XAF). */

export const DEFAULT_LANDED_RATES = {
  insurancePct: 2,
  dutyPct: 18,
  vatPct: 19.25,
  freightTotalXaf: 0,
  clearingXaf: 0
};

export function lineTotalXaf(line = {}) {
  return (
    (Number(line.purchaseCostXaf) || 0) +
    (Number(line.freightXaf) || 0) +
    (Number(line.insuranceXaf) || 0) +
    (Number(line.dutyXaf) || 0) +
    (Number(line.vatXaf) || 0) +
    (Number(line.otherXaf) || 0)
  );
}

/** Split total across weights without rounding drift (sum always equals total). */
export function allocateAmountByWeights(total, weights = []) {
  const n = weights.length;
  if (n === 0) return [];
  const T = Math.max(0, Math.round(Number(total) || 0));
  if (T === 0) return Array(n).fill(0);

  const safeWeights = weights.map((w) => Math.max(0, Number(w) || 0));
  const sumW = safeWeights.reduce((s, w) => s + w, 0);
  if (sumW <= 0) {
    const base = Math.floor(T / n);
    const out = Array(n).fill(base);
    let rem = T - base * n;
    for (let i = 0; rem > 0; i += 1, rem -= 1) out[i % n] += 1;
    return out;
  }

  const exact = safeWeights.map((w) => (T * w) / sumW);
  const floors = exact.map((x) => Math.floor(x));
  let rem = T - floors.reduce((a, b) => a + b, 0);
  const order = exact
    .map((x, i) => ({ i, frac: x - Math.floor(x) }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i);
  const out = [...floors];
  for (let k = 0; k < rem; k += 1) out[order[k].i] += 1;
  return out;
}

/** Item purchase total (qty × unit price), before any edited goods override. */
export function itemGoodsTotalXaf(rows = []) {
  return rows.reduce((sum, row) => {
    const qty = Math.max(0, Number(row.qty) || 0);
    const unit = Math.max(0, Number(row.unitPurchasePrice) || 0);
    return sum + Math.round(qty * unit);
  }, 0);
}

/**
 * Spread an edited goods total across lines using each item's own purchase value
 * as the weight, so a new figure does not compound a previous override.
 */
export function scalePurchaseCosts(rows = [], goodsTotalXaf) {
  const total = Math.max(0, Math.round(Number(goodsTotalXaf) || 0));
  const weights = rows.map((row) => {
    const qty = Math.max(0, Number(row.qty) || 0);
    const unit = Math.max(0, Number(row.unitPurchasePrice) || 0);
    const fromItem = Math.round(qty * unit);
    if (fromItem > 0) return fromItem;
    return Math.max(0, Math.round(Number(row.purchaseCostXaf) || 0));
  });
  const allocated = allocateAmountByWeights(total, weights);
  return rows.map((row, i) => ({ ...row, purchaseCostXaf: allocated[i] || 0 }));
}

export function applyLandedCostEstimates(rows = [], ratesInput = {}) {
  const rates = { ...DEFAULT_LANDED_RATES, ...ratesInput };
  const insurancePct = Number(rates.insurancePct) || 0;
  const dutyPct = Number(rates.dutyPct) || 0;
  const vatPct = Number(rates.vatPct) || 0;
  const freightTotal = Math.max(0, Math.round(Number(rates.freightTotalXaf) || 0));
  const clearingTotal = Math.max(0, Math.round(Number(rates.clearingXaf) || 0));
  const purchases = rows.map((row) => Math.max(0, Math.round(Number(row.purchaseCostXaf) || 0)));
  const freights = allocateAmountByWeights(freightTotal, purchases);

  const nextRows = rows.map((row, i) => {
    const purchase = purchases[i];
    const freight = freights[i] || 0;
    const insurance = Math.round(purchase * (insurancePct / 100));
    const duty = Math.round((purchase + freight) * (dutyPct / 100));
    const vat = Math.round((purchase + freight + insurance + duty) * (vatPct / 100));
    const costs = {
      purchaseCostXaf: purchase,
      freightXaf: freight,
      insuranceXaf: insurance,
      dutyXaf: duty,
      vatXaf: vat,
      otherXaf: Math.max(0, Math.round(Number(row.otherXaf) || 0))
    };
    return { ...row, ...costs, lineTotalXaf: lineTotalXaf(costs) };
  });

  return {
    rates: {
      insurancePct,
      dutyPct,
      vatPct,
      freightTotalXaf: freightTotal,
      clearingXaf: clearingTotal
    },
    rows: nextRows
  };
}

export function computeWorksheetTotals(rows = [], rates = {}, extraFees = []) {
  const clearing = Math.max(0, Math.round(Number(rates.clearingXaf) || 0));
  const extraTotal = extraFees.reduce((s, f) => s + (Number(f.amountXaf) || 0), 0);
  const goodsCostXaf = rows.reduce((s, r) => s + (Number(r.purchaseCostXaf) || 0), 0);
  const freightFromRates = Math.max(0, Math.round(Number(rates.freightTotalXaf) || 0));
  const freightFromLines = rows.reduce((s, r) => s + (Number(r.freightXaf) || 0), 0);
  const freightCostXaf =
    rates.freightTotalXaf != null && rates.freightTotalXaf !== ''
      ? freightFromRates
      : freightFromLines;
  const taxCostXaf = rows.reduce(
    (s, r) =>
      s +
      (Number(r.insuranceXaf) || 0) +
      (Number(r.dutyXaf) || 0) +
      (Number(r.vatXaf) || 0),
    0
  );
  const otherCostXaf = rows.reduce((s, r) => s + (Number(r.otherXaf) || 0), 0);
  return {
    goodsCostXaf,
    freightCostXaf,
    taxCostXaf,
    clearingXaf: clearing,
    extraFeesXaf: extraTotal,
    grandTotalXaf: goodsCostXaf + freightCostXaf + taxCostXaf + otherCostXaf + clearing + extraTotal
  };
}

export function newExtraFee() {
  return {
    id: `fee-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    label: '',
    amountXaf: 0
  };
}
