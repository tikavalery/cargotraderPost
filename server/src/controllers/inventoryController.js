import { isValidId } from '../utils/ids.js';
import Item from '../models/Item.js';
import Business from '../models/Business.js';
import Shipment from '../models/Shipment.js';
import { Warehouse, WarehouseLog } from '../models/Warehouse.js';
import Store, { StoreLog } from '../models/Store.js';
import { Purchase, Supplier } from '../models/Purchase.js';
import { applyPurchasePrices } from '../utils/purchaseHelpers.js';
import ApiError, { asyncHandler } from '../utils/ApiError.js';
import { enforceInventoryItemLimit } from '../utils/inventoryPlanEnforcement.js';
import { createResourceController } from './resourceController.js';
import { categoryMeta, syncItemPricing } from '../constants/inventory.js';
import { commitPurchaseExpenses, invalidateFinanceSync } from '../services/financeSync.service.js';
import { attachWarehouseFromLocation, timeAgo } from '../utils/warehouseHelpers.js';
import {
  formatTransitLocationLabel,
  isTransitLocation,
  syncItemPlacementFromLocation
} from '../utils/inventoryLocationHelpers.js';
import {
  isInventoryStockLog,
  logItemActivity,
  INVENTORY_STOCK_SOURCES,
  EXTRA_ACTIVITY_SOURCES,
  decorateActivityRow,
  filterActivityRows,
  sortActivityRows,
  activityFacets
} from '../utils/inventoryActivityLog.js';
import { getAssignedStoreId, filterItemsForClerk, clerkLocationNames, loadAssignedStore } from '../utils/clerkScope.js';
import { itemBelongsToStore, matchesStoreLocation } from '../utils/posHelpers.js';
import { assertMinimumPrice, roundMoney } from '../utils/priceRange.js';
import { isStoreScopedRole, isStoreStaffLead, PERMISSIONS } from '../constants/roles.js';
import {
  getAssignedWarehouseIds,
  buildWarehouseItemScopeFilter,
  filterItemsForWarehouseWorker,
  assertWarehouseAccess,
  isWarehouseWorkerRole,
  loadAssignedWarehouses,
  warehouseDisplayName,
  assertWorkerItemAccess
} from '../utils/warehouseScope.js';
import { locationLabelForStore } from '../utils/posHelpers.js';
import { ensureCloudPhotos } from '../utils/ensureCloudPhotos.js';
import { canViewCost } from '../utils/costRedaction.js';
import { resolveInventorySort } from '../utils/inventorySort.js';
import { generateCategorySku, normalizeSku } from '../utils/uniqueItemSku.js';
import { stampNameSnapshots } from '../utils/nameSnapshots.js';
import { deleteInventoryStock } from '../utils/inventoryItemDelete.js';
import { repairCanonicalCategories } from '../utils/categoryRepair.js';
import { normalizeCategory } from '../constants/categories.js';

async function rememberInventoryGroup(businessId, groupName) {
  const name = normalizeGroup(groupName);
  if (!name) return;
  await Business.updateOne(
    { _id: businessId },
    { $addToSet: { inventoryGroups: name } }
  );
}

function looseFilter(businessId, query = {}) {
  const filter = {
    business: businessId,
    status: { $ne: 'Returned' },
    $or: [{ bale: null }, { bale: { $exists: false } }]
  };
  const includeZero =
    query.includeZeroQty === '1' ||
    query.includeZeroQty === 'true' ||
    query.includeZeroQty === true;
  if (!includeZero) {
    filter.qty = { $gt: 0 };
  }
  if (query.category) filter.category = normalizeCategory(query.category);
  if (query.location) {
    const q = query.location.trim();
    filter.location = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  }
  applyGroupFilter(filter, query.group);
  if (query.search) {
    const q = query.search.trim();
    filter.$and = [
      ...(filter.$and || []),
      {
        $or: [
          { name: { $regex: q, $options: 'i' } },
          { sku: { $regex: q, $options: 'i' } },
          { itemId: { $regex: q, $options: 'i' } },
          { purchaseId: { $regex: q, $options: 'i' } },
          { group: { $regex: q, $options: 'i' } }
        ]
      }
    ];
  }
  return filter;
}

async function nextItemId(businessId) {
  const count = await Item.countDocuments({ business: businessId });
  return `ITM-${String(count + 1).padStart(3, '0')}`;
}

function applyCategoryDefaults(data) {
  const meta = categoryMeta(data.category);
  data.icon = meta.icon;
  data.color = meta.color;
  return data;
}

function normalizeGroup(value) {
  if (value == null) return null;
  const trimmed = String(value).trim();
  return trimmed || null;
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function groupNameMatch(name) {
  return { $regex: `^${escapeRegExp(name)}$`, $options: 'i' };
}

function replaceCatalogGroup(list, from, to) {
  const next = [];
  const seen = new Set();
  let replaced = false;
  for (const entry of list || []) {
    const current = String(entry);
    const value = current.toLowerCase() === from.toLowerCase() ? to : current;
    if (current.toLowerCase() === from.toLowerCase()) replaced = true;
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    next.push(value);
  }
  if (!replaced && !seen.has(to.toLowerCase())) next.push(to);
  return next;
}

function applyGroupFilter(filter, groupQuery) {
  if (!groupQuery) return;
  if (groupQuery === '__ungrouped__') {
    filter.$and = [
      ...(filter.$and || []),
      { $or: [{ group: null }, { group: '' }, { group: { $exists: false } }] }
    ];
    return;
  }
  filter.group = String(groupQuery).trim();
}

export const listLoose = asyncHandler(async (req, res) => {
  await repairCanonicalCategories(req.businessId);
  const filter = looseFilter(req.businessId, req.query);

  const assignedStoreId = getAssignedStoreId(req.userDoc, req.businessId, req.businessRole);
  const whIds = getAssignedWarehouseIds(req.userDoc, req.businessId, req.businessRole);

  if (isStoreScopedRole(req.businessRole) && !assignedStoreId) {
    return res.json({ ok: true, data: [], pagination: { page: 1, pageSize: 25, total: 0, pages: 1 } });
  }
  if (whIds !== null && !whIds.length) {
    return res.json({ ok: true, data: [], pagination: { page: 1, pageSize: 25, total: 0, pages: 1 } });
  }

  const scopeIds = whIds;
  if (whIds?.length) {
    const whScope = await buildWarehouseItemScopeFilter(req.businessId, scopeIds);
    filter.$and = [...(filter.$and || []), whScope];
  }

  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const pageSize = Math.min(100, Math.max(1, parseInt(req.query.limit || req.query.pageSize, 10) || 25));
  const skip = (page - 1) * pageSize;
  const { key: sort, orderBy } = resolveInventorySort(req.query.sort, {
    allowCost: canViewCost(req.businessRole)
  });

  const [total, slice] = await Promise.all([
    Item.countDocuments(filter),
    Item.find(filter).sort(orderBy).skip(skip).limit(pageSize).lean()
  ]);

  let data = slice;

  if (assignedStoreId) {
    data = await filterItemsForClerk(data, req.businessId, assignedStoreId, req.businessRole);
  } else if (scopeIds?.length) {
    data = await filterItemsForWarehouseWorker(data, req.businessId, scopeIds, req.businessRole);
  }

  const shipmentIds = [
    ...new Set(data.map((i) => i.shipment).filter(Boolean).map((id) => String(id)))
  ];
  if (shipmentIds.length) {
    const shipments = await Shipment.find({
      _id: { $in: shipmentIds },
      business: req.businessId
    })
      .select('shipmentId origin dest')
      .lean();
    const byId = new Map(shipments.map((s) => [String(s._id), s]));
    data = data.map((item) => {
      if (!item.shipment) return item;
      const shp = byId.get(String(item.shipment));
      if (!shp) return item;
      const loc = String(item.location || '').trim();
      if (!loc || isTransitLocation(loc)) {
        return {
          ...item,
          location: formatTransitLocationLabel(shp),
          shipmentId: shp.shipmentId || item.shipmentId
        };
      }
      return { ...item, shipmentId: shp.shipmentId || item.shipmentId };
    });
  }

  data = data.map((item) => ({
    ...item,
    sku: normalizeSku(item.sku)
  }));

  res.json({
    ok: true,
    data,
    pagination: {
      page,
      pageSize,
      total,
      pages: Math.max(1, Math.ceil(total / pageSize)),
      sort
    }
  });
});

/**
 * Inventory stock log (enter/leave inventory only).
 * Inbound: purchases, purchase qty increases, sales returns
 * Outbound: sales, purchase deletes / qty decreases, inventory deletes
 * Location transfers stay off the default list and appear when that action is selected.
 */
async function attachActivityItems(businessId, rows) {
  const names = [...new Set(rows.map((r) => String(r.itemName || '').trim()).filter(Boolean))];
  const pids = [...new Set(rows.map((r) => String(r.purchaseId || '').trim()).filter(Boolean))];
  if (!names.length && !pids.length) return rows;
  const or = [];
  if (pids.length) or.push({ purchaseId: { $in: pids } });
  if (names.length) or.push({ name: { $in: names } });
  let items = [];
  try {
    items = await Item.find({ business: businessId, $or: or })
      .select('_id name sku itemId purchaseId')
      .limit(1000)
      .lean();
  } catch {
    return rows;
  }
  const byPurchase = new Map();
  const byName = new Map();
  for (const item of items) {
    const pid = String(item.purchaseId || '').toUpperCase();
    if (pid && !byPurchase.has(pid)) byPurchase.set(pid, item);
    const key = String(item.name || '').trim().toLowerCase();
    if (!key) continue;
    const list = byName.get(key) || [];
    list.push(item);
    byName.set(key, list);
  }
  for (const row of rows) {
    const byPid = row.purchaseId ? byPurchase.get(String(row.purchaseId).toUpperCase()) : null;
    const named = byName.get(String(row.itemName || '').trim().toLowerCase()) || [];
    const match = byPid || (named.length === 1 ? named[0] : null);
    if (!match) continue;
    row.itemId = String(match._id);
    row.sku = match.sku || row.sku || '';
    if (!row.itemName && match.name) row.itemName = match.name;
  }
  return rows;
}

function activityBelongsToStore(row, store) {
  if (!store) return true;
  if (row.storeId && String(row.storeId) === String(store.storeId)) return true;
  const label = String(row.locationName || row.locationLabel || row.location || '').trim();
  if (!label) return false;
  if (matchesStoreLocation(label, store.storeId, store)) return true;
  const name = String(store.name || '').trim().toLowerCase();
  return Boolean(name) && label.toLowerCase().includes(name);
}

const STORE_COMMERCE_SOURCES = new Set(['pos', 'pos sale', 'sale', 'sales return', 'return']);
const WAREHOUSE_WORKER_SOURCES = [
  ...INVENTORY_STOCK_SOURCES,
  'Transfer',
  'Warehouse Transfer',
  'Store Return',
  'Adjustment',
  'Write-off',
  'Shipping',
  'Shipment'
];

function isStoreCommerceSource(source) {
  return STORE_COMMERCE_SOURCES.has(String(source || '').trim().toLowerCase());
}

function labelMatchesWarehouse(label, warehouses) {
  const text = String(label || '').trim().toLowerCase();
  if (!text || !warehouses?.length) return false;
  return warehouses.some((wh) => {
    const name = String(wh.name || '').trim().toLowerCase();
    if (!name) return false;
    return text === name || text.startsWith(`${name} `) || text.startsWith(`${name},`);
  });
}

function activityBelongsToWarehouses(row, warehouses) {
  if (!warehouses?.length) return false;
  if (row.storeId || row.locationKind === 'store') return false;
  if (isStoreCommerceSource(row.source)) return false;
  if (row.warehouse && warehouses.some((wh) => String(wh._id) === String(row.warehouse))) return true;
  if (row.locationKind !== 'warehouse') return false;
  return labelMatchesWarehouse(row.locationName || row.locationLabel || row.location, warehouses);
}

function emptyActivityLog(pageSize) {
  return {
    ok: true,
    data: [],
    summary: { total: 0, inbound: 0, outbound: 0, net: 0 },
    facets: { users: [], items: [] },
    pagination: { page: 1, pageSize, total: 0, pages: 1 }
  };
}

export const listActivityLog = asyncHandler(async (req, res) => {
  const assignedStoreId = getAssignedStoreId(req.userDoc, req.businessId, req.businessRole);
  const clerkStore = isStoreScopedRole(req.businessRole)
    ? await loadAssignedStore(req.businessId, assignedStoreId)
    : null;
  if (isStoreScopedRole(req.businessRole) && !clerkStore) {
    return res.json(emptyActivityLog(25));
  }

  const assignedWarehouseIds = getAssignedWarehouseIds(req.userDoc, req.businessId, req.businessRole);
  const workerScoped = assignedWarehouseIds !== null;
  const workerWarehouses = workerScoped
    ? await loadAssignedWarehouses(req.businessId, assignedWarehouseIds)
    : null;
  if (workerScoped && !workerWarehouses.length) {
    return res.json(emptyActivityLog(25));
  }

  const type = String(req.query.type || 'all').toLowerCase();
  const locationKind = String(req.query.locationKind || 'all').toLowerCase();
  const action = String(req.query.action || 'all').trim().toLowerCase();
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const pageSize = Math.min(
    100,
    Math.max(1, parseInt(req.query.limit || req.query.pageSize, 10) || 25)
  );
  const wantAll = req.query.all === '1' || req.query.all === 'true';
  const extraSources = EXTRA_ACTIVITY_SOURCES[action];

  const typeFilter =
    type === 'inbound' || type === 'outbound' ? { type } : {};
  const workerSourceList = workerScoped
    ? WAREHOUSE_WORKER_SOURCES.filter((source) => !isStoreCommerceSource(source))
    : null;
  const sourceFilter = {
    source: { $in: extraSources || workerSourceList || INVENTORY_STOCK_SOURCES }
  };
  const includePurchases = !extraSources && (type === 'all' || type === 'inbound');
  const workerNames = (workerWarehouses || []).map((wh) => String(wh.name || '').trim()).filter(Boolean);
  const skipWarehouseLogs = !workerScoped && !clerkStore && locationKind === 'store';
  const skipStoreLogs = workerScoped || (!clerkStore && locationKind === 'warehouse');
  const warehouseLogQuery = { business: req.businessId, ...typeFilter, ...sourceFilter };
  if (workerScoped) {
    warehouseLogQuery.$or = [{ warehouse: { $in: workerWarehouses.map((wh) => wh._id) } }];
    if (workerNames.length) {
      warehouseLogQuery.$or.push({ locationLabel: { $in: workerNames }, warehouse: null });
    }
  }
  /** Pool size for merge (warehouse + store + purchase synthetic rows). */
  const fetchLimit = 500;

  const [whLogs, storeLogs, purchases, warehouses, stores] = await Promise.all([
    skipWarehouseLogs
      ? Promise.resolve([])
      : WarehouseLog.find(warehouseLogQuery)
          .sort({ createdAt: -1 })
          .limit(fetchLimit)
          .lean(),
    skipStoreLogs
      ? Promise.resolve([])
      : StoreLog.find({
          business: req.businessId,
          ...(clerkStore ? { storeId: clerkStore.storeId } : {}),
          ...typeFilter,
          ...sourceFilter
        })
          .sort({ createdAt: -1 })
          .limit(fetchLimit)
          .lean(),
    includePurchases
      ? Purchase.find({
          business: req.businessId,
          status: 'saved',
          ...(workerScoped && workerNames.length
            ? { location: { $regex: workerNames.map(escapeRegExp).join('|'), $options: 'i' } }
            : {})
        })
          .sort({ updatedAt: -1 })
          .limit(fetchLimit)
          .select('purchaseId itemName quantity location purchaseDate createdAt updatedAt')
          .lean()
      : Promise.resolve([]),
    Warehouse.find({ business: req.businessId }).select('_id name').lean(),
    Store.find({ business: req.businessId }).select('_id storeId name').lean()
  ]);

  const purchaseIdFromDesc = (desc) => {
    const m = String(desc || '').match(/\((PUR-[^)]+)\)/i);
    return m ? m[1] : '';
  };

  // Resolve purchase/item locations for every PUR-id mentioned in warehouse/store logs
  const logPurchaseIds = [
    ...new Set(
      [...whLogs, ...storeLogs]
        .map((l) => purchaseIdFromDesc(l.desc))
        .filter(Boolean)
    )
  ];
  const knownIds = new Set(purchases.map((p) => String(p.purchaseId || '').toUpperCase()));
  const missingPurchaseIds = logPurchaseIds.filter((id) => !knownIds.has(id.toUpperCase()));
  const extraPurchases = missingPurchaseIds.length
    ? await Purchase.find({
        business: req.businessId,
        purchaseId: { $in: missingPurchaseIds }
      })
        .select('purchaseId itemName quantity location purchaseDate createdAt updatedAt')
        .lean()
    : [];
  const allPurchases = [...purchases, ...extraPurchases];

  const allPurchaseIdKeys = [
    ...new Set([
      ...logPurchaseIds,
      ...allPurchases.map((p) => String(p.purchaseId || '')).filter(Boolean)
    ])
  ];
  const linkedItems = allPurchaseIdKeys.length
    ? await Item.find({
        business: req.businessId,
        purchaseId: { $in: allPurchaseIdKeys }
      })
        .select('purchaseId location shipment')
        .populate('shipment', 'origin dest shipmentId')
        .lean()
    : [];

  const itemLocByPurchaseId = new Map();
  for (const item of linkedItems) {
    const pid = String(item.purchaseId || '').toUpperCase();
    if (!pid) continue;
    let loc = String(item.location || '').trim();
    if (item.shipment) {
      loc = formatTransitLocationLabel(item.shipment) || loc || 'On Transit';
    }
    if (loc) itemLocByPurchaseId.set(pid, loc);
  }

  const whNameById = new Map(warehouses.map((w) => [String(w._id), w.name]));
  const storeNameById = new Map(stores.map((s) => [String(s.storeId), s.name]));
  const storeNames = new Set(stores.map((s) => String(s.name || '').toLowerCase()));

  const purchaseLocById = new Map();
  for (const p of allPurchases) {
    const pid = String(p.purchaseId || '').toUpperCase();
    if (!pid) continue;
    const fromItem = itemLocByPurchaseId.get(pid);
    const fromPurchase = String(p.location || '').trim();
    purchaseLocById.set(pid, fromItem || fromPurchase);
  }
  for (const [pid, loc] of itemLocByPurchaseId) {
    if (!purchaseLocById.has(pid)) purchaseLocById.set(pid, loc);
  }

  const resolvePurchaseLocation = (desc) => {
    const pid = purchaseIdFromDesc(desc);
    return pid ? purchaseLocById.get(pid.toUpperCase()) || '' : '';
  };

  const classifyLocation = ({ locationKind: kind, locationLabel, location, warehouseId }) => {
    const label = String(locationLabel || location || '').trim();
    if (kind === 'shipment' || isTransitLocation(label)) {
      return { locationKind: 'shipment', locationName: label || 'On Transit' };
    }
    if (kind === 'store') {
      return { locationKind: 'store', locationName: label || 'Store' };
    }
    if (warehouseId) {
      return {
        locationKind: 'warehouse',
        locationName: label || whNameById.get(String(warehouseId)) || 'Warehouse'
      };
    }
    if (label) {
      const isStore = [...storeNames].some((n) => n && label.toLowerCase().includes(n));
      if (isStore) return { locationKind: 'store', locationName: label };
      if (isTransitLocation(label)) return { locationKind: 'shipment', locationName: label };
      return { locationKind: 'warehouse', locationName: label };
    }
    return { locationKind: 'warehouse', locationName: 'Warehouse' };
  };

  // Avoid double-counting purchases already written as WarehouseLog/StoreLog (source: Purchase)
  const purchaseLoggedKeys = new Set(
    [...whLogs, ...storeLogs]
      .filter((l) => String(l.source || '').toLowerCase() === 'purchase')
      .map((l) => String(l.desc || ''))
  );

  const mapped = [
    ...whLogs.map((l) => {
      const purchaseLoc = resolvePurchaseLocation(l.desc);
      const isPurchaseLog = String(l.source || '').toLowerCase() === 'purchase';
      const preferredLabel =
        (isPurchaseLog && purchaseLoc) || l.locationLabel || purchaseLoc || '';
      const classified = classifyLocation({
        locationKind: l.locationKind,
        locationLabel: preferredLabel,
        location: purchaseLoc,
        warehouseId: isPurchaseLog && isTransitLocation(preferredLabel) ? null : l.warehouse
      });
      if (isPurchaseLog && isTransitLocation(preferredLabel)) {
        classified.locationKind = 'shipment';
        classified.locationName = preferredLabel || 'On Transit';
      }
      if (workerWarehouses && l.warehouse) {
        const assigned = workerWarehouses.find((wh) => String(wh._id) === String(l.warehouse));
        if (assigned) {
          classified.locationKind = 'warehouse';
          classified.locationName = assigned.name || classified.locationName;
        }
      }
      return {
        ...l,
        id: String(l._id),
        ...classified,
        ago: l.ago || timeAgo(l.createdAt)
      };
    }),
    ...storeLogs.map((l) => ({
      ...l,
      id: String(l._id),
      locationKind: 'store',
      locationName: storeNameById.get(String(l.storeId)) || l.storeId || 'Store',
      ago: l.ago || timeAgo(l.createdAt)
    })),
    ...allPurchases.map((p) => {
      const qty = Math.max(Number(p.quantity) || 0, 0);
      const pid = String(p.purchaseId || '').toUpperCase();
      const loc = purchaseLocById.get(pid) || String(p.location || '').trim();
      const isStore = loc && [...storeNames].some((n) => n && loc.toLowerCase().includes(n));
      const desc = `Received ${qty}× ${p.itemName || 'Item'} from purchase${p.purchaseId ? ` (${p.purchaseId})` : ''}`;
      const classified = isTransitLocation(loc)
        ? { locationKind: 'shipment', locationName: loc || 'On Transit' }
        : isStore
          ? { locationKind: 'store', locationName: loc || 'Store' }
          : { locationKind: 'warehouse', locationName: loc || 'Warehouse' };
      return {
        _id: p._id,
        id: `purchase-${p._id}`,
        type: 'inbound',
        desc,
        date: p.purchaseDate
          ? new Date(p.purchaseDate).toISOString().slice(0, 10)
          : new Date(p.createdAt || Date.now()).toISOString().slice(0, 10),
        user: 'System',
        source: 'Purchase',
        qty,
        createdAt: p.updatedAt || p.createdAt || p.purchaseDate,
        ...classified,
        ago: timeAgo(p.updatedAt || p.createdAt || p.purchaseDate),
        _purchaseSynthetic: true,
        _descKey: desc
      };
    })
  ]
    .filter((l) => {
      if (!extraSources && workerWarehouses && !WAREHOUSE_WORKER_SOURCES.some(
        (source) => source.toLowerCase() === String(l.source || '').trim().toLowerCase()
      )) return false;
      if (!extraSources && !workerWarehouses && !isInventoryStockLog(l)) return false;
      // Prefer real WarehouseLog/StoreLog rows when both exist for the same purchase text
      if (l._purchaseSynthetic && purchaseLoggedKeys.has(l._descKey)) return false;
      // Synthetic purchase rows only cover receives (inbound)
      if (l._purchaseSynthetic && type === 'outbound') return false;
      if (!workerWarehouses && !clerkStore && locationKind === 'warehouse' && l.locationKind !== 'warehouse') return false;
      if (!workerWarehouses && !clerkStore && locationKind === 'store' && l.locationKind !== 'store') return false;
      if (!workerWarehouses && !clerkStore && locationKind === 'shipment' && l.locationKind !== 'shipment') return false;
      if (clerkStore && !activityBelongsToStore(l, clerkStore)) return false;
      if (workerWarehouses && !activityBelongsToWarehouses(l, workerWarehouses)) return false;
      return true;
    });

  const decorated = mapped.map(decorateActivityRow);
  await attachActivityItems(req.businessId, decorated);
  const facets = activityFacets(decorated);
  const filtered = sortActivityRows(filterActivityRows(decorated, req.query), req.query.sort);

  const total = filtered.length;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, pages);
  const start = (safePage - 1) * pageSize;
  const pageRows = wantAll ? filtered : filtered.slice(start, start + pageSize);

  const inboundCount = filtered.filter((l) => l.type === 'inbound').length;
  const outboundCount = filtered.filter((l) => l.type === 'outbound').length;
  const inboundQty = filtered
    .filter((l) => l.type === 'inbound')
    .reduce((sum, l) => sum + (Number(l.qty) || 0), 0);
  const outboundQty = filtered
    .filter((l) => l.type === 'outbound')
    .reduce((sum, l) => sum + (Number(l.qty) || 0), 0);

  res.json({
    ok: true,
    data: pageRows,
    summary: {
      total,
      inbound: inboundCount,
      outbound: outboundCount,
      net: inboundQty - outboundQty
    },
    facets,
    pagination: {
      page: wantAll ? 1 : safePage,
      pageSize: wantAll ? Math.max(total, 1) : pageSize,
      total,
      pages: wantAll ? 1 : pages
    }
  });
});

/** Catalog + every group name used on items or purchases */
export const listItemGroups = asyncHandler(async (req, res) => {
  const named = { business: req.businessId, group: { $nin: [null, ''] } };
  const [business, itemGroups, purchaseGroups] = await Promise.all([
    Business.findById(req.businessId).select('inventoryGroups').lean(),
    Item.distinct('group', named),
    Purchase.distinct('group', named)
  ]);
  const catalog = (business?.inventoryGroups || []).map(String);
  const merged = new Set(
    [...catalog, ...itemGroups, ...purchaseGroups].map((g) => String(g || '').trim()).filter(Boolean)
  );
  res.json({
    ok: true,
    data: [...merged].sort((a, b) => a.localeCompare(b))
  });
});

export const createItemGroup = asyncHandler(async (req, res) => {
  const name = normalizeGroup(req.body?.name ?? req.body?.group);
  if (!name) throw new ApiError(400, 'Group name is required');
  if (name.length > 80) throw new ApiError(400, 'Group name must be 80 characters or fewer');

  const business = await Business.findById(req.businessId).select('inventoryGroups');
  if (!business) throw new ApiError(404, 'Business not found');

  const exists = (business.inventoryGroups || []).some(
    (g) => String(g).toLowerCase() === name.toLowerCase()
  );
  if (exists) {
    return res.json({ ok: true, data: { name }, message: 'Group already exists' });
  }

  business.inventoryGroups = [...(business.inventoryGroups || []), name];
  await business.save();
  res.status(201).json({ ok: true, data: { name }, message: 'Group created' });
});

export const removeItemGroup = asyncHandler(async (req, res) => {
  const name = normalizeGroup(decodeURIComponent(req.params.name || ''));
  if (!name) throw new ApiError(400, 'Group name is required');

  const business = await Business.findById(req.businessId).select('inventoryGroups');
  if (!business) throw new ApiError(404, 'Business not found');

  const before = business.inventoryGroups?.length || 0;
  business.inventoryGroups = (business.inventoryGroups || []).filter(
    (g) => String(g).toLowerCase() !== name.toLowerCase()
  );
  const removedFromCatalog = business.inventoryGroups.length !== before;
  if (removedFromCatalog) await business.save();

  // Case-insensitive clear so "Shoes" / "shoes" both unassign
  const clearResult = await Item.updateMany(
    {
      business: req.businessId,
      group: groupNameMatch(name)
    },
    { $set: { group: null } }
  );
  const clearedItems = clearResult.modifiedCount || 0;

  if (!removedFromCatalog && clearedItems === 0) {
    throw new ApiError(404, 'Group not found');
  }

  res.json({
    ok: true,
    data: { name, clearedItems, removedFromCatalog },
    message:
      clearedItems > 0
        ? `Group deleted. ${clearedItems} item${clearedItems === 1 ? '' : 's'} unassigned.`
        : 'Group deleted from list.'
  });
});

export const renameItemGroup = asyncHandler(async (req, res) => {
  const from = normalizeGroup(decodeURIComponent(req.params.name || ''));
  const to = normalizeGroup(req.body?.name ?? req.body?.group);
  if (!from) throw new ApiError(400, 'Group name is required');
  if (!to) throw new ApiError(400, 'New group name is required');
  if (to.length > 80) throw new ApiError(400, 'Group name must be 80 characters or fewer');

  if (from === to) {
    return res.json({
      ok: true,
      data: { name: to, previousName: from, updatedItems: 0 },
      message: 'Group name unchanged'
    });
  }

  const business = await Business.findById(req.businessId).select('inventoryGroups');
  if (!business) throw new ApiError(404, 'Business not found');

  const catalog = business.inventoryGroups || [];
  const inCatalog = catalog.some((g) => String(g).toLowerCase() === from.toLowerCase());
  const assigned = await Item.countDocuments({
    business: req.businessId,
    group: groupNameMatch(from)
  });
  if (!inCatalog && assigned === 0) throw new ApiError(404, 'Group not found');

  const sameGroup = from.toLowerCase() === to.toLowerCase();
  const takenInCatalog = catalog.some((g) => {
    const current = String(g).toLowerCase();
    return current === to.toLowerCase() && current !== from.toLowerCase();
  });
  if (!sameGroup && takenInCatalog) {
    throw new ApiError(409, 'A group with that name already exists');
  }
  if (!sameGroup) {
    const takenByItems = await Item.countDocuments({
      business: req.businessId,
      group: groupNameMatch(to)
    });
    if (takenByItems) throw new ApiError(409, 'A group with that name already exists');
  }

  business.inventoryGroups = replaceCatalogGroup(catalog, from, to);
  await business.save();

  const [itemResult, purchaseResult] = await Promise.all([
    Item.updateMany(
      { business: req.businessId, group: groupNameMatch(from) },
      { $set: { group: to } }
    ),
    Purchase.updateMany(
      { business: req.businessId, group: groupNameMatch(from) },
      { $set: { group: to } }
    )
  ]);

  const updatedItems = itemResult.modifiedCount || 0;
  const updatedPurchases = purchaseResult.modifiedCount || 0;
  res.json({
    ok: true,
    data: { name: to, previousName: from, updatedItems, updatedPurchases },
    message:
      updatedItems > 0
        ? `Group renamed. ${updatedItems} item${updatedItems === 1 ? '' : 's'} updated.`
        : 'Group renamed'
  });
});

export const getLooseOne = asyncHandler(async (req, res) => {
  const doc = await Item.findOne({
    _id: req.params.id,
    business: req.businessId,
    status: { $ne: 'Returned' }
  });
  if (!doc) throw new ApiError(404, 'Item not found');

  const assignedStoreId = getAssignedStoreId(req.userDoc, req.businessId, req.businessRole);
  const whIds = getAssignedWarehouseIds(req.userDoc, req.businessId, req.businessRole);
  if (isStoreScopedRole(req.businessRole) && !assignedStoreId) {
    throw new ApiError(404, 'Item not found');
  }
  if (whIds !== null && !whIds.length) {
    throw new ApiError(404, 'Item not found');
  }
  if (assignedStoreId) {
    const scoped = await filterItemsForClerk([doc], req.businessId, assignedStoreId, req.businessRole);
    if (!scoped.length) throw new ApiError(404, 'Item not found');
  } else if (whIds?.length) {
    const scoped = await filterItemsForWarehouseWorker([doc], req.businessId, whIds, req.businessRole);
    if (!scoped.length) throw new ApiError(404, 'Item not found');
  }

  let supplier = null;
  if (doc.supplierId) {
    supplier = await Supplier.findById(doc.supplierId).select('name country');
  }

  const data = doc.toObject();
  data.id = data.itemId || String(data._id);
  data.sku = normalizeSku(data.sku);
  if (supplier) {
    data.supplier = { id: String(supplier._id), name: supplier.name, country: supplier.country };
  }

  res.json({ ok: true, data });
});

export const createLoose = asyncHandler(async (req, res) => {
  await enforceInventoryItemLimit(req.businessId, Item);
  const body = { ...req.body, business: req.businessId, createdBy: req.userDoc._id };
  delete body.sku;
  delete body.storeNameSnapshot;
  delete body.shipmentNameSnapshot;
  body.category = normalizeCategory(body.category, 'Clothes');
  body.sku = await generateCategorySku(req.businessId, body.category);
  if (!body.itemId) body.itemId = await nextItemId(req.businessId);
  if (!body.status) body.status = 'Stored';
  if (!body.purchaseDate) body.purchaseDate = new Date().toISOString().slice(0, 10);
  if ('group' in body) body.group = normalizeGroup(body.group);
  applyCategoryDefaults(body);
  syncItemPricing(body);
  if (body.minimumPrice != null && body.minimumPrice !== '') {
    body.minimumPrice = assertMinimumPrice(body.minimumPrice, body.targetPrice || body.priceXaf);
  }
  if (body.location !== undefined) {
    await syncItemPlacementFromLocation(req.businessId, body);
  } else {
    await attachWarehouseFromLocation(req.businessId, body);
  }
  if (isWarehouseWorkerRole(req.businessRole)) {
    await assertWorkerItemAccess(req, body);
  }
  if (body.photos) {
    body.photos = await ensureCloudPhotos(body.photos, { businessId: req.businessId });
  }
  stampNameSnapshots(body, null);
  const doc = await Item.saveNew(body);
  if (doc.group) await rememberInventoryGroup(req.businessId, doc.group);
  if ((Number(doc.purchasePrice) || 0) > 0 || (Number(doc.purchaseValue) || 0) > 0) {
    invalidateFinanceSync(req.businessId);
  }
  res.status(201).json({ ok: true, data: doc });
});

function roleCan(role, permission) {
  return (PERMISSIONS[permission] || []).includes(role);
}

export const updateLoose = asyncHandler(async (req, res) => {
  const existing = await Item.findOne({ _id: req.params.id, business: req.businessId });
  if (!existing) throw new ApiError(404, 'Item not found');
  await assertWorkerItemAccess(req, existing);

  const fullEdit = roleCan(req.businessRole, 'manageInventory') || roleCan(req.businessRole, 'adjustInventory');
  if (!fullEdit) {
    if (!roleCan(req.businessRole, 'editMinimumPrice')) {
      throw new ApiError(403, 'You cannot change the minimum price');
    }
    const storeId = getAssignedStoreId(req.userDoc, req.businessId, req.businessRole);
    if (isStoreStaffLead(req.businessRole)) {
      if (!storeId) throw new ApiError(403, 'No store assigned — ask your business owner to assign a store');
      const store = await loadAssignedStore(req.businessId, storeId);
      const onShelf = String(existing.storeId || '') === String(storeId)
        || itemBelongsToStore(existing, storeId, store);
      if (!onShelf) throw new ApiError(403, 'You can only set the minimum price for items in your store');
    }
    const target = Number(existing.targetPrice) || Number(existing.priceXaf) || 0;
    const previousMinimum = roundMoney(existing.minimumPrice);
    existing.minimumPrice = assertMinimumPrice(req.body?.minimumPrice, target);
    await existing.save();
    if (existing.purchaseId && roundMoney(existing.minimumPrice) !== previousMinimum) {
      await applyPurchasePrices(req.businessId, existing.purchaseId, {
        minimumPrice: existing.minimumPrice
      });
    }
    return res.json({ ok: true, data: existing });
  }

  const body = { ...req.body };
  delete body.business;
  delete body.qty;
  const postedPurchasePrice = body.purchasePrice != null && body.purchasePrice !== ''
    ? Math.round(Number(body.purchasePrice) || 0)
    : null;
  delete body.purchasePrice;
  delete body.purchaseValue;
  if (body.photos) {
    body.photos = await ensureCloudPhotos(body.photos, { businessId: req.businessId });
  }
  delete body.sku;
  delete body.storeNameSnapshot;
  delete body.shipmentNameSnapshot;
  if ('category' in body) body.category = normalizeCategory(body.category, existing.category || 'Clothes');
  if ('group' in body) body.group = normalizeGroup(body.group);
  if (body.group) await rememberInventoryGroup(req.businessId, body.group);
  if (body.category) applyCategoryDefaults(body);
  // Recalculate retail totals from existing on-hand qty when target price changes.
  // Prices are stored in XAF; value = unit target × on-hand qty.
  const onHand = Math.max(Number(existing.qty) || 0, 0);
  if (body.targetPrice != null) {
    const unitXaf = Math.round(Number(body.targetPrice) || 0);
    body.targetPrice = unitXaf;
    body.priceXaf = unitXaf;
    body.value = unitXaf * onHand;
  } else {
    syncItemPricing({ ...body, qty: existing.qty, purchasePrice: existing.purchasePrice });
  }
  if ('minimumPrice' in body || body.targetPrice != null) {
    const nextTarget = body.targetPrice != null
      ? body.targetPrice
      : (Number(existing.targetPrice) || Number(existing.priceXaf) || 0);
    const nextMin = 'minimumPrice' in body ? body.minimumPrice : existing.minimumPrice;
    if (!roleCan(req.businessRole, 'editMinimumPrice')) {
      delete body.minimumPrice;
    } else {
      body.minimumPrice = assertMinimumPrice(nextMin, nextTarget);
    }
  }
  if (body.location !== undefined) {
    await syncItemPlacementFromLocation(req.businessId, body, { existing: existing.toObject() });
  } else if (body.warehouse === undefined && existing.warehouse) {
    body.warehouse = existing.warehouse;
  } else {
    await attachWarehouseFromLocation(req.businessId, body);
  }
  if (isWarehouseWorkerRole(req.businessRole)) {
    await assertWorkerItemAccess(req, { ...existing.toObject(), ...body });
  }
  stampNameSnapshots(body, existing.toObject());

  const fields = [
    'name', 'category', 'group', 'reorder', 'location',
    'storeNameSnapshot', 'shipmentNameSnapshot',
    'targetPrice', 'minimumPrice', 'value', 'priceXaf',
    'supplierId', 'purchaseDate', 'notes', 'photos', 'icon', 'color',
    'storeId', 'warehouse', 'shipment', 'status'
  ];
  for (const key of fields) {
    if (!(key in body)) continue;
    if ((key === 'warehouse' || key === 'shipment') && !body[key]) {
      existing[key] = undefined;
    } else {
      existing[key] = body[key];
    }
  }

  await existing.save();

  const nextTarget = Math.round(Number(existing.targetPrice) || Number(existing.priceXaf) || 0);
  const nextMinimum = roundMoney(existing.minimumPrice);
  const purchasePrices = {};
  if (postedPurchasePrice > 0 && postedPurchasePrice !== Math.round(Number(existing.purchasePrice) || 0)) {
    const qtyOnHand = Math.max(Number(existing.qty) || 0, 0);
    existing.purchasePrice = postedPurchasePrice;
    existing.purchaseValue = postedPurchasePrice * qtyOnHand;
    await existing.save();
    purchasePrices.purchasePrice = postedPurchasePrice;
  }
  if (body.targetPrice != null && nextTarget > 0) purchasePrices.targetPrice = nextTarget;
  if ('minimumPrice' in body) purchasePrices.minimumPrice = nextMinimum;

  if (existing.purchaseId && Object.keys(purchasePrices).length) {
    const purchase = await applyPurchasePrices(req.businessId, existing.purchaseId, purchasePrices);
    if (purchasePrices.purchasePrice) {
      try {
        await commitPurchaseExpenses(req.businessId, purchase ? [purchase] : []);
      } catch (err) {
        console.warn('[finance] item cost sync failed:', err?.message || err);
      }
    }
  }

  res.json({ ok: true, data: existing });
});

export const removeLoose = asyncHandler(async (req, res) => {
  const doc = await Item.findOne({ _id: req.params.id, business: req.businessId });
  if (!doc) throw new ApiError(404, 'Item not found');
  await assertWorkerItemAccess(req, doc);
  const userName = req.userDoc?.name || req.userDoc?.email || 'System';
  const qty = Math.max(Number(doc.qty) || 0, 1);
  await logItemActivity(doc, {
    type: 'outbound',
    qty,
    desc: `Deleted ${qty}× ${doc.name} from inventory`,
    source: 'Inventory',
    userName
  });
  await Item.deleteOne({ _id: doc._id });
  invalidateFinanceSync(req.businessId);
  res.json({ ok: true, message: 'Deleted' });
});

export const removeInventoryStock = asyncHandler(async (req, res) => {
  let result;
  try {
    result = await deleteInventoryStock(req.businessId, req.body.lines, {
      reason: req.body.reason,
      note: req.body.note,
      userName: req.userDoc?.name || req.userDoc?.email || 'Staff',
      assertAccess: (item) => assertWorkerItemAccess(req, item)
    });
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(err.statusCode || 400, err.message);
  }
  invalidateFinanceSync(req.businessId);
  const units = result.units;
  res.json({
    ok: true,
    removed: result.removed,
    units,
    message: units === 1 ? '1 unit deleted' : `${units} units deleted`
  });
});

export const bulkDeleteLoose = asyncHandler(async (req, res) => {
  const ids = req.body.ids || [];
  if (!ids.length) throw new ApiError(400, 'No items selected');
  const items = await Item.find({ _id: { $in: ids }, business: req.businessId });
  for (const item of items) {
    await assertWorkerItemAccess(req, item);
  }
  const userName = req.userDoc?.name || req.userDoc?.email || 'System';
  for (const item of items) {
    const qty = Math.max(Number(item.qty) || 0, 1);
    await logItemActivity(item, {
      type: 'outbound',
      qty,
      desc: `Deleted ${qty}× ${item.name} from inventory`,
      source: 'Inventory',
      userName
    });
  }
  const result = await Item.deleteMany({ _id: { $in: ids }, business: req.businessId });
  invalidateFinanceSync(req.businessId);
  res.json({ ok: true, message: `Deleted ${result.deletedCount} item(s)`, deletedCount: result.deletedCount });
});

/** Apply the same field updates to many items (qty is never changed). */
export const bulkUpdateLoose = asyncHandler(async (req, res) => {
  const ids = req.body.ids || [];
  const updates = { ...(req.body.updates || {}) };
  if (!ids.length) throw new ApiError(400, 'No items selected');
  if (!updates || !Object.keys(updates).length) {
    throw new ApiError(400, 'No fields to update');
  }

  delete updates.qty;
  delete updates.business;
  delete updates._id;
  delete updates.id;
  // Purchase cost stays on Purchases → Finance; never bulk-edit from inventory.
  delete updates.purchasePrice;
  delete updates.purchaseValue;
  delete updates.sku;
  delete updates.storeNameSnapshot;
  delete updates.shipmentNameSnapshot;
  const fullEdit = roleCan(req.businessRole, 'manageInventory') || roleCan(req.businessRole, 'adjustInventory');
  if (!fullEdit) {
    if (!roleCan(req.businessRole, 'editMinimumPrice') || updates.minimumPrice == null) {
      throw new ApiError(403, 'You cannot change these items');
    }
    const minimumPrice = updates.minimumPrice;
    for (const key of Object.keys(updates)) delete updates[key];
    updates.minimumPrice = minimumPrice;
  }
  if ('category' in updates) updates.category = normalizeCategory(updates.category, 'Clothes');
  if ('group' in updates) updates.group = normalizeGroup(updates.group);
  if (updates.category) applyCategoryDefaults(updates);

  const items = await Item.find({ _id: { $in: ids }, business: req.businessId });
  if (!items.length) throw new ApiError(404, 'No matching items found');

  let updatedCount = 0;
  for (const existing of items) {
    await assertWorkerItemAccess(req, existing);
    const body = { ...updates };

    const onHand = Math.max(Number(existing.qty) || 0, 0);
    if (body.targetPrice != null) {
      const unitXaf = Math.round(Number(body.targetPrice) || 0);
      body.targetPrice = unitXaf;
      body.priceXaf = unitXaf;
      body.value = unitXaf * onHand;
    }
    if ('minimumPrice' in body || body.targetPrice != null) {
      const nextTarget = body.targetPrice != null
        ? body.targetPrice
        : (Number(existing.targetPrice) || Number(existing.priceXaf) || 0);
      const nextMin = 'minimumPrice' in body ? body.minimumPrice : existing.minimumPrice;
      if (!roleCan(req.businessRole, 'editMinimumPrice')) {
        delete body.minimumPrice;
      } else if (isStoreStaffLead(req.businessRole)) {
        const storeId = getAssignedStoreId(req.userDoc, req.businessId, req.businessRole);
        const store = storeId ? await loadAssignedStore(req.businessId, storeId) : null;
        const onShelf = storeId && (
          String(existing.storeId || '') === String(storeId)
          || itemBelongsToStore(existing, storeId, store)
        );
        if (!onShelf) throw new ApiError(403, 'You can only set the minimum price for items in your store');
        body.minimumPrice = assertMinimumPrice(nextMin, nextTarget);
      } else {
        body.minimumPrice = assertMinimumPrice(nextMin, nextTarget);
      }
    }

    if (body.location !== undefined) {
      await syncItemPlacementFromLocation(req.businessId, body, { existing: existing.toObject() });
    }

    if (isWarehouseWorkerRole(req.businessRole)) {
      await assertWorkerItemAccess(req, { ...existing.toObject(), ...body });
    }
    stampNameSnapshots(body, existing.toObject());

    const fields = [
      'name', 'category', 'group', 'reorder', 'location',
      'storeNameSnapshot', 'shipmentNameSnapshot',
      'targetPrice', 'minimumPrice', 'value', 'priceXaf',
      'supplierId', 'purchaseDate', 'notes', 'photos', 'icon', 'color',
      'storeId', 'warehouse', 'shipment', 'status'
    ];
    for (const key of fields) {
      if (!(key in body)) continue;
      if ((key === 'warehouse' || key === 'shipment') && !body[key]) {
        existing[key] = undefined;
      } else {
        existing[key] = body[key];
      }
    }
    await existing.save();
    updatedCount += 1;
  }

  res.json({
    ok: true,
    updatedCount,
    message: `Updated ${updatedCount} item${updatedCount !== 1 ? 's' : ''}`
  });
});

export const scanItem = asyncHandler(async (req, res) => {
  const raw = decodeURIComponent(req.params.code || '').trim();
  if (!raw) throw new ApiError(400, 'Code required');

  let code = raw;
  if (raw.includes('afritrade:item/')) {
    code = raw.split('afritrade:item/')[1]?.split(/[?#/]/)[0] || raw;
  } else if (raw.includes('afritrade:bale/')) {
    code = raw.split('afritrade:bale/')[1]?.split(/[?#/]/)[0] || raw;
  }

  const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const skuMatch = new RegExp(`^${escapeRegex(code)}$`, 'i');
  const objectId = isValidId(code) ? code : null;

  const itemQuery = {
    business: req.businessId,
    $or: [{ sku: skuMatch }, { itemId: skuMatch }]
  };
  if (objectId) itemQuery.$or.push({ _id: objectId });

  const candidates = await Item.find(itemQuery).limit(20).lean();
  let item = candidates[0] || null;
  if (candidates.length > 1) {
    const assignedStoreId = getAssignedStoreId(req.userDoc, req.businessId, req.businessRole);
    const whIds = getAssignedWarehouseIds(req.userDoc, req.businessId, req.businessRole);
    if (assignedStoreId) {
      const scoped = await filterItemsForClerk(candidates, req.businessId, assignedStoreId, req.businessRole);
      item = scoped[0] || null;
    } else if (whIds?.length) {
      const scoped = await filterItemsForWarehouseWorker(candidates, req.businessId, whIds, req.businessRole);
      item = scoped[0] || null;
    } else if (objectId) {
      item = candidates.find((row) => String(row._id) === String(objectId)) || candidates[0];
    }
  }
  if (item) {
    const assignedStoreId = getAssignedStoreId(req.userDoc, req.businessId, req.businessRole);
    const whIds = getAssignedWarehouseIds(req.userDoc, req.businessId, req.businessRole);
    if (isStoreScopedRole(req.businessRole) && !assignedStoreId) {
      throw new ApiError(404, 'No product found for this QR code');
    }
    if (whIds !== null && !whIds.length) {
      throw new ApiError(404, 'No product found for this QR code');
    }
    if (assignedStoreId) {
      const scoped = await filterItemsForClerk([item], req.businessId, assignedStoreId, req.businessRole);
      if (!scoped.length) throw new ApiError(404, 'Item not available at your store');
    } else if (whIds?.length) {
      const scoped = await filterItemsForWarehouseWorker([item], req.businessId, whIds, req.businessRole);
      if (!scoped.length) throw new ApiError(404, 'Item not in your assigned warehouses');
    }
    return res.json({ ok: true, matchType: 'item', data: item });
  }

  throw new ApiError(404, 'No product found for this QR code');
});

export const inventoryStats = asyncHandler(async (req, res) => {
  const filter = looseFilter(req.businessId);
  const assignedStoreId = getAssignedStoreId(req.userDoc, req.businessId, req.businessRole);
  const whIds = getAssignedWarehouseIds(req.userDoc, req.businessId, req.businessRole);

  if (assignedStoreId) {
    let data = await Item.find(filter).limit(500).lean();
    data = await filterItemsForClerk(data, req.businessId, assignedStoreId, req.businessRole);
    return res.json({
      ok: true,
      itemCount: data.length,
      totalRecords: data.length,
      looseSkus: data.length,
      lowStock: 0,
      totalValue: 0
    });
  }

  if (isStoreScopedRole(req.businessRole)) {
    return res.json({
      ok: true,
      itemCount: 0,
      totalRecords: 0,
      looseSkus: 0,
      lowStock: 0,
      totalValue: 0
    });
  }

  if (whIds !== null) {
    if (!whIds.length) {
      return res.json({
        ok: true,
        itemCount: 0,
        totalRecords: 0,
        looseSkus: 0,
        lowStock: 0,
        totalValue: 0
      });
    }
    const whScope = await buildWarehouseItemScopeFilter(req.businessId, whIds);
    const scopedFilter = { ...filter, $and: [...(filter.$and || []), whScope] };
    let data = await Item.find(scopedFilter).limit(500).lean();
    data = await filterItemsForWarehouseWorker(data, req.businessId, whIds, req.businessRole);
    return res.json({
      ok: true,
      itemCount: data.length,
      totalRecords: data.length,
      looseSkus: data.length,
      lowStock: 0,
      totalValue: 0
    });
  }

  const [looseCount, looseItems] = await Promise.all([
    Item.countDocuments(filter),
    Item.find(filter).select('targetPrice priceXaf qty').lean()
  ]);

  const totalValue = looseItems.reduce((s, it) => {
    const price = it.targetPrice ?? it.priceXaf ?? 0;
    return s + price * (it.qty || 0);
  }, 0);

  res.json({
    ok: true,
    itemCount: looseCount,
    totalRecords: looseCount,
    looseSkus: looseCount,
    lowStock: 0,
    totalValue
  });
});

export const listLocations = asyncHandler(async (req, res) => {
  const assignedStoreId = getAssignedStoreId(req.userDoc, req.businessId, req.businessRole);
  const whIds = getAssignedWarehouseIds(req.userDoc, req.businessId, req.businessRole);

  if (assignedStoreId) {
    const names = await clerkLocationNames(req.businessId, assignedStoreId);
    if (req.query.grouped === 'true') {
      return res.json({
        ok: true,
        groups: [{ label: 'Your store', items: names.map((name) => ({ name, type: 'store' })) }]
      });
    }
    return res.json({ ok: true, data: names });
  }

  if (whIds !== null) {
    const warehouses = await loadAssignedWarehouses(req.businessId, whIds);
    if (req.query.grouped === 'true') {
      return res.json({
        ok: true,
        groups: [
          {
            label: 'Your warehouses',
            items: warehouses.map((w) => ({
              id: String(w._id),
              name: warehouseDisplayName(w),
              type: 'warehouse'
            }))
          }
        ]
      });
    }
    return res.json({
      ok: true,
      data: warehouses.map((w) => warehouseDisplayName(w)).filter(Boolean)
    });
  }

  const warehouses = await Warehouse.find({ business: req.businessId }).select('name location _id');
  const storeDocs = await Store.find({ business: req.businessId, active: { $ne: false } })
    .select('name city locationToken storeId')
    .lean();
  const items = await Item.distinct('location', { business: req.businessId, location: { $ne: '' } });

  if (req.query.grouped === 'true') {
    const warehouseItems = warehouses.map((w) => ({
      id: w._id.toString(),
      name: w.name,
      type: 'warehouse'
    }));

    const storeLabelSet = new Set(storeDocs.map((s) => locationLabelForStore(s)));
    // Only canonical store labels — do not also add bare store.name (duplicates like
    // "Yaounde Store" + "Yaounde Store — Yaounde").
    items.forEach((n) => {
      const matched = storeDocs.find(
        (s) => n === locationLabelForStore(s) || n === String(s.name || '').trim()
      );
      if (matched) storeLabelSet.add(locationLabelForStore(matched));
    });
    const storeItems = [...storeLabelSet]
      .filter(Boolean)
      .sort()
      .map((name) => ({ name, type: 'store' }));

    const otherNames = new Set();
    items.forEach((n) => {
      if (isTransitLocation(n)) return;
      const isWarehouse = warehouseItems.some((w) => w.name === n);
      const isStore =
        storeLabelSet.has(n) ||
        storeDocs.some((s) => n === String(s.name || '').trim() || n === locationLabelForStore(s));
      if (!isWarehouse && !isStore) otherNames.add(n);
    });

    const groups = [
      { label: 'Warehouses', items: warehouseItems },
      { label: 'Stores', items: storeItems }
    ];
    const customItems = [...otherNames].sort().map((name) => ({ name, type: 'custom' }));
    if (customItems.length) {
      groups.push({ label: '', items: customItems });
    }

    return res.json({ ok: true, groups });
  }

  const names = new Set();
  warehouses.forEach((w) => {
    if (w.name) names.add(w.name);
  });
  storeDocs.forEach((s) => {
    names.add(locationLabelForStore(s));
  });
  items.forEach((n) => {
    const matchedStore = storeDocs.find(
      (s) => n === locationLabelForStore(s) || n === String(s.name || '').trim()
    );
    if (matchedStore) {
      names.add(locationLabelForStore(matchedStore));
      return;
    }
    if (isTransitLocation(n)) return;
    names.add(n);
  });
  res.json({ ok: true, data: [...names].filter((n) => !isTransitLocation(n)).sort() });
});

export const listSuppliersForPicker = asyncHandler(async (req, res) => {
  const data = await Supplier.find({ business: req.businessId }).sort({ name: 1 });
  res.json({ ok: true, data });
});

/** Legacy resource controllers */
export const itemCtrl = createResourceController(Item, {
  idField: 'sku',
  idPrefix: 'SKU',
  searchFields: ['name', 'sku', 'category'],
  beforeCreate: async (data, req) => {
    await enforceInventoryItemLimit(req.businessId, Item);
    data.createdBy = req.userDoc._id;
    delete data.sku;
    delete data.storeNameSnapshot;
    delete data.shipmentNameSnapshot;
    applyCategoryDefaults(data);
    data.sku = await generateCategorySku(req.businessId, data.category || 'Clothes');
    stampNameSnapshots(data, null);
    syncItemPricing(data);
  }
});

export const warehouseCtrl = createResourceController(Warehouse, {
  searchFields: ['name', 'location', 'code']
});

export const transferStock = asyncHandler(async (req, res) => {
  const { itemId, sku, qty, fromWarehouse, toWarehouse, fromBale, toBale, notes } = req.body;
  if (!qty || qty < 1) throw new ApiError(400, 'Invalid quantity');

  let item = itemId ? await Item.findOne({ _id: itemId, business: req.businessId }) : null;
  if (!item && sku) item = await Item.findOne({ sku, business: req.businessId });
  if (!item) throw new ApiError(404, 'Item not found');
  if (item.qty < qty) throw new ApiError(400, 'Insufficient stock');

  item.qty -= qty;
  if (toWarehouse) item.warehouse = toWarehouse;
  if (toBale) item.bale = toBale;
  await item.save();

  const { StockMovement } = await import('../models/Warehouse.js');
  const movement = await StockMovement.create({
    business: req.businessId,
    type: 'transfer',
    fromWarehouse,
    toWarehouse,
    fromBale,
    toBale,
    item: item._id,
    sku: item.sku,
    qty,
    notes,
    performedBy: req.userDoc._id
  });

  res.json({ ok: true, data: movement, item });
});

export const inventorySummary = asyncHandler(async (req, res) => {
  const filter = looseFilter(req.businessId);
  const whIds = getAssignedWarehouseIds(req.userDoc, req.businessId, req.businessRole);

  if (whIds !== null) {
    if (!whIds.length) {
      return res.json({ ok: true, totalQty: 0, totalValue: 0, lowStock: 0, itemCount: 0 });
    }
    const whScope = await buildWarehouseItemScopeFilter(req.businessId, whIds);
    filter.$and = [...(filter.$and || []), whScope];
    let items = await Item.find(filter).lean();
    items = await filterItemsForWarehouseWorker(items, req.businessId, whIds, req.businessRole);
    const totalQty = items.reduce((s, i) => s + i.qty, 0);
    const totalValue = items.reduce(
      (s, i) => s + (Number(i.targetPrice ?? i.priceXaf) || 0) * (Number(i.qty) || 0),
      0
    );
    return res.json({
      ok: true,
      totalQty,
      totalValue,
      lowStock: 0,
      itemCount: items.length
    });
  }

  const items = await Item.find(filter);
  const totalQty = items.reduce((s, i) => s + i.qty, 0);
  const totalValue = items.reduce(
    (s, i) => s + (Number(i.targetPrice ?? i.priceXaf) || 0) * (Number(i.qty) || 0),
    0
  );
  res.json({
    ok: true,
    totalQty,
    totalValue,
    lowStock: 0,
    itemCount: items.length
  });
});
