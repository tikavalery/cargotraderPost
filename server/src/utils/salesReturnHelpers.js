import SalesReturn from '../models/SalesReturn.js';
import Item from '../models/Item.js';
import { currentItemRetailValue } from '../constants/inventory.js';
import { loadStore, restoreInventory, itemBelongsToStore } from './posHelpers.js';
import { normalizeSku, skuEqualsFilter } from './uniqueItemSku.js';

/** Cash and store credit are the refund methods. */
const REFUND_METHODS = ['Cash', 'Store Credit'];

export { REFUND_METHODS };

/** Generate return ID: RET-2026-001 (max sequence + 1 — safe after deletes) */
export async function nextSalesReturnId(businessId) {
  const year = new Date().getFullYear();
  const prefix = `RET-${year}-`;
  const rows = await SalesReturn.find({ business: businessId }).select('returnId').lean();

  let max = 0;
  for (const row of rows || []) {
    const id = String(row?.returnId || '');
    if (!id.startsWith(prefix)) continue;
    const n = parseInt(id.slice(prefix.length), 10);
    if (Number.isFinite(n) && n > max) max = n;
  }
  return `${prefix}${String(max + 1).padStart(3, '0')}`;
}

export function bumpReturnId(returnId) {
  const match = String(returnId || '').match(/^(.*?)(\d+)$/);
  if (!match) return `${returnId}-2`;
  const width = match[2].length;
  const next = Number(match[2]) + 1;
  return `${match[1]}${String(next).padStart(width, '0')}`;
}

export function formatSalesReturn(doc) {
  if (!doc) return null;
  const r = doc.toObject ? doc.toObject() : { ...doc };
  const itemCount = (r.items || []).reduce((s, i) => s + (i.quantityReturned || 0), 0);
  return {
    ...r,
    id: r.returnId,
    itemCount,
    itemsReturned: itemCount,
    processedBy: r.returnedByName || '—',
    date: r.createdAt
  };
}

/** How many units of a transaction line can still be returned */
export function lineReturnableQty(line) {
  const sold = line.qty || 0;
  const already = line.returnedQty || 0;
  return Math.max(0, sold - already);
}

/**
 * Validate return line picks against a POS transaction.
 * @param {object} txn - PosTransaction document
 * @param {Array<{sku?, productId?, qty}>} picks
 */
function lineMatchesPick(line, pick) {
  const skuOk = !pick.sku || line.sku === pick.sku;
  const idOk = !pick.productId || String(line.productId || '') === String(pick.productId);
  if (pick.sku && pick.productId) return skuOk && idOk;
  return (pick.productId && idOk) || (pick.sku && line.sku === pick.sku);
}

export function validateReturnPicks(txn, picks) {
  if (!picks?.length) {
    throw new Error('Select at least one item to return');
  }

  const lines = txn.lines || [];
  const used = new Set();
  const normalized = [];
  for (const pick of picks) {
    const qty = Math.floor(Number(pick.qty) || 0);
    if (qty <= 0) continue;

    let index = Number.isInteger(Number(pick.lineIndex)) ? Number(pick.lineIndex) : -1;
    if (index < 0 || index >= lines.length || used.has(index) || !lineMatchesPick(lines[index], pick)) {
      index = lines.findIndex((line, i) => !used.has(i) && lineMatchesPick(line, pick));
    }
    const line = index >= 0 ? lines[index] : null;
    if (!line) {
      throw new Error(`Item not found on transaction: ${pick.sku || pick.productId}`);
    }
    used.add(index);

    const available = lineReturnableQty(line);
    if (qty > available) {
      throw new Error(
        `Cannot return ${qty} of "${line.name}" — only ${available} remaining (sold ${line.qty}, already returned ${line.returnedQty || 0})`
      );
    }

    normalized.push({
      productId: line.productId,
      sku: line.sku,
      name: line.name,
      quantityReturned: qty,
      unitPrice: line.price || 0,
      unitCost: line.unitCost || 0,
      targetPrice: line.targetPrice || line.price || 0,
      minimumPrice: line.minimumPrice || 0,
      category: line.category || '',
      icon: line.icon || '',
      color: line.color || '',
      totalAmount: (line.price || 0) * qty,
      lineRef: line
    });
  }

  if (!normalized.length) {
    throw new Error('Select at least one item with quantity greater than zero');
  }

  return normalized;
}

/**
 * Put returned stock back on the store shelf (and total inventory qty).
 * Uses the same productId-first path as POS sales so the correct Item row is updated
 * and becomes visible again in store inventory + POS.
 */
function returnLineRestored(line, restored) {
  const lineId = line.productId || line.itemId;
  const wanted = normalizeSku(line.sku).toLowerCase();
  return restored.some((row) => {
    if (lineId && (String(row.itemId) === String(lineId) || String(row.productId) === String(lineId))) return true;
    if (!wanted) return false;
    return [row.sku, row.lineSku].some((sku) => normalizeSku(sku).toLowerCase() === wanted);
  });
}

export async function restoreInventoryForReturn(businessId, storeId, items) {
  const lines = (items || []).map((row) => ({
    productId: row.productId || row.itemId,
    itemId: row.itemId,
    sku: row.sku,
    quantityReturned: row.quantityReturned || row.qty || 0,
    name: row.name,
    unitCost: row.unitCost,
    price: row.unitPrice || row.price,
    unitPrice: row.unitPrice || row.price,
    targetPrice: row.targetPrice,
    minimumPrice: row.minimumPrice,
    category: row.category,
    icon: row.icon,
    color: row.color
  }));

  const restored = await restoreInventory(businessId, lines, storeId);

  for (const row of items || []) {
    const match = restored.find((entry) => returnLineRestored(row, [entry]));
    if (match) row.itemId = match.itemId;
  }

  const expected = lines.filter((l) => (l.quantityReturned || 0) > 0).length;
  if (expected > 0 && restored.length < expected) {
    const missing = lines
      .filter((l) => !returnLineRestored(l, restored))
      .map((l) => l.name || l.sku || l.productId)
      .join(', ');
    console.error('[sales-return] failed to restock:', missing);
    throw new Error(
      `Could not restore inventory for: ${missing}. The return was not completed — check that the sold items still exist.`
    );
  }

  return restored;
}

/** Undo inventory restock when a sales return is deleted */
export async function reverseInventoryForReturn(businessId, items, storeId) {
  const store = storeId ? await loadStore(businessId, storeId) : null;

  for (const row of items || []) {
    const qty = Math.max(0, Number(row.quantityReturned) || 0);
    if (!qty) continue;

    let item = null;
    const idHint = row.itemId || row.productId;
    if (idHint) {
      item = await Item.findOne({ business: businessId, _id: idHint });
      if (!item) item = await Item.findOne({ business: businessId, itemId: String(idHint) });
    }
    if (!item && row.sku) {
      const sku = normalizeSku(row.sku);
      const matches = (await Item.find({ business: businessId, sku: skuEqualsFilter(sku) })).filter(
        (entry) => normalizeSku(entry.sku).toLowerCase() === sku.toLowerCase()
      );
      item =
        (storeId && matches.find((m) => String(m.storeId) === String(storeId))) ||
        (storeId && matches.find((m) => itemBelongsToStore(m, storeId, store))) ||
        matches[0] ||
        null;
    }
    if (!item) {
      console.warn('[sales-return] reverse restock: item not found', row.sku || row.productId);
      continue;
    }

    item.qty = Math.max(0, (item.qty || 0) - qty);
    if (item.qty === 0) item.status = 'Sold';
    item.purchaseValue = (Number(item.purchasePrice) || 0) * item.qty;
    item.value = currentItemRetailValue(item);
    await item.save();
  }
}

function txnStatusAfterReturnChange(lines) {
  const hasReturns = (lines || []).some((l) => (l.returnedQty || 0) > 0);
  if (!hasReturns) return 'completed';
  const allFullyReturned = (lines || []).every((l) => lineReturnableQty(l) === 0);
  return allFullyReturned ? 'returned' : 'partially_returned';
}

export { txnStatusAfterReturnChange };
