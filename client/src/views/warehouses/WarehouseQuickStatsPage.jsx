import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useWarehouses } from '../../hooks/useWarehouses';
import { useT } from '../../i18n/LanguageContext';
import { warehousesApi } from '../../api';
import QuickStatsShell from '../../components/common/QuickStatsShell';
import { formatUsdAmount } from '../../utils/quickStatsExport';
import { TXN_DATE_FILTERS, txnDateRange } from '../../constants/transactionFilters';

const STATUS_FILTERS = [
  { value: '', label: 'All statuses' },
  { value: 'Operational', label: 'Operational' },
  { value: 'Critical Capacity', label: 'Critical Capacity' },
  { value: 'Transit Hub', label: 'Transit Hub' },
  { value: 'Maintenance', label: 'Maintenance' },
  { value: 'Closed', label: 'Closed' }
];

const CAPACITY_FILTERS = [
  { value: '', label: 'All capacity' },
  { value: 'critical', label: 'Critical (85%+)' },
  { value: 'moderate', label: 'Filling up (50–84%)' },
  { value: 'available', label: 'Room available (under 50%)' }
];

const SORT_OPTIONS = [
  { value: 'date-desc', label: 'Newest first' },
  { value: 'date-asc', label: 'Oldest first' },
  { value: 'name-asc', label: 'Warehouse (A–Z)' },
  { value: 'name-desc', label: 'Warehouse (Z–A)' },
  { value: 'util-desc', label: 'Utilization (high to low)' },
  { value: 'util-asc', label: 'Utilization (low to high)' },
  { value: 'value-desc', label: 'Value (high to low)' },
  { value: 'value-asc', label: 'Value (low to high)' },
  { value: 'items-desc', label: 'Items (high to low)' },
  { value: 'items-asc', label: 'Items (low to high)' }
];

const DEFAULT_SORT = 'date-desc';

function warehouseKey(warehouse) {
  return String(warehouse?.warehouseId || warehouse?.id || warehouse?._id || '');
}

function warehouseName(warehouse) {
  return String(warehouse?.name || '').trim();
}

function openedAt(warehouse) {
  const time = new Date(warehouse?.createdAt || 0).getTime();
  return Number.isFinite(time) ? time : 0;
}

function capacityBand(warehouse) {
  const utilization = Number(warehouse?.utilization) || 0;
  if (utilization >= 85 || warehouse?.critical) return 'critical';
  if (utilization >= 50) return 'moderate';
  return 'available';
}

function managerName(warehouse) {
  const name = String(warehouse?.manager || '').trim();
  if (!name || name === '—' || name === '-') return '';
  return name;
}

function isOpenSite(warehouse) {
  const status = String(warehouse?.status || '');
  return status !== 'Closed' && status !== 'Maintenance';
}

function compareWarehouses(sort) {
  const byName = (a, b) => warehouseName(a).localeCompare(warehouseName(b));
  const byDate = (a, b) => openedAt(a) - openedAt(b) || byName(a, b);
  const byNumber = (pick) => (a, b) => (pick(a) - pick(b)) || byName(a, b);
  switch (sort) {
    case 'date-asc':
      return byDate;
    case 'name-asc':
      return byName;
    case 'name-desc':
      return (a, b) => byName(b, a);
    case 'util-desc':
      return (a, b) => byNumber((row) => Number(row.utilization) || 0)(b, a);
    case 'util-asc':
      return byNumber((row) => Number(row.utilization) || 0);
    case 'value-desc':
      return (a, b) => byNumber((row) => Number(row.value) || 0)(b, a);
    case 'value-asc':
      return byNumber((row) => Number(row.value) || 0);
    case 'items-desc':
      return (a, b) => byNumber((row) => Number(row.itemsCount) || 0)(b, a);
    case 'items-asc':
      return byNumber((row) => Number(row.itemsCount) || 0);
    case 'date-desc':
    default:
      return (a, b) => byDate(b, a);
  }
}

export default function WarehouseQuickStatsPage() {
  const t = useT();
  const { user } = useAuth();
  const { warehouses, loading: listLoading } = useWarehouses();
  const [details, setDetails] = useState([]);
  const [stockCounts, setStockCounts] = useState({});
  const [detailLoading, setDetailLoading] = useState(false);
  const [datePreset, setDatePreset] = useState('ytd');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [status, setStatus] = useState('');
  const [country, setCountry] = useState('');
  const [capacity, setCapacity] = useState('');
  const [manager, setManager] = useState('');
  const [sort, setSort] = useState(DEFAULT_SORT);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!warehouses.length) {
        setDetails([]);
        setStockCounts({});
        return;
      }
      setDetailLoading(true);
      try {
        const rows = await Promise.all(
          warehouses.map((w) =>
            warehousesApi.get(w.id || w._id || w.warehouseId)
              .then((r) => r.data?.data || r.data?.warehouse || r.data || w)
              .catch(() => w)
          )
        );
        const counts = await Promise.all(
          warehouses.map((w) => {
            const id = w.id || w._id || w.warehouseId;
            return warehousesApi.stock(id)
              .then((r) => {
                const items = Array.isArray(r.data?.data) ? r.data.data : [];
                return [
                  warehouseKey(w),
                  {
                    itemCount: items.length,
                    units: items.reduce((sum, item) => sum + (Number(item.qty) || 0), 0)
                  }
                ];
              })
              .catch(() => [warehouseKey(w), null]);
          })
        );
        if (!cancelled) {
          setDetails(rows);
          setStockCounts(Object.fromEntries(counts));
        }
      } finally {
        if (!cancelled) setDetailLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [warehouses]);

  const source = details.length ? details : warehouses;

  const countryOptions = useMemo(() => {
    const names = new Set();
    source.forEach((row) => {
      const name = String(row.country || '').trim();
      if (name) names.add(name);
    });
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [source]);

  const managerOptions = useMemo(() => {
    const names = new Set();
    source.forEach((row) => {
      const name = managerName(row);
      if (name) names.add(name);
    });
    if (manager) names.add(manager);
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [source, manager]);

  const filtered = useMemo(() => {
    const range = txnDateRange(datePreset, new Date(), { from: customFrom, to: customTo });
    const from = range.dateFrom ? new Date(range.dateFrom).getTime() : null;
    const to = range.dateTo ? new Date(range.dateTo).getTime() : null;
    return source.filter((row) => {
      if (warehouseId && warehouseKey(row) !== warehouseId) return false;
      if (status && String(row.status || '') !== status) return false;
      if (country && String(row.country || '') !== country) return false;
      if (capacity && capacityBand(row) !== capacity) return false;
      if (manager && managerName(row) !== manager) return false;
      if (from != null || to != null) {
        const opened = openedAt(row);
        if (!opened) return false;
        if (from != null && opened < from) return false;
        if (to != null && opened > to) return false;
      }
      return true;
    });
  }, [source, datePreset, customFrom, customTo, warehouseId, status, country, capacity, manager]);

  const sorted = useMemo(
    () => [...filtered].sort(compareWarehouses(sort)),
    [filtered, sort]
  );

  const stats = useMemo(() => {
    const totalItems = filtered.reduce((sum, row) => sum + (Number(row.itemsCount) || 0), 0);
    let distinctItems = 0;
    let totalUnits = 0;
    filtered.forEach((row) => {
      const stock = stockCounts[warehouseKey(row)];
      if (stock) {
        distinctItems += stock.itemCount;
        totalUnits += stock.units;
        return;
      }
      totalUnits += Number(row.itemsCount) || 0;
    });
    const totalValue = filtered.reduce((sum, row) => sum + (Number(row.value) || 0), 0);
    const critical = filtered.filter((row) => capacityBand(row) === 'critical').length;
    const avgUtil = filtered.length
      ? Math.round(filtered.reduce((sum, row) => sum + (Number(row.utilization) || 0), 0) / filtered.length)
      : 0;
    const active = filtered.filter(isOpenSite).length;
    const countries = new Set(filtered.map((row) => String(row.country || '').trim()).filter(Boolean));
    return {
      totalItems,
      distinctItems,
      totalUnits,
      totalValue,
      critical,
      avgUtil,
      active,
      count: filtered.length,
      countryCount: countries.size
    };
  }, [filtered, stockCounts]);

  const dateOption = TXN_DATE_FILTERS.find((option) => option.value === datePreset);
  const statusOption = STATUS_FILTERS.find((option) => option.value === status);
  const capacityOption = CAPACITY_FILTERS.find((option) => option.value === capacity);
  const sortOption = SORT_OPTIONS.find((option) => option.value === sort);
  const selectedWarehouse = source.find((row) => warehouseKey(row) === warehouseId);
  const customLabel = [customFrom, customTo].filter(Boolean).join(' – ');
  const lead = sorted[0] || null;

  const chips = [];
  if (datePreset !== 'all') {
    chips.push({
      id: 'date',
      label: datePreset === 'custom' && customLabel ? customLabel : t(dateOption?.label || 'All time'),
      clear: () => {
        setDatePreset('all');
        setCustomFrom('');
        setCustomTo('');
      }
    });
  }
  if (warehouseId) {
    chips.push({
      id: 'warehouse',
      label: selectedWarehouse?.name || warehouseId,
      clear: () => setWarehouseId('')
    });
  }
  if (status) {
    chips.push({
      id: 'status',
      label: t(statusOption?.label || status),
      clear: () => setStatus('')
    });
  }
  if (country) {
    chips.push({
      id: 'country',
      label: country,
      clear: () => setCountry('')
    });
  }
  if (capacity) {
    chips.push({
      id: 'capacity',
      label: t(capacityOption?.label || capacity),
      clear: () => setCapacity('')
    });
  }
  if (manager) {
    chips.push({
      id: 'manager',
      label: manager,
      clear: () => setManager('')
    });
  }
  if (sort !== DEFAULT_SORT) {
    chips.push({
      id: 'sort',
      label: t(sortOption?.label || 'Sort by'),
      clear: () => setSort(DEFAULT_SORT)
    });
  }

  const filtersActive = chips.length > 0;
  const clearFilters = () => {
    setDatePreset('all');
    setCustomFrom('');
    setCustomTo('');
    setWarehouseId('');
    setStatus('');
    setCountry('');
    setCapacity('');
    setManager('');
    setSort(DEFAULT_SORT);
  };

  const reportNote = chips.map((chip) => chip.label).join(' · ');
  const businessName = user?.businessName || 'CargoTrader';
  const loading = listLoading || detailLoading;
  const leadBits = [lead ? `${Number(lead.utilization) || 0}%` : '', lead?.country]
    .filter(Boolean);

  const sections = [
    {
      label: 'Warehouse Network',
      kpis: [
        {
          label: 'Locations',
          value: stats.count,
          footer: `${stats.countryCount} countries · ${stats.active} active`,
          accent: 'var(--primary)',
          icon: 'fa-warehouse',
          iconBg: 'rgba(232,93,38,0.12)'
        },
        {
          label: 'Total Items',
          value: stats.distinctItems.toLocaleString('en-US'),
          footer: `${stats.totalUnits.toLocaleString('en-US')} ${filtersActive ? 'units in this view' : 'units across warehouses'}`,
          accent: 'var(--success)',
          icon: 'fa-boxes',
          iconBg: 'rgba(46,204,113,0.12)'
        },
        {
          label: 'Total Value',
          value: formatUsdAmount(stats.totalValue),
          footer: filtersActive ? 'value in this view' : 'inventory value',
          accent: 'var(--secondary)',
          icon: 'fa-dollar-sign',
          iconBg: 'rgba(26,60,94,0.1)'
        },
        {
          label: 'Avg Utilization',
          value: `${stats.avgUtil}%`,
          footer: `${stats.critical} critical (≥85%)`,
          accent: stats.critical ? 'var(--danger)' : 'var(--accent)',
          icon: 'fa-chart-pie',
          iconBg: 'rgba(245,166,35,0.12)'
        }
      ]
    },
    {
      label: 'Capacity',
      mini: [
        {
          label: 'Countries',
          value: stats.countryCount,
          sub: filtersActive ? 'in this view' : 'operating countries'
        },
        { label: 'Critical Sites', value: stats.critical, sub: 'near capacity' },
        { label: 'Active Sites', value: stats.active, sub: 'open warehouses' },
        {
          label: 'Leading warehouse',
          value: lead ? warehouseName(lead) : '—',
          sub: leadBits.join(' · ') || t(sortOption?.label || 'Newest first')
        }
      ]
    }
  ];

  const toolbar = (
    <div className="qs-filters">
      <div className="inv-activity-filters">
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
        <select
          className="filter-select"
          value={warehouseId}
          onChange={(event) => setWarehouseId(event.target.value)}
          aria-label={t('All warehouses')}
        >
          <option value="">{t('All warehouses')}</option>
          {[...source]
            .sort((a, b) => warehouseName(a).localeCompare(warehouseName(b)))
            .map((row) => (
              <option key={warehouseKey(row)} value={warehouseKey(row)}>
                {row.flag ? `${row.flag} ` : ''}{warehouseName(row)}
              </option>
            ))}
        </select>
        <select
          className="filter-select"
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          aria-label={t('All statuses')}
        >
          {STATUS_FILTERS.map((option) => (
            <option key={option.value || 'all-status'} value={option.value}>
              {t(option.label)}
            </option>
          ))}
        </select>
        <select
          className="filter-select"
          value={country}
          onChange={(event) => setCountry(event.target.value)}
          aria-label={t('All countries')}
        >
          <option value="">{t('All countries')}</option>
          {countryOptions.map((name) => (
            <option key={name} value={name}>{name}</option>
          ))}
        </select>
        <select
          className="filter-select"
          value={capacity}
          onChange={(event) => setCapacity(event.target.value)}
          aria-label={t('All capacity')}
        >
          {CAPACITY_FILTERS.map((option) => (
            <option key={option.value || 'all-capacity'} value={option.value}>
              {t(option.label)}
            </option>
          ))}
        </select>
        <select
          className="filter-select"
          value={manager}
          onChange={(event) => setManager(event.target.value)}
          aria-label={t('All managers')}
        >
          <option value="">{t('All managers')}</option>
          {managerOptions.map((name) => (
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
            {SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {t(option.label)}
              </option>
            ))}
          </select>
        </label>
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
      title="Warehouse Quick Stats"
      subtitle={`${businessName} · ${t('KPIs across {count} storage locations', { count: stats.count })}`}
      breadcrumbs={[
        { label: 'CargoTrader', to: '/dashboard' },
        { label: 'Warehouses', to: '/warehouses' },
        { label: 'Quick Stats', current: true }
      ]}
      backTo="/warehouses"
      backLabel="Back to Warehouses"
      loading={loading}
      sections={sections}
      exportFilename="warehouse-quick-stats.csv"
      toolbar={toolbar}
      reportNote={reportNote}
      hint={
        <>
          {filtersActive ? `${t('Showing filtered warehouse stats.')} ` : null}
          {datePreset !== 'all' ? `${t('Opened in this period')}. ` : null}
          {t('Metrics from live warehouse records.')}{' '}
          <Link to="/warehouses" style={{ color: 'var(--primary)', fontWeight: 600 }}>{t('All Warehouses')}</Link>
        </>
      }
    />
  );
}
