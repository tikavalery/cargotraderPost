import ShippingActivity from '../models/ShippingActivity.js';
import { calendarDay, currentTimeZone, zonedDayBoundary } from './calendarDay.js';
import Shipment from '../models/Shipment.js';
import ShipmentDocument from '../models/ShipmentDocument.js';

export const SHIPPING_ACTIVITY_ACTIONS = [
  { id: 'created', label: 'Created' },
  { id: 'updated', label: 'Updated' },
  { id: 'started', label: 'Started' },
  { id: 'status_changed', label: 'Status Changed' },
  { id: 'cancelled', label: 'Cancelled' },
  { id: 'deleted', label: 'Deleted' },
  { id: 'items', label: 'Items Updated' },
  { id: 'documents', label: 'Documents' },
  { id: 'tracking', label: 'Tracking Update' },
  { id: 'landed_cost', label: 'Landed Cost' }
];

const ACTION_IDS = new Set(SHIPPING_ACTIVITY_ACTIONS.map((a) => a.id));

export function shippingActor(req) {
  return req?.userDoc?.name || req?.userDoc?.email || 'System';
}

export function shipmentRoute(shipment) {
  const origin = String(shipment?.origin || '').trim();
  const dest = String(shipment?.dest || shipment?.destination || '').trim();
  if (origin && dest) return `${origin} → ${dest}`;
  return origin || dest || '';
}

function asDate(value, fallback = new Date()) {
  const date = value ? new Date(value) : fallback;
  return Number.isNaN(date.getTime()) ? fallback : date;
}

export async function logShippingActivity(entry = {}) {
  const businessId = entry.businessId;
  const eventKey = String(entry.eventKey || '').trim();
  const desc = String(entry.desc || '').trim();
  if (!businessId || !eventKey || !desc) return null;
  try {
    const existing = await ShippingActivity.findOne({ business: businessId, eventKey }).lean();
    if (existing) return existing;
    return await ShippingActivity.create({
      business: businessId,
      shipmentId: String(entry.shipmentId || ''),
      action: ACTION_IDS.has(entry.action) ? entry.action : 'status_changed',
      desc,
      details: String(entry.details || ''),
      route: String(entry.route || ''),
      status: String(entry.status || ''),
      userName: String(entry.userName || 'System'),
      eventKey,
      occurredAt: asDate(entry.occurredAt)
    });
  } catch (err) {
    if (err?.code === 'P2002' || err?.code === 11000 || /Unique constraint/i.test(err?.message || '')) {
      return null;
    }
    console.warn('[shipping-activity] log failed:', err.message);
    return null;
  }
}

export async function logShipmentStatusChange({ businessId, shipment, prevStatus, userName }) {
  if (!shipment || !prevStatus || prevStatus === shipment.status) return null;
  const history = Array.isArray(shipment.statusHistory) ? shipment.statusHistory : [];
  const index = Math.max(0, history.length - 1);
  const entry = history[index] || {};
  const next = String(shipment.status || '');
  let action = 'status_changed';
  let desc = `Status changed on ${shipment.shipmentId}`;
  if (next === 'Cancelled') {
    action = 'cancelled';
    desc = `Cancelled shipment ${shipment.shipmentId}`;
  } else if (prevStatus === 'Draft' && (next === 'In Transit' || next === 'Active')) {
    action = 'started';
    desc = `Started shipment ${shipment.shipmentId}`;
  }
  const reason = next === 'Cancelled'
    ? String(shipment.tracking?.cancellationReason || entry.note || '').trim()
    : '';
  return logShippingActivity({
    businessId,
    shipmentId: shipment.shipmentId,
    action,
    desc,
    details: reason || `${prevStatus} → ${next}`,
    route: shipmentRoute(shipment),
    status: next,
    userName,
    eventKey: `history:${shipment._id}:${index}:${next}`
  });
}

function historyAction(prev, status) {
  if (status === 'Cancelled') return 'cancelled';
  if (prev === 'Draft' && (status === 'In Transit' || status === 'Active')) return 'started';
  if (!prev) return 'created';
  return 'status_changed';
}

function skipDraftCreateNote(entry) {
  const note = String(entry?.note || '');
  return /^(created|saved as draft)$/i.test(note.trim());
}

/** Fill the log from shipments and documents that already exist. Live writes use the same keys. */
export async function backfillShippingActivity(businessId) {
  if (!businessId) return;
  const [shipments, documents, existing] = await Promise.all([
    Shipment.find({ business: businessId }).lean(),
    ShipmentDocument.find({ business: businessId }).lean(),
    ShippingActivity.find({ business: businessId }).select('eventKey').lean()
  ]);
  const have = new Set((existing || []).map((row) => row.eventKey).filter(Boolean));

  const write = async (entry) => {
    if (!entry.eventKey || have.has(entry.eventKey)) return;
    have.add(entry.eventKey);
    await logShippingActivity({ businessId, userName: 'System', ...entry });
  };

  for (const shipment of shipments || []) {
    const sid = shipment.shipmentId || '';
    const route = shipmentRoute(shipment);
    const history = Array.isArray(shipment.statusHistory) ? shipment.statusHistory : [];
    const createdAt = shipment.createdAt || shipment.updatedAt;
    await write({
      shipmentId: sid,
      action: 'created',
      desc: `Created shipment ${sid}${history[0]?.status === 'Draft' ? ' as Draft' : ''}`,
      details: history[0]?.status || shipment.status || '',
      route,
      status: history[0]?.status || shipment.status || '',
      occurredAt: createdAt,
      eventKey: `created:${shipment._id}`
    });

    for (let index = 0; index < history.length; index += 1) {
      const entry = history[index];
      if (index === 0 && skipDraftCreateNote(entry)) continue;
      const prev = index > 0 ? history[index - 1]?.status : '';
      const status = String(entry?.status || '');
      if (!status || status === prev) continue;
      const action = historyAction(prev, status);
      if (action === 'created') continue;
      const reason = status === 'Cancelled' ? String(entry.note || shipment.tracking?.cancellationReason || '').trim() : '';
      const when = entry.at || new Date(new Date(createdAt || Date.now()).getTime() + index * 1000);
      await write({
        shipmentId: sid,
        action,
        desc: action === 'cancelled'
          ? `Cancelled shipment ${sid}`
          : action === 'started'
            ? `Started shipment ${sid}`
            : `Status changed on ${sid}`,
        details: reason || (prev ? `${prev} → ${status}` : status),
        route,
        status,
        occurredAt: when,
        eventKey: `history:${shipment._id}:${index}:${status}`
      });
    }

    const loads = Array.isArray(shipment.tracking?.loadedFrom) ? shipment.tracking.loadedFrom : [];
    for (let i = 0; i < loads.length; i += 1) {
      const line = loads[i] || {};
      const qty = Number(line.qty) || 0;
      if (!qty) continue;
      const name = line.name || line.sku || 'item';
      await write({
        shipmentId: sid,
        action: 'items',
        desc: `Added ${qty} × ${name} to ${sid}`,
        details: line.location ? `From ${line.location}` : `From ${line.originType || 'another location'}`,
        route,
        status: shipment.status || '',
        occurredAt: line.at || shipment.updatedAt,
        eventKey: `load:${shipment._id}:${i}`
      });
    }

    const sheet = shipment.tracking?.landedCostSheet;
    if (sheet?.totals) {
      const grand = Math.round(Number(sheet.totals.grandTotalXaf) || 0);
      const freight = Math.round(Number(sheet.rates?.freightTotalXaf ?? sheet.totals.freightCostXaf) || 0);
      await write({
        shipmentId: sid,
        action: 'landed_cost',
        desc: `Updated landed cost for ${sid}`,
        details: freight !== '' ? `Freight and landed cost saved` : 'Landed cost saved',
        route,
        status: shipment.status || '',
        occurredAt: shipment.updatedAt,
        eventKey: `landed:${shipment._id}:${grand}:${freight}`
      });
    }
  }

  for (const doc of documents || []) {
    const id = doc.docId || doc._id;
    await write({
      shipmentId: doc.shipmentId || '',
      action: 'documents',
      desc: `Uploaded ${doc.name || 'document'} on ${doc.shipmentId || 'a shipment'}`,
      details: doc.type ? `Type ${doc.type}` : '',
      route: doc.route || '',
      status: '',
      occurredAt: doc.createdAt,
      eventKey: `doc-add:${id}`
    });
  }
}

function startOfDay(iso) {
  return zonedDayBoundary(iso, currentTimeZone(), false);
}

function endOfDay(iso) {
  return zonedDayBoundary(iso, currentTimeZone(), true);
}

function rowTime(row) {
  const date = new Date(row.occurredAt || row.createdAt || 0);
  return Number.isNaN(date.getTime()) ? 0 : date.getTime();
}

export function formatShippingActivity(row) {
  const occurredAt = row.occurredAt || row.createdAt || null;
  const parsed = occurredAt ? new Date(occurredAt) : null;
  const date = parsed && !Number.isNaN(parsed.getTime()) ? calendarDay(parsed, currentTimeZone()) : '';
  return {
    id: row._id || row.id,
    action: row.action,
    desc: row.desc,
    details: row.details || '',
    route: row.route || '',
    status: row.status || '',
    shipmentId: row.shipmentId || '',
    user: row.userName || row.user || 'System',
    occurredAt: parsed && !Number.isNaN(parsed.getTime()) ? parsed.toISOString() : '',
    date
  };
}

export async function queryShippingActivity(businessId, query = {}, { shipmentIds = null } = {}) {
  const rows = await ShippingActivity.find({ business: businessId }).lean();
  let all = (rows || []).map(formatShippingActivity);
  if (Array.isArray(shipmentIds)) {
    const allowed = new Set(shipmentIds.map((id) => String(id)));
    all = all.filter((row) => allowed.has(String(row.shipmentId || '')));
  }
  const facets = {
    users: [...new Set(all.map((row) => row.user).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
    shipments: [...new Set(all.map((row) => row.shipmentId).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
    statuses: [...new Set(all.map((row) => row.status).filter(Boolean))].sort((a, b) => a.localeCompare(b))
  };

  const search = String(query.search || '').trim().toLowerCase();
  const action = String(query.action || '').trim();
  const user = String(query.user || '').trim();
  const status = String(query.status || '').trim();
  const shipmentId = String(query.shipmentId || query.shipment || '').trim().toLowerCase();
  const from = startOfDay(String(query.from || ''));
  const to = endOfDay(String(query.to || ''));

  let filtered = all.filter((row) => {
    if (action && action !== 'all' && row.action !== action) return false;
    if (user && row.user !== user) return false;
    if (status && status !== 'all' && row.status !== status) return false;
    if (shipmentId && !String(row.shipmentId || '').toLowerCase().includes(shipmentId)) return false;
    const when = rowTime(row);
    if (from && when < from.getTime()) return false;
    if (to && when > to.getTime()) return false;
    if (search) {
      const blob = [row.desc, row.details, row.shipmentId, row.route, row.user, row.status, row.action]
        .join(' ')
        .toLowerCase();
      if (!blob.includes(search)) return false;
    }
    return true;
  });

  const sort = String(query.sort || 'newest');
  filtered.sort((a, b) => {
    if (sort === 'oldest') return rowTime(a) - rowTime(b);
    if (sort === 'shipment') {
      const byId = String(a.shipmentId).localeCompare(String(b.shipmentId));
      return byId || rowTime(b) - rowTime(a);
    }
    if (sort === 'action') {
      const byAction = String(a.action).localeCompare(String(b.action));
      return byAction || rowTime(b) - rowTime(a);
    }
    return rowTime(b) - rowTime(a);
  });

  const summary = {
    total: filtered.length,
    created: filtered.filter((row) => row.action === 'created').length,
    statusChanges: filtered.filter((row) => row.action === 'status_changed' || row.action === 'started').length,
    cancellations: filtered.filter((row) => row.action === 'cancelled').length,
    documents: filtered.filter((row) => row.action === 'documents' && /^Uploaded /i.test(row.desc || '')).length
  };

  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const pageSize = Math.min(100, Math.max(1, parseInt(query.limit || query.pageSize, 10) || 25));
  const allRows = String(query.all || '') === '1';
  const total = filtered.length;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, pages);
  const data = allRows ? filtered.slice(0, 500) : filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  return {
    data,
    summary,
    facets,
    pagination: { page: allRows ? 1 : safePage, pageSize: allRows ? data.length : pageSize, total, pages: allRows ? 1 : pages }
  };
}
