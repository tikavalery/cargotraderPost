export function shipmentStatusBadgeClass(status) {
  const map = {
    Draft: 'badge-draft',
    'In Transit': 'badge-transit',
    Active: 'badge-transit',
    Delayed: 'badge-delayed',
    Arrived: 'badge-arrived',
    'At Customs': 'badge-customs',
    Delivered: 'badge-delivered',
    Closed: 'badge-closed',
    Offloaded: 'badge-offloaded',
    Cancelled: 'badge-cancelled'
  };
  return map[status] || 'badge-transit';
}

export function docStatusBadgeClass(status) {
  const map = {
    verified: 'badge-verified',
    pending: 'badge-pending-review',
    expiring: 'badge-expiring'
  };
  return map[status] || 'badge-pending-review';
}

export function filterShipments(list, { search, statusChip, statusFilter, carrierFilter, destFilter } = {}) {
  let rows = [...list];
  const q = (search || '').trim().toLowerCase();
  if (q) {
    rows = rows.filter(
      (s) =>
        s.shipmentId?.toLowerCase().includes(q) ||
        s.carrier?.toLowerCase().includes(q) ||
        s.origin?.toLowerCase().includes(q) ||
        s.dest?.toLowerCase().includes(q) ||
        s.container?.toLowerCase().includes(q) ||
        s.trackingNumber?.toLowerCase().includes(q) ||
        s.currentCity?.toLowerCase().includes(q) ||
        s.currentCountry?.toLowerCase().includes(q)
    );
  }
  if (statusChip && statusChip !== 'All') {
    if (statusChip === 'Active') {
      rows = rows.filter((s) => s.status === 'In Transit' || s.status === 'Active');
    }
    else rows = rows.filter((s) => s.status === statusChip);
  }
  if (statusFilter) rows = rows.filter((s) => s.status === statusFilter);
  if (carrierFilter) rows = rows.filter((s) => s.carrier?.toLowerCase().includes(carrierFilter.toLowerCase()));
  if (destFilter) {
    rows = rows.filter((s) => String(s.dest || '').toLowerCase() === String(destFilter).toLowerCase());
  }
  return rows;
}

function timeValue(value) {
  const time = new Date(value || 0).getTime();
  return Number.isFinite(time) ? time : 0;
}

function etaValue(row) {
  const time = new Date(row?.etaRaw || row?.eta || '').getTime();
  return Number.isFinite(time) ? time : null;
}

function compareText(a, b) {
  return String(a || '').localeCompare(String(b || ''), undefined, { sensitivity: 'base' });
}

export function sortShipments(list, sort = 'updated-desc') {
  const rows = [...list];
  rows.sort((a, b) => {
    if (sort === 'updated-asc') {
      return timeValue(a.updatedAt || a.lastLocationUpdate) - timeValue(b.updatedAt || b.lastLocationUpdate);
    }
    if (sort === 'eta-asc' || sort === 'eta-desc') {
      const left = etaValue(a);
      const right = etaValue(b);
      if (left == null && right == null) return 0;
      if (left == null) return 1;
      if (right == null) return -1;
      return sort === 'eta-asc' ? left - right : right - left;
    }
    if (sort === 'created-desc') return timeValue(b.createdAt) - timeValue(a.createdAt);
    if (sort === 'created-asc') return timeValue(a.createdAt) - timeValue(b.createdAt);
    if (sort === 'carrier-asc') return compareText(a.carrier, b.carrier);
    if (sort === 'carrier-desc') return compareText(b.carrier, a.carrier);
    if (sort === 'dest-asc') return compareText(a.dest, b.dest);
    if (sort === 'dest-desc') return compareText(b.dest, a.dest);
    if (sort === 'id-asc') return compareText(a.shipmentId, b.shipmentId);
    if (sort === 'id-desc') return compareText(b.shipmentId, a.shipmentId);
    return timeValue(b.updatedAt || b.lastLocationUpdate) - timeValue(a.updatedAt || a.lastLocationUpdate);
  });
  return rows;
}

export function filterDocuments(list, { search, statusChip, typeFilter, shipmentFilter }) {
  let rows = [...list];
  const q = (search || '').trim().toLowerCase();
  if (q) {
    rows = rows.filter(
      (d) =>
        d.name?.toLowerCase().includes(q) ||
        d.fileName?.toLowerCase().includes(q) ||
        d.shipmentId?.toLowerCase().includes(q) ||
        d.route?.toLowerCase().includes(q)
    );
  }
  if (statusChip && statusChip !== 'All') {
    const map = { Verified: 'verified', 'Pending Review': 'pending', 'Expiring Soon': 'expiring' };
    const st = map[statusChip] || statusChip.toLowerCase();
    rows = rows.filter((d) => d.status === st);
  }
  if (typeFilter && typeFilter !== 'all') rows = rows.filter((d) => d.type === typeFilter);
  if (shipmentFilter) rows = rows.filter((d) => d.shipmentId === shipmentFilter);
  return rows;
}
