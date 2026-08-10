/** Per-shipment landed cost worksheet (amounts in XAF). */

export const DEFAULT_LANDED_RATES = {
  insurancePct: 2,
  dutyPct: 18,
  vatPct: 19.25,
  freightTotalXaf: 0,
  clearingXaf: 0
};

export function emptyLineCosts() {
  return {
    purchaseCostXaf: 0,
    freightXaf: 0,
    insuranceXaf: 0,
    dutyXaf: 0,
    vatXaf: 0,
    otherXaf: 0
  };
}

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

export function readLandedCostSheet(shipmentDoc) {
  const tracking = shipmentDoc?.tracking || {};
  const sheet = tracking.landedCostSheet;
  if (!sheet || typeof sheet !== 'object') {
    return {
      rates: { ...DEFAULT_LANDED_RATES },
      lines: {},
      extraFees: []
    };
  }
  return {
    rates: { ...DEFAULT_LANDED_RATES, ...(sheet.rates || {}) },
    lines: sheet.lines && typeof sheet.lines === 'object' ? sheet.lines : {},
    extraFees: Array.isArray(sheet.extraFees) ? sheet.extraFees : []
  };
}

export function normalizeExtraFees(fees = []) {
  return (Array.isArray(fees) ? fees : [])
    .map((f, i) => ({
      id: String(f?.id || `fee-${i}-${Date.now()}`),
      label: String(f?.label || '').trim() || `Extra fee ${i + 1}`,
      amountXaf: Math.max(0, Math.round(Number(f?.amountXaf) || 0))
    }))
    .filter((f) => f.label);
}

export function normalizeLine(raw = {}, fallbackPurchase = 0) {
  return {
    purchaseCostXaf: Math.max(
      0,
      Math.round(Number(raw.purchaseCostXaf ?? fallbackPurchase) || 0)
    ),
    freightXaf: Math.max(0, Math.round(Number(raw.freightXaf) || 0)),
    insuranceXaf: Math.max(0, Math.round(Number(raw.insuranceXaf) || 0)),
    dutyXaf: Math.max(0, Math.round(Number(raw.dutyXaf) || 0)),
    vatXaf: Math.max(0, Math.round(Number(raw.vatXaf) || 0)),
    otherXaf: Math.max(0, Math.round(Number(raw.otherXaf) || 0))
  };
}

/** Build worksheet rows from stock items + saved overrides. */
export function buildLandedCostWorksheet(items = [], savedSheet = null) {
  const sheet = savedSheet || {
    rates: { ...DEFAULT_LANDED_RATES },
    lines: {},
    extraFees: []
  };
  const rates = { ...DEFAULT_LANDED_RATES, ...(sheet.rates || {}) };
  const savedLines = sheet.lines || {};

  const rows = items.map((item) => {
    const itemKey = String(item._id || item.id);
    const qty = Math.max(0, Number(item.qty) || 0);
    const unit = Math.max(0, Number(item.purchasePrice) || 0);
    const defaultPurchase = Math.round(qty * unit);
    const saved = savedLines[itemKey];
    const costs = normalizeLine(saved, defaultPurchase);
    return {
      itemKey,
      _id: itemKey,
      name: item.name || 'Item',
      sku: item.sku || '',
      qty,
      unitPurchasePrice: unit,
      ...costs,
      lineTotalXaf: lineTotalXaf(costs)
    };
  });

  const extraFees = normalizeExtraFees(sheet.extraFees);
  const extraTotal = extraFees.reduce((s, f) => s + (Number(f.amountXaf) || 0), 0);
  const clearing = Math.max(0, Math.round(Number(rates.clearingXaf) || 0));
  const goodsCostXaf = rows.reduce((s, r) => s + (Number(r.purchaseCostXaf) || 0), 0);
  // Prefer entered freight total so expense sync matches the calculator (not rounded line sum).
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
    rates,
    rows,
    extraFees,
    totals: {
      goodsCostXaf,
      freightCostXaf,
      taxCostXaf,
      clearingXaf: clearing,
      extraFeesXaf: extraTotal,
      grandTotalXaf: goodsCostXaf + freightCostXaf + taxCostXaf + otherCostXaf + clearing + extraTotal
    }
  };
}

/**
 * Split `total` across weights so Math.round per-line does not drift the sum
 * (e.g. freight 1000 → 1001). Uses largest-remainder after floor.
 */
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

/**
 * Apply estimate rates across lines.
 * Freight allocated by purchase-cost share (exact total preserved).
 */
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
    return {
      ...row,
      ...costs,
      lineTotalXaf: lineTotalXaf(costs)
    };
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

export function sheetPayloadFromWorksheet(worksheet) {
  const lines = {};
  for (const row of worksheet.rows || []) {
    lines[row.itemKey] = {
      purchaseCostXaf: Math.round(Number(row.purchaseCostXaf) || 0),
      freightXaf: Math.round(Number(row.freightXaf) || 0),
      insuranceXaf: Math.round(Number(row.insuranceXaf) || 0),
      dutyXaf: Math.round(Number(row.dutyXaf) || 0),
      vatXaf: Math.round(Number(row.vatXaf) || 0),
      otherXaf: Math.round(Number(row.otherXaf) || 0)
    };
  }
  const totals = worksheet.totals || {};
  return {
    version: 1,
    rates: { ...DEFAULT_LANDED_RATES, ...(worksheet.rates || {}) },
    lines,
    extraFees: normalizeExtraFees(worksheet.extraFees),
    // Exact XAF total for list/header display (avoids USD round-trip drift).
    grandTotalXaf: Math.max(0, Math.round(Number(totals.grandTotalXaf) || 0)),
    updatedAt: new Date().toISOString()
  };
}

/** Preferred landed cost in XAF for a shipment document. */
export function resolveLandedCostXaf(doc = {}) {
  const sheet = doc?.tracking?.landedCostSheet;
  const fromSheet = Math.round(Number(sheet?.grandTotalXaf) || 0);
  if (fromSheet > 0) return fromSheet;
  const fromParts =
    (Number(doc.goodsCost) || 0) +
    (Number(doc.shippingCost) || 0) +
    (Number(doc.dutiesCost) || 0) +
    (Number(doc.clearingCost) || 0);
  if (fromParts > 0) return Math.round(fromParts);
  return Math.round((Number(doc.landedCostUsd) || 0) * 600);
}
