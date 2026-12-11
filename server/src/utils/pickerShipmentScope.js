import { ROLES } from '../constants/roles.js';
import { getAssignedWarehouseIds, loadAssignedWarehouses } from './warehouseScope.js';
import ApiError from './ApiError.js';
import Item from '../models/Item.js';

export function isPickerRole(role) {
  return role === ROLES.PICKER;
}

export function isWarehouseSupervisorRole(role) {
  return role === ROLES.WAREHOUSE_SUPERVISOR;
}

export function isWarehouseManagerRole(role) {
  return role === ROLES.WAREHOUSE_MANAGER;
}

export function isInventoryControllerRole(role) {
  return role === ROLES.INVENTORY_CONTROLLER;
}

export function hidesShipmentCosts(role) {
  return isPickerRole(role) || isWarehouseSupervisorRole(role) || isInventoryControllerRole(role);
}

export function isShipmentScopedRole(role) {
  return isPickerRole(role) || isWarehouseSupervisorRole(role) || isWarehouseManagerRole(role) || isInventoryControllerRole(role);
}

/** Warehouses that limit this user's shipment view. Null means the role is not warehouse-scoped. */
export async function shipmentScopeWarehouses(req) {
  if (!isShipmentScopedRole(req.businessRole)) return null;
  const ids = getAssignedWarehouseIds(req.userDoc, req.businessId, req.businessRole) || [];
  if (!ids.length) return [];
  return loadAssignedWarehouses(req.businessId, ids);
}

export async function pickerWarehouses(req) {
  if (!isPickerRole(req.businessRole)) return null;
  return shipmentScopeWarehouses(req);
}

export function shipmentMatchesPickerWarehouses(doc, warehouses) {
  if (!warehouses?.length || !doc) return false;
  const ids = new Set(warehouses.map((wh) => String(wh._id)));
  const slugs = new Set(warehouses.map((wh) => String(wh.warehouseId || '')).filter(Boolean));
  const names = new Set(
    warehouses.map((wh) => String(wh.name || '').trim().toLowerCase()).filter(Boolean)
  );
  const ref = String(doc.warehouse || doc.warehouseRefId || '');
  const slug = String(doc.warehouseId || '');
  const name = String(doc.warehouseName || '').trim().toLowerCase();
  if (ref && ids.has(ref)) return true;
  if (slug && (ids.has(slug) || slugs.has(slug))) return true;
  if (name && names.has(name)) return true;
  return false;
}

export async function pickerShipmentClause(businessId, warehouses) {
  if (!warehouses?.length) return null;
  const ids = warehouses.map((wh) => wh._id);
  const idStrings = ids.map((id) => String(id));
  const slugs = warehouses.map((wh) => String(wh.warehouseId || '')).filter(Boolean);
  const names = warehouses.map((wh) => String(wh.name || '').trim()).filter(Boolean);
  const or = [
    { warehouse: { $in: ids } },
    { warehouseId: { $in: [...new Set([...slugs, ...idStrings])] } }
  ];
  if (names.length) or.push({ warehouseName: { $in: names } });
  const linked = await Item.distinct('shipment', {
    business: businessId,
    warehouse: { $in: ids }
  });
  const shipmentIds = (linked || []).map((id) => String(id || '')).filter(Boolean);
  if (shipmentIds.length) or.push({ _id: { $in: shipmentIds } });
  return { $or: or };
}

const PICKER_HIDDEN_FIELDS = [
  'landedCostUsd',
  'landedCostXaf',
  'goodsCost',
  'shippingCost',
  'dutiesCost',
  'clearingCost',
  'salesRevenue',
  'insurancePct',
  'dutyPct',
  'vatPct',
  'trackingNumber',
  'container',
  'tracking',
  'trackingProvider',
  'trackingNote',
  'vesselName',
  'voyage',
  'trackingMode',
  'trackingDemo',
  'currentCity',
  'currentCountry',
  'currentLocation',
  'lastLocationUpdate',
  'statusHistory',
  'cancellationReason'
];

const PICKING_DONE = new Set(['Arrived', 'Completed', 'Cancelled', 'Delivered']);

const SUPERVISOR_HIDDEN_FIELDS = [
  'landedCostUsd',
  'landedCostXaf',
  'goodsCost',
  'shippingCost',
  'dutiesCost',
  'clearingCost',
  'salesRevenue',
  'insurancePct',
  'dutyPct',
  'vatPct'
];

export function stripSupervisorShipment(row) {
  if (!row) return row;
  const next = { ...row };
  for (const key of SUPERVISOR_HIDDEN_FIELDS) delete next[key];
  if (next.tracking && typeof next.tracking === 'object') {
    const tracking = { ...next.tracking };
    delete tracking.landedCostSheet;
    next.tracking = tracking;
  }
  return next;
}

export function presentShipmentRow(role, row) {
  if (isPickerRole(role)) return stripPickerShipment(row);
  if (isWarehouseSupervisorRole(role) || isInventoryControllerRole(role)) return stripSupervisorShipment(row);
  return row;
}

export function stripPickerShipment(row) {
  if (!row) return row;
  const next = { ...row };
  for (const key of PICKER_HIDDEN_FIELDS) delete next[key];
  next.pickNeeded = !PICKING_DONE.has(row.status);
  return next;
}

export function stripPickerItem(row, picks = {}) {
  if (!row) return row;
  const next = { ...row };
  delete next.purchasePrice;
  delete next.purchaseValue;
  delete next.targetPrice;
  delete next.value;
  delete next.purchaseDate;
  delete next.priceXaf;
  const key = String(row._id || row.id || '');
  const picked = picks[key];
  next.pickedQty = Math.max(0, Number(picked?.qty) || 0);
  next.pickConfirmed = next.pickedQty > 0 && next.pickedQty >= Number(row.qty || 0);
  return next;
}

export async function assertPickerShipment(req, doc) {
  const warehouses = await shipmentScopeWarehouses(req);
  if (warehouses === null) return;
  if (shipmentMatchesPickerWarehouses(doc, warehouses)) return;
  const ids = (warehouses || []).map((wh) => wh._id);
  if (ids.length) {
    const linked = await Item.findOne({
      business: req.businessId,
      shipment: doc._id,
      warehouse: { $in: ids }
    }).select('_id');
    if (linked) return;
  }
  throw new ApiError(403, 'This shipment is outside your assigned warehouses');
}
