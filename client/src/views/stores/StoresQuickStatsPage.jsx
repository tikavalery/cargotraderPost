import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { usePosStore } from '../../context/PosStoreContext';
import { useStores } from '../../hooks/useStores';
import { usePermissions } from '../../hooks/usePermissions';
import { useT } from '../../i18n/LanguageContext';
import { posApi, storesApi } from '../../services/posApi';
import QuickStatsShell from '../../components/common/QuickStatsShell';
import { CategoryFilterOptions } from '../../components/inventory/CategorySelectOptions';
import { formatXaf } from '../../utils/format';
import {
  DEFAULT_TXN_SORT,
  TXN_DATE_FILTERS,
  TXN_PAYMENT_FILTERS,
  TXN_SORT_OPTIONS,
  TXN_STATUS_FILTERS,
  txnListQuery,
  txnMatchesCategory
} from '../../constants/transactionFilters';

function currentShelfTotals(payload) {
  const items = Array.isArray(payload?.items)
    ? payload.items
    : Array.isArray(payload?.data)
      ? payload.data
      : null;
  if (!items) return payload?.summary || { itemsCount: 0, valueXaf: 0, skuCount: 0 };
  return {
    skuCount: items.length,
    itemsCount: items.reduce((sum, item) => sum + (Number(item.qty) || 0), 0),
    valueXaf: items.reduce((sum, item) => {
      const qty = Number(item.qty) || 0;
      const unit = Number(item.targetPrice) || Number(item.priceXaf) || 0;
      if (unit) return sum + unit * qty;
      return sum + (Number(item.value) || 0);
    }, 0)
  };
}

function highestTotalTransaction(rows) {
  let lead = null;
  for (const row of rows) {
    if (!lead || (Number(row.total) || 0) > (Number(lead.total) || 0)) lead = row;
  }
  return lead;
}

/** Sale still kept after refunds. A full return contributes nothing. */
function netSaleAmount(row) {
  if (!row || row.status === 'voided') return 0;
  const total = Number(row.total) || 0;
  const refunded = Number(row.refundedTotal) || 0;
  return Math.max(0, total - refunded);
}

function isSameDay(value, now = new Date()) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return false;
  return (
    date.getFullYear() === now.getFullYear()
    && date.getMonth() === now.getMonth()
    && date.getDate() === now.getDate()
  );
}

async function loadMatchingTransactions(query) {
  const pageSize = 500;
  const collected = [];
  let page = 1;
  let total = 0;
  let cashiers = [];
  do {
    const res = await posApi.transactions({ ...query, page, limit: pageSize });
    const chunk = res.data?.data || [];
    total = Number(res.data?.pagination?.total ?? chunk.length);
    if (page === 1) {
      cashiers = Array.isArray(res.data?.meta?.cashiers) ? res.data.meta.cashiers : [];
    }
    collected.push(...chunk);
    if (!chunk.length) break;
    page += 1;
  } while (collected.length < total && page <= 10);
  return { transactions: collected, total, cashiers };
}

export default function StoresQuickStatsPage() {
  const t = useT();
  const { isInventoryController } = usePermissions();
  const { user } = useAuth();
  const { stores: posStores, storeId: lockedStoreId, storeLocked } = usePosStore();
  const { stores, meta, loading: storesLoading } = useStores();
  const [datePreset, setDatePreset] = useState('ytd');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [storeFilter, setStoreFilter] = useState('');
  const [status, setStatus] = useState('');
  const [payment, setPayment] = useState('');
  const [category, setCategory] = useState('');
  const [cashier, setCashier] = useState('');
  const [sort, setSort] = useState(DEFAULT_TXN_SORT);
  const [transactions, setTransactions] = useState([]);
  const [txTotalCount, setTxTotalCount] = useState(0);
  const [cashiers, setCashiers] = useState([]);
  const [txLoading, setTxLoading] = useState(true);
  const [today, setToday] = useState({ count: 0, total: 0, units: 0 });
  const [inventory, setInventory] = useState({ itemsCount: 0, valueXaf: 0, skuCount: 0 });
  const [enrichLoading, setEnrichLoading] = useState(true);

  const storeOptions = posStores.length ? posStores : stores;
  const scopedStoreId = storeLocked ? (lockedStoreId || '') : storeFilter;

  useEffect(() => {
    if (storeLocked && lockedStoreId) setStoreFilter(lockedStoreId);
  }, [storeLocked, lockedStoreId]);

  useEffect(() => {
    if (isInventoryController) {
      setTransactions([]);
      setTxTotalCount(0);
      setCashiers([]);
      setTxLoading(false);
      return undefined;
    }
    let cancelled = false;
    const query = txnListQuery({
      storeId: scopedStoreId,
      status,
      payment,
      cashier,
      category,
      sort,
      datePreset,
      customFrom,
      customTo,
      page: 1,
      limit: 500
    });
    setTxLoading(true);
    loadMatchingTransactions(query)
      .then((result) => {
        if (cancelled) return;
        setTransactions(result.transactions);
        setTxTotalCount(result.total);
        setCashiers(result.cashiers);
      })
      .catch(() => {
        if (cancelled) return;
        setTransactions([]);
        setTxTotalCount(0);
        setCashiers([]);
      })
      .finally(() => {
        if (!cancelled) setTxLoading(false);
      });
    return () => { cancelled = true; };
  }, [isInventoryController, scopedStoreId, status, payment, cashier, category, sort, datePreset, customFrom, customTo]);

  useEffect(() => {
    if (!cashier || !cashiers.length) return;
    const known = cashiers.some((name) => String(name || '').trim() === cashier)
      || transactions.some((row) => String(row.cashierName || '').trim() === cashier);
    if (!known) setCashier('');
  }, [cashier, cashiers, transactions]);

  const scopedStores = useMemo(() => {
    const source = stores.length ? stores : storeOptions;
    if (!scopedStoreId) return source;
    return source.filter((store) => (store.storeId || store.id) === scopedStoreId);
  }, [stores, storeOptions, scopedStoreId]);

  useEffect(() => {
    let cancelled = false;
    const storeIds = scopedStores.map((store) => store.storeId || store.id).filter(Boolean);
    (async () => {
      if (!storeIds.length) {
        setToday({ count: 0, total: 0, units: 0 });
        setInventory({ itemsCount: 0, valueXaf: 0, skuCount: 0 });
        setEnrichLoading(false);
        return;
      }
      setEnrichLoading(true);
      try {
        const todayResults = isInventoryController
          ? []
          : await Promise.all(
          storeIds.map((id) =>
            posApi.todayStats(id)
              .then((r) => r.data?.data || r.data || {})
              .catch(() => ({}))
          )
        );
        if (cancelled) return;
        setToday({
          count: todayResults.reduce((sum, row) => sum + (Number(row.count) || 0), 0),
          total: todayResults.reduce((sum, row) => sum + (Number(row.total) || 0), 0),
          units: todayResults.reduce((sum, row) => sum + (Number(row.units) || 0), 0)
        });

        const invResults = await Promise.all(
          storeIds.slice(0, 12).map((id) =>
            storesApi.inventory(id, category ? { category } : undefined)
              .then((r) => currentShelfTotals(r.data))
              .catch(() => ({}))
          )
        );
        if (cancelled) return;
        setInventory({
          itemsCount: invResults.reduce((sum, row) => sum + (Number(row.itemsCount) || 0), 0),
          valueXaf: invResults.reduce((sum, row) => sum + (Number(row.valueXaf) || 0), 0),
          skuCount: invResults.reduce((sum, row) => sum + (Number(row.skuCount) || 0), 0)
        });
      } finally {
        if (!cancelled) setEnrichLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [isInventoryController, scopedStores, category]);

  const visibleTransactions = useMemo(
    () => (category ? transactions.filter((row) => txnMatchesCategory(row, category)) : transactions),
    [transactions, category]
  );
  const txStats = useMemo(() => {
    const total = visibleTransactions.reduce((sum, row) => sum + (Number(row.total) || 0), 0);
    const netTotal = visibleTransactions.reduce((sum, row) => sum + netSaleAmount(row), 0);
    const units = visibleTransactions.reduce((sum, row) => sum + (Number(row.itemCount) || 0), 0);
    const todayRows = visibleTransactions.filter((row) => isSameDay(row.date || row.createdAt));
    const todayTotal = todayRows.reduce((sum, row) => sum + netSaleAmount(row), 0);
    const todayUnits = todayRows.reduce((sum, row) => sum + (Number(row.itemCount) || 0), 0);
    const returnedRows = visibleTransactions.filter(
      (row) => row.status === 'returned' || row.status === 'partially_returned'
    );
    const refundTotal = returnedRows.reduce((sum, row) => sum + (Number(row.refundedTotal) || 0), 0);
    const partialReturns = returnedRows.filter((row) => row.status === 'partially_returned').length;
    const matched = visibleTransactions.length < transactions.length
      ? visibleTransactions.length
      : (txTotalCount || visibleTransactions.length);
    return {
      txCount: visibleTransactions.length,
      txMatched: matched,
      txTotal: total,
      txNet: netTotal,
      units,
      avgTicket: visibleTransactions.length ? Math.round(total / visibleTransactions.length) : 0,
      returnsCount: returnedRows.length,
      partialReturns,
      refundTotal,
      todayCount: todayRows.length,
      todayTotal,
      todayUnits,
      lead: highestTotalTransaction(visibleTransactions)
    };
  }, [visibleTransactions, transactions.length, txTotalCount]);

  const narrowSaleFilters = Boolean(status || payment || cashier || category || datePreset !== 'all');
  const todayView = narrowSaleFilters
    ? { count: txStats.todayCount, total: txStats.todayTotal, units: txStats.todayUnits }
    : today;

  const selectedStore = storeOptions.find((store) => (store.storeId || store.id) === scopedStoreId);
  const dateOption = TXN_DATE_FILTERS.find((option) => option.value === datePreset);
  const statusOption = TXN_STATUS_FILTERS.find((option) => option.value === status);
  const paymentOption = TXN_PAYMENT_FILTERS.find((option) => option.value === payment);
  const sortOption = TXN_SORT_OPTIONS.find((option) => option.value === sort);
  const customLabel = [customFrom, customTo].filter(Boolean).join(' – ');

  const chips = [];
  if (datePreset !== 'all') {
    chips.push({
      id: 'date',
      label: datePreset === 'custom' && customLabel ? customLabel : t(dateOption?.label || 'All dates'),
      clear: () => {
        setDatePreset('all');
        setCustomFrom('');
        setCustomTo('');
      }
    });
  }
  if (!storeLocked && scopedStoreId) {
    chips.push({
      id: 'store',
      label: selectedStore?.name || scopedStoreId,
      clear: () => setStoreFilter('')
    });
  }
  if (status) {
    chips.push({
      id: 'status',
      label: t(statusOption?.label || status),
      clear: () => setStatus('')
    });
  }
  if (payment) {
    chips.push({
      id: 'payment',
      label: t(paymentOption?.label || payment),
      clear: () => setPayment('')
    });
  }
  if (category) {
    chips.push({
      id: 'category',
      label: t(category),
      clear: () => setCategory('')
    });
  }
  if (cashier) {
    chips.push({
      id: 'cashier',
      label: cashier,
      clear: () => setCashier('')
    });
  }
  if (sort !== DEFAULT_TXN_SORT) {
    chips.push({
      id: 'sort',
      label: t(sortOption?.label || 'Sort by'),
      clear: () => setSort(DEFAULT_TXN_SORT)
    });
  }

  const filtersActive = chips.length > 0;
  const clearFilters = () => {
    setDatePreset('all');
    setCustomFrom('');
    setCustomTo('');
    if (!storeLocked) setStoreFilter('');
    setStatus('');
    setPayment('');
    setCategory('');
    setCashier('');
    setSort(DEFAULT_TXN_SORT);
  };

  const reportNote = chips.map((chip) => chip.label).join(' · ');
  const salesLabel = datePreset === 'all' ? "Today's Sales" : (dateOption?.label || 'Sales');
  const salesValue = datePreset === 'all' ? todayView.total : txStats.txNet;
  const salesCount = datePreset === 'all' ? todayView.count : txStats.txCount;
  const salesUnits = datePreset === 'all' ? todayView.units : txStats.units;
  const storeCount = scopedStoreId ? 1 : (meta.storeCount || stores.length);
  const activeCount = scopedStoreId
    ? (selectedStore?.active === false ? 0 : 1)
    : (meta.activeCount || 0);
  const cityLabel = scopedStoreId
    ? (selectedStore?.city || '1 city')
    : `${meta.cityCount || 0} cities`;
  const cashierOptions = useMemo(() => {
    const names = new Set();
    cashiers.forEach((name) => {
      const clean = String(name || '').trim();
      if (clean) names.add(clean);
    });
    transactions.forEach((row) => {
      const clean = String(row.cashierName || '').trim();
      if (clean) names.add(clean);
    });
    if (cashier) names.add(cashier);
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [cashiers, transactions, cashier]);
  const leadBits = [txStats.lead?.transactionId, txStats.lead?.storeName || txStats.lead?.customerName]
    .filter(Boolean);

  const loading = storesLoading || txLoading || enrichLoading;
  const businessName = user?.businessName || 'CargoTrader';

  const sections = [
    {
      label: 'Stores Overview',
      kpis: [
        {
          label: 'Stores',
          value: storeCount,
          footer: `${activeCount} active · ${cityLabel}`,
          accent: 'var(--primary)',
          icon: 'fa-store',
          iconBg: 'rgba(232,93,38,0.12)'
        },
        {
          label: salesLabel,
          value: formatXaf(salesValue),
          footer: `${salesCount} transactions · ${salesUnits} units`,
          accent: 'var(--success)',
          icon: 'fa-cash-register',
          iconBg: 'rgba(46,204,113,0.12)'
        },
        {
          label: 'Shelf Inventory',
          value: inventory.skuCount.toLocaleString('en-US'),
          footer: `${inventory.itemsCount.toLocaleString('en-US')} units · ${formatXaf(inventory.valueXaf)}`,
          accent: 'var(--secondary)',
          icon: 'fa-boxes',
          iconBg: 'rgba(26,60,94,0.1)'
        },
        {
          label: 'Returns',
          value: txStats.returnsCount,
          footer: txStats.partialReturns
            ? `${formatXaf(txStats.refundTotal)} refunded · ${txStats.partialReturns} partial`
            : `${formatXaf(txStats.refundTotal)} refunded`,
          accent: 'var(--danger)',
          icon: 'fa-undo',
          iconBg: 'rgba(231,76,60,0.12)'
        }
      ]
    },
    {
      label: 'Transactions',
      mini: [
        {
          label: 'Transactions',
          value: txStats.txCount.toLocaleString('en-US'),
          sub: txStats.txMatched > txStats.txCount
            ? t('{shown} of {total}', {
              shown: txStats.txCount.toLocaleString('en-US'),
              total: txStats.txMatched.toLocaleString('en-US')
            })
            : (filtersActive ? 'matching filters' : 'loaded records')
        },
        { label: 'Sales Volume', value: formatXaf(txStats.txNet), sub: 'from transaction list' },
        { label: 'Avg Ticket', value: formatXaf(txStats.avgTicket), sub: 'per transaction' },
        {
          label: 'Leading result',
          value: txStats.lead ? formatXaf(txStats.lead.total) : '—',
          sub: leadBits.join(' · ') || 'Highest total'
        }
      ]
    }
  ];

  const visibleSections = isInventoryController
    ? [{
      label: 'Shelf inventory',
      kpis: (sections[0]?.kpis || []).filter((kpi) => kpi.label === 'Stores' || kpi.label === 'Shelf Inventory')
    }]
    : sections;

  const toolbar = (
    <div className="qs-filters">
      <div className="inv-activity-filters">
        {!isInventoryController && (
        <>
        <select
          className="filter-select"
          value={datePreset}
          onChange={(event) => setDatePreset(event.target.value)}
          aria-label={t('Date range')}
        >
          {TXN_DATE_FILTERS.map((option) => (
            <option key={option.value || 'all-dates'} value={option.value}>
              {t(option.label)}
            </option>
          ))}
        </select>
        {datePreset === 'custom' && (
          <>
            <input
              type="date"
              className="inv-activity-mini"
              value={customFrom}
              max={customTo || undefined}
              onChange={(event) => setCustomFrom(event.target.value)}
              aria-label={t('Start date')}
            />
            <input
              type="date"
              className="inv-activity-mini"
              value={customTo}
              min={customFrom || undefined}
              onChange={(event) => setCustomTo(event.target.value)}
              aria-label={t('End date')}
            />
          </>
        )}
        </>
        )}
        {!storeLocked && (
          <select
            className="filter-select"
            value={storeFilter}
            onChange={(event) => {
              setStoreFilter(event.target.value);
              setCashier('');
            }}
            aria-label={t('All stores')}
          >
            <option value="">{t('All stores')}</option>
            {storeOptions.map((store) => (
              <option key={store.storeId || store.id} value={store.storeId || store.id}>
                {store.name}
              </option>
            ))}
          </select>
        )}
        {!isInventoryController && (
        <>
        <select
          className="filter-select"
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          aria-label={t('All statuses')}
        >
          {TXN_STATUS_FILTERS.map((option) => (
            <option key={option.value || 'all-status'} value={option.value}>
              {t(option.label)}
            </option>
          ))}
        </select>
        <select
          className="filter-select"
          value={payment}
          onChange={(event) => setPayment(event.target.value)}
          aria-label={t('All payments')}
        >
          {TXN_PAYMENT_FILTERS.map((option) => (
            <option key={option.value || 'all-payment'} value={option.value}>
              {t(option.label)}
            </option>
          ))}
        </select>
        </>
        )}
        <select
          className="filter-select"
          value={category}
          onChange={(event) => setCategory(event.target.value)}
          aria-label={t('All categories')}
        >
          <CategoryFilterOptions allLabel="All categories" />
        </select>
        {!isInventoryController && (
        <>
        <select
          className="filter-select"
          value={cashier}
          onChange={(event) => setCashier(event.target.value)}
          aria-label={t('All cashiers')}
        >
          <option value="">{t('All cashiers')}</option>
          {cashierOptions.map((name) => (
            <option key={name} value={name}>{name}</option>
          ))}
        </select>
        <label className="inv-sort-control">
          <span className="inv-sort-label">{t('Sort by')}</span>
          <select
            className="filter-select inv-sort-select"
            value={sort}
            onChange={(event) => setSort(event.target.value)}
            aria-label={t('Sort by')}
          >
            {TXN_SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {t(option.label)}
              </option>
            ))}
          </select>
        </label>
        </>
        )}
        <button
          type="button"
          className="inv-activity-chip-clear"
          onClick={clearFilters}
          disabled={!filtersActive}
        >
          {t('Clear all filters')}
        </button>
      </div>
      {chips.length > 0 && (
        <div className="inv-activity-chips" aria-label={t('Active filters')}>
          {chips.map((chip) => (
            <span key={chip.id} className="inv-activity-chip">
              {chip.label}
              <button type="button" onClick={chip.clear} aria-label={t('Remove filter')}>
                <i className="fas fa-times" />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <QuickStatsShell
      title={isInventoryController ? 'Store inventory' : 'Stores & Sales Quick Stats'}
      subtitle={isInventoryController ? `${businessName} · shelf inventory` : `${businessName} · POS, inventory & returns`}
      breadcrumbs={[
        { label: 'CargoTrader', to: '/dashboard' },
        { label: 'Stores', to: '/stores' },
        { label: 'Quick Stats', current: true }
      ]}
      backTo="/stores"
      backLabel="Back to Stores"
      loading={loading}
      sections={visibleSections}
      exportFilename="stores-quick-stats.csv"
      toolbar={toolbar}
      reportNote={reportNote}
      hint={
        <>
          {filtersActive ? `${t('Showing filtered store and sales stats.')} ` : null}
          {isInventoryController ? (
            <>
              Shelf counts for the stores you can open.{' '}
              <Link to="/stores/inventory" style={{ color: 'var(--primary)', fontWeight: 600 }}>Store Inventory</Link>
            </>
          ) : (
            <>
          Connected to stores, POS transactions, returns, and shelf inventory.{' '}
          <Link to="/stores/transactions" style={{ color: 'var(--primary)', fontWeight: 600 }}>Transactions</Link>
          {' · '}
          <Link to="/stores/inventory" style={{ color: 'var(--primary)', fontWeight: 600 }}>Store Inventory</Link>
            </>
          )}
        </>
      }
    />
  );
}
