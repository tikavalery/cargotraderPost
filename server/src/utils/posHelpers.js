import Item from '../models/Item.js';
import PosTransaction from '../models/PosTransaction.js';
import Store from '../models/Store.js';
import { normalizeCategory } from '../constants/categories.js';
import { currentItemRetailValue } from '../constants/inventory.js';
import { freezeContextNames } from './nameSnapshots.js';
import { compareInventoryItems } from './inventorySort.js';
import { resolveBargainedPrice } from './priceRange.js';
import { normalizeSku, skuEqualsFilter } from './uniqueItemSku.js';

export const STORE_LOCATION_MAP = {
  'store-yde': ['Yaoundé', 'Yaoundé Hub', 'Yde', 'yde'],
  // Do not include "Douala Port" — that is a transit/shipping location, not shelf stock.
  'store-dla': ['Douala', 'dla'],
  'store-kri': ['Kribi', 'kri']
};

export const FALLBACK_PRODUCTS = [
  { productId: 'fb-1', sku: 'CLT-1042', name: 'Vintage Denim Jacket', category: 'Clothes', price: 12000, qty: 8, icon: 'fa-vest', color: '#E85D26' },
  { productId: 'fb-2', sku: 'SHO-0887', name: 'Nike AF1 Sneakers', category: 'Shoes', price: 28000, qty: 4, icon: 'fa-shoe-prints', color: '#1A3C5E' },
  { productId: 'fb-3', sku: 'ELC-0588', name: 'Samsung Phone A52', category: 'Electronics', price: 95000, qty: 2, icon: 'fa-mobile-alt', color: '#27AE60' },
  { productId: 'fb-4', sku: 'BAG-0312', name: 'Leather Tote Bag', category: 'Bags & Luggage', price: 18500, qty: 5, icon: 'fa-shopping-bag', color: '#9B59B6' },
  { productId: 'fb-5', sku: 'ELC-3301', name: 'Wireless Earbuds', category: 'Electronics', price: 22000, qty: 6, icon: 'fa-headphones', color: '#27AE60' },
  { productId: 'fb-6', sku: 'CLT-0777', name: 'Dashiki Print Top', category: 'Clothes', price: 7500, qty: 15, icon: 'fa-tshirt', color: '#E85D26' },
  { productId: 'fb-7', sku: 'SHO-0444', name: 'Nike Air Max', category: 'Shoes', price: 2500, qty: 1, icon: 'fa-shoe-prints', color: '#1A3C5E' }
];

export function matchesStoreLocation(location, storeId, storeDoc = null) {
  const tokens = locationTokensForStore(storeId, storeDoc);
  if (!tokens.length) return false;
  if (!location) return false;
  const loc = normalizeLocationToken(location);
  // Warehouse / depot stock must never count as store-shelf stock via city name overlap
  // (e.g. "Yaounde Warehouse" must not match store tokens containing "Yaoundé").
  if (/\b(warehouse|depot|entrepot|entrepôt)\b/i.test(location) || /\bwh[-_]?\b/i.test(loc)) {
    return false;
  }
  return tokens.some((t) => loc.includes(normalizeLocationToken(t)));
}

function normalizeLocationToken(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function locationTokensForStore(storeId, storeDoc = null) {
  const mapped = STORE_LOCATION_MAP[storeId] || [];
  const extra = storeDoc
    ? [storeDoc.locationToken, storeDoc.city, storeDoc.name].filter(Boolean)
    : [];
  // Never fall back to Yaoundé tokens for unknown store ids — that mis-tags other cities.
  return [...mapped, ...extra];
}

/** Location string written on items when transferring warehouse stock to a store. */
export function locationLabelForStore(store) {
  const s = store?.toObject ? store.toObject() : store;
  const city = s.city ? String(s.city).trim() : '';
  const name = s.name ? String(s.name).trim() : '';
  if (name && city) {
    // Avoid "Yaounde Store — Yaounde" duplication when the name already contains the city.
    const nameNorm = normalizeLocationToken(name);
    const cityNorm = normalizeLocationToken(city);
    if (nameNorm.includes(cityNorm) || cityNorm.includes(nameNorm)) return name;
    return `${name} — ${city}`;
  }
  if (s.locationToken) return String(s.locationToken).trim();
  if (city) return city;
  return name || 'Store';
}

/** Mongo filter for shelf stock at a specific store. */
export function storeItemFilter(storeId) {
  const sid = String(storeId);
  return {
    storeId: sid,
    status: 'In Store',
    qty: { $gt: 0 },
    $or: [{ warehouse: { $exists: false } }, { warehouse: null }]
  };
}

/** Whether a stock item is sellable at the given store (storeId is authoritative after transfer). */
export function itemBelongsToStore(item, storeId, storeDoc = null) {
  if (!item || !storeId) return false;
  if (item.warehouse) return false;
  if (item.status !== 'In Store') return false;
  if (item.qty <= 0) return false;
  if (item.storeId && String(item.storeId) === String(storeId)) return true;
  if (item.storeId) return false;
  return matchesStoreLocation(item.location, storeId, storeDoc);
}

export async function loadStore(businessId, storeId) {
  if (!storeId) return null;
  return Store.findOne({ business: businessId, storeId, active: { $ne: false } }).lean();
}

/** Backfill storeId on shelf items transferred before store tagging existed. */
async function reconcileStoreShelfItems(businessId) {
  const stores = await Store.find({ business: businessId, active: { $ne: false } }).lean();
  if (!stores.length) return;

  for (const store of stores) {
    const storeId = String(store.storeId);
    const label = locationLabelForStore(store);
    const locationMatch = {
      $or: [
        { location: label },
        { location: { $regex: String(store.name || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } }
      ]
    };

    await Item.updateMany(
      {
        business: businessId,
        qty: { $gt: 0 },
        status: { $in: ['In Store', 'Stored'] },
        ...locationMatch,
        $or: [{ storeId: { $exists: false } }, { storeId: null }, { storeId: '' }]
      },
      {
        $set: { storeId, status: 'In Store' },
        $unset: { warehouse: '' }
      }
    );
  }

  const orphanCount = await Item.countDocuments({
    business: businessId,
    status: 'In Store',
    warehouse: null,
    qty: { $gt: 0 },
    $or: [{ storeId: { $exists: false } }, { storeId: null }, { storeId: '' }]
  });
  if (!orphanCount) return;

  const orphans = await Item.find({
    business: businessId,
    status: 'In Store',
    warehouse: null,
    qty: { $gt: 0 },
    $or: [{ storeId: { $exists: false } }, { storeId: null }, { storeId: '' }]
  })
    .select('_id location name storeNameSnapshot')
    .limit(200)
    .lean();

  for (const item of orphans) {
    const store = stores.find((s) => matchesStoreLocation(item.location, s.storeId, s));
    if (store) {
      const snapshot = String(item.storeNameSnapshot || '').trim() || String(item.name || '').trim();
      await Item.updateOne(
        { _id: item._id },
        {
          $set: {
            storeId: store.storeId,
            status: 'In Store',
            ...(snapshot ? { storeNameSnapshot: snapshot } : {})
          },
          $unset: { warehouse: '' }
        }
      );
    }
  }
}

export function mapItemToProduct(item) {
  const price =
    item.targetPrice ||
    item.priceXaf ||
    (item.qty > 0 && item.value ? Math.round(item.value / item.qty) : 0) ||
    item.purchasePrice ||
    0;
  return {
    productId: String(item._id),
    itemId: item.itemId,
    sku: item.sku,
    name: item.name,
    category: normalizeCategory(item.category, 'Clothes'),
    catLabel: normalizeCategory(item.category, 'Clothes'),
    price,
    targetPrice: price,
    minimumPrice: Math.round(Number(item.minimumPrice) || 0),
    qty: item.qty,
    image: item.photos?.[0] || '',
    icon: item.icon || 'fa-box',
    color: item.color || '#8A97A8',
    lowStock: item.qty <= 3,
    outOfStock: item.qty <= 0
  };
}

export function mapFallbackProduct(p) {
  return {
    ...p,
    catLabel: normalizeCategory(p.category, p.category),
    lowStock: p.qty <= 3,
    outOfStock: p.qty <= 0,
    image: ''
  };
}

export async function getStoreProducts(businessId, storeId, { category, search, inStockOnly = true } = {}) {
  if (!storeId) return [];

  const store = await loadStore(businessId, storeId);
  const sid = String(storeId);
  const qtyFilter = inStockOnly ? { $gt: 0 } : { $gte: 0 };

  const [taggedItems, legacyItems] = await Promise.all([
    Item.find({
      business: businessId,
      storeId: sid,
      status: 'In Store',
      warehouse: null,
      qty: qtyFilter
    }).lean(),
    Item.find({
      business: businessId,
      status: 'In Store',
      warehouse: null,
      qty: qtyFilter,
      $or: [{ storeId: { $exists: false } }, { storeId: null }, { storeId: '' }]
    }).lean()
  ]);

  const byId = new Map();
  for (const item of taggedItems) {
    byId.set(String(item._id), item);
  }
  for (const item of legacyItems) {
    if (!itemBelongsToStore(item, sid, store)) continue;
    byId.set(String(item._id), item);
  }

  let products = [...byId.values()].map(mapItemToProduct);

  if (category && category !== 'All') {
    const wanted = normalizeCategory(category);
    products = products.filter((p) => normalizeCategory(p.category) === wanted);
  }

  if (search?.trim()) {
    const q = search.trim().toLowerCase();
    products = products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        String(p.productId).toLowerCase().includes(q)
    );
  }

  return products;
}

export async function getStoreInventoryItems(
  businessId,
  storeId,
  { category, search, group, sort, inStockOnly = true } = {}
) {
  if (!storeId) return { items: [], groups: [], summary: { itemsCount: 0, skuCount: 0, valueXaf: 0 } };

  const store = await loadStore(businessId, storeId);
  const sid = String(storeId);
  const qtyFilter = inStockOnly ? { $gt: 0 } : { $gte: 0 };

  const [taggedItems, legacyItems] = await Promise.all([
    Item.find({
      business: businessId,
      storeId: sid,
      status: 'In Store',
      warehouse: null,
      qty: qtyFilter
    })
      .sort({ name: 1 })
      .lean(),
    Item.find({
      business: businessId,
      status: 'In Store',
      warehouse: null,
      qty: qtyFilter,
      $or: [{ storeId: { $exists: false } }, { storeId: null }, { storeId: '' }]
    })
      .sort({ name: 1 })
      .lean()
  ]);

  const byId = new Map();
  for (const item of taggedItems) {
    byId.set(String(item._id), item);
  }
  for (const item of legacyItems) {
    if (!itemBelongsToStore(item, sid, store)) continue;
    byId.set(String(item._id), item);
  }

  let items = [...byId.values()];
  await freezeContextNames(items, 'storeNameSnapshot');

  const groups = [
    ...new Set(items.map((item) => String(item.group || '').trim()).filter(Boolean))
  ].sort((a, b) => a.localeCompare(b));

  if (category && category !== 'All') {
    const wanted = normalizeCategory(category);
    items = items.filter((i) => normalizeCategory(i.category) === wanted);
  }

  if (group === '__ungrouped__') {
    items = items.filter((i) => !String(i.group || '').trim());
  } else if (group?.trim()) {
    const wanted = group.trim();
    items = items.filter((i) => String(i.group || '').trim() === wanted);
  }

  if (search?.trim()) {
    const q = search.trim().toLowerCase();
    items = items.filter(
      (i) =>
        i.name?.toLowerCase().includes(q) ||
        String(i.storeNameSnapshot || '').toLowerCase().includes(q) ||
        i.sku?.toLowerCase().includes(q) ||
        i.itemId?.toLowerCase().includes(q) ||
        String(i.group || '').toLowerCase().includes(q)
    );
  }

  items = items.map((item) => {
    const snapshot = String(item.storeNameSnapshot || '').trim();
    return snapshot ? { ...item, name: snapshot } : item;
  });
  items.sort((a, b) => compareInventoryItems(a, b, sort));

  const summary = items.reduce(
    (acc, item) => {
      acc.itemsCount += item.qty || 0;
      acc.skuCount += 1;
      acc.valueXaf += currentItemRetailValue(item);
      return acc;
    },
    { itemsCount: 0, skuCount: 0, valueXaf: 0 }
  );

  // Store shelf context: always present this store's label (never a leftover warehouse name).
  const storeLabel = store ? locationLabelForStore(store) : '';
  if (storeLabel) {
    const staleIds = items
      .filter((item) => item.location && item.location !== storeLabel)
      .map((item) => item._id)
      .filter(Boolean);
    if (staleIds.length) {
      Item.updateMany(
        { _id: { $in: staleIds }, business: businessId },
        { $set: { location: storeLabel } }
      ).catch(() => {});
    }
    items = items.map((item) => ({ ...item, location: storeLabel }));
  }

  return { items, summary, groups };
}

function cleanScanText(raw) {
  return String(raw || '').replace(/[\u0000-\u001F\u007F]/g, '').trim();
}

function sameScanCode(a, b) {
  const left = cleanScanText(a).toLowerCase();
  const right = cleanScanText(b).toLowerCase();
  return Boolean(left) && left === right;
}

export function parseScanCode(raw) {
  const code = cleanScanText(raw);
  if (!code) return null;
  try {
    if (code.startsWith('{')) {
      const j = JSON.parse(code);
      return j.sku || j.id || j.productId || null;
    }
    if (code.includes('afritrade:item/')) {
      return code.split('afritrade:item/')[1]?.split(/[?#/]/)[0];
    }
    if (code.startsWith('http')) {
      const u = new URL(code);
      return u.searchParams.get('sku') || u.searchParams.get('id') || u.pathname.split('/').pop();
    }
  } catch {
    /* fall through */
  }
  return cleanScanText(code) || null;
}

export async function lookupProduct(businessId, storeId, code) {
  const parsed = parseScanCode(code);
  if (!parsed) return null;

  const store = await loadStore(businessId, storeId);
  const onShelf = (row) => itemBelongsToStore(row, storeId, store) && row.qty > 0;

  let item = null;
  if (/^[a-f\d]{24}$/i.test(parsed)) {
    item = await Item.findOne({ business: businessId, _id: parsed }).lean();
  }
  if (!item || !onShelf(item)) {
    const loose = await Item.find({
      business: businessId,
      $or: [
        { sku: { $regex: parsed, $options: 'i' } },
        { itemId: { $regex: parsed, $options: 'i' } }
      ]
    })
      .limit(40)
      .lean();
    item =
      loose.find(
        (row) =>
          onShelf(row) &&
          (sameScanCode(row.sku, parsed) ||
            sameScanCode(row.itemId, parsed) ||
            sameScanCode(row._id, parsed))
      ) || null;
  }

  if (item && onShelf(item)) return mapItemToProduct(item);

  const products = await getStoreProducts(businessId, storeId, { inStockOnly: true });
  return (
    products.find(
      (p) =>
        sameScanCode(p.sku, parsed) ||
        sameScanCode(p.itemId, parsed) ||
        sameScanCode(p.productId, parsed)
    ) || null
  );
}

export async function nextTransactionId(businessId) {
  const rows = await PosTransaction.find({ business: businessId }).select('transactionId').lean();
  let max = 0;
  for (const row of rows || []) {
    const match = String(row?.transactionId || '').match(/TXN-(\d+)/i);
    if (match) max = Math.max(max, parseInt(match[1], 10) || 0);
  }
  return `TXN-${String(max + 1).padStart(4, '0')}`;
}

export function calcCartTotals(lines, discType = 'pct', discVal = 0, promoPct = 0) {
  const subtotal = (lines || []).reduce((s, l) => s + (l.price || 0) * (l.qty || 1), 0);
  let discount =
    discType === 'pct' ? Math.round(subtotal * (Number(discVal) || 0) / 100) : Math.min(subtotal, Number(discVal) || 0);
  if (promoPct > 0) {
    discount += Math.round((subtotal - discount) * promoPct / 100);
  }
  const total = Math.max(0, subtotal - discount);
  const itemCount = (lines || []).reduce((s, l) => s + (l.qty || 1), 0);
  return { subtotal, discount, tax: 0, total, itemCount };
}

export function buildSaleReceipt(txn, { business, store, lines } = {}) {
  const sold = (Array.isArray(lines) ? lines : txn?.lines) || [];
  const items = (Array.isArray(sold) ? sold : []).map((line) => {
    const qty = Number(line.qty) || 0;
    const price = Number(line.price) || 0;
    return {
      name: line.name || line.sku || 'Item',
      sku: line.sku || '',
      qty,
      price,
      lineTotal: Math.round(price * qty)
    };
  });
  const address = [store?.address, store?.city].map((part) => String(part || '').trim()).filter(Boolean).join(', ');
  return {
    transactionId: txn.transactionId,
    date: txn.date || txn.createdAt || new Date().toISOString(),
    businessName: business?.name || store?.name || 'CargoTrader',
    storeName: txn.storeName || store?.name || '',
    storeAddress: address,
    storePhone: store?.phone || '',
    taxId: business?.taxId || '',
    cashierName: txn.cashierName || '',
    customerName: txn.customerName || 'Walk-in Customer',
    lines: items,
    subtotal: Number(txn.subtotal) || 0,
    discount: Number(txn.discount) || 0,
    tax: Number(txn.tax) || 0,
    total: Number(txn.total) || 0,
    itemCount: Number(txn.itemCount) || items.reduce((sum, line) => sum + line.qty, 0),
    payment: txn.payment || 'Cash',
    tendered: Number(txn.tendered) || 0,
    change: Number(txn.change) || 0,
    promoCode: txn.promoCode || ''
  };
}

async function findShelfItem(businessId, store, line) {
  const storeId = store?.storeId;
  const onShelf = (row) => itemBelongsToStore(row, storeId, store);
  if (line?.productId) {
    const item = await Item.findOne({ business: businessId, _id: line.productId });
    if (item) return onShelf(item) ? item : null;
  }
  if (!line?.sku) return null;
  const matches = await Item.find({ business: businessId, sku: line.sku, qty: { $gt: 0 } });
  return matches.find((row) => onShelf(row)) || null;
}

/**
 * Bind each cart line to a stock row that is actually on this store's shelf.
 * The saved name, SKU, and product id come from that row, so the receipt and
 * the store log cannot name a different item than the one whose quantity changes.
 */
export async function prepareStoreSaleLines(businessId, storeId, lines) {
  const store = await loadStore(businessId, storeId);
  if (!store) throw new Error('Store not found');
  const storeName = store.name || 'this store';
  const requested = new Map();

  const prepared = [];
  for (const line of lines || []) {
    const qty = Math.floor(Number(line.qty) || 0);
    if (qty <= 0) continue;
    const item = await findShelfItem(businessId, store, line);
    const label = line.name || line.sku || 'Item';
    if (!item) {
      throw new Error(
        `"${label}" is not on the ${storeName} shelf. Add it from this store before completing the sale.`
      );
    }
    const productId = String(item._id);
    const nextQty = (requested.get(productId) || 0) + qty;
    const onHand = Number(item.qty) || 0;
    if (nextQty > onHand) {
      throw new Error(`Only ${onHand} of "${item.name}" are on the ${storeName} shelf.`);
    }
    requested.set(productId, nextQty);
    const bargained = resolveBargainedPrice(line, item);
    prepared.push({
      ...line,
      productId,
      sku: item.sku,
      name: item.name,
      qty,
      price: bargained.price,
      targetPrice: bargained.targetPrice,
      minimumPrice: bargained.minimumPrice
    });
  }

  if (!prepared.length) throw new Error('Cart is empty');
  return prepared;
}

export async function decrementInventory(businessId, lines, storeId) {
  if (!storeId) throw new Error('Store is required to update shelf stock');
  const store = await loadStore(businessId, storeId);
  if (!store) throw new Error('Store not found');
  const storeName = store.name || 'this store';

  for (const line of lines || []) {
    const qty = Math.floor(Number(line.qty) || 0);
    if (qty <= 0) continue;
    const item = await findShelfItem(businessId, store, line);
    const label = line.name || line.sku || 'Item';
    if (!item) {
      throw new Error(`"${label}" is not on the ${storeName} shelf.`);
    }
    const onHand = Number(item.qty) || 0;
    if (onHand < qty) {
      throw new Error(`Only ${onHand} of "${item.name}" are on the ${storeName} shelf.`);
    }

    line.productId = String(item._id);
    line.sku = item.sku;
    line.name = item.name;

    if (!(Number(line.unitCost) > 0)) {
      const price = Number(item.purchasePrice) || 0;
      const stored = Number(item.purchaseValue) || 0;
      line.unitCost = price > 0 ? price : (onHand > 0 && stored > 0 ? stored / onHand : 0);
    }

    item.qty = onHand - qty;
    if (item.qty === 0) item.status = 'Sold';
    item.value = currentItemRetailValue(item);
    await item.save();
  }
}

function sameSku(left, right) {
  const a = normalizeSku(left).toLowerCase();
  const b = normalizeSku(right).toLowerCase();
  return Boolean(a) && a === b;
}

function preferReturnedRow(matches, storeId, store) {
  return (
    (storeId && matches.find((row) => String(row.storeId) === String(storeId))) ||
    (storeId && matches.find((row) => itemBelongsToStore(row, storeId, store))) ||
    matches.find((row) => ['In Store', 'Sold', 'Returned'].includes(row.status) && !row.warehouse) ||
    matches[0] ||
    null
  );
}

/**
 * The sale keeps its own copy of the line. Write-off, purchase removal, and a
 * transfer that merges into another row delete the inventory document, so the
 * id and SKU on the receipt can both miss. Find the shelf row anyway, and
 * open a new one from the receipt when nothing is left to add the units to.
 */
async function findReturnedItem(businessId, line, storeId, store) {
  const idHint = line.productId || line.itemId;
  if (idHint) {
    const byId = await Item.findOne({ business: businessId, _id: idHint });
    if (byId) return byId;
    const byCode = await Item.findOne({ business: businessId, itemId: String(idHint) });
    if (byCode) return byCode;
  }

  const sku = normalizeSku(line.sku);
  if (sku) {
    const matches = (await Item.find({ business: businessId, sku: skuEqualsFilter(sku) })).filter((row) =>
      sameSku(row.sku, sku)
    );
    const picked = preferReturnedRow(matches, storeId, store);
    if (picked) return picked;
  }

  const name = String(line.name || '').trim();
  if (name && storeId) {
    const named = (
      await Item.find({
        business: businessId,
        storeId: String(storeId),
        warehouse: null,
        status: { $in: ['In Store', 'Sold', 'Returned'] },
        name: { $regex: name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' }
      })
    ).filter((row) => String(row.name || '').trim().toLowerCase() === name.toLowerCase());
    if (named.length === 1) return named[0];
  }

  return null;
}

async function nextReturnedItemId(businessId) {
  const count = await Item.countDocuments({ business: businessId });
  for (let n = count + 1; n < count + 40; n += 1) {
    const candidate = `ITM-${String(n).padStart(3, '0')}`;
    const clash = await Item.findOne({ business: businessId, itemId: candidate }).select('_id');
    if (!clash) return candidate;
  }
  return `ITM-${Date.now()}`;
}

async function recreateReturnedItem(businessId, line, store, storeId) {
  const sku = normalizeSku(line.sku);
  const name = String(line.name || '').trim() || sku;
  if (!name) return null;

  const unitCost = Math.max(0, Number(line.unitCost) || 0);
  const target = Math.max(0, Number(line.targetPrice) || Number(line.price) || Number(line.unitPrice) || 0);
  let minimum = Math.max(0, Number(line.minimumPrice) || 0);
  if (target > 0 && minimum > target) minimum = target;
  const itemId = await nextReturnedItemId(businessId);

  const item = new Item({
    business: businessId,
    itemId,
    sku: sku || itemId,
    name,
    category: normalizeCategory(line.category, 'Clothes'),
    qty: 0,
    location: store ? locationLabelForStore(store) : '',
    status: 'In Store',
    purchasePrice: unitCost,
    purchaseValue: 0,
    targetPrice: target,
    minimumPrice: minimum,
    priceXaf: target,
    value: 0,
    currency: 'XAF',
    storeId: storeId ? String(storeId) : '',
    warehouse: null,
    shipment: null,
    icon: line.icon || 'fa-box',
    color: line.color || '#8A97A8'
  });
  // These units were already in the business. A return must not be blocked by the item cap,
  // and it must not open a new purchase or cash outflow.
  item.$locals = { skipPlanLimit: true };
  return item;
}

function applyReturnedQty(item, line, qty, store, storeId) {
  if (!(Number(item.purchasePrice) > 0)) {
    const cost = Number(line.unitCost) || 0;
    if (cost > 0) item.purchasePrice = cost;
  }
  if (!(Number(item.targetPrice) > 0)) {
    const target = Number(line.targetPrice) || Number(line.price) || Number(line.unitPrice) || 0;
    if (target > 0) {
      item.targetPrice = target;
      item.priceXaf = target;
    }
  }
  item.qty = (Number(item.qty) || 0) + qty;
  item.purchaseValue = (Number(item.purchasePrice) || 0) * item.qty;
  item.value = currentItemRetailValue(item);
  item.status = 'In Store';
  if (store && storeId) {
    item.storeId = String(storeId);
    // Keep the returned units on the store that sold them, and clear the old
    // location text so a later reconcile does not send them back to another store.
    item.location = locationLabelForStore(store);
    item.warehouse = null;
    item.shipment = null;
  }
}

export async function restoreInventory(businessId, lines, storeId) {
  const store = storeId ? await loadStore(businessId, storeId) : null;
  const restored = [];

  for (const line of lines || []) {
    if (!line.sku && !line.productId && !line.itemId && !line.name) continue;
    const qty = Math.max(0, Number(line.qty ?? line.quantityReturned) || 0);
    if (!qty) continue;

    let item = await findReturnedItem(businessId, line, storeId, store);
    if (!item) item = await recreateReturnedItem(businessId, line, store, storeId);
    if (!item) continue;

    applyReturnedQty(item, line, qty, store, storeId);
    await item.save();
    restored.push({
      itemId: item._id,
      sku: item.sku,
      lineSku: line.sku || '',
      productId: line.productId || line.itemId || '',
      qty
    });
  }

  return restored;
}

/** Amount of a POS sale still kept after returns. A full return is zero. */
export function netPosSaleAmount(txn) {
  if (!txn || txn.status === 'voided') return 0;
  const total = Number(txn.total) || 0;
  const refunded = Number(txn.refundedTotal) || 0;
  return Math.max(0, Math.round((total - refunded) * 100) / 100);
}

export function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}
