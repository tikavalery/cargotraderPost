import Item from '../models/Item.js';
import { Warehouse } from '../models/Warehouse.js';
import Shipment from '../models/Shipment.js';
import Store from '../models/Store.js';
import FinanceEntry from '../models/FinanceEntry.js';
import PosTransaction from '../models/PosTransaction.js';
import { ensureFinanceSynced, invalidateFinanceSync } from './financeSync.service.js';
import { getDashboard } from './financeAggregation.service.js';
import { batchWarehouseStockCounts, findWarehouseByNameLocation, findWarehouseForLocation, flagForCountry } from '../utils/warehouseHelpers.js';
import { applyLiveItemCounts, isTransitLocation, itemIsOnShipment } from '../utils/inventoryLocationHelpers.js';
import { locationLabelForStore, matchesStoreLocation, netPosSaleAmount } from '../utils/posHelpers.js';
import { fromXaf, fmtCurrency, rangeToDateBounds, toBusinessObjectId } from '../utils/financeHelpers.js';

const CATEGORY_COLORS = ['#E85D26', '#1A3C5E', '#F5A623', '#8A97A8'];
const EXPENSE_SEGMENT_COLORS = ['#E85D26', '#1A3C5E', '#F5A623', '#16A085', '#9B59B6', '#8A97A8'];

function looseFilter(businessId) {
  return { business: toBusinessObjectId(businessId), status: { $nin: ['Sold', 'Returned'] } };
}

function placementId(value) {
  if (value == null || value === '') return '';
  if (typeof value === 'object') return String(value._id || value.id || '');
  return String(value);
}

/** Same stock rows the Individual Items page lists: on hand, not returned, not bale stock. */
function individualItemsFilter(businessId) {
  return {
    business: toBusinessObjectId(businessId),
    status: { $ne: 'Returned' },
    qty: { $gt: 0 },
    $or: [{ bale: null }, { bale: { $exists: false } }]
  };
}

function matchStoreForItem(item, stores, warehouses) {
  const storeId = String(item.storeId || '').trim();
  if (storeId) {
    const byId = stores.find((store) => String(store.storeId) === storeId);
    if (byId) return byId;
  }
  const loc = String(item.location || '').trim();
  if (!loc) return null;
  const exact = stores.find(
    (store) => loc === locationLabelForStore(store) || loc === String(store.name || '').trim()
  );
  if (exact) return exact;
  if (findWarehouseByNameLocation(warehouses, loc)) return null;
  return stores.find((store) => matchesStoreLocation(loc, store.storeId, store)) || null;
}

/** Distinct warehouses, stores, and shipments that currently hold Individual Items stock. */
function countStockLocations(items, warehouses, stores) {
  const warehouseIds = new Set();
  const storeIds = new Set();
  const shipmentIds = new Set();
  const otherIds = new Set();

  for (const item of items) {
    if (!(Number(item.qty) > 0) || item.bale) continue;

    if (itemIsOnShipment(item) || isTransitLocation(item.location)) {
      const shipmentId = placementId(item.shipment);
      shipmentIds.add(shipmentId || `loc:${String(item.location || 'On Transit').trim().toLowerCase()}`);
      continue;
    }

    const warehouseId = placementId(item.warehouse);
    const storeTagged = Boolean(String(item.storeId || '').trim()) || item.status === 'In Store';
    if (storeTagged && !warehouseId) {
      const store = matchStoreForItem(item, stores, warehouses);
      const storeKey = store
        ? String(store.storeId || store._id)
        : String(item.storeId || '').trim() || `loc:${String(item.location || 'store').trim().toLowerCase()}`;
      storeIds.add(storeKey);
      continue;
    }

    if (warehouseId) {
      warehouseIds.add(warehouseId);
      continue;
    }

    const store = matchStoreForItem(item, stores, warehouses);
    if (store) {
      storeIds.add(String(store.storeId || store._id));
      continue;
    }

    const loc = String(item.location || '').trim();
    if (!loc) continue;
    const warehouse = findWarehouseByNameLocation(warehouses, loc) || findWarehouseForLocation(warehouses, loc);
    if (warehouse) {
      warehouseIds.add(String(warehouse._id));
      continue;
    }
    otherIds.add(loc.toLowerCase());
  }

  return {
    warehouseLocationCount: warehouseIds.size,
    storeLocationCount: storeIds.size,
    shipmentLocationCount: shipmentIds.size,
    otherLocationCount: otherIds.size,
    locationCount: warehouseIds.size + storeIds.size + shipmentIds.size + otherIds.size
  };
}

/** Cost of the units still on hand. A purchase delete removes this cost from the total. */
function onHandInventoryValueXaf(item) {
  const qty = Math.max(Number(item?.qty) || 0, 0);
  if (!qty) return 0;
  const unitCost = Number(item.purchasePrice) || 0;
  if (unitCost > 0) return unitCost * qty;
  const stored = Number(item.purchaseValue) || 0;
  if (stored > 0) return stored;
  const target = Number(item.targetPrice) || Number(item.priceXaf) || 0;
  return target * qty;
}

function aggregateCategories(categoryGroups) {
  const merged = {};
  categoryGroups.forEach((g) => {
    const name = g._id || 'Other';
    const key = ['Bags', 'Accessories', 'Other'].includes(name) ? 'Bags + Other' : name;
    merged[key] = (merged[key] || 0) + (g.units || 0);
  });

  const totalUnits = Object.values(merged).reduce((s, v) => s + v, 0) || 1;
  return Object.entries(merged)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([name, units], i) => ({
      name,
      pct: Math.round((units / totalUnits) * 100),
      units,
      color: CATEGORY_COLORS[i % CATEGORY_COLORS.length]
    }));
}

function sumGroup(rows, valueFn) {
  return rows.reduce(
    (acc, row) => {
      acc.totalXaf += valueFn(row) || 0;
      acc.count += 1;
      return acc;
    },
    { totalXaf: 0, count: 0 }
  );
}

export async function getDashboardSummary(businessId, { financePeriod = 'ytd', currency = 'XAF', start, end } = {}) {
  await ensureFinanceSynced(businessId);
  const bounds = rangeToDateBounds(financePeriod, start, end);
  const createdWindow = bounds ? { createdAt: bounds } : {};
  const dateWindow = bounds ? { date: bounds } : {};

  const [items, warehouses, stores, stockItems, shipments, activeList, allShipmentsForLanded, periodRevenue, periodPos, financeData] =
    await Promise.all([
      // Current stock on hand. The date filter does not drop units that are still in a warehouse.
      Item.find(looseFilter(businessId)).lean(),
      Warehouse.find({ business: businessId }).lean(),
      Store.find({ business: businessId, active: { $ne: false } }).select('name city locationToken storeId').lean(),
      Item.find(individualItemsFilter(businessId)).select('qty location status warehouse storeId shipment bale').lean(),
      Shipment.find({ business: businessId, ...createdWindow }).lean(),
      Shipment.find({
        business: businessId,
        ...createdWindow,
        $or: [
          { mode: 'active' },
          { status: { $nin: ['Delivered', 'Closed', 'Cancelled', 'Offloaded'] } }
        ]
      })
        .sort({ updatedAt: -1 })
        .limit(6)
        .lean(),
      Shipment.find({ business: businessId, ...createdWindow })
        .select('goodsCost shippingCost dutiesCost')
        .limit(200)
        .lean(),
      FinanceEntry.find({
        business: businessId,
        type: 'revenue',
        source: 'POS',
        ...dateWindow
      }).lean(),
      PosTransaction.find({
        business: businessId,
        paymentStatus: 'paid',
        ...dateWindow
      })
        .select('total refundedTotal status')
        .lean(),
      getDashboard(businessId, { period: financePeriod, range: financePeriod, start, end, currency })
    ]);

  const uniqueItemKeys = new Set();
  for (const item of items) {
    const name = String(item.name || '').trim().toLowerCase();
    const sku = String(item.sku || '').trim().toLowerCase();
    uniqueItemKeys.add(`${name}\0${sku}`);
  }

  const itemStats = [
    {
      itemCount: items.length,
      uniqueItemCount: uniqueItemKeys.size,
      totalUnits: items.reduce((sum, item) => sum + Math.max(Number(item.qty) || 0, 0), 0),
      totalValueXaf: items.reduce((s, it) => s + onHandInventoryValueXaf(it), 0)
    }
  ];

  const catMap = {};
  for (const it of items) {
    const cat = it.category || 'Other';
    catMap[cat] = (catMap[cat] || 0) + (it.qty || 1);
  }
  const categoryGroups = Object.entries(catMap)
    .map(([_id, units]) => ({ _id, units }))
    .sort((a, b) => b.units - a.units)
    .slice(0, 20);

  const statusMap = {};
  for (const s of shipments) {
    const st = s.status || 'Unknown';
    statusMap[st] = (statusMap[st] || 0) + 1;
  }
  const shipmentStats = Object.entries(statusMap).map(([_id, count]) => ({ _id, count }));

  const landedSample = allShipmentsForLanded
    .filter((sh) => (sh.goodsCost || 0) + (sh.shippingCost || 0) + (sh.dutiesCost || 0) > 0)
    .slice(0, 100);

  const periodRevenueStats = [sumGroup(periodRevenue, (e) => e.amountXaf || 0)];
  const periodPosNet = periodPos
    .map((txn) => netPosSaleAmount(txn))
    .filter((amount) => amount > 0);
  const periodPosStats = [
    {
      totalXaf: periodPosNet.reduce((sum, amount) => sum + amount, 0),
      count: periodPosNet.length
    }
  ];

  const stockByWh = await batchWarehouseStockCounts(businessId, warehouses);
  const stockLocations = countStockLocations(stockItems, warehouses, stores);
  const stats = itemStats[0] || { itemCount: 0, uniqueItemCount: 0, totalUnits: 0, totalValueXaf: 0 };
  const totalValueXaf = stats.totalValueXaf || 0;
  const inventoryValueUsd = Math.round(fromXaf(totalValueXaf, 'USD'));
  const inventoryValueFmt = fmtCurrency(currency, totalValueXaf);
  const itemCount = stats.itemCount || 0;
  const uniqueItemCount = stats.uniqueItemCount || 0;
  const totalUnits = stats.totalUnits || 0;

  const warehouseRows = warehouses.map((w) => {
    const counts = stockByWh[String(w._id)] || { itemsCount: 0 };
    return {
      id: w.warehouseId || String(w._id),
      name: w.name,
      country: w.country || 'Cameroon',
      flag: w.flag || flagForCountry(w.country),
      itemsCount: counts.itemsCount
    };
  });

  const statusCounts = Object.fromEntries(shipmentStats.map((s) => [s._id || 'Unknown', s.count]));
  const inTransitCount = (statusCounts['In Transit'] || 0) + (statusCounts.Delayed || 0);
  const delayedCount = statusCounts.Delayed || 0;
  // Same item count the Shipments table shows. Do not sum warehouse or store quantities.
  const transitStatuses = new Set(['In Transit', 'Active', 'Delayed']);
  const transitShipments = shipments.filter((s) => transitStatuses.has(s.status));
  await applyLiveItemCounts(businessId, transitShipments);
  const itemsInTransit = transitShipments.reduce(
    (sum, s) => sum + Math.max(0, Number(s.items) || 0),
    0
  );
  const arrivedCount = statusCounts.Arrived || 0;
  const activeCount = activeList.length;

  const shipmentList = activeList.map((s) => ({
    id: s.shipmentId,
    origin: s.origin,
    destination: s.dest,
    originFlag: s.originFlag || '🇨🇳',
    destFlag: s.destFlag || '🇨🇲',
    status: s.status,
    eta: s.eta || '—',
    routeLabel: `${s.originFlag || '🇨🇳'} ${s.origin} → ${s.destFlag || '🇨🇲'} ${s.dest}`
  }));

  const avgLandedXaf = landedSample.length
    ? Math.round(
        landedSample.reduce(
          (s, sh) => s + (sh.goodsCost || 0) + (sh.shippingCost || 0) + (sh.dutiesCost || 0),
          0
        ) / landedSample.length
      )
    : 0;
  const avgLandedUsd = Math.round(fromXaf(avgLandedXaf, 'USD'));
  const avgLandedFmt = fmtCurrency(currency, avgLandedXaf);

  const financePeriodXaf = periodRevenueStats[0]?.totalXaf || 0;
  const financePeriodCount = periodRevenueStats[0]?.count || 0;
  const posPeriodXaf = periodPosStats[0]?.totalXaf || 0;
  const posPeriodCount = periodPosStats[0]?.count || 0;
  const todayTotalXaf = posPeriodCount > 0 ? posPeriodXaf : financePeriodXaf;
  const todayTxnCount = posPeriodCount > 0 ? posPeriodCount : financePeriodCount;
  const todaySalesFmt = fmtCurrency(currency || 'USD', todayTotalXaf);
  const { kpis, revenueBySource, expenseByCategory, cashFlow, plSummary } = financeData;

  return {
    kpis: {
      inventoryValueUsd,
      inventoryValue: fromXaf(totalValueXaf, currency),
      inventoryValueFmt,
      inventoryTrendPct: null,
      itemsInTransit,
      shipmentsInTransit: transitShipments.length,
      transitOnTime: Math.max(0, inTransitCount - delayedCount),
      transitDelayed: delayedCount,
      todaySalesUsd: Math.round(fromXaf(todayTotalXaf, 'USD')),
      todaySales: fromXaf(todayTotalXaf, currency),
      todaySalesFmt,
      todaySalesXaf: todayTotalXaf,
      todayTxnCount,
      netProfitUsd: fromXaf(kpis.profitXaf || 0, 'USD'),
      netProfitFmt: kpis.profit,
      netProfitMarginPct: kpis.marginPct
    },
    inventory: {
      totalItems: itemCount,
      totalRecords: itemCount,
      uniqueItemCount,
      totalUnits,
      warehouseCount: warehouses.length,
      warehouseLocationCount: stockLocations.warehouseLocationCount,
      storeLocationCount: stockLocations.storeLocationCount,
      shipmentLocationCount: stockLocations.shipmentLocationCount,
      otherLocationCount: stockLocations.otherLocationCount,
      locationCount: stockLocations.locationCount,
      totalValueUsd: inventoryValueUsd,
      totalValue: fromXaf(totalValueXaf, currency),
      totalValueFmt: inventoryValueFmt,
      byCategory: aggregateCategories(categoryGroups)
    },
    warehouses: warehouseRows,
    shipping: {
      shipments: shipmentList,
      stats: {
        active: activeCount,
        delayed: delayedCount,
        arrived: arrivedCount,
        avgLandedUsd,
        avgLandedFmt
      }
    },
    finance: {
      period: financePeriod,
      revenue: kpis.revenue,
      revenueXaf: kpis.revenueXaf,
      expenses: kpis.expenses,
      expensesXaf: kpis.expensesXaf,
      profit: kpis.profit,
      profitXaf: kpis.profitXaf,
      revenueTxnCount: kpis.revenueTxnCount,
      topExpenseCategory: kpis.topExpenseCategory,
      marginPct: kpis.marginPct,
      revenueBySource: (revenueBySource || []).slice(0, 4),
      expenseByCategory: (expenseByCategory || []).slice(0, 4).map((c, i) => ({
        ...c,
        color: EXPENSE_SEGMENT_COLORS[i % EXPENSE_SEGMENT_COLORS.length]
      })),
      cashFlow: {
        inXaf: cashFlow?.inXaf || 0,
        outXaf: cashFlow?.outXaf || 0,
        netXaf: cashFlow?.netXaf || 0,
        inFmt: cashFlow?.inFmt || '—',
        outFmt: cashFlow?.outFmt || '—',
        netFmt: cashFlow?.netFmt || '—',
        transactions: (cashFlow?.recentTransactions || []).slice(0, 3)
      },
      plSummary: plSummary || null
    },
    badges: {
      inventoryLowStock: 0
    }
  };
}

export async function refreshDashboardSummary(businessId, options = {}) {
  invalidateFinanceSync(businessId);
  await ensureFinanceSynced(businessId, { force: true });
  return getDashboardSummary(businessId, options);
}
