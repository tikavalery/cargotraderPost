import Store from '../models/Store.js';
import Warehouse from '../models/Warehouse.js';
import { FINANCE_AREAS } from '../constants/financeConstants.js';

const AREA_KEYS = new Set(FINANCE_AREAS.map((area) => area.key));

export function areaKeyForChannel(source) {
  const channel = String(source || '');
  if (channel === 'Marketplace') return 'area:marketplace';
  if (channel === 'Wholesale') return 'area:wholesale';
  if (channel === 'Shipment Sales') return 'area:shipping';
  if (channel === 'Manual') return 'area:general';
  return 'area:other';
}

export async function loadLocationCatalog(businessId) {
  const [stores, warehouses] = await Promise.all([
    Store.find({ business: businessId }).select('storeId name').lean(),
    Warehouse.find({ business: businessId }).select('warehouseId name').lean()
  ]);
  const storeById = new Map();
  const storeByName = new Map();
  for (const store of stores || []) {
    if (!store.storeId) continue;
    const key = `store:${store.storeId}`;
    storeById.set(store.storeId, key);
    if (store.name) storeByName.set(store.name.trim().toLowerCase(), key);
  }
  const warehouseByCode = new Map();
  const warehouseById = new Map();
  const warehouseByName = new Map();
  for (const warehouse of warehouses || []) {
    if (!warehouse.warehouseId) continue;
    const key = `warehouse:${warehouse.warehouseId}`;
    warehouseByCode.set(warehouse.warehouseId, key);
    const id = String(warehouse._id || warehouse.id || '');
    if (id) warehouseById.set(id, key);
    if (warehouse.name) warehouseByName.set(warehouse.name.trim().toLowerCase(), key);
  }
  return { storeById, storeByName, warehouseByCode, warehouseById, warehouseByName };
}

function namedKey(map, name) {
  const key = String(name || '').trim().toLowerCase();
  return key ? map.get(key) || '' : '';
}

export function locationKeyForPlace(catalog, { storeId = '', storeName = '', warehouseId = '', warehouseRef = '', locationName = '', fallback = 'area:other' } = {}) {
  if (storeId && catalog.storeById.has(storeId)) return catalog.storeById.get(storeId);
  if (storeId) return `store:${storeId}`;
  const storeNamed = namedKey(catalog.storeByName, storeName) || namedKey(catalog.storeByName, locationName);
  if (storeNamed) return storeNamed;
  if (warehouseId && catalog.warehouseByCode.has(warehouseId)) return catalog.warehouseByCode.get(warehouseId);
  const ref = String(warehouseRef || '');
  if (ref && catalog.warehouseById.has(ref)) return catalog.warehouseById.get(ref);
  return namedKey(catalog.warehouseByName, locationName) || namedKey(catalog.warehouseByName, storeName) || fallback;
}

export async function assertFinanceLocation(businessId, locationKey) {
  const key = String(locationKey || '').trim();
  if (AREA_KEYS.has(key)) return key;
  if (key.startsWith('store:')) {
    const storeId = key.slice('store:'.length);
    const store = storeId
      ? await Store.findOne({ business: businessId, storeId }).select('storeId').lean()
      : null;
    if (store) return key;
  }
  if (key.startsWith('warehouse:')) {
    const warehouseId = key.slice('warehouse:'.length);
    const warehouse = warehouseId
      ? await Warehouse.findOne({ business: businessId, warehouseId }).select('warehouseId').lean()
      : null;
    if (warehouse) return key;
  }
  return '';
}
