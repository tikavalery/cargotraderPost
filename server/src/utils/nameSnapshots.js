import Item from '../models/Item.js';

function placementRef(value) {
  if (!value) return '';
  if (typeof value === 'object') return String(value._id || value.id || '');
  return String(value);
}

/**
 * Freeze the product name onto a store or shipment record the moment the item
 * enters that place. A later rename of the product does not rewrite it.
 * Moving into a different store, or onto a shipment again after leaving, takes
 * a new snapshot of the name at that moment.
 */
export function stampNameSnapshots(next, previous = null) {
  if (!next) return next;
  const name = String(next.name ?? previous?.name ?? '').trim();
  if (!name) return next;

  const prevStore = String(previous?.storeId || '').trim();
  const nextStore = String(
    next.storeId !== undefined ? next.storeId : previous?.storeId || ''
  ).trim();
  const prevStatus = String(previous?.status || '');
  const nextStatus = String(next.status !== undefined ? next.status : prevStatus);
  const wasInStore = Boolean(prevStore) || prevStatus === 'In Store';
  const nowInStore = Boolean(nextStore) || nextStatus === 'In Store';
  const storeChanged = Boolean(nextStore) && Boolean(prevStore) && nextStore !== prevStore;
  if (nowInStore && (!wasInStore || storeChanged)) {
    next.storeNameSnapshot = name;
  }

  const prevShip = placementRef(previous?.shipment);
  const nextShip = next.shipment !== undefined ? placementRef(next.shipment) : prevShip;
  if (nextShip && nextShip !== prevShip) {
    next.shipmentNameSnapshot = name;
  }
  return next;
}

/** Fill a missing snapshot once so existing rows keep today's name after a later rename. */
export async function freezeContextNames(items, field) {
  const missing = (items || []).filter(
    (item) => item && item._id && !String(item[field] || '').trim() && String(item.name || '').trim()
  );
  if (!missing.length) return items;
  try {
    await Promise.all(
      missing.map((item) =>
        Item.updateOne({ _id: item._id }, { $set: { [field]: String(item.name).trim() } })
      )
    );
  } catch (err) {
    console.warn('[sku] could not store name snapshots:', err?.message || err);
    return items;
  }
  for (const item of missing) item[field] = String(item.name).trim();
  return items;
}
