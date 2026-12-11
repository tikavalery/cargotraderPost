import Shipment from '../models/Shipment.js';
import Item from '../models/Item.js';
import ShipmentDocument from '../models/ShipmentDocument.js';
import ApiError, { asyncHandler } from '../utils/ApiError.js';
import { PERMISSIONS } from '../constants/roles.js';
import { parsePagination, buildSearchFilter } from '../utils/tokens.js';
import {
  buildStatsFromCounts,
  computeLandedCost,
  formatDocumentRow,
  formatShipmentRow,
  DOC_TYPES,
  documentListSort,
  nextShipmentId,
  resolveClearingFee,
  shipmentByIdFilter,
  shipmentCanCancel,
  shipmentListSort,
  statusBadgeForStatus
} from '../utils/shipmentHelpers.js';
import { applyLiveItemCounts, getShipmentItems, offloadShipmentItems, syncShipmentItemCount } from '../utils/inventoryLocationHelpers.js';
import {
  applyLandedCostEstimates,
  buildLandedCostWorksheet,
  readLandedCostSheet,
  sheetPayloadFromWorksheet
} from '../utils/landedCostSheet.js';
import { invalidateFinanceSync } from '../services/financeSync.service.js';
import {
  eraseShipmentRecord,
  countShipmentStock,
  removeShipmentFinancials,
  reverseShipmentStock
} from '../utils/shipmentReversal.js';
import { repairCanonicalCategories } from '../utils/categoryRepair.js';
import {
  backfillShippingActivity,
  logShipmentStatusChange,
  logShippingActivity,
  queryShippingActivity,
  shipmentRoute,
  shippingActor
} from '../utils/shippingActivityLog.js';
import { normalizeCategory } from '../constants/categories.js';
import {
  getShipmentTracking,
  maybeRegisterTracking,
  refreshShipmentTracking
} from '../services/tracking/trackingService.js';
import { trackingConnection } from '../services/tracking/carrierFactory.js';
import { uploadDocumentBuffer, parseDataUrl, fetchRemoteFileBuffer, formatBytes } from '../services/cloudinaryUpload.service.js';
import { isCloudinaryConfigured } from '../config/cloudinary.js';
import {
  assertPickerShipment,
  hidesShipmentCosts,
  isPickerRole,
  isWarehouseManagerRole,
  isWarehouseSupervisorRole,
  pickerShipmentClause,
  presentShipmentRow,
  shipmentScopeWarehouses,
  stripPickerItem
} from '../utils/pickerShipmentScope.js';

async function resolveDocumentFileUrl(businessId, fileUrl, fileName) {
  if (!fileUrl || typeof fileUrl !== 'string') return { fileUrl: '', fileName, fileSize: undefined };
  if (fileUrl.startsWith('https://') || fileUrl.startsWith('http://')) {
    return { fileUrl, fileName, fileSize: undefined };
  }
  if (!fileUrl.startsWith('data:')) return { fileUrl, fileName, fileSize: undefined };

  const parsed = parseDataUrl(fileUrl);
  if (!parsed || parsed.kind !== 'buffer') {
    throw new ApiError(400, 'Invalid document file data');
  }

  if (!isCloudinaryConfigured()) {
    throw new ApiError(
      503,
      'Cloudinary is not configured. Set CLOUDINARY_* env vars so documents can be stored and downloaded.'
    );
  }

  const uploaded = await uploadDocumentBuffer(parsed.buf, {
    mime: parsed.mime,
    fileName: fileName || 'document',
    folder: `afritrade/${businessId}/documents`
  });
  if (!uploaded?.url || uploaded.url.startsWith('data:')) {
    throw new ApiError(502, 'Document upload to Cloudinary failed');
  }
  return {
    fileUrl: uploaded.url,
    fileName: uploaded.fileName || fileName || 'document',
    fileSize: uploaded.fileSize || (uploaded.bytes != null ? formatBytes(uploaded.bytes) : undefined)
  };
}

async function findShipment(businessId, id) {
  const doc = await Shipment.findOne(shipmentByIdFilter(businessId, id));
  if (!doc) throw new ApiError(404, 'Shipment not found');
  return doc;
}

function assertReadyToStart(doc) {
  const missing = [];
  if (!String(doc.origin || '').trim()) missing.push('origin city');
  if (!String(doc.dest || '').trim()) missing.push('destination city');
  const carrier = String(doc.carrier || '').trim();
  if (!carrier || carrier === 'TBD') missing.push('carrier');
  if (!String(doc.trackingNumber || doc.container || '').trim()) missing.push('container or tracking number');
  if (missing.length) {
    throw new ApiError(400, `Add ${missing.join(', ')} before starting this shipment`);
  }
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function sortedLabels(values) {
  return [...new Set(values.map((value) => String(value || '').trim()).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
}

export const listShipments = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = { business: req.businessId };
  const scope = { business: req.businessId };
  if (req.query.mode) {
    filter.mode = req.query.mode;
    scope.mode = req.query.mode;
  } else {
    filter.mode = { $ne: 'deleted' };
    scope.mode = { $ne: 'deleted' };
  }
  if (req.query.status) filter.status = req.query.status;
  if (req.query.carrier) filter.carrier = new RegExp(escapeRegExp(req.query.carrier), 'i');
  if (req.query.dest) filter.dest = String(req.query.dest);
  if (/^\d{4}$/.test(String(req.query.year || ''))) {
    filter.shipmentId = new RegExp(String(req.query.year));
  }
  Object.assign(filter, buildSearchFilter(req.query.search, ['shipmentId', 'trackingNumber', 'carrier', 'origin', 'dest', 'container']));
  const pickerScope = await shipmentScopeWarehouses(req);
  if (pickerScope && !pickerScope.length) {
    return res.json({
      ok: true,
      shipments: [],
      pagination: { page, limit, total: 0, pages: 1 },
      facets: { carriers: [], destinations: [] }
    });
  }
  if (pickerScope) {
    const clause = await pickerShipmentClause(req.businessId, pickerScope);
    if (clause) {
      filter.$and = [...(filter.$and || []), clause];
      scope.$and = [...(scope.$and || []), clause];
    }
  }

  const [docs, total, carriers, destinations] = await Promise.all([
    Shipment.find(filter).sort(shipmentListSort(req.query.sort)).skip(skip).limit(limit),
    Shipment.countDocuments(filter),
    Shipment.distinct('carrier', scope),
    Shipment.distinct('dest', scope)
  ]);

  await applyLiveItemCounts(req.businessId, docs);

  res.json({
    ok: true,
    shipments: docs.map((doc) => presentShipmentRow(req.businessRole, formatShipmentRow(doc))),
    pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 },
    facets: {
      carriers: sortedLabels(carriers),
      destinations: sortedLabels(destinations)
    }
  });
});

export const getShipment = asyncHandler(async (req, res) => {
  const doc = await findShipment(req.businessId, req.params.shipmentId);
  await assertPickerShipment(req, doc);
  await applyLiveItemCounts(req.businessId, [doc]);
  const row = formatShipmentRow(doc);
  res.json({ ok: true, data: presentShipmentRow(req.businessRole, row) });
});

export const listShipmentItems = asyncHandler(async (req, res) => {
  await repairCanonicalCategories(req.businessId);
  const doc = await findShipment(req.businessId, req.params.shipmentId);
  await assertPickerShipment(req, doc);
  const picker = isPickerRole(req.businessRole);
  const hideGoodsTotal = picker || isWarehouseSupervisorRole(req.businessRole);
  const picks = doc.tracking?.picks || {};
  let data = await getShipmentItems(req.businessId, doc);
  if (picker) data = data.map((row) => stripPickerItem(row, picks));

  // Full-shipment purchase cost (all lines), independent of table filters/pagination
  const goodsCostXaf = hideGoodsTotal
    ? 0
    : data.reduce(
    (sum, row) => sum + (Number(row.qty) || 0) * (Number(row.purchasePrice) || 0),
    0
  );

  const category = normalizeCategory(req.query.category);
  const search = String(req.query.search || '').trim().toLowerCase();
  if (category) data = data.filter((r) => normalizeCategory(r.category) === category);
  if (search) {
    data = data.filter(
      (r) =>
        String(r.name || '').toLowerCase().includes(search) ||
        String(r.sku || '').toLowerCase().includes(search)
    );
  }

  const wantsPage = req.query.page != null || req.query.limit != null || req.query.pageSize != null;
  if (!wantsPage) {
    return res.json({ ok: true, data, totals: { goodsCostXaf } });
  }

  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit || req.query.pageSize, 10) || 25));
  const total = data.length;
  const pages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, pages);
  const start = (safePage - 1) * limit;

  res.json({
    ok: true,
    data: data.slice(start, start + limit),
    pagination: {
      page: safePage,
      pageSize: limit,
      total,
      pages
    },
    totals: { goodsCostXaf }
  });
});

export const createShipment = asyncHandler(async (req, res) => {
  let shipmentId = await nextShipmentId(req.businessId, Shipment);
  const status = req.body.status || 'In Transit';
  const isDraft = status === 'Draft';
  const goodsUsd = Number(req.body.goodsCostUsd ?? req.body.goodsValue ?? 0);
  const freightUsd = Number(req.body.freightCostUsd ?? req.body.freight ?? 0);
  const landed = computeLandedCost({
    goods: goodsUsd,
    freight: freightUsd,
    insurancePct: Number(req.body.insurancePct) || 2,
    dutyPct: Number(req.body.dutyPct) || 18,
    vatPct: Number(req.body.vatPct) || 19.25,
    clearing: resolveClearingFee(goodsUsd, freightUsd, req.body.clearingCost)
  });

  const payload = {
    business: req.businessId,
    shipmentId,
    origin: req.body.origin,
    originFlag: req.body.originFlag || '🇨🇳',
    originCountry: req.body.originCountry || '',
    dest: req.body.dest,
    destFlag: req.body.destFlag || '🇨🇲',
    destCountry: req.body.destCountry || '',
    carrier: req.body.carrier || 'TBD',
    shippingMethod: req.body.shippingMethod || 'ocean',
    container: req.body.container || req.body.trackingNumber || '',
    trackingNumber: req.body.trackingNumber || req.body.container || '',
    eta: req.body.eta || '',
    items: 0,
    weight: req.body.weight || '',
    goodsCost: req.body.goodsCost != null ? Number(req.body.goodsCost) : Math.round(goodsUsd * 600),
    shippingCost: req.body.shippingCost != null ? Number(req.body.shippingCost) : Math.round(freightUsd * 600),
    dutiesCost: req.body.dutiesCost != null ? Number(req.body.dutiesCost) : Math.round(landed.dutyAmt * 600),
    landedCostUsd: Math.round(
      goodsUsd === 0 && freightUsd === 0 ? 0 : (req.body.landedCostUsd ?? landed.total)
    ),
    status,
    statusBadge: statusBadgeForStatus(status),
    mode: 'active',
    baleCount: Number(req.body.baleCount) || 0,
    individualCount: Number(req.body.individualCount) || 0,
    statusHistory: [{
      status,
      note: req.body.statusNote || (isDraft ? 'Saved as draft' : 'Created'),
      by: req.userDoc._id
    }],
    tracking: {
      autoTrack: !isDraft,
      provider: process.env.TRACKING_PROVIDER || 'mock',
      carrierCode: '',
      lastError: '',
      mockStage: 0,
      cancellationReason: ''
    }
  };

  const isDupKey = (err) => err?.code === 11000 || err?.errorResponse?.code === 11000;
  let doc;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    if (attempt > 0) {
      shipmentId = await nextShipmentId(req.businessId, Shipment);
      payload.shipmentId = shipmentId;
    }
    try {
      doc = await Shipment.create(payload);
      break;
    } catch (err) {
      if (!isDupKey(err)) throw err;
      if (attempt === 9) {
        throw new ApiError(409, 'Could not allocate a unique shipment ID. Please try again.');
      }
    }
  }

  doc.items = await syncShipmentItemCount(req.businessId, doc._id);
  await logShippingActivity({
    businessId: req.businessId,
    shipmentId: doc.shipmentId,
    action: 'created',
    desc: `Created shipment ${doc.shipmentId}${isDraft ? ' as Draft' : ''}`,
    details: doc.status || '',
    route: shipmentRoute(doc),
    status: doc.status,
    userName: shippingActor(req),
    occurredAt: doc.createdAt,
    eventKey: `created:${doc._id}`
  });
  invalidateFinanceSync(req.businessId);
  if (!isDraft) maybeRegisterTracking(req.businessId, doc);
  res.status(201).json({ ok: true, data: formatShipmentRow(doc) });
});

function shipmentEditDetails(before, doc) {
  const bits = [];
  const routeBefore = `${before.origin || ''} → ${before.dest || ''}`;
  const routeAfter = `${doc.origin || ''} → ${doc.dest || ''}`;
  if (routeBefore !== routeAfter) bits.push(`Route ${routeBefore} → ${routeAfter}`);
  if (String(before.carrier || '') !== String(doc.carrier || '')) {
    bits.push(`Carrier ${before.carrier || '—'} → ${doc.carrier || '—'}`);
  }
  const trackBefore = before.trackingNumber || before.container || '';
  const trackAfter = doc.trackingNumber || doc.container || '';
  if (String(trackBefore) !== String(trackAfter)) {
    bits.push(`Tracking ${trackBefore || '—'} → ${trackAfter || '—'}`);
  }
  if (String(before.eta || '') !== String(doc.eta || '')) {
    bits.push(`ETA ${before.eta || '—'} → ${doc.eta || '—'}`);
  }
  const locBefore = [before.currentCity, before.currentCountry].filter(Boolean).join(', ');
  const locAfter = [doc.currentCity, doc.currentCountry].filter(Boolean).join(', ');
  if (locBefore !== locAfter) bits.push(`Location ${locBefore || '—'} → ${locAfter || '—'}`);
  if (String(before.carrierNotes || '') !== String(doc.tracking?.carrierNotes || '')) {
    bits.push('Carrier notes updated');
  }
  return bits.join(' · ');
}

export const updateShipment = asyncHandler(async (req, res) => {
  const doc = await findShipment(req.businessId, req.params.shipmentId);
  const prevStatus = doc.status;
  const before = {
    origin: doc.origin,
    dest: doc.dest,
    carrier: doc.carrier,
    container: doc.container,
    trackingNumber: doc.trackingNumber,
    eta: doc.eta,
    currentCity: doc.currentCity,
    currentCountry: doc.currentCountry,
    carrierNotes: String(doc.tracking?.carrierNotes || '')
  };
  const canOperate = (PERMISSIONS.operateShipments || []).includes(req.businessRole)
    || (PERMISSIONS.manageShipments || []).includes(req.businessRole);
  const canEditCore = (PERMISSIONS.prepareShipments || []).includes(req.businessRole)
    || (PERMISSIONS.manageShipments || []).includes(req.businessRole);
  const canManageCosts = canEditCore;
  if (req.body.status && req.body.status !== prevStatus && !canOperate) {
    throw new ApiError(403, 'You cannot change shipment status');
  }
  if (canEditCore) {
    const fields = [
      'origin', 'originFlag', 'originCountry', 'dest', 'destFlag', 'destCountry',
      'carrier', 'shippingMethod', 'container', 'trackingNumber', 'eta', 'weight',
      'warehouseId', 'warehouseName', 'baleCount', 'individualCount'
    ];
    if (canManageCosts) {
      fields.push('goodsCost', 'shippingCost', 'dutiesCost', 'landedCostUsd', 'mode');
    }
    fields.forEach((f) => {
      if (req.body[f] != null) doc[f] = req.body[f];
    });

    if (req.body.originCountry) {
      doc.originCountry = req.body.originCountry;
      if (req.body.originFlag) doc.originFlag = req.body.originFlag;
    }
    if (req.body.destCountry) {
      doc.destCountry = req.body.destCountry;
      if (req.body.destFlag) doc.destFlag = req.body.destFlag;
    }
    if (req.body.container != null) {
      doc.container = req.body.container;
      doc.trackingNumber = req.body.trackingNumber ?? req.body.container;
    }
  } else if (req.body.eta != null) {
    doc.eta = req.body.eta;
  }

  if (req.body.currentCity != null) doc.currentCity = String(req.body.currentCity || '').trim();
  if (req.body.currentCountry != null) doc.currentCountry = String(req.body.currentCountry || '').trim();
  if (
    (req.body.currentCity != null || req.body.currentCountry != null)
    && (doc.currentCity !== before.currentCity || doc.currentCountry !== before.currentCountry)
  ) {
    doc.lastLocationUpdate = new Date();
  }
  if (req.body.carrierNotes != null) {
    const tracking = { ...(doc.tracking?.toObject?.() || doc.tracking || {}) };
    tracking.carrierNotes = String(req.body.carrierNotes || '').trim();
    doc.tracking = tracking;
  }

  const goodsUsd = canManageCosts ? (req.body.goodsCostUsd ?? req.body.goodsValue) : null;
  const freightUsd = canManageCosts ? (req.body.freightCostUsd ?? req.body.freight) : null;
  if (goodsUsd != null || freightUsd != null) {
    const goods = Number(goodsUsd ?? doc.goodsCost / 600 ?? 0);
    const freight = Number(freightUsd ?? doc.shippingCost / 600 ?? 0);
    const calc = computeLandedCost({
      goods,
      freight,
      insurancePct: Number(req.body.insurancePct) || doc.insurancePct || 2,
      dutyPct: Number(req.body.dutyPct) || doc.dutyPct || 18,
      vatPct: Number(req.body.vatPct) || doc.vatPct || 19.25,
      clearing: resolveClearingFee(
        goods,
        freight,
        req.body.clearingCost ?? doc.clearingCost
      ),
      items: Number(doc.items) || 1
    });
    doc.landedCostUsd = Math.round(
      goods === 0 && freight === 0 ? 0 : (req.body.landedCostUsd ?? calc.total)
    );
    doc.goodsCost = Math.round(calc.breakdown[0].value * 600);
    doc.shippingCost = Math.round(calc.breakdown[1].value * 600);
    doc.dutiesCost = Math.round(calc.dutyAmt * 600);
  }

  if (req.body.status && canOperate) {
    const prevStatus = doc.status;
    if (req.body.status === 'Cancelled' && prevStatus !== 'Cancelled') {
      throw new ApiError(400, 'Cancel the shipment from the list so a reason is saved.');
    }
    if (req.body.status === 'Draft' && prevStatus !== 'Draft') {
      throw new ApiError(400, 'A started shipment cannot be moved back to Draft.');
    }
    doc.status = req.body.status;
    doc.statusBadge = statusBadgeForStatus(req.body.status);
    const completedStatuses = ['Delivered', 'Closed', 'Offloaded'];
    if (completedStatuses.includes(req.body.status)) {
      doc.mode = 'completed';
    } else if (req.body.mode === 'active' || !completedStatuses.includes(req.body.status)) {
      doc.mode = req.body.mode || 'active';
    }
    if (prevStatus === 'Draft' && (req.body.status === 'In Transit' || req.body.status === 'Active')) {
      assertReadyToStart(doc);
      doc.status = 'In Transit';
      doc.statusBadge = statusBadgeForStatus('In Transit');
      doc.tracking = {
        ...(doc.tracking?.toObject?.() || doc.tracking || {}),
        autoTrack: true
      };
    }
    if (prevStatus !== doc.status) {
      doc.statusHistory.push({
        status: doc.status,
        note: req.body.statusNote || (prevStatus === 'Draft' ? 'Shipment started' : 'Updated'),
        by: req.userDoc._id
      });
    }
  } else if (req.body.mode && canManageCosts) {
    doc.mode = req.body.mode;
  }

  await doc.save();
  doc.items = await syncShipmentItemCount(req.businessId, doc._id);
  await logShipmentStatusChange({
    businessId: req.businessId,
    shipment: doc,
    prevStatus,
    userName: shippingActor(req)
  });
  const editDetails = shipmentEditDetails(before, doc);
  if (editDetails) {
    await logShippingActivity({
      businessId: req.businessId,
      shipmentId: doc.shipmentId,
      action: 'updated',
      desc: `Updated shipment ${doc.shipmentId}`,
      details: editDetails,
      route: shipmentRoute(doc),
      status: doc.status,
      userName: shippingActor(req),
      eventKey: `updated:${doc._id}:${Date.now()}`
    });
  }
  invalidateFinanceSync(req.businessId);
  if (doc.status !== 'Draft' && doc.status !== 'Cancelled') maybeRegisterTracking(req.businessId, doc);
  res.json({ ok: true, data: formatShipmentRow(doc) });
});

export const deleteShipment = asyncHandler(async (req, res) => {
  const doc = await findShipment(req.businessId, req.params.shipmentId);
  const userName = req.userDoc?.name || req.userDoc?.email || 'System';
  const stillOnShipment = await countShipmentStock(req.businessId, doc);
  await logShippingActivity({
    businessId: req.businessId,
    shipmentId: doc.shipmentId,
    action: 'deleted',
    desc: stillOnShipment
      ? `Deleted shipment ${doc.shipmentId}. Goods still on the shipment were returned to their origin.`
      : `Deleted shipment ${doc.shipmentId}. Goods already transferred were left in place.`,
    details: 'Shipment expenses were removed.',
    route: shipmentRoute(doc),
    status: doc.status,
    userName,
    eventKey: `deleted:${doc._id}`
  });
  await reverseShipmentStock(req.businessId, doc, { userName });
  await removeShipmentFinancials(req.businessId, doc);
  await eraseShipmentRecord(req.businessId, doc);
  invalidateFinanceSync(req.businessId);
  res.json({
    ok: true,
    message: stillOnShipment
      ? 'Shipment deleted. Goods still on the shipment were returned, and shipment expenses were removed.'
      : 'Shipment deleted. Goods already transferred were left in place, and shipment expenses were removed.'
  });
});

export const updateStatus = asyncHandler(async (req, res) => {
  const doc = await findShipment(req.businessId, req.params.shipmentId);
  const prevStatus = doc.status;
  const { status, note } = req.body;
  if (status) {
    const prevStatus = doc.status;
    if (status === 'Cancelled') {
      const reason = String(note || '').trim();
      if (!reason) throw new ApiError(400, 'Enter a reason for cancellation');
      if (!shipmentCanCancel(prevStatus)) {
        throw new ApiError(
          400,
          prevStatus === 'Arrived'
            ? 'Arrived shipments cannot be cancelled.'
            : 'This shipment cannot be cancelled.'
        );
      }
      doc.status = 'Cancelled';
      doc.statusBadge = statusBadgeForStatus('Cancelled');
      doc.mode = 'active';
      doc.tracking = {
        ...(doc.tracking?.toObject?.() || doc.tracking || {}),
        autoTrack: false,
        cancellationReason: reason,
        cancelledAt: new Date().toISOString()
      };
      doc.statusHistory.push({ status: 'Cancelled', note: reason, by: req.userDoc._id });
    } else if (status === 'Draft' && prevStatus !== 'Draft') {
      throw new ApiError(400, 'A started shipment cannot be moved back to Draft.');
    } else {
      const starting = prevStatus === 'Draft' && (status === 'In Transit' || status === 'Active');
      if (starting) assertReadyToStart(doc);
      const nextStatus = starting ? 'In Transit' : status;
      doc.status = nextStatus;
      doc.statusBadge = statusBadgeForStatus(nextStatus);
      doc.statusHistory.push({
        status: nextStatus,
        note: note || (prevStatus === 'Draft' ? 'Shipment started' : ''),
        by: req.userDoc._id
      });
      if (['Delivered', 'Closed', 'Offloaded'].includes(nextStatus)) doc.mode = 'completed';
      if (prevStatus === 'Draft' && nextStatus === 'In Transit') {
        doc.tracking = {
          ...(doc.tracking?.toObject?.() || doc.tracking || {}),
          autoTrack: true
        };
      }
    }
  }
  await doc.save();
  doc.items = await syncShipmentItemCount(req.businessId, doc._id);
  await logShipmentStatusChange({
    businessId: req.businessId,
    shipment: doc,
    prevStatus,
    userName: shippingActor(req)
  });
  invalidateFinanceSync(req.businessId);
  if (doc.status === 'In Transit') maybeRegisterTracking(req.businessId, doc);
  res.json({ ok: true, data: formatShipmentRow(doc) });
});

export const completeShipment = asyncHandler(async (req, res) => {
  const doc = await findShipment(req.businessId, req.params.shipmentId);
  const prevStatus = doc.status;
  doc.mode = 'completed';
  doc.status = req.body.status || 'Delivered';
  doc.statusBadge = statusBadgeForStatus(doc.status);
  if (req.body.warehouseId) doc.warehouseId = req.body.warehouseId;
  if (req.body.warehouseName) doc.warehouseName = req.body.warehouseName;
  doc.statusHistory.push({ status: doc.status, note: 'Completed / offloaded', by: req.userDoc._id });
  await doc.save();
  const removed = await offloadShipmentItems(req.businessId, doc);
  doc.items = await syncShipmentItemCount(req.businessId, doc._id);
  await logShipmentStatusChange({
    businessId: req.businessId,
    shipment: doc,
    prevStatus,
    userName: shippingActor(req)
  });
  if (removed) {
    await logShippingActivity({
      businessId: req.businessId,
      shipmentId: doc.shipmentId,
      action: 'items',
      desc: `Removed ${removed} product${removed === 1 ? '' : 's'} from ${doc.shipmentId}`,
      details: doc.warehouseName ? `Sent to ${doc.warehouseName}` : 'Sent to the offload warehouse',
      route: shipmentRoute(doc),
      status: doc.status,
      userName: shippingActor(req),
      eventKey: `offload:${doc._id}:${Date.now()}`
    });
  }
  invalidateFinanceSync(req.businessId);
  res.json({ ok: true, data: formatShipmentRow(doc) });
});

export const patchCosts = asyncHandler(async (req, res) => {
  if (isWarehouseManagerRole(req.businessRole)) {
    throw new ApiError(403, 'Landed cost is read-only for this role');
  }
  const doc = await findShipment(req.businessId, req.params.shipmentId);
  const calc = computeLandedCost({
    goods: Number(req.body.goodsValue ?? req.body.goods ?? 0),
    freight: Number(req.body.freight ?? 0),
    insurancePct: Number(req.body.insurancePct) || 2,
    dutyPct: Number(req.body.dutyPct) || 18,
    vatPct: Number(req.body.vatPct) || 19.25,
    clearing: Number(req.body.clearing) || 0,
    items: Number(doc.items) || 1
  });
  doc.landedCostUsd = Math.round(calc.total);
  doc.goodsCost = Math.round(calc.breakdown[0].value * 600);
  doc.shippingCost = Math.round(calc.breakdown[1].value * 600);
  doc.dutiesCost = Math.round(calc.dutyAmt * 600);
  await doc.save();
  doc.items = await syncShipmentItemCount(req.businessId, doc._id);
  invalidateFinanceSync(req.businessId);
  res.json({ ok: true, data: formatShipmentRow(doc), calc });
});

/** Landed cost worksheet: per-item editable costs + extra fees (XAF). */
export const getLandedCostSheet = asyncHandler(async (req, res) => {
  if (hidesShipmentCosts(req.businessRole)) {
    throw new ApiError(403, 'Landed cost is not available for this role');
  }
  const doc = await findShipment(req.businessId, req.params.shipmentId);
  await assertPickerShipment(req, doc);
  await applyLiveItemCounts(req.businessId, [doc]);
  const items = await getShipmentItems(req.businessId, doc);
  const saved = readLandedCostSheet(doc);
  const worksheet = buildLandedCostWorksheet(items, saved);
  res.json({
    ok: true,
    data: worksheet,
    shipment: formatShipmentRow(doc)
  });
});

export const saveLandedCostSheet = asyncHandler(async (req, res) => {
  if (isWarehouseManagerRole(req.businessRole)) {
    throw new ApiError(403, 'Landed cost is read-only for this role');
  }
  const doc = await findShipment(req.businessId, req.params.shipmentId);
  await assertPickerShipment(req, doc);
  const items = await getShipmentItems(req.businessId, doc);
  const body = req.body || {};

  let rows = Array.isArray(body.rows) ? body.rows : [];
  let rates = body.rates || {};
  const extraFees = body.extraFees || [];

  if (body.applyEstimates) {
    const base = buildLandedCostWorksheet(items, {
      rates,
      lines: Object.fromEntries(
        rows.map((r) => [
          String(r.itemKey || r._id),
          {
            purchaseCostXaf: r.purchaseCostXaf,
            freightXaf: r.freightXaf,
            insuranceXaf: r.insuranceXaf,
            dutyXaf: r.dutyXaf,
            vatXaf: r.vatXaf,
            otherXaf: r.otherXaf
          }
        ])
      ),
      extraFees
    });
    const estimated = applyLandedCostEstimates(base.rows, { ...base.rates, ...rates });
    rows = estimated.rows;
    rates = estimated.rates;
  }

  const worksheet = buildLandedCostWorksheet(items, {
    rates,
    lines: Object.fromEntries(
      rows.map((r) => [
        String(r.itemKey || r._id),
        {
          purchaseCostXaf: r.purchaseCostXaf,
          freightXaf: r.freightXaf,
          insuranceXaf: r.insuranceXaf,
          dutyXaf: r.dutyXaf,
          vatXaf: r.vatXaf,
          otherXaf: r.otherXaf
        }
      ])
    ),
    extraFees
  });

  const sheet = sheetPayloadFromWorksheet(worksheet);
  const tracking = { ...(doc.tracking || {}), landedCostSheet: sheet };
  doc.tracking = tracking;
  if (typeof doc.markModified === 'function') doc.markModified('tracking');

  const t = worksheet.totals;
  doc.goodsCost = t.goodsCostXaf;
  // Always book the freight total entered in the calculator (not rounded line sum).
  doc.shippingCost = Math.max(
    0,
    Math.round(Number(worksheet.rates?.freightTotalXaf ?? t.freightCostXaf) || 0)
  );
  doc.dutiesCost = t.taxCostXaf;
  doc.clearingCost = t.clearingXaf + t.extraFeesXaf;
  // Keep USD field for legacy stats, but list/UI prefer exact XAF (grandTotalXaf on sheet).
  doc.landedCostUsd = Math.round((t.grandTotalXaf || 0) / 600);
  doc.insurancePct = Number(worksheet.rates.insurancePct) || doc.insurancePct;
  doc.dutyPct = Number(worksheet.rates.dutyPct) || doc.dutyPct;
  doc.vatPct = Number(worksheet.rates.vatPct) || doc.vatPct;

  await doc.save();
  doc.items = await syncShipmentItemCount(req.businessId, doc._id);
  const freight = Math.round(Number(worksheet.rates?.freightTotalXaf ?? t.freightCostXaf) || 0);
  const grand = Math.round(Number(t.grandTotalXaf) || 0);
  await logShippingActivity({
    businessId: req.businessId,
    shipmentId: doc.shipmentId,
    action: 'landed_cost',
    desc: `Updated landed cost for ${doc.shipmentId}`,
    details: 'Freight and landed cost saved',
    route: shipmentRoute(doc),
    status: doc.status,
    userName: shippingActor(req),
    eventKey: `landed:${doc._id}:${grand}:${freight}`
  });
  invalidateFinanceSync(req.businessId);

  res.json({
    ok: true,
    data: worksheet,
    shipment: formatShipmentRow(doc),
    message: 'Landed cost worksheet saved'
  });
});

export const confirmShipmentPick = asyncHandler(async (req, res) => {
  const doc = await findShipment(req.businessId, req.params.shipmentId);
  await assertPickerShipment(req, doc);
  const itemKey = String(req.body.itemId || '').trim();
  const qty = Math.max(0, Number(req.body.qty) || 0);
  if (!itemKey) throw new ApiError(400, 'Item is required');
  const itemFilter = { business: req.businessId, shipment: doc._id };
  let item = await Item.findOne({ ...itemFilter, itemId: itemKey });
  if (!item) item = await Item.findOne({ ...itemFilter, sku: itemKey });
  if (!item) item = await Item.findOne({ ...itemFilter, _id: itemKey });
  if (!item) throw new ApiError(404, 'Item is not on this shipment');
  const available = Math.max(0, Number(item.qty) || 0);
  if (!qty || qty > available) {
    throw new ApiError(400, `Enter a picked quantity from 1 to ${available}`);
  }
  const tracking = { ...(doc.tracking || {}) };
  const picks = { ...(tracking.picks || {}) };
  picks[String(item._id)] = {
    qty,
    by: shippingActor(req),
    at: new Date().toISOString()
  };
  tracking.picks = picks;
  doc.tracking = tracking;
  if (typeof doc.markModified === 'function') doc.markModified('tracking');
  await doc.save();
  await logShippingActivity({
    businessId: req.businessId,
    shipmentId: doc.shipmentId,
    action: 'picked',
    desc: `Picked ${qty}× ${item.name || item.sku || 'item'} on ${doc.shipmentId}`,
    details: item.sku || '',
    route: shipmentRoute(doc),
    status: doc.status,
    userName: shippingActor(req),
    eventKey: `picked:${doc._id}:${item._id}:${qty}:${Date.now()}`
  });
  res.json({
    ok: true,
    data: stripPickerItem(
      { _id: String(item._id), id: item.itemId, qty: available, name: item.name, sku: item.sku },
      picks
    )
  });
});

export const getStats = asyncHandler(async (req, res) => {
  const businessId = req.businessId;
  const pickerScope = await shipmentScopeWarehouses(req);
  const scope = pickerScope ? await pickerShipmentClause(req.businessId, pickerScope) : null;
  if (pickerScope && !scope) {
    return res.json({
      ok: true,
      activeCount: 0,
      completedCount: 0,
      routeCount: 0,
      inTransit: 0,
      atCustoms: 0,
      arrived: 0,
      delayed: 0,
      inTransitValueUsd: 0,
      avgLandedCostUsd: 0,
      onTimePct: 0,
      completedValueUsd: 0,
      avgDeliveryDays: 0,
      itemsOffloaded: 0,
      statusSummary: '0 in transit, 0 customs, 0 arrived, 0 delayed'
    });
  }
  const warehouseScope = scope || {};
  const [activeRows, completedRows] = await Promise.all([
    Shipment.find({ business: businessId, mode: 'active', ...warehouseScope }).lean(),
    Shipment.find({ business: businessId, mode: 'completed', ...warehouseScope }).lean()
  ]);

  const activeAgg = [
    {
      count: activeRows.length,
      inTransit: activeRows.filter((s) => s.status === 'In Transit').length,
      atCustoms: activeRows.filter((s) => s.status === 'At Customs').length,
      arrived: activeRows.filter((s) => s.status === 'Arrived').length,
      delayed: activeRows.filter((s) => s.status === 'Delayed').length,
      valueUsd: hidesShipmentCosts(req.businessRole)
        ? 0
        : activeRows.reduce((s, r) => s + (r.landedCostUsd || 0), 0)
    }
  ];
  const completedAgg = [
    {
      count: completedRows.length,
      valueUsd: hidesShipmentCosts(req.businessRole)
        ? 0
        : completedRows.reduce((s, r) => s + (r.landedCostUsd || 0), 0),
      itemsOffloaded: completedRows.reduce((s, r) => s + (r.items || 0), 0)
    }
  ];
  const routeKeys = new Set(activeRows.map((s) => `${s.origin}→${s.dest}`));
  const routeAgg = [{ routeCount: routeKeys.size }];

  const active = activeAgg[0] || {};
  const completed = completedAgg[0] || {};
  active.routeCount = routeAgg[0]?.routeCount || 0;

  res.json({ ok: true, ...buildStatsFromCounts(active, completed) });
});

async function allowedShipmentIds(req) {
  const warehouses = await shipmentScopeWarehouses(req);
  if (warehouses === null) return null;
  if (!warehouses.length) return [];
  const clause = await pickerShipmentClause(req.businessId, warehouses);
  if (!clause) return [];
  const docs = await Shipment.find({ business: req.businessId, ...clause }).select('shipmentId').lean();
  return [...new Set(docs.map((doc) => String(doc.shipmentId || '')).filter(Boolean))];
}

async function assertDocumentInScope(req, doc) {
  const ids = await allowedShipmentIds(req);
  if (ids === null) return;
  if (!ids.includes(String(doc?.shipmentId || ''))) {
    throw new ApiError(403, 'This document is outside your assigned warehouses');
  }
}

export const listDocuments = asyncHandler(async (req, res) => {
  const filter = { business: req.businessId };
  const allowedIds = await allowedShipmentIds(req);
  if (allowedIds && !allowedIds.length) {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit || req.query.pageSize, 10) || 25));
    return res.json({
      ok: true,
      documents: [],
      total: 0,
      pagination: { page, pageSize: limit, total: 0, pages: 1 }
    });
  }
  if (allowedIds) {
    const requested = String(req.query.shipmentId || '').trim();
    if (requested && !allowedIds.includes(requested)) {
      filter.shipmentId = { $in: [] };
    } else if (requested) {
      filter.shipmentId = requested;
    } else {
      filter.shipmentId = { $in: allowedIds };
    }
  } else if (req.query.shipmentId) {
    filter.shipmentId = req.query.shipmentId;
  }
  if (req.query.type && req.query.type !== 'all') filter.type = req.query.type;
  if (req.query.status && req.query.status !== 'all' && req.query.status !== 'All') {
    filter.status = req.query.status;
  }
  if (req.query.search) {
    const q = req.query.search.trim();
    filter.$or = [
      { name: new RegExp(q, 'i') },
      { fileName: new RegExp(q, 'i') },
      { shipmentId: new RegExp(q, 'i') },
      { route: new RegExp(q, 'i') }
    ];
  }

  const wantsPage = req.query.page != null || req.query.limit != null || req.query.pageSize != null;
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit || req.query.pageSize, 10) || 25));
  const skip = (page - 1) * limit;
  const sort = documentListSort(req.query.sort);
  const typeSort = String(req.query.sort || '');
  if (typeSort === 'type-asc' || typeSort === 'type-desc') {
    const all = await ShipmentDocument.find(filter);
    const dir = typeSort === 'type-desc' ? -1 : 1;
    all.sort((a, b) => {
      const labelA = DOC_TYPES[a.type]?.label || a.type || '';
      const labelB = DOC_TYPES[b.type]?.label || b.type || '';
      const byType = String(labelA).localeCompare(String(labelB), undefined, { sensitivity: 'base' });
      if (byType) return byType * dir;
      return new Date(b.createdAt) - new Date(a.createdAt);
    });
    const rows = wantsPage ? all.slice(skip, skip + limit) : all;
    return res.json({
      ok: true,
      documents: rows.map(formatDocumentRow),
      total: all.length,
      ...(wantsPage
        ? {
            pagination: {
              page,
              pageSize: limit,
              total: all.length,
              pages: Math.max(1, Math.ceil(all.length / limit))
            }
          }
        : {})
    });
  }

  if (!wantsPage) {
    const docs = await ShipmentDocument.find(filter).sort(sort);
    return res.json({ ok: true, documents: docs.map(formatDocumentRow), total: docs.length });
  }

  const [total, docs] = await Promise.all([
    ShipmentDocument.countDocuments(filter),
    ShipmentDocument.find(filter).sort(sort).skip(skip).limit(limit)
  ]);

  res.json({
    ok: true,
    documents: docs.map(formatDocumentRow),
    total,
    pagination: {
      page,
      pageSize: limit,
      total,
      pages: Math.max(1, Math.ceil(total / limit))
    }
  });
});

export const createDocument = asyncHandler(async (req, res) => {
  const shipmentId = String(req.body.shipmentId || '').trim();
  if (!shipmentId) throw new ApiError(400, 'Select a shipment');

  const shipment = await Shipment.findOne(shipmentByIdFilter(req.businessId, shipmentId));
  if (!shipment) throw new ApiError(404, 'Shipment not found');
  await assertPickerShipment(req, shipment);

  const incomingUrl = req.body.fileUrl || '';
  if (!incomingUrl) {
    throw new ApiError(400, 'Choose a file to upload (PDF, image, or office document)');
  }

  const docId = `doc-${Date.now()}`;
  let resolved;
  try {
    resolved = await resolveDocumentFileUrl(
      req.businessId,
      incomingUrl,
      req.body.fileName || `${docId}.pdf`
    );
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(502, err.message || 'Document file upload failed');
  }
  if (!resolved.fileUrl) {
    throw new ApiError(400, 'Document file upload failed — no file URL returned');
  }

  const route =
    req.body.route ||
    `${shipment.originFlag || ''} ${shipment.origin || ''} → ${shipment.destFlag || ''} ${shipment.dest || ''}`.trim();

  const doc = await ShipmentDocument.create({
    business: req.businessId,
    docId,
    shipmentId: shipment.shipmentId,
    name: (req.body.name || '').trim() || req.body.fileName || docId,
    type: req.body.type || 'invoice',
    fileName: resolved.fileName || req.body.fileName || `${docId}.pdf`,
    fileSize: resolved.fileSize || req.body.fileSize || '—',
    fileUrl: resolved.fileUrl,
    route,
    status: req.body.status || 'pending',
    notes: req.body.notes || ''
  });
  await logShippingActivity({
    businessId: req.businessId,
    shipmentId: shipment.shipmentId,
    action: 'documents',
    desc: `Uploaded ${doc.name} on ${shipment.shipmentId}`,
    details: doc.type ? `Type ${doc.type}` : '',
    route: doc.route || shipmentRoute(shipment),
    status: shipment.status,
    userName: shippingActor(req),
    occurredAt: doc.createdAt,
    eventKey: `doc-add:${doc.docId || doc._id}`
  });
  res.status(201).json({ ok: true, data: formatDocumentRow(doc) });
});

function contentDisposition(fileName, inline = false) {
  const safe = String(fileName || 'document').replace(/"/g, '');
  const type = inline ? 'inline' : 'attachment';
  return `${type}; filename="${safe}"`;
}

export const downloadDocument = asyncHandler(async (req, res) => {
  const doc = await ShipmentDocument.findOne({
    business: req.businessId,
    $or: [{ docId: req.params.docId }, { _id: req.params.docId }]
  });
  if (!doc) throw new ApiError(404, 'Document not found');
  await assertDocumentInScope(req, doc);
  if (!doc.fileUrl) throw new ApiError(404, 'This document has no file attached');

  const inline = String(req.query.inline || '') === '1';
  const fileName = doc.fileName || `${doc.docId || 'document'}.bin`;

  if (doc.fileUrl.startsWith('data:')) {
    const parsed = parseDataUrl(doc.fileUrl);
    if (!parsed || parsed.kind !== 'buffer') throw new ApiError(400, 'Corrupt stored file data');
    res.setHeader('Content-Type', parsed.mime || 'application/octet-stream');
    res.setHeader('Content-Disposition', contentDisposition(fileName, inline));
    res.setHeader('Cache-Control', 'private, max-age=60');
    return res.send(parsed.buf);
  }

  if (!doc.fileUrl.startsWith('http://') && !doc.fileUrl.startsWith('https://')) {
    throw new ApiError(400, 'Unsupported file URL');
  }

  try {
    const remote = await fetchRemoteFileBuffer(doc.fileUrl);
    res.setHeader('Content-Type', remote.contentType || 'application/octet-stream');
    res.setHeader('Content-Disposition', contentDisposition(fileName, inline));
    res.setHeader('Cache-Control', 'private, max-age=60');
    return res.send(remote.buf);
  } catch (err) {
    console.error('[shipping/document/download]', err.message);
    throw new ApiError(502, err.message || 'Could not download document file');
  }
});

export const getDocument = asyncHandler(async (req, res) => {
  const doc = await ShipmentDocument.findOne({
    business: req.businessId,
    $or: [{ docId: req.params.docId }, { _id: req.params.docId }]
  });
  if (!doc) throw new ApiError(404, 'Document not found');
  await assertDocumentInScope(req, doc);
  res.json({ ok: true, data: formatDocumentRow(doc) });
});

export const updateDocument = asyncHandler(async (req, res) => {
  const doc = await ShipmentDocument.findOne({
    business: req.businessId,
    $or: [{ docId: req.params.docId }, { _id: req.params.docId }]
  });
  if (!doc) throw new ApiError(404, 'Document not found');
  await assertDocumentInScope(req, doc);
  const nextShipmentId = String(req.body.shipmentId || '').trim();
  if (nextShipmentId && nextShipmentId !== String(doc.shipmentId || '')) {
    const nextShipment = await Shipment.findOne(shipmentByIdFilter(req.businessId, nextShipmentId));
    if (!nextShipment) throw new ApiError(404, 'Shipment not found');
    await assertPickerShipment(req, nextShipment);
  }
  const before = { name: doc.name, type: doc.type, status: doc.status, shipmentId: doc.shipmentId };

  const fields = ['shipmentId', 'name', 'type', 'fileName', 'fileSize', 'fileUrl', 'route', 'status', 'notes'];
  fields.forEach((f) => {
    if (req.body[f] != null) doc[f] = req.body[f];
  });
  if (req.body.fileUrl != null) {
    const resolved = await resolveDocumentFileUrl(req.businessId, doc.fileUrl, doc.fileName);
    doc.fileUrl = resolved.fileUrl;
    if (resolved.fileName) doc.fileName = resolved.fileName;
    if (resolved.fileSize) doc.fileSize = resolved.fileSize;
  }
  await doc.save();
  const changes = [];
  if (before.name !== doc.name) changes.push(`Name ${before.name || '—'} → ${doc.name || '—'}`);
  if (before.type !== doc.type) changes.push(`Type ${before.type || '—'} → ${doc.type || '—'}`);
  if (before.status !== doc.status) changes.push(`Status ${before.status || '—'} → ${doc.status || '—'}`);
  if (before.shipmentId !== doc.shipmentId) changes.push(`Shipment ${before.shipmentId || '—'} → ${doc.shipmentId || '—'}`);
  if (changes.length) {
    await logShippingActivity({
      businessId: req.businessId,
      shipmentId: doc.shipmentId,
      action: 'documents',
      desc: `Updated document ${doc.name || doc.docId} on ${doc.shipmentId || 'a shipment'}`,
      details: changes.join('; '),
      route: doc.route || '',
      status: '',
      userName: shippingActor(req),
      eventKey: `doc-upd:${doc.docId || doc._id}:${doc.updatedAt ? new Date(doc.updatedAt).toISOString() : Date.now()}`
    });
  }
  res.json({ ok: true, data: formatDocumentRow(doc) });
});

export const deleteDocument = asyncHandler(async (req, res) => {
  const doc = await ShipmentDocument.findOne({
    business: req.businessId,
    $or: [{ docId: req.params.docId }, { _id: req.params.docId }]
  });
  if (!doc) throw new ApiError(404, 'Document not found');
  await assertDocumentInScope(req, doc);
  await doc.deleteOne();
  await logShippingActivity({
    businessId: req.businessId,
    shipmentId: doc.shipmentId,
    action: 'documents',
    desc: `Deleted document ${doc.name || doc.docId} from ${doc.shipmentId || 'a shipment'}`,
    details: doc.type ? `Type ${doc.type}` : '',
    route: doc.route || '',
    status: '',
    userName: shippingActor(req),
    eventKey: `doc-del:${doc.docId || doc._id}`
  });
  res.json({ ok: true, message: 'Deleted' });
});

export const listShippingActivity = asyncHandler(async (req, res) => {
  await backfillShippingActivity(req.businessId);
  const shipmentIds = await allowedShipmentIds(req);
  const result = await queryShippingActivity(req.businessId, req.query, { shipmentIds });
  res.json({ ok: true, ...result });
});

export const nextId = asyncHandler(async (req, res) => {
  const id = await nextShipmentId(req.businessId, Shipment);
  res.set({
    'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
    Pragma: 'no-cache',
    Expires: '0'
  });
  res.status(200).json({ ok: true, shipmentId: id });
});

/** Demo vs live carrier connection. No secrets are returned. */
export const trackingStatus = asyncHandler(async (req, res) => {
  const connection = trackingConnection();
  res.json({ ok: true, ...connection });
});

/** Live carrier tracking timeline + history. */
export const getTracking = asyncHandler(async (req, res) => {
  const doc = await findShipment(req.businessId, req.params.shipmentId);
  await assertPickerShipment(req, doc);
  const data = await getShipmentTracking(req.businessId, doc.shipmentId);
  await applyLiveItemCounts(req.businessId, [doc]);
  res.json({ ok: true, ...data, shipment: presentShipmentRow(req.businessRole, formatShipmentRow(doc)) });
});

/** Force a carrier poll (mock advances one stage for MVP demos). */
export const refreshTracking = asyncHandler(async (req, res) => {
  const doc = await findShipment(req.businessId, req.params.shipmentId);
  const tn = String(doc.trackingNumber || doc.container || '').trim();
  if (!tn) throw new ApiError(400, 'Add a tracking number before refreshing carrier status');
  const data = await refreshShipmentTracking(req.businessId, doc.shipmentId, {
    advanceMock: req.body?.advanceMock !== false,
    userName: shippingActor(req)
  });
  const fresh = await findShipment(req.businessId, doc.shipmentId);
  await applyLiveItemCounts(req.businessId, [fresh]);
  res.json({ ok: true, ...data, shipment: formatShipmentRow(fresh) });
});
