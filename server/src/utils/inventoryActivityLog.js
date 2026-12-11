import { Warehouse, WarehouseLog } from '../models/Warehouse.js';
import Store, { StoreLog } from '../models/Store.js';
import {
  findWarehouseByNameLocation,
  findWarehouseForLocation
} from './warehouseHelpers.js';
import { locationLabelForStore, matchesStoreLocation } from './posHelpers.js';
import { isTransitLocation } from './inventoryLocationHelpers.js';

/**
 * Inventory page log = stock entering/leaving inventory (not location transfers).
 * Inbound: purchase receive/qty up, sales return
 * Outbound: sale, purchase delete/qty down, inventory delete
 */
export const INVENTORY_STOCK_SOURCES = [
  'Purchase',
  'Inventory',
  'POS Sale',
  'Sale',
  'Sales Return',
  'Return'
];

export function isInventoryStockLog(entry) {
  const source = String(entry?.source || '').trim();
  return INVENTORY_STOCK_SOURCES.some((s) => s.toLowerCase() === source.toLowerCase());
}

async function resolveLogTarget(businessId, { location, warehouseId, storeId } = {}) {
  const loc = String(location || '').trim();

  // Shipment / in-transit stock must NOT fall back to the first warehouse.
  if (isTransitLocation(loc)) {
    return { kind: 'shipment', locationName: loc };
  }

  if (warehouseId) {
    return { kind: 'warehouse', warehouseId };
  }
  if (storeId) {
    const store = await Store.findOne({ business: businessId, storeId: String(storeId) }).lean();
    if (store) {
      return {
        kind: 'store',
        storeId: store.storeId,
        storeObjectId: store._id,
        locationName: store.name
      };
    }
  }

  const [warehouses, stores] = await Promise.all([
    Warehouse.find({ business: businessId }).select('_id name location').lean(),
    Store.find({ business: businessId, active: { $ne: false } }).lean()
  ]);

  const wh =
    findWarehouseByNameLocation(warehouses, loc) || findWarehouseForLocation(warehouses, loc);
  if (wh) return { kind: 'warehouse', warehouseId: wh._id, locationName: wh.name };

  const store =
    stores.find((s) => loc && loc === locationLabelForStore(s)) ||
    stores.find((s) => loc && matchesStoreLocation(loc, s.storeId, s));
  if (store) {
    return {
      kind: 'store',
      storeId: store.storeId,
      storeObjectId: store._id,
      locationName: store.name
    };
  }

  // Known freeform location (e.g. "Douala Port") — keep the label, don't invent a warehouse.
  if (loc) {
    return { kind: 'shipment', locationName: loc };
  }

  if (warehouses[0]) {
    return { kind: 'warehouse', warehouseId: warehouses[0]._id, locationName: warehouses[0].name };
  }
  if (stores[0]) {
    return {
      kind: 'store',
      storeId: stores[0].storeId,
      storeObjectId: stores[0]._id,
      locationName: stores[0].name
    };
  }
  return null;
}

/**
 * Persist one inbound/outbound inventory movement for the activity log.
 * @param {'inbound'|'outbound'} type
 */
export async function logInventoryActivity({
  businessId,
  type,
  qty,
  desc,
  source = 'Inventory',
  userName = 'System',
  date,
  location,
  warehouseId,
  storeId
} = {}) {
  const amount = Math.abs(Number(qty) || 0);
  if (!businessId || !type || !desc || !amount) return null;

  const target = await resolveLogTarget(businessId, { location, warehouseId, storeId });
  if (!target) return null;

  const payload = {
    business: businessId,
    type,
    desc,
    date: date || new Date().toISOString().slice(0, 10),
    user: userName || 'System',
    source,
    qty: amount,
    ago: 'just now'
  };

  if (target.kind === 'shipment') {
    // Persist without attaching to a warehouse (avoids polluting warehouse detail logs).
    return WarehouseLog.create({
      ...payload,
      locationKind: 'shipment',
      locationLabel: target.locationName || String(location || '').trim() || 'On Transit'
    });
  }

  if (target.kind === 'warehouse') {
    return WarehouseLog.create({
      ...payload,
      warehouse: target.warehouseId,
      locationKind: 'warehouse',
      locationLabel: target.locationName || ''
    });
  }

  return StoreLog.create({
    ...payload,
    store: target.storeObjectId,
    storeId: target.storeId
  });
}

/** Sources outside the default stock log, shown when that action is selected. */
export const EXTRA_ACTIVITY_SOURCES = {
  transfer: ['Transfer', 'Warehouse Transfer', 'Store Transfer'],
  adjustment: ['Adjustment'],
  shipping: ['Shipping']
};

/** Sources a shipping coordinator may see. Transfer rows are narrowed further by description. */
export const SHIPPING_ACTIVITY_SOURCES = [
  'Shipment',
  'Shipping',
  'Transfer',
  'Warehouse Transfer',
  'Store Transfer'
];

const STORE_SALE_SOURCES = new Set(['pos', 'pos sale', 'sale', 'sales return', 'return']);

/** Inventory movements caused by shipping: load, unload, receipt, and shipment transfers. */
export function isShippingInventoryMovement(row) {
  const source = String(row?.source || '').trim().toLowerCase();
  const desc = String(row?.desc || '');
  const place = `${row?.locationName || ''} ${row?.locationLabel || ''} ${row?.location || ''}`;
  if (row?._purchaseSynthetic || source === 'purchase') return false;
  if (row?.storeId || String(row?.locationKind || '').toLowerCase() === 'store') return false;
  if (STORE_SALE_SOURCES.has(source)) return false;
  if (/^sold\b/i.test(desc)) return false;
  const mentionsShipment = /\bshp-\d{4}-/i.test(desc) || /\bshipment\b/i.test(desc) || /\bon transit\b/i.test(`${desc} ${place}`);
  if (/\breturned\b/i.test(desc) && !mentionsShipment) return false;
  if (String(row?.locationKind || '').toLowerCase() === 'shipment') return true;
  if (source === 'shipment' || source === 'shipping') return true;
  return mentionsShipment;
}

export function parseMovementFields(desc) {
  const text = String(desc || '');
  const purchase = text.match(/\b(PUR-[A-Za-z0-9-]+)\b/i);
  const named = text.match(/\d+\s*[×x]\s+(.+?)(?=\s+(?:from|to)\b|\s+—|\s+–|\s+-\s|\s+·|$)/i);
  const refs = [...text.matchAll(/\b((?:PUR|TXN|SHP|RET|SALE|PO)-[A-Za-z0-9-]+)\b/gi)].map((m) =>
    m[1].toUpperCase()
  );
  return {
    itemName: named ? named[1].trim() : '',
    purchaseId: purchase ? purchase[1].toUpperCase() : '',
    refs: [...new Set(refs)]
  };
}

/** Coarse action used by the activity-log filter. */
export function classifyInventoryAction(entry) {
  const source = String(entry?.source || '').trim().toLowerCase();
  const desc = String(entry?.desc || '').toLowerCase();
  if (source === 'write-off' || desc.startsWith('wrote off')) return 'adjustment';
  if (source.includes('transfer') || /\btransferred\b/.test(desc)) return 'transfer';
  if (source.includes('adjust') || desc.includes('adjustment')) return 'adjustment';
  if (source === 'shipping' || source.includes('shipment')) return 'shipping';
  if (source.includes('return') || desc.includes('returned') || desc.includes('return')) return 'return';
  if (source.includes('sale') || desc.startsWith('sold ')) return 'sale';
  if (source === 'purchase' || desc.includes('purchase')) {
    if (entry?.type === 'outbound' || desc.includes('deleted') || desc.includes('removed') || desc.includes('reduced')) {
      return 'purchase_deleted';
    }
    return 'purchase_received';
  }
  return 'manual';
}

export function decorateActivityRow(row) {
  const parsed = parseMovementFields(row?.desc);
  return {
    ...row,
    itemName: row?.itemName || parsed.itemName,
    purchaseId: row?.purchaseId || parsed.purchaseId,
    refs: parsed.refs,
    action: classifyInventoryAction(row)
  };
}

export function activityDay(row) {
  const raw = row?.date || row?.createdAt || '';
  const match = String(raw).match(/^(\d{4}-\d{2}-\d{2})/);
  if (match) return match[1];
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

export function filterActivityRows(rows, query = {}) {
  const search = String(query.search || '').trim().toLowerCase();
  const itemQ = String(query.item || '').trim().toLowerCase();
  const refQ = String(query.ref || '').trim().toLowerCase();
  const userQ = String(query.user || '').trim().toLowerCase();
  const action = String(query.action || 'all').trim().toLowerCase();
  const fromDay = String(query.from || '').slice(0, 10);
  const toDay = String(query.to || '').slice(0, 10);
  const minQty = Math.max(0, parseInt(query.minQty, 10) || 0);

  return rows.filter((row) => {
    if (search) {
      const hay = `${row.desc || ''} ${row.user || ''} ${row.source || ''} ${row.locationName || ''} ${row.itemName || ''} ${row.sku || ''} ${row.purchaseId || ''}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    if (action !== 'all' && row.action !== action) return false;
    if (userQ && String(row.user || '').trim().toLowerCase() !== userQ) return false;
    if (minQty > 0 && Math.abs(Number(row.qty) || 0) < minQty) return false;
    if (itemQ) {
      const hay = `${row.itemName || ''} ${row.sku || ''} ${row.itemName || ''} · ${row.sku || ''}`.toLowerCase();
      if (!hay.includes(itemQ)) return false;
    }
    if (refQ) {
      const hay = `${row.purchaseId || ''} ${(row.refs || []).join(' ')} ${row.desc || ''}`.toLowerCase();
      if (!hay.includes(refQ)) return false;
    }
    if (fromDay || toDay) {
      const day = activityDay(row);
      if (!day) return false;
      if (fromDay && day < fromDay) return false;
      if (toDay && day > toDay) return false;
    }
    return true;
  });
}

export function sortActivityRows(rows, sortKey) {
  const key = String(sortKey || 'newest').toLowerCase();
  const copy = [...rows];
  const byTime = (a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
  const byText = (field) => (a, b) =>
    String(a[field] || '').localeCompare(String(b[field] || ''), undefined, { sensitivity: 'base' }) || byTime(a, b);

  if (key === 'oldest') copy.sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0));
  else if (key === 'item') copy.sort(byText('itemName'));
  else if (key === 'location') copy.sort(byText('locationName'));
  else if (key === 'user') copy.sort(byText('user'));
  else if (key === 'qty') {
    copy.sort((a, b) => (Number(b.qty) || 0) - (Number(a.qty) || 0) || byTime(a, b));
  } else copy.sort(byTime);
  return copy;
}

export function activityFacets(rows) {
  const users = [...new Set(rows.map((r) => String(r.user || '').trim()).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, undefined, { sensitivity: 'base' })
  );
  const seen = new Set();
  const items = [];
  for (const row of rows) {
    const name = String(row.itemName || '').trim();
    if (!name) continue;
    const sku = String(row.sku || '').trim();
    const id = `${name.toLowerCase()}|${sku.toLowerCase()}`;
    if (seen.has(id)) continue;
    seen.add(id);
    items.push({ name, sku });
  }
  items.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) || a.sku.localeCompare(b.sku));
  return { users, items: items.slice(0, 300) };
}

/** Count correction for an inventory controller. Returns true when qty changed. */
export async function recordQuantityAdjustment(item, { nextQty, userName } = {}) {
  if (!item) return false;
  const prev = Math.max(0, Math.floor(Number(item.qty) || 0));
  const next = Math.max(0, Math.floor(Number(nextQty)));
  if (!Number.isFinite(next) || next === prev) return false;
  item.qty = next;
  const unitPurchase = Number(item.purchasePrice) || 0;
  const unitTarget = Number(item.targetPrice ?? item.priceXaf) || 0;
  if (unitPurchase) item.purchaseValue = Math.round(unitPurchase * next);
  if (unitTarget) item.value = Math.round(unitTarget * next);
  const delta = next - prev;
  await logItemActivity(item, {
    type: delta > 0 ? 'inbound' : 'outbound',
    qty: Math.abs(delta),
    desc: `Stock count adjusted ${prev} → ${next} for ${item.name || item.sku || 'item'}`,
    source: 'Inventory',
    userName: userName || 'System'
  });
  return true;
}

/** Convenience: log from an Item document (delete / adjust). */
export async function logItemActivity(item, { type, qty, desc, source, userName, date } = {}) {
  if (!item) return null;
  return logInventoryActivity({
    businessId: item.business,
    type,
    qty: qty ?? item.qty,
    desc,
    source,
    userName,
    date,
    location: item.location,
    warehouseId: item.warehouse,
    storeId: item.storeId
  });
}
