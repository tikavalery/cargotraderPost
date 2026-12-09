export const DEFAULT_SHIPMENT_SORT = 'updated-desc';

export function statusFromShipmentChip(chip) {
  if (!chip || chip === 'All' || chip === '2025') return '';
  if (chip === 'Active') return 'In Transit';
  return chip;
}

export const DEFAULT_DOCUMENT_SORT = 'uploaded-desc';

export const DOCUMENT_SORT_OPTIONS = [
  { value: 'uploaded-desc', label: 'Newest uploaded' },
  { value: 'uploaded-asc', label: 'Oldest uploaded' },
  { value: 'updated-desc', label: 'Recently updated' },
  { value: 'updated-asc', label: 'Least recently updated' },
  { value: 'name-asc', label: 'Document (A–Z)' },
  { value: 'name-desc', label: 'Document (Z–A)' },
  { value: 'type-asc', label: 'Type (A–Z)' },
  { value: 'type-desc', label: 'Type (Z–A)' },
  { value: 'shipment-asc', label: 'Shipment ID (A–Z)' },
  { value: 'shipment-desc', label: 'Shipment ID (Z–A)' },
  { value: 'route-asc', label: 'Route (A–Z)' },
  { value: 'route-desc', label: 'Route (Z–A)' }
];

export const SHIPMENT_SORT_OPTIONS = [
  { value: 'updated-desc', label: 'Recently updated' },
  { value: 'updated-asc', label: 'Least recently updated' },
  { value: 'eta-asc', label: 'ETA (soonest)' },
  { value: 'eta-desc', label: 'ETA (latest)' },
  { value: 'created-desc', label: 'Newest shipment' },
  { value: 'created-asc', label: 'Oldest shipment' },
  { value: 'carrier-asc', label: 'Carrier (A–Z)' },
  { value: 'carrier-desc', label: 'Carrier (Z–A)' },
  { value: 'dest-asc', label: 'Destination (A–Z)' },
  { value: 'dest-desc', label: 'Destination (Z–A)' },
  { value: 'id-asc', label: 'Shipment ID (A–Z)' },
  { value: 'id-desc', label: 'Shipment ID (Z–A)' }
];

export const ACTIVE_SHIPMENT_STATUSES = [
  { value: '', label: 'All statuses' },
  { value: 'Draft', label: 'Draft' },
  { value: 'Pending', label: 'Pending' },
  { value: 'In Transit', label: 'In Transit' },
  { value: 'Delayed', label: 'Delayed' },
  { value: 'At Customs', label: 'At Customs' },
  { value: 'Arrived', label: 'Arrived' },
  { value: 'Cancelled', label: 'Cancelled' }
];

/** Finished shipments stay on the Shipments page. Status is what separates them from open ones. */
export const COMPLETED_LEVEL_STATUSES = ['Delivered', 'Offloaded', 'Closed'];

export const SHIPMENT_STATUSES = [
  { value: '', label: 'All statuses' },
  { value: 'Draft', label: 'Draft' },
  { value: 'Pending', label: 'Pending' },
  { value: 'In Transit', label: 'In Transit' },
  { value: 'Delayed', label: 'Delayed' },
  { value: 'At Customs', label: 'At Customs' },
  { value: 'Arrived', label: 'Arrived' },
  { value: 'Delivered', label: 'Delivered' },
  { value: 'Offloaded', label: 'Offloaded' },
  { value: 'Closed', label: 'Closed' },
  { value: 'Cancelled', label: 'Cancelled' }
];

export function shipmentIsCompleted(shipment) {
  return COMPLETED_LEVEL_STATUSES.includes(shipment?.status);
}

export function shipmentCanCancel(status) {
  return ['Active', 'In Transit', 'Delayed', 'At Customs'].includes(status);
}

export function shipmentCanDelete() {
  return true;
}

export const COMPLETED_SHIPMENT_STATUSES = [
  { value: '', label: 'All statuses' },
  { value: 'Delivered', label: 'Delivered' },
  { value: 'Offloaded', label: 'Offloaded' },
  { value: 'Closed', label: 'Closed' },
  { value: 'Cancelled', label: 'Cancelled' }
];

const KNOWN_CARRIERS = ['COSCO', 'MSC', 'Maersk', 'CMA CGM', 'Evergreen', 'Hapag-Lloyd', 'ONE'];

function uniqueLabels(values) {
  const byKey = new Map();
  values.forEach((value) => {
    const label = String(value || '').trim();
    if (!label || label === '—' || label === 'TBD') return;
    const key = label.toLowerCase();
    if (!byKey.has(key)) byKey.set(key, label);
  });
  return [...byKey.values()].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
}

export function shipmentCarrierOptions(shipments = [], extra = []) {
  return uniqueLabels([
    ...KNOWN_CARRIERS,
    ...(extra || []),
    ...(shipments || []).map((shipment) => shipment.carrier)
  ]);
}

export function shipmentDestinationOptions(shipments = [], extra = []) {
  return uniqueLabels([
    ...(extra || []),
    ...(shipments || []).map((shipment) => shipment.dest)
  ]);
}
