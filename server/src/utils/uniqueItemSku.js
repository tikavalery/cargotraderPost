import Item from '../models/Item.js';
import { Purchase } from '../models/Purchase.js';
import { categoryPrefix, normalizeCategory } from '../constants/inventory.js';
import ApiError from './ApiError.js';

const repairs = new Map();

export function normalizeSku(value) {
  return String(value ?? '').trim();
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Case-insensitive exact match. Scanning treats ABC and abc as the same SKU. */
export function skuEqualsFilter(sku) {
  return { $regex: `^${escapeRegExp(normalizeSku(sku))}$`, $options: 'i' };
}

export async function findItemBySku(businessId, sku, { excludeId, excludePurchaseId } = {}) {
  const code = normalizeSku(sku);
  if (!code || !businessId) return null;
  const rows = await Item.find({ business: businessId, sku: skuEqualsFilter(code) })
    .select('_id sku name purchaseId')
    .lean();
  return (
    rows.find((row) => {
      if (excludeId && String(row._id) === String(excludeId)) return false;
      if (excludePurchaseId && String(row.purchaseId || '') === String(excludePurchaseId)) return false;
      return true;
    }) || null
  );
}

async function suffixUntilFree(businessId, base, exclude) {
  const root = normalizeSku(base) || 'SKU';
  for (let n = 2; n <= 10000; n += 1) {
    const candidate = `${root}-${n}`;
    const conflict = await findItemBySku(businessId, candidate, exclude);
    if (!conflict) return candidate;
  }
  const fallback = `${root}-${Date.now()}`;
  const conflict = await findItemBySku(businessId, fallback, exclude);
  return conflict ? `${fallback}-${Math.random().toString(36).slice(2, 6)}` : fallback;
}

/**
 * Next category code, such as CLT-001 or MOB-014.
 * The number is the next free sequence for that prefix across items and purchases.
 */
export async function generateCategorySku(businessId, category, exclude = {}) {
  const prefix = categoryPrefix(normalizeCategory(category, 'Clothes'));
  const pattern = new RegExp(`^${escapeRegExp(prefix)}-(\\d+)$`, 'i');
  const skuQuery = { $regex: `^${escapeRegExp(prefix)}-\\d+$`, $options: 'i' };
  const [items, purchases] = await Promise.all([
    Item.find({ business: businessId, sku: skuQuery }).select('sku').lean(),
    Purchase.find({ business: businessId, sku: skuQuery }).select('sku purchaseId').lean()
  ]);

  let max = 0;
  for (const row of [...items, ...purchases]) {
    const match = String(row.sku || '').trim().match(pattern);
    if (match) max = Math.max(max, parseInt(match[1], 10) || 0);
  }

  for (let n = max + 1; n < max + 5000; n += 1) {
    const candidate = `${prefix}-${String(n).padStart(3, '0')}`;
    const itemHit = await findItemBySku(businessId, candidate, exclude);
    if (itemHit) continue;
    const purchaseHit = await Purchase.findOne({
      business: businessId,
      sku: skuEqualsFilter(candidate)
    })
      .select('purchaseId')
      .lean();
    if (purchaseHit && String(purchaseHit.purchaseId || '') !== String(exclude.excludePurchaseId || '')) {
      continue;
    }
    return candidate;
  }
  return suffixUntilFree(businessId, `${prefix}-${Date.now()}`, exclude);
}

async function generateFreshSku(businessId, exclude) {
  const count = await Item.countDocuments({ business: businessId });
  for (let i = 0; i < 40; i += 1) {
    const candidate = `SKU-${String(count + 1 + i).padStart(4, '0')}`;
    const conflict = await findItemBySku(businessId, candidate, exclude);
    if (!conflict) return candidate;
  }
  return suffixUntilFree(businessId, `SKU-${Date.now()}`, exclude);
}

/**
 * Return a SKU no other item in this business uses.
 * onConflict `reject` — the caller typed a SKU that is already taken.
 * onConflict `suffix` — keep the base and append -2, -3, … (purchases and unpacked lines).
 */
export async function claimUniqueItemSku(businessId, preferred, options = {}) {
  const { excludeId, excludePurchaseId, onConflict = 'reject' } = options;
  const exclude = { excludeId, excludePurchaseId };
  const requested = normalizeSku(preferred);
  if (!requested) {
    if (options.category) return generateCategorySku(businessId, options.category, exclude);
    return generateFreshSku(businessId, exclude);
  }

  const conflict = await findItemBySku(businessId, requested, exclude);
  if (!conflict) return requested;
  if (onConflict === 'reject') {
    throw new ApiError(409, 'This SKU is already used by another item');
  }
  return suffixUntilFree(businessId, requested, exclude);
}

/**
 * Give every existing inventory item in the business its own SKU.
 * The oldest item keeps the original code. Later copies get -2, -3, and so on.
 * Do not call this while loading inventory. The inventory page shows the SKU
 * already stored on each item.
 */
export function repairDuplicateItemSkus(businessId) {
  const key = String(businessId || '');
  if (!key) return Promise.resolve(0);
  if (!repairs.has(key)) {
    const job = runRepair(key).catch((err) => {
      repairs.delete(key);
      throw err;
    });
    repairs.set(key, job);
  }
  return repairs.get(key);
}

async function runRepair(businessId) {
  const items = await Item.find({ business: businessId })
    .select('_id sku createdAt itemId purchaseId')
    .lean();
  items.sort((a, b) => {
    const ta = new Date(a.createdAt || 0).getTime();
    const tb = new Date(b.createdAt || 0).getTime();
    if (ta !== tb) return ta - tb;
    return String(a._id).localeCompare(String(b._id));
  });

  const taken = new Set();
  const changes = [];
  for (const item of items) {
    const current = normalizeSku(item.sku);
    const key = current.toLowerCase();
    if (current && !taken.has(key)) {
      taken.add(key);
      continue;
    }
    const base = current || `SKU-${String(item.itemId || item._id || '').replace(/^ITM-/, '') || 'ITEM'}`;
    let candidate = base;
    if (!candidate || taken.has(candidate.toLowerCase())) {
      let n = 2;
      candidate = `${base}-2`;
      while (taken.has(candidate.toLowerCase())) {
        n += 1;
        candidate = `${base}-${n}`;
      }
    }
    taken.add(candidate.toLowerCase());
    changes.push({ id: item._id, purchaseId: item.purchaseId, sku: candidate });
  }

  for (const change of changes) {
    await Item.updateOne({ _id: change.id, business: businessId }, { $set: { sku: change.sku } });
    if (change.purchaseId) {
      await Purchase.updateOne(
        { business: businessId, purchaseId: change.purchaseId },
        { $set: { sku: change.sku } }
      );
    }
  }
  return changes.length;
}
