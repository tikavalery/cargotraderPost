import Shipment from '../models/Shipment.js';
import ApiError, { asyncHandler } from '../utils/ApiError.js';
import { parsePagination, buildSearchFilter } from '../utils/tokens.js';
import { createResourceController } from './resourceController.js';
import {
  assertPickerShipment,
  pickerShipmentClause,
  presentShipmentRow,
  shipmentScopeWarehouses
} from '../utils/pickerShipmentScope.js';

const base = createResourceController(Shipment, {
  idField: 'shipmentId',
  idPrefix: 'SHP',
  searchFields: ['shipmentId', 'trackingNumber', 'carrier', 'origin', 'dest'],
  extraFilter: (req) => {
    const f = {};
    if (req.query.mode) f.mode = req.query.mode;
    if (req.query.status) f.status = req.query.status;
    return f;
  },
  beforeCreate: (data, req) => {
    data.statusHistory = [{ status: data.status || 'In Transit', note: 'Created', by: req.userDoc._id }];
  }
});

export const list = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const warehouses = await shipmentScopeWarehouses(req);
  const filter = { business: req.businessId };
  if (req.query.mode) filter.mode = req.query.mode;
  if (req.query.status) filter.status = req.query.status;
  if (Array.isArray(warehouses)) {
    if (!warehouses.length) {
      return res.json({ ok: true, data: [], pagination: { page, limit, total: 0, pages: 1 } });
    }
    const clause = await pickerShipmentClause(req.businessId, warehouses);
    if (!clause) {
      return res.json({ ok: true, data: [], pagination: { page, limit, total: 0, pages: 1 } });
    }
    filter.$and = [...(filter.$and || []), clause];
  }
  const search = buildSearchFilter(req.query.search, ['shipmentId', 'trackingNumber', 'carrier', 'origin', 'dest']);
  if (search.$or) filter.$and = [...(filter.$and || []), { $or: search.$or }];
  const [docs, total] = await Promise.all([
    Shipment.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Shipment.countDocuments(filter)
  ]);
  res.json({
    ok: true,
    data: docs.map((doc) => presentShipmentRow(req.businessRole, doc.toObject())),
    pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 }
  });
});

export const getOne = asyncHandler(async (req, res) => {
  const doc = await Shipment.findOne({ _id: req.params.id, business: req.businessId });
  if (!doc) throw new ApiError(404, 'Not found');
  await assertPickerShipment(req, doc);
  res.json({ ok: true, data: presentShipmentRow(req.businessRole, doc.toObject()) });
});
export const create = base.create;
export const update = base.update;
export const remove = base.remove;

/** PATCH status with history — supports future carrier webhook integration */
export const updateStatus = asyncHandler(async (req, res) => {
  const { status, note, trackingNumber } = req.body;
  const shipment = await Shipment.findOne({ _id: req.params.id, business: req.businessId });
  if (!shipment) throw new ApiError(404, 'Shipment not found');

  if (status) {
    shipment.status = status;
    shipment.statusHistory.push({ status, note: note || '', by: req.userDoc._id });
    if (status === 'Delivered') shipment.mode = 'completed';
  }
  if (trackingNumber) shipment.trackingNumber = trackingNumber;
  await shipment.save();
  res.json({ ok: true, data: shipment });
});

export const complete = asyncHandler(async (req, res) => {
  const shipment = await Shipment.findOne({ _id: req.params.id, business: req.businessId });
  if (!shipment) throw new ApiError(404, 'Shipment not found');
  shipment.mode = 'completed';
  shipment.status = 'Delivered';
  shipment.statusHistory.push({ status: 'Delivered', note: 'Marked complete', by: req.userDoc._id });
  if (req.body.warehouse) shipment.warehouse = req.body.warehouse;
  if (req.body.warehouseName) shipment.warehouseName = req.body.warehouseName;
  await shipment.save();
  res.json({ ok: true, data: shipment });
});
