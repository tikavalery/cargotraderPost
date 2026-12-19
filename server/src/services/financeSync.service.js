import FinanceEntry from '../models/FinanceEntry.js';
import PosTransaction from '../models/PosTransaction.js';
import Sale from '../models/Sale.js';
import { Purchase } from '../models/Purchase.js';
import Shipment from '../models/Shipment.js';
import Item from '../models/Item.js';
import { StoreWriteOff } from '../models/Store.js';
import { WarehouseWriteOff } from '../models/Warehouse.js';
import { WRITE_OFF_EXPENSE_CATEGORY, WRITE_OFF_EXPENSE_SOURCE } from '../constants/financeConstants.js';
import { areaKeyForChannel, loadLocationCatalog, locationKeyForPlace } from '../utils/financeLocations.js';
import { netPosSaleAmount } from '../utils/posHelpers.js';
import { purchaseExpenseDate, toXaf } from '../utils/financeHelpers.js';
import { productsFromLines, revenueDescriptionFromProducts } from '../utils/financeProductHelpers.js';

const SYNC_TTL_MS = 2 * 60 * 1000;
const syncCache = new Map();
const inflight = new Map();
const syncGeneration = new Map();

/** Re-query operational rows so prune never drops entries created mid-sync. */
async function refreshActiveLinkedIds(businessId, activeLinkedIds) {
  const [txns, sales, purchases, shipments, stockItems, storeWriteOffs, warehouseWriteOffs] = await Promise.all([
    PosTransaction.find({
      business: businessId,
      status: { $in: ['completed', 'partially_returned', 'returned'] }
    })
      .select('transactionId total refundedTotal status')
      .lean(),
    Sale.find({ business: businessId, status: 'completed' }).select('saleId source').lean(),
    Purchase.find({ business: businessId, status: 'saved' })
      .select('purchaseId purchaseValue purchasePrice quantity')
      .lean(),
    Shipment.find({ business: businessId })
      .select('shipmentId shippingCost dutiesCost clearingCost salesRevenue tracking')
      .lean(),
    Item.find({
      business: businessId,
      $and: [
        { $or: [{ purchasePrice: { $gt: 0 } }, { purchaseValue: { $gt: 0 } }] },
        {
          $or: [
            { purchaseId: { $exists: false } },
            { purchaseId: null },
            { purchaseId: '' }
          ]
        },
        {
          $or: [{ purchase: { $exists: false } }, { purchase: null }]
        },
        // Transfer splits keep cost lineage here — already booked via Purchases
        {
          $or: [
            { sourcedFromPurchaseId: { $exists: false } },
            { sourcedFromPurchaseId: null },
            { sourcedFromPurchaseId: '' }
          ]
        }
      ]
    })
      .select('itemId _id purchasePrice purchaseValue qty')
      .lean(),
    StoreWriteOff.find({ business: businessId, totalCost: { $gt: 0 } }).select('_id').lean(),
    WarehouseWriteOff.find({ business: businessId, totalCost: { $gt: 0 } }).select('_id').lean()
  ]);

  for (const t of txns) {
    if (netPosSaleAmount(t) > 0) activeLinkedIds.add(`pos-${t.transactionId}`);
  }
  for (const sale of sales) {
    if ((sale.source || 'POS') === 'POS') continue;
    activeLinkedIds.add(`sale-${sale.saleId}`);
  }
  for (const p of purchases) {
    if (purchaseAmount(p)) activeLinkedIds.add(`purchase-${p.purchaseId}`);
  }
  for (const s of shipments) {
    // Goods/COGS is booked at purchase (or inventory) — not again from shipment.goodsCost
    if (s.shippingCost > 0) activeLinkedIds.add(`ship-freight-${s.shipmentId}`);
    if (s.dutiesCost > 0) activeLinkedIds.add(`ship-duties-${s.shipmentId}`);
    const clearingParts = shipmentClearingParts(s);
    if (clearingParts.clearing > 0) activeLinkedIds.add(`ship-clearing-${s.shipmentId}`);
    if (clearingParts.extra > 0) activeLinkedIds.add(`ship-fees-${s.shipmentId}`);
    if (s.salesRevenue > 0) activeLinkedIds.add(`ship-sales-${s.shipmentId}`);
  }
  for (const item of stockItems) {
    if (itemCogsAmount(item)) activeLinkedIds.add(itemCashLinkedId(item));
  }
  for (const row of storeWriteOffs) {
    if (row._id) activeLinkedIds.add(writeOffFinanceLinkedId('store', row._id));
  }
  for (const row of warehouseWriteOffs) {
    if (row._id) activeLinkedIds.add(writeOffFinanceLinkedId('warehouse', row._id));
  }

  return activeLinkedIds;
}

export function writeOffFinanceLinkedId(kind, id) {
  return `writeoff-${kind}-${id}`;
}

function entryChanged(prev, next) {
  if (!prev) return true;
  return (
    prev.amount !== next.amount ||
    prev.amountXaf !== next.amountXaf ||
    prev.description !== next.description ||
    prev.category !== next.category ||
    prev.type !== next.type ||
    String(prev.date) !== String(next.date) ||
    (prev.locationKey || '') !== (next.locationKey || '') ||
    JSON.stringify(prev.products || []) !== JSON.stringify(next.products || [])
  );
}

function buildUpsert(businessId, linkedId, data) {
  const amountXaf = toXaf(data.amount, data.currency || 'XAF');
  const products = data.products || [];
  return {
    linkedId,
    doc: {
      business: businessId,
      linkedId,
      type: data.type,
      date: data.date,
      description: data.description,
      source: data.source,
      locationKey: data.locationKey || '',
      category: data.category || '',
      amount: data.amount,
      currency: data.currency || 'XAF',
      amountXaf,
      reference: data.reference || '',
      shipmentId: data.shipmentId || '',
      products,
      auto: true
    },
    amountXaf
  };
}

function writeOffLocationKey(catalog, record, kind) {
  if (kind === 'store') {
    return locationKeyForPlace(catalog, {
      storeId: record.storeId,
      storeName: record.storeName,
      locationName: record.storeName
    });
  }
  return locationKeyForPlace(catalog, {
    warehouseId: record.warehouseId,
    warehouseRef: record.warehouse,
    locationName: record.warehouseName
  });
}

function queueWriteOffRecord(bulkOps, existing, activeLinkedIds, businessId, catalog, record, kind) {
  const amount = Math.round(Number(record.totalCost) || 0);
  const id = record._id || record.id;
  if (!amount || !id) return;
  const linkedId = writeOffFinanceLinkedId(kind, id);
  activeLinkedIds.add(linkedId);
  const locationName = kind === 'store' ? record.storeName : record.warehouseName;
  const qty = Math.max(0, Number(record.quantity) || 0);
  const name = record.itemName || 'Item';
  const reason = record.reason || 'Stock loss';
  const where = locationName ? ` · ${locationName}` : '';
  const { doc } = buildUpsert(businessId, linkedId, {
    type: 'expense',
    date: record.createdAt || new Date(),
    description: `Inventory write-off · ${qty}× ${name}${where} · ${reason}`,
    source: WRITE_OFF_EXPENSE_SOURCE,
    locationKey: writeOffLocationKey(catalog, record, kind),
    category: WRITE_OFF_EXPENSE_CATEGORY,
    amount,
    currency: 'XAF',
    reference: record.sku || record.itemId || ''
  });
  queueUpsert(bulkOps, existing, businessId, linkedId, doc);
}

function purchaseAmount(p) {
  const qty = Math.max(Number(p.quantity) || 1, 1);
  const unit = Number(p.purchasePrice) || 0;
  // Unit price is what the user edits. A stored total can stay stale after that edit.
  if (unit > 0) return Math.round(unit * qty);
  return Math.round(Number(p.purchaseValue) || 0);
}

/**
 * Cost hits the month the purchase was saved.
 * A scanned receipt often carries an older date (the form still keeps that
 * purchase date). Booking the expense on that receipt date hides the cost
 * from This Month, This Quarter, and YTD.
 */
function recordedPurchaseExpenseDate(p) {
  return purchaseExpenseDate(p?.createdAt || p?.purchaseDate);
}

/** Cost basis for inventory added outside Purchases (warehouse / inventory add). */
function itemCogsAmount(item) {
  const unit = Number(item.purchasePrice) || 0;
  const value = Number(item.purchaseValue) || 0;
  if (value > 0) return value;
  if (unit > 0) {
    const qty = Math.max(Number(item.qty) || 1, 1);
    return unit * qty;
  }
  return 0;
}

/**
 * Clearing is stored with extra fees on clearingCost. The worksheet keeps them
 * separate, so the expense matches the Clearing line the user saved.
 */
function shipmentClearingParts(shipment) {
  const sheet = shipment?.tracking?.landedCostSheet;
  const rate = sheet?.rates?.clearingXaf;
  const hasSheetRate = rate != null && rate !== '';
  const clearing = hasSheetRate
    ? Math.max(0, Math.round(Number(rate) || 0))
    : Math.max(0, Math.round(Number(shipment?.clearingCost) || 0));
  const extra = hasSheetRate && Array.isArray(sheet.extraFees)
    ? sheet.extraFees.reduce((sum, fee) => sum + (Number(fee.amountXaf) || 0), 0)
    : 0;
  return { clearing, extra: Math.max(0, Math.round(extra)) };
}

function itemCashLinkedId(item) {
  // Prefer Mongo _id — itemId can collide after transfer splits.
  const key = item._id ? String(item._id) : item.itemId || 'unknown';
  return `item-cash-${key}`;
}

function netSoldQty(line) {
  const sold = Math.max(0, Number(line?.qty ?? line?.quantity) || 0);
  const returned = Math.max(0, Number(line?.returnedQty) || 0);
  return Math.max(0, sold - returned);
}

function unitCostOfItem(item) {
  const price = Number(item?.purchasePrice) || 0;
  if (price > 0) return price;
  const qty = Math.max(Number(item?.qty) || 0, 0);
  const value = Number(item?.purchaseValue) || 0;
  return qty > 0 && value > 0 ? value / qty : 0;
}

function lineUnitCost(line, item) {
  const snapped = Number(line?.unitCost);
  if (snapped > 0) return snapped;
  return unitCostOfItem(item);
}

function costLookup(items) {
  const byId = new Map();
  const bySku = new Map();
  for (const item of items || []) {
    const id = String(item._id || item.id || '');
    if (id) byId.set(id, item);
    const sku = String(item.sku || '').trim().toLowerCase();
    if (!sku) continue;
    const current = bySku.get(sku);
    if (!current || unitCostOfItem(item) > unitCostOfItem(current)) bySku.set(sku, item);
  }
  return { byId, bySku };
}

function itemForLine(line, lookup) {
  const id = String(line?.productId || line?.itemId || '');
  if (id && lookup.byId.has(id)) return lookup.byId.get(id);
  const sku = String(line?.sku || '').trim().toLowerCase();
  return sku ? lookup.bySku.get(sku) : null;
}

function queueSoldCogs(bulkOps, existing, activeLinkedIds, businessId, lookup, { prefix, saleId, lines, date, locationKey }) {
  (lines || []).forEach((line, index) => {
    const qty = netSoldQty(line);
    if (!qty) return;
    const amount = Math.round(lineUnitCost(line, itemForLine(line, lookup)) * qty);
    if (!amount) return;
    const linkedId = `cogs-${prefix}-${saleId}-${index}`;
    activeLinkedIds.add(linkedId);
    const name = line.name || line.sku || 'Item';
    const { doc } = buildUpsert(businessId, linkedId, {
      type: 'expense',
      date,
      description: `COGS · ${name} × ${qty}`,
      source: 'COGS',
      locationKey,
      category: 'Goods / COGS',
      amount,
      currency: 'XAF',
      reference: saleId
    });
    queueUpsert(bulkOps, existing, businessId, linkedId, doc);
  });
}

function parseItemPurchaseDate(item) {
  if (item.purchaseDate) {
    const d = new Date(item.purchaseDate);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return item.createdAt || new Date();
}

function queueUpsert(bulkOps, existing, businessId, linkedId, doc) {
  if (entryChanged(existing.get(linkedId), doc)) {
    bulkOps.push({
      updateOne: {
        filter: { business: businessId, linkedId },
        update: { $set: doc },
        upsert: true
      }
    });
  }
}

/**
 * Book inventory COGS without shrinking when on-hand qty falls after sales.
 * Increases when more cost is recorded on the same stock row.
 */
function queueItemCogsUpsert(bulkOps, existing, businessId, linkedId, doc) {
  const prev = existing.get(linkedId);
  if (prev && Number(prev.amount) > Number(doc.amount)) {
    doc.amount = prev.amount;
    doc.amountXaf = prev.amountXaf;
  }
  queueUpsert(bulkOps, existing, businessId, linkedId, doc);
}

/**
 * Partial transfers used to strip purchaseId from the moved clone, which made finance
 * re-book those units as Inventory COGS. Restore lineage from same-SKU purchase rows.
 */
async function backfillSourcedFromPurchaseIds(businessId) {
  const linked = await Item.find({
    business: businessId,
    purchaseId: { $nin: [null, ''] }
  })
    .select('sku purchaseId purchasePrice')
    .lean();
  if (!linked.length) return;

  const bySku = new Map();
  for (const row of linked) {
    const sku = String(row.sku || '').trim().toLowerCase();
    if (!sku || bySku.has(sku)) continue;
    bySku.set(sku, String(row.purchaseId));
  }

  const orphans = await Item.find({
    business: businessId,
    qty: { $gt: 0 },
    $and: [
      { $or: [{ purchaseId: { $exists: false } }, { purchaseId: null }, { purchaseId: '' }] },
      {
        $or: [
          { sourcedFromPurchaseId: { $exists: false } },
          { sourcedFromPurchaseId: null },
          { sourcedFromPurchaseId: '' }
        ]
      },
      { $or: [{ purchasePrice: { $gt: 0 } }, { purchaseValue: { $gt: 0 } }] }
    ]
  })
    .select('_id sku')
    .lean();

  const ops = [];
  for (const orphan of orphans) {
    const sku = String(orphan.sku || '').trim().toLowerCase();
    const purchaseId = bySku.get(sku);
    if (!purchaseId) continue;
    ops.push({
      updateOne: {
        filter: { _id: orphan._id },
        update: { $set: { sourcedFromPurchaseId: purchaseId } }
      }
    });
  }
  if (ops.length) await Item.bulkWrite(ops, { ordered: false });
}

/** Full sync — bulk upserts from all operational sources, prunes stale auto rows */
export async function syncFinanceLedger(businessId, generation = syncGeneration.get(String(businessId)) || 0) {
  const key = String(businessId);
  const stats = { pos: 0, sales: 0, purchases: 0, inventory: 0, shipments: 0, writeOffs: 0, returns: 0, upserts: 0 };

  await backfillSourcedFromPurchaseIds(businessId);

  const catalog = await loadLocationCatalog(businessId);
  const [existingRows, txns, sales, purchases, shipments, stockItems, costItems, storeWriteOffs, warehouseWriteOffs] = await Promise.all([
    FinanceEntry.find({ business: businessId, auto: true, linkedId: { $exists: true, $ne: '' } })
      .select('linkedId type amount amountXaf description category date source locationKey products')
      .lean(),
    PosTransaction.find({
      business: businessId,
      status: { $in: ['completed', 'partially_returned', 'returned'] }
    })
      .select('transactionId date createdAt storeId storeName total refundedTotal status lines')
      .lean(),
    Sale.find({ business: businessId, status: 'completed' })
      .select('saleId createdAt source storeName warehouseId total currency lines items')
      .lean(),
    Purchase.find({ business: businessId, status: 'saved' })
      .select('purchaseId purchaseDate createdAt itemName location purchaseValue purchasePrice quantity')
      .lean(),
    Shipment.find({ business: businessId })
      .select('shipmentId shippingCost dutiesCost clearingCost salesRevenue tracking warehouseId updatedAt createdAt')
      .lean(),
    // Inventory/warehouse/bale stock with a cost, not already booked via a saved Purchase
    // (or a transfer split that still carries sourcedFromPurchaseId lineage).
    Item.find({
      business: businessId,
      $and: [
        { $or: [{ purchasePrice: { $gt: 0 } }, { purchaseValue: { $gt: 0 } }] },
        {
          $or: [
            { purchaseId: { $exists: false } },
            { purchaseId: null },
            { purchaseId: '' }
          ]
        },
        {
          $or: [{ purchase: { $exists: false } }, { purchase: null }]
        },
        {
          $or: [
            { sourcedFromPurchaseId: { $exists: false } },
            { sourcedFromPurchaseId: null },
            { sourcedFromPurchaseId: '' }
          ]
        }
      ]
    })
      .select('itemId name sku purchasePrice purchaseValue qty purchaseDate createdAt storeId warehouse')
      .lean(),
    Item.find({
      business: businessId,
      $or: [{ purchasePrice: { $gt: 0 } }, { purchaseValue: { $gt: 0 } }]
    })
      .select('_id sku purchasePrice purchaseValue qty')
      .lean(),
    StoreWriteOff.find({ business: businessId }).lean(),
    WarehouseWriteOff.find({ business: businessId }).lean()
  ]);

  const existing = new Map(existingRows.map((e) => [e.linkedId, e]));
  const costs = costLookup(costItems);
  const bulkOps = [];
  const activeLinkedIds = new Set();

  for (const t of txns) {
    const amount = netPosSaleAmount(t);
    if (!amount) continue;
    const linkedId = `pos-${t.transactionId}`;
    activeLinkedIds.add(linkedId);
    const products = productsFromLines(t.lines);
    const fallback = `POS sale · ${t.storeName || 'Store'}`;
    const locationKey = locationKeyForPlace(catalog, {
      storeId: t.storeId,
      storeName: t.storeName,
      fallback: 'area:other'
    });
    const { doc } = buildUpsert(businessId, linkedId, {
      type: 'revenue',
      date: t.date || t.createdAt,
      description: revenueDescriptionFromProducts(products, fallback),
      source: 'POS',
      locationKey,
      amount,
      currency: 'XAF',
      reference: t.transactionId,
      products
    });
    queueUpsert(bulkOps, existing, businessId, linkedId, doc);
    queueSoldCogs(bulkOps, existing, activeLinkedIds, businessId, costs, {
      prefix: 'pos',
      saleId: t.transactionId,
      lines: t.lines,
      date: t.date || t.createdAt,
      locationKey
    });
    stats.pos += 1;
  }

  for (const sale of sales) {
    if ((sale.source || 'POS') === 'POS') continue;
    const linkedId = `sale-${sale.saleId}`;
    activeLinkedIds.add(linkedId);
    const source = sale.source || 'Manual';
    const lines = sale.lines?.length ? sale.lines : sale.items || [];
    const products = productsFromLines(lines);
    const fallback = `${source} sale · ${sale.storeName || sale.saleId}`;
    const locationKey = locationKeyForPlace(catalog, {
      storeName: sale.storeName,
      warehouseId: sale.warehouseId,
      fallback: areaKeyForChannel(source)
    });
    const { doc } = buildUpsert(businessId, linkedId, {
      type: 'revenue',
      date: sale.createdAt,
      description: revenueDescriptionFromProducts(products, fallback),
      source,
      locationKey,
      amount: sale.total,
      currency: sale.currency || 'XAF',
      reference: sale.saleId,
      products
    });
    queueUpsert(bulkOps, existing, businessId, linkedId, doc);
    queueSoldCogs(bulkOps, existing, activeLinkedIds, businessId, costs, {
      prefix: 'sale',
      saleId: sale.saleId,
      lines,
      date: sale.createdAt,
      locationKey
    });
    stats.sales += 1;
  }

  for (const p of purchases) {
    const amount = purchaseAmount(p);
    if (!amount) continue;
    const linkedId = `purchase-${p.purchaseId}`;
    activeLinkedIds.add(linkedId);
    const { doc } = buildUpsert(businessId, linkedId, {
      type: 'cash',
      date: recordedPurchaseExpenseDate(p),
      description: `Inventory purchase · ${p.itemName || 'Goods'}`,
      source: 'Purchases',
      locationKey: locationKeyForPlace(catalog, {
        locationName: p.location,
        fallback: 'area:purchases'
      }),
      category: 'Inventory purchase',
      amount,
      currency: 'XAF',
      reference: p.purchaseId
    });
    queueUpsert(bulkOps, existing, businessId, linkedId, doc);
    stats.purchases += 1;
  }

  for (const item of stockItems) {
    const amount = itemCogsAmount(item);
    if (!amount) continue;
    const linkedId = itemCashLinkedId(item);
    activeLinkedIds.add(linkedId);
    const ref = item.itemId || String(item._id);
    const { doc } = buildUpsert(businessId, linkedId, {
      type: 'cash',
      date: parseItemPurchaseDate(item),
      description: `Inventory purchase · ${item.name || item.sku || 'Goods'}`,
      source: 'Inventory',
      locationKey: locationKeyForPlace(catalog, {
        storeId: item.storeId,
        warehouseRef: item.warehouse,
        fallback: 'area:purchases'
      }),
      category: 'Inventory purchase',
      amount,
      currency: 'XAF',
      reference: ref
    });
    queueItemCogsUpsert(bulkOps, existing, businessId, linkedId, doc);
    stats.inventory += 1;
  }

  for (const s of shipments) {
    const date = s.updatedAt || s.createdAt;
    const shipmentEntries = [];

    // Do not book shipment.goodsCost as Goods/COGS — that amount is already
    // recorded when the purchase (or inventory stock) is saved. Landed-cost
    // save should only add incremental freight, customs, and clearing costs.
    if (s.shippingCost > 0) {
      shipmentEntries.push(buildUpsert(businessId, `ship-freight-${s.shipmentId}`, {
        type: 'expense',
        date,
        description: `Shipment freight · ${s.shipmentId}`,
        source: 'Shipping',
        locationKey: locationKeyForPlace(catalog, {
          warehouseId: s.warehouseId,
          fallback: 'area:shipping'
        }),
        category: 'Freight & Shipping',
        amount: s.shippingCost,
        currency: 'XAF',
        reference: s.shipmentId,
        shipmentId: s.shipmentId
      }));
    }
    if (s.dutiesCost > 0) {
      shipmentEntries.push(buildUpsert(businessId, `ship-duties-${s.shipmentId}`, {
        type: 'expense',
        date,
        description: `Customs duties · ${s.shipmentId}`,
        source: 'Shipping',
        locationKey: locationKeyForPlace(catalog, {
          warehouseId: s.warehouseId,
          fallback: 'area:shipping'
        }),
        category: 'Customs & Duties',
        amount: s.dutiesCost,
        currency: 'XAF',
        reference: s.shipmentId,
        shipmentId: s.shipmentId
      }));
    }
    const clearingParts = shipmentClearingParts(s);
    if (clearingParts.clearing > 0) {
      shipmentEntries.push(buildUpsert(businessId, `ship-clearing-${s.shipmentId}`, {
        type: 'expense',
        date,
        description: `Clearing & handling · ${s.shipmentId}`,
        source: 'Shipping',
        locationKey: locationKeyForPlace(catalog, {
          warehouseId: s.warehouseId,
          fallback: 'area:shipping'
        }),
        category: 'Clearing & Handling',
        amount: clearingParts.clearing,
        currency: 'XAF',
        reference: s.shipmentId,
        shipmentId: s.shipmentId
      }));
    }
    if (clearingParts.extra > 0) {
      shipmentEntries.push(buildUpsert(businessId, `ship-fees-${s.shipmentId}`, {
        type: 'expense',
        date,
        description: `Other shipment fees · ${s.shipmentId}`,
        source: 'Shipping',
        locationKey: locationKeyForPlace(catalog, {
          warehouseId: s.warehouseId,
          fallback: 'area:shipping'
        }),
        category: 'Clearing & Handling',
        amount: clearingParts.extra,
        currency: 'XAF',
        reference: s.shipmentId,
        shipmentId: s.shipmentId
      }));
    }
    if (s.salesRevenue > 0) {
      shipmentEntries.push(buildUpsert(businessId, `ship-sales-${s.shipmentId}`, {
        type: 'revenue',
        date,
        description: `Shipment sales · ${s.shipmentId}`,
        source: 'Shipment Sales',
        locationKey: locationKeyForPlace(catalog, {
          warehouseId: s.warehouseId,
          fallback: 'area:shipping'
        }),
        amount: s.salesRevenue,
        currency: 'XAF',
        reference: s.shipmentId,
        shipmentId: s.shipmentId
      }));
    }

    for (const { linkedId, doc } of shipmentEntries) {
      activeLinkedIds.add(linkedId);
      queueUpsert(bulkOps, existing, businessId, linkedId, doc);
      stats.shipments += 1;
    }
  }

  for (const record of storeWriteOffs) {
    const before = bulkOps.length;
    queueWriteOffRecord(bulkOps, existing, activeLinkedIds, businessId, catalog, record, 'store');
    if (bulkOps.length > before) stats.writeOffs += 1;
  }
  for (const record of warehouseWriteOffs) {
    const before = bulkOps.length;
    queueWriteOffRecord(bulkOps, existing, activeLinkedIds, businessId, catalog, record, 'warehouse');
    if (bulkOps.length > before) stats.writeOffs += 1;
  }

  if ((syncGeneration.get(key) || 0) !== generation) return stats;

  if (bulkOps.length) {
    await FinanceEntry.bulkWrite(bulkOps, { ordered: false });
    stats.upserts = bulkOps.length;
  }

  if ((syncGeneration.get(key) || 0) !== generation) return stats;

  await refreshActiveLinkedIds(businessId, activeLinkedIds);

  if ((syncGeneration.get(key) || 0) !== generation) return stats;

  await FinanceEntry.deleteMany({
    business: businessId,
    auto: true,
    linkedId: activeLinkedIds.size
      ? { $exists: true, $ne: '', $nin: [...activeLinkedIds] }
      : { $exists: true, $ne: '' }
  });

  return stats;
}

export async function ensureFinanceSynced(businessId, { force = false, maxAgeMs = SYNC_TTL_MS } = {}) {
  const key = String(businessId);
  if (force) {
    syncCache.delete(key);
    inflight.delete(key);
  } else {
    const cached = syncCache.get(key);
    if (cached && Date.now() - cached.at < maxAgeMs) return cached.stats;
    if (inflight.has(key)) return inflight.get(key);
  }

  const generation = syncGeneration.get(key) || 0;
  const run = syncFinanceLedger(businessId, generation)
    .then((stats) => {
      if ((syncGeneration.get(key) || 0) === generation) {
        syncCache.set(key, { at: Date.now(), stats });
      }
      inflight.delete(key);
      return stats;
    })
    .catch((err) => {
      inflight.delete(key);
      throw err;
    });

  inflight.set(key, run);
  return run;
}

export function invalidateFinanceSync(businessId) {
  const key = String(businessId);
  syncCache.delete(key);
  inflight.delete(key);
  syncGeneration.set(key, (syncGeneration.get(key) || 0) + 1);
}

/** Record the cost of written-off units as a non-cash operating expense. */
export async function bookWriteOffExpenses(businessId, records, kind) {
  const rows = (records || []).filter((row) => Math.round(Number(row.totalCost) || 0) > 0);
  if (!rows.length) return 0;
  const catalog = await loadLocationCatalog(businessId);
  const linkedIds = rows
    .map((row) => writeOffFinanceLinkedId(kind, row._id || row.id))
    .filter(Boolean);
  const existingRows = await FinanceEntry.find({
    business: businessId,
    linkedId: { $in: linkedIds }
  })
    .select('linkedId type amount amountXaf description category date source locationKey products')
    .lean();
  const existing = new Map(existingRows.map((entry) => [entry.linkedId, entry]));
  const bulkOps = [];
  const activeLinkedIds = new Set();
  for (const record of rows) {
    queueWriteOffRecord(bulkOps, existing, activeLinkedIds, businessId, catalog, record, kind);
  }
  if (bulkOps.length) await FinanceEntry.bulkWrite(bulkOps, { ordered: false });
  return rows.length;
}

/** Record cash leaving for saved purchases. The cost stays inventory until a sale. */
export async function bookPurchaseExpenses(businessId, purchases = []) {
  const catalog = await loadLocationCatalog(businessId);
  const ops = [];
  for (const p of purchases) {
    if (!p || (p.status && p.status !== 'saved')) continue;
    const amount = purchaseAmount(p);
    if (!amount || !p.purchaseId) continue;
    const linkedId = `purchase-${p.purchaseId}`;
    const { doc } = buildUpsert(businessId, linkedId, {
      type: 'cash',
      date: recordedPurchaseExpenseDate(p),
      description: `Inventory purchase · ${p.itemName || 'Goods'}`,
      source: 'Purchases',
      locationKey: locationKeyForPlace(catalog, {
        locationName: p.location,
        fallback: 'area:purchases'
      }),
      category: 'Inventory purchase',
      amount,
      currency: 'XAF',
      reference: p.purchaseId
    });
    ops.push({
      updateOne: {
        filter: { business: businessId, linkedId },
        update: { $set: doc },
        upsert: true
      }
    });
  }
  if (ops.length) await FinanceEntry.bulkWrite(ops, { ordered: false });
  return ops.length;
}

/** Drop the sync cache, rebuild the ledger, then write these purchase cash outflows again. */
export async function commitPurchaseExpenses(businessId, purchases = []) {
  invalidateFinanceSync(businessId);
  await ensureFinanceSynced(businessId, { force: true });
  return bookPurchaseExpenses(businessId, purchases);
}

function itemIdsForCost(items) {
  const ids = new Set();
  for (const item of items || []) {
    if (item?._id) ids.add(String(item._id));
    if (item?.id) ids.add(String(item.id));
    if (item?.itemId) ids.add(String(item.itemId));
  }
  return ids;
}

function lineRefersToItems(line, ids) {
  const pid = String(line?.productId || line?.itemId || '');
  return Boolean(pid && ids.has(pid));
}

/**
 * Cash that left for stock added outside Purchases.
 * Scale the existing outflow by the new unit price so sold units stay in the cash figure.
 */
async function bookAdjustedItemCash(businessId, item, previousUnit) {
  const unit = Math.round(Number(item?.purchasePrice) || 0);
  if (!(unit > 0)) return;
  const onHand = Math.max(Number(item.qty) || 0, 0);
  const linkedId = itemCashLinkedId(item);
  const existing = await FinanceEntry.findOne({ business: businessId, linkedId }).select('amount').lean();
  const prevAmount = Number(existing?.amount) || 0;
  const prevUnit = Math.round(Number(previousUnit) || 0);
  const impliedQty = prevUnit > 0 && prevAmount > 0 ? Math.round(prevAmount / prevUnit) : 0;
  const basis = Math.max(onHand, impliedQty);
  const amount = Math.round(unit * basis);
  if (!amount) return;
  const catalog = await loadLocationCatalog(businessId);
  const { doc } = buildUpsert(businessId, linkedId, {
    type: 'cash',
    date: parseItemPurchaseDate(item),
    description: `Inventory purchase · ${item.name || item.sku || 'Goods'}`,
    source: 'Inventory',
    locationKey: locationKeyForPlace(catalog, {
      storeId: item.storeId,
      warehouseRef: item.warehouse,
      fallback: 'area:purchases'
    }),
    category: 'Inventory purchase',
    amount,
    currency: 'XAF',
    reference: item.itemId || String(item._id || '')
  });
  await FinanceEntry.bulkWrite([{
    updateOne: {
      filter: { business: businessId, linkedId },
      update: { $set: doc },
      upsert: true
    }
  }], { ordered: false });
}

/**
 * Sold units take the new unit cost. Unsold stock stays an asset, so this does not
 * create a purchase expense. Write-offs keep the cost they were recorded with.
 */
async function repriceSoldCogs(businessId, items, unit) {
  const ids = itemIdsForCost(items);
  if (!ids.size || !(unit > 0)) return;
  const catalog = await loadLocationCatalog(businessId);
  const [txns, sales] = await Promise.all([
    PosTransaction.find({
      business: businessId,
      status: { $in: ['completed', 'partially_returned', 'returned'] }
    }).select('transactionId date createdAt storeId storeName lines').lean(),
    Sale.find({ business: businessId, status: 'completed' })
      .select('saleId source createdAt storeName warehouseId lines items')
      .lean()
  ]);

  const ops = [];
  const queueLine = (prefix, saleId, index, line, date, locationKey) => {
    const qty = netSoldQty(line);
    if (!qty) return;
    const linkedId = `cogs-${prefix}-${saleId}-${index}`;
    const name = line.name || line.sku || 'Item';
    const { doc } = buildUpsert(businessId, linkedId, {
      type: 'expense',
      date,
      description: `COGS · ${name} × ${qty}`,
      source: 'COGS',
      locationKey,
      category: 'Goods / COGS',
      amount: Math.round(unit * qty),
      currency: 'XAF',
      reference: saleId
    });
    ops.push({
      updateOne: {
        filter: { business: businessId, linkedId },
        update: { $set: doc },
        upsert: true
      }
    });
  };

  for (const txn of txns) {
    const lines = Array.isArray(txn.lines) ? txn.lines : [];
    let changed = false;
    lines.forEach((line, index) => {
      if (!lineRefersToItems(line, ids)) return;
      if (Math.round(Number(line.unitCost) || 0) !== unit) {
        line.unitCost = unit;
        changed = true;
      }
      queueLine('pos', txn.transactionId, index, line, txn.date || txn.createdAt, locationKeyForPlace(catalog, {
        storeId: txn.storeId,
        storeName: txn.storeName,
        fallback: 'area:other'
      }));
    });
    if (changed) {
      await PosTransaction.updateOne({ _id: txn._id }, { $set: { lines } });
    }
  }

  for (const sale of sales) {
    if ((sale.source || 'POS') === 'POS') continue;
    const useItems = !(sale.lines || []).length;
    const lines = useItems ? (sale.items || []) : sale.lines;
    let changed = false;
    (lines || []).forEach((line, index) => {
      if (!lineRefersToItems(line, ids)) return;
      if (Math.round(Number(line.unitCost) || 0) !== unit) {
        line.unitCost = unit;
        changed = true;
      }
      queueLine('sale', sale.saleId, index, line, sale.createdAt, locationKeyForPlace(catalog, {
        storeName: sale.storeName,
        warehouseId: sale.warehouseId,
        fallback: areaKeyForChannel(sale.source || 'Manual')
      }));
    });
    if (changed) {
      await Sale.updateOne({ _id: sale._id }, { $set: useItems ? { items: lines } : { lines } });
    }
  }

  if (ops.length) await FinanceEntry.bulkWrite(ops, { ordered: false });
}

/**
 * Purchase-price edits update the cash outflow and inventory asset only.
 * COGS is recalculated for quantities already sold. The purchase itself is not an expense.
 */
export async function syncPurchasePriceAdjustment(businessId, { item, relatedItems = [], purchase, previousUnit = 0 } = {}) {
  const unit = Math.round(Number(item?.purchasePrice) || Number(purchase?.purchasePrice) || 0);
  if (!businessId || !(unit > 0)) return;
  if (purchase?.purchaseId) {
    await bookPurchaseExpenses(businessId, [purchase]);
  } else if (item) {
    await bookAdjustedItemCash(businessId, item, previousUnit);
  }
  await repriceSoldCogs(businessId, [item, ...relatedItems], unit);
  invalidateFinanceSync(businessId);
}
