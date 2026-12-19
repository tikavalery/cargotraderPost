import Item from '../models/Item.js';
import { Warehouse } from '../models/Warehouse.js';
import { PERMISSIONS, isStoreScopedRole } from '../constants/roles.js';
import { itemIsOnShipment } from './inventoryLocationHelpers.js';
import { warehouseForItem } from './warehouseHelpers.js';
import { findStore } from './storeHelpers.js';
import { writeOffStoreStock } from './storeWriteOff.js';
import { writeOffWarehouseStock } from './warehouseWriteOff.js';

const SHIPMENT_MESSAGE = 'This item is currently on a shipment. Move it to a warehouse or store before deleting it.';

function fail(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  throw err;
}

function can(role, permission) {
  return (PERMISSIONS[permission] || []).includes(role);
}

function lineId(raw) {
  return String(raw?.itemId || raw?.id || raw?._id || '').trim();
}

/**
 * Delete from Individual Items is a write-off at the item's store or warehouse.
 * The original purchase and its cash outflow stay as they are.
 */
export async function writeOffLooseInventory(businessId, lines, {
  reason,
  note,
  userName,
  role,
  assignedStoreId
} = {}) {
  const requested = Array.isArray(lines) ? lines : [];
  if (!requested.length) fail(400, 'Select at least one item to write off.');

  const canWarehouse = can(role, 'manageInventory') || can(role, 'adjustInventory');
  const canStore = can(role, 'writeOffInventory') || canWarehouse;
  if (!canStore && !canWarehouse) fail(403, 'You cannot write off inventory.');

  const warehouses = await Warehouse.find({ business: businessId }).lean();
  const seen = new Set();
  const storeGroups = new Map();
  const warehouseGroups = new Map();

  for (const raw of requested) {
    const id = lineId(raw);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const item = await Item.findOne({ business: businessId, _id: id });
    if (!item) fail(404, 'Item not found');
    if (itemIsOnShipment(item)) fail(400, SHIPMENT_MESSAGE);

    const onHand = Math.max(0, Math.floor(Number(item.qty) || 0));
    const requestedQty = raw.qty == null || raw.qty === '' ? onHand : Math.floor(Number(raw.qty));
    if (!Number.isFinite(requestedQty) || requestedQty < 1 || requestedQty > onHand) {
      fail(400, `Enter a quantity from 1 to ${onHand} for ${item.name || 'this item'}.`);
    }
    const line = { id: String(item._id), qty: requestedQty };

    const storeId = String(item.storeId || '').trim();
    if (storeId) {
      if (!canStore) fail(403, 'You can only write off stock in your store.');
      if (isStoreScopedRole(role)) {
        if (!assignedStoreId || String(assignedStoreId) !== storeId) {
          fail(403, 'You can only write off stock in your store.');
        }
      }
      const bucket = storeGroups.get(storeId) || [];
      bucket.push(line);
      storeGroups.set(storeId, bucket);
      continue;
    }

    const warehouse = warehouseForItem(item, warehouses);
    if (!warehouse) fail(400, 'Move this item to a warehouse or store before deleting it.');
    if (!canWarehouse) fail(403, 'You can only write off stock in your store.');
    const warehouseId = String(warehouse._id || warehouse.id);
    const bucket = warehouseGroups.get(warehouseId) || { warehouse, lines: [] };
    bucket.lines.push(line);
    warehouseGroups.set(warehouseId, bucket);
  }

  if (!storeGroups.size && !warehouseGroups.size) {
    fail(400, 'Select at least one item to write off.');
  }

  const records = [];
  for (const [storeId, groupLines] of storeGroups) {
    const store = await findStore(businessId, storeId);
    const written = await writeOffStoreStock(businessId, store, groupLines, { reason, note, userName });
    records.push(...written);
  }
  for (const { warehouse, lines: groupLines } of warehouseGroups.values()) {
    const written = await writeOffWarehouseStock(businessId, warehouse, groupLines, { reason, note, userName });
    records.push(...written);
  }
  return records;
}
