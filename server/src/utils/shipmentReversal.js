import Item from '../models/Item.js';
import Bale from '../models/Bale.js';
import Purchase from '../models/Purchase.js';
import Shipment from '../models/Shipment.js';
import ShipmentDocument from '../models/ShipmentDocument.js';
import TrackingEvent from '../models/TrackingEvent.js';
import FinanceEntry from '../models/FinanceEntry.js';
import { Warehouse, WarehouseLog } from '../models/Warehouse.js';
import Store, { StoreLog } from '../models/Store.js';
import ApiError from './ApiError.js';
import { createNoopSession } from './noopSession.js';
import { transferItemQuantity } from './transferHelpers.js';
import { locationLabelForStore } from './posHelpers.js';
import {
  formatTransitLocationLabel,
  loadReceivePlacement,
  syncShipmentItemCount
} from './inventoryLocationHelpers.js';
import { findWarehouseByNameLocation } from './warehouseHelpers.js';
import { todayCalendarDay } from './calendarDay.js';

function trackingObject(shipment) {
  return { ...(shipment.tracking?.toObject?.() || shipment.tracking || {}) };
}

function escapeRegExp(value) {
  return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parseTransferDesc(desc, shipmentId) {
  const match = String(desc || '').match(/^Transferred\s+(\d+(?:\.\d+)?)\s*[×x]\s+(.+?)\s+to\s+(.+)$/);
  if (!match) return null;
  if (match[3].trim() !== String(shipmentId || '').trim()) return null;
  return { qty: Number(match[1]) || 0, name: match[2].trim() };
}

/** Remember where units came from so deleting the shipment can send them back. */
export async function recordShipmentLoad(shipment, entry) {
  const qty = Number(entry?.qty) || 0;
  if (!shipment || qty <= 0) return;
  const tracking = trackingObject(shipment);
  const loadedFrom = Array.isArray(tracking.loadedFrom) ? [...tracking.loadedFrom] : [];
  loadedFrom.push({
    sku: String(entry.sku || ''),
    name: String(entry.name || ''),
    qty,
    originType: entry.originType || 'warehouse',
    warehouseId: entry.warehouseId || '',
    storeId: entry.storeId || '',
    shipmentId: entry.shipmentId || '',
    location: entry.location || '',
    at: new Date().toISOString()
  });
  tracking.loadedFrom = loadedFrom;
  shipment.tracking = tracking;
  // Patch tracking only. A full save would write the form's item count back over the transferred count.
  await Shipment.updateOne(
    { _id: shipment._id },
    { $set: { tracking } }
  );
}

async function destCtxForOrigin(businessId, line) {
  if (line.originType === 'store' && line.storeId) {
    const toStore = await Store.findOne({ business: businessId, storeId: String(line.storeId) });
    if (!toStore) return null;
    return {
      destinationType: 'store',
      toStore,
      toLocation: locationLabelForStore(toStore)
    };
  }

  if (line.originType === 'shipment' && line.shipmentId) {
    const toShipment = await Shipment.findOne({
      business: businessId,
      _id: line.shipmentId,
      mode: { $ne: 'deleted' }
    });
    if (!toShipment) return null;
    return {
      destinationType: 'shipment',
      toShipment,
      toLocation: formatTransitLocationLabel(toShipment)
    };
  }

  if (line.warehouseId) {
    const toWh = await Warehouse.findOne({
      business: businessId,
      $or: [{ _id: line.warehouseId }, { warehouseId: line.warehouseId }]
    });
    if (!toWh) return null;
    return {
      destinationType: 'warehouse',
      toWh,
      toLocation: toWh.name
    };
  }

  return null;
}

async function moveSkuOffShipment(businessId, shipmentId, sku, qty, destCtx) {
  const session = createNoopSession();
  let left = qty;
  while (left > 0) {
    const item = await Item.findOne({
      business: businessId,
      shipment: shipmentId,
      sku,
      qty: { $gt: 0 },
      status: { $nin: ['Sold', 'Returned'] }
    });
    if (!item) break;
    const moved = await transferItemQuantity(item, left, destCtx, session);
    if (!moved) break;
    left -= moved;
  }
  return qty - left;
}

async function linesFromLogs(businessId, shipment, items) {
  const shipmentId = shipment.shipmentId;
  const [warehouseLogs, storeLogs] = await Promise.all([
    WarehouseLog.find({
      business: businessId,
      type: 'outbound',
      desc: new RegExp(escapeRegExp(shipmentId))
    }).sort({ createdAt: 1 }),
    StoreLog.find({
      business: businessId,
      type: 'outbound',
      desc: new RegExp(escapeRegExp(shipmentId))
    }).sort({ createdAt: 1 })
  ]);

  const lines = [];
  for (const log of warehouseLogs) {
    const parsed = parseTransferDesc(log.desc, shipmentId);
    if (!parsed?.qty) continue;
    const item = items.find((row) => String(row.name || '') === parsed.name);
    const warehouseId = String(log.warehouse?._id || log.warehouse || '');
    if (!item?.sku || !warehouseId) continue;
    lines.push({
      sku: item.sku,
      name: parsed.name,
      qty: parsed.qty,
      originType: 'warehouse',
      warehouseId
    });
  }
  for (const log of storeLogs) {
    const parsed = parseTransferDesc(log.desc, shipmentId);
    if (!parsed?.qty) continue;
    const item = items.find((row) => String(row.name || '') === parsed.name);
    const storeId = String(log.storeId || '');
    if (!item?.sku || !storeId) continue;
    lines.push({
      sku: item.sku,
      name: parsed.name,
      qty: parsed.qty,
      originType: 'store',
      storeId
    });
  }
  return lines;
}

async function purchaseOriginLine(businessId, item, qty) {
  const publicId = item.purchaseId || item.sourcedFromPurchaseId;
  let purchase = null;
  if (item.purchase) {
    purchase = await Purchase.findById(typeof item.purchase === 'object' ? item.purchase._id : item.purchase);
  }
  if (!purchase && publicId) {
    purchase = await Purchase.findOne({ business: businessId, purchaseId: String(publicId) });
  }
  if (!purchase?.location) return null;
  const placement = await loadReceivePlacement(businessId, purchase.location);
  if (placement.receiveWarehouse) {
    const warehouse = await Warehouse.findOne({
      business: businessId,
      name: placement.receiveWarehouse.name
    });
    if (!warehouse) return null;
    return {
      sku: item.sku,
      name: item.name,
      qty,
      originType: 'warehouse',
      warehouseId: String(warehouse._id)
    };
  }
  if (placement.receiveStore) {
    return {
      sku: item.sku,
      name: item.name,
      qty,
      originType: 'store',
      storeId: String(placement.receiveStore.storeId || '')
    };
  }
  return null;
}

async function originLines(businessId, shipment, items) {
  const tracking = trackingObject(shipment);
  const recorded = Array.isArray(tracking.loadedFrom)
    ? tracking.loadedFrom.filter((line) => line && Number(line.qty) > 0 && line.sku)
    : [];
  const lines = recorded.length ? recorded : await linesFromLogs(businessId, shipment, items);

  const covered = new Map();
  for (const line of lines) {
    const sku = String(line.sku);
    covered.set(sku, (covered.get(sku) || 0) + (Number(line.qty) || 0));
  }

  for (const item of items) {
    const sku = String(item.sku || '');
    const need = Math.max(0, (Number(item.qty) || 0) - (covered.get(sku) || 0));
    if (!need) continue;
    const extra = await purchaseOriginLine(businessId, item, need);
    if (!extra?.warehouseId && !extra?.storeId) continue;
    lines.push(extra);
    covered.set(sku, (covered.get(sku) || 0) + need);
  }

  return lines;
}

async function writeReturnLog(businessId, line, moved, shipment, userName) {
  if (!moved) return;
  const date = todayCalendarDay();
  const label = line.name || line.sku || 'item';
  const desc = `Returned ${moved}× ${label} from ${shipment.shipmentId}`;
  if (line.originType === 'store' && line.storeId) {
    const store = await Store.findOne({ business: businessId, storeId: String(line.storeId) });
    if (!store) return;
    await StoreLog.create({
      business: businessId,
      store: store._id,
      storeId: store.storeId,
      type: 'inbound',
      desc,
      date,
      user: userName,
      source: 'Shipment',
      qty: moved,
      ago: 'just now'
    });
    return;
  }
  if (line.warehouseId) {
    await WarehouseLog.create({
      business: businessId,
      warehouse: line.warehouseId,
      type: 'inbound',
      desc,
      date,
      user: userName,
      source: 'Shipment',
      qty: moved,
      ago: 'just now'
    });
  }
}

async function releaseBales(businessId, shipment) {
  const bales = await Bale.find({ business: businessId, shipment: shipment._id });
  if (!bales.length) return;
  const warehouses = await Warehouse.find({ business: businessId }).select('name location').lean();
  for (const bale of bales) {
    if (!bale.warehouse) {
      const match = findWarehouseByNameLocation(warehouses, bale.location);
      if (!match) {
        throw new ApiError(400, `Could not return bale "${bale.name}" to the location it came from.`);
      }
      bale.warehouse = match._id;
      bale.location = match.name || bale.location;
      bale.status = 'Stored';
    }
    bale.shipment = null;
    await bale.save();
  }
}

/** Units that are still sitting on the shipment, not yet moved to a warehouse or store. */
export async function countShipmentStock(businessId, shipment) {
  return Item.countDocuments({
    business: businessId,
    shipment: shipment._id,
    qty: { $gt: 0 },
    status: { $nin: ['Sold', 'Returned'] }
  });
}

/**
 * Send stock that is still on the shipment back to the warehouse, store, or
 * shipment it was loaded from. Goods already transferred stay where they are.
 * Throws if any units still on the shipment cannot be placed.
 */
export async function reverseShipmentStock(businessId, shipment, { userName = 'System' } = {}) {
  const items = await Item.find({
    business: businessId,
    shipment: shipment._id,
    qty: { $gt: 0 },
    status: { $nin: ['Sold', 'Returned'] }
  });

  if (items.length) {
    const lines = await originLines(businessId, shipment, items);
    const owed = new Map();
    for (const item of items) {
      const sku = String(item.sku || '');
      owed.set(sku, (owed.get(sku) || 0) + (Number(item.qty) || 0));
    }

    for (const line of [...lines].reverse()) {
      const sku = String(line.sku || '');
      const have = owed.get(sku) || 0;
      if (!have) continue;
      const qty = Math.min(have, Number(line.qty) || 0);
      if (!qty) continue;
      const destCtx = await destCtxForOrigin(businessId, line);
      if (!destCtx) continue;
      const moved = await moveSkuOffShipment(businessId, shipment._id, sku, qty, destCtx);
      if (!moved) continue;
      owed.set(sku, have - moved);
      await writeReturnLog(businessId, line, moved, shipment, userName);
      if (line.originType === 'shipment' && line.shipmentId) {
        await syncShipmentItemCount(businessId, line.shipmentId);
      }
    }

    const stuck = await Item.find({
      business: businessId,
      shipment: shipment._id,
      qty: { $gt: 0 },
      status: { $nin: ['Sold', 'Returned'] }
    }).select('name sku');
    if (stuck.length) {
      const names = stuck.map((item) => item.name || item.sku).filter(Boolean).join(', ');
      throw new ApiError(400, `Could not return ${names} to the location they came from.`);
    }
  }

  await releaseBales(businessId, shipment);
}

const shipmentExpenseLinkedIds = (shipmentId) => [
  `ship-freight-${shipmentId}`,
  `ship-duties-${shipmentId}`,
  `ship-clearing-${shipmentId}`,
  `ship-fees-${shipmentId}`,
  `ship-sales-${shipmentId}`
];

/** Remove freight, customs, clearing, and other finance rows created for this shipment. */
export async function removeShipmentFinancials(businessId, shipment) {
  const shipmentId = shipment.shipmentId;
  await FinanceEntry.deleteMany({
    business: businessId,
    $or: [
      { linkedId: { $in: shipmentExpenseLinkedIds(shipmentId) } },
      { shipmentId, source: { $in: ['Shipping', 'Shipment Sales'] } },
      { reference: shipmentId, source: { $in: ['Shipping', 'Shipment Sales'] } }
    ]
  });
}

/** Delete the shipment and the documents and tracking events that belong only to it. */
export async function eraseShipmentRecord(businessId, shipment) {
  await Promise.all([
    ShipmentDocument.deleteMany({ business: businessId, shipmentId: shipment.shipmentId }),
    TrackingEvent.deleteMany({ business: businessId, shipmentId: shipment.shipmentId })
  ]);
  await Shipment.deleteOne({ business: businessId, _id: shipment._id });
}
