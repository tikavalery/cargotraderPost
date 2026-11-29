import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { purchasesApi } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useSuppliers } from '../../hooks/useSuppliers';
import { useGroupedLocations } from '../../hooks/useLocations';
import { useT } from '../../i18n/LanguageContext';
import QuickStatsShell from '../../components/common/QuickStatsShell';
import { CategoryFilterOptions } from '../../components/inventory/CategorySelectOptions';
import { formatXaf } from '../../utils/format';
import { normalizePurchase } from '../../utils/normalizePurchase';

const DATE_PRESETS = [
  { id: 'all', label: 'All time' },
  { id: 'today', label: 'Today' },
  { id: 'week', label: 'This week' },
  { id: 'month', label: 'This month' },
  { id: 'last_month', label: 'Last month' },
  { id: '30', label: 'Last 30 days' },
  { id: '90', label: 'Last 90 days' },
  { id: 'year', label: 'This year' },
  { id: 'custom', label: 'Custom date range' }
];

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function parseDay(value) {
  if (!value) return null;
  const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return startOfDay(parsed);
}

function dateRange(preset, customFrom, customTo) {
  const today = startOfDay(new Date());
  if (preset === 'today') return { start: today, end: today };
  if (preset === 'week') {
    const start = new Date(today);
    const weekday = start.getDay();
    const mondayOffset = weekday === 0 ? 6 : weekday - 1;
    start.setDate(start.getDate() - mondayOffset);
    const end = new Date(start);
    end.setDate(start.getDate() + 6);
    return { start, end };
  }
  if (preset === 'month') {
    return {
      start: new Date(today.getFullYear(), today.getMonth(), 1),
      end: new Date(today.getFullYear(), today.getMonth() + 1, 0)
    };
  }
  if (preset === 'last_month') {
    return {
      start: new Date(today.getFullYear(), today.getMonth() - 1, 1),
      end: new Date(today.getFullYear(), today.getMonth(), 0)
    };
  }
  if (preset === '30' || preset === '90') {
    const days = preset === '30' ? 29 : 89;
    const start = new Date(today);
    start.setDate(start.getDate() - days);
    return { start, end: today };
  }
  if (preset === 'year') {
    return {
      start: new Date(today.getFullYear(), 0, 1),
      end: new Date(today.getFullYear(), 11, 31)
    };
  }
  if (preset === 'custom') {
    const start = parseDay(customFrom);
    const end = parseDay(customTo);
    if (!start && !end) return null;
    return { start, end };
  }
  return null;
}

function purchaseDay(purchase) {
  return parseDay(purchase.purchaseDate || purchase.createdAt);
}

function inRange(day, range) {
  if (!range) return true;
  if (!day) return false;
  if (range.start && day < range.start) return false;
  if (range.end && day > range.end) return false;
  return true;
}

function supplierKey(purchase) {
  return String(purchase.supplierId || purchase.supplier?.supplierId || purchase.supplierName || purchase.supplier?.name || '').trim();
}

function supplierLabel(purchase) {
  return purchase.supplierName || purchase.supplier?.name || supplierKey(purchase) || '—';
}

function spendOf(purchase) {
  return Number(purchase.purchaseValue ?? purchase.purchasePrice ?? purchase.value) || 0;
}

async function loadAllPurchases() {
  const pageSize = 100;
  const collected = [];
  let page = 1;
  let total = 0;
  do {
    const res = await purchasesApi.list({ page, limit: pageSize, sort: '-createdAt' });
    const chunk = (res.data.purchases || res.data.data || []).map(normalizePurchase).filter(Boolean);
    total = Number(res.data.pagination?.total ?? res.data.total ?? chunk.length);
    collected.push(...chunk);
    if (!chunk.length) break;
    page += 1;
  } while (collected.length < total && page <= 50);
  return collected;
}

export default function QuickStatsPage() {
  const t = useT();
  const { user } = useAuth();
  const { suppliers, loading: suppliersLoading } = useSuppliers();
  const { groups: locationGroups } = useGroupedLocations('');
  const [purchases, setPurchases] = useState([]);
  const [purchasesLoading, setPurchasesLoading] = useState(true);
  const [datePreset, setDatePreset] = useState('all');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [category, setCategory] = useState('');
  const [location, setLocation] = useState('');

  useEffect(() => {
    let cancelled = false;
    let seq = 0;
    const load = () => {
      const id = ++seq;
      setPurchasesLoading(true);
      loadAllPurchases()
        .then((list) => {
          if (!cancelled && id === seq) setPurchases(list);
        })
        .catch(() => {
          if (!cancelled && id === seq) setPurchases([]);
        })
        .finally(() => {
          if (!cancelled && id === seq) setPurchasesLoading(false);
        });
    };
    load();
    window.addEventListener('focus', load);
    return () => {
      cancelled = true;
      window.removeEventListener('focus', load);
    };
  }, []);

  const businessName = user?.businessName || 'CargoTrader';
  const loading = purchasesLoading || suppliersLoading;

  const locationOptions = useMemo(() => {
    const names = new Set();
    locationGroups.forEach((group) => {
      (group.items || []).forEach((item) => {
        if (item?.name) names.add(item.name);
      });
    });
    purchases.forEach((purchase) => {
      if (purchase.location) names.add(purchase.location);
    });
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [locationGroups, purchases]);

  const range = useMemo(
    () => dateRange(datePreset, customFrom, customTo),
    [datePreset, customFrom, customTo]
  );

  const filtered = useMemo(() => purchases.filter((purchase) => {
    if (!inRange(purchaseDay(purchase), range)) return false;
    if (supplierId && supplierKey(purchase) !== supplierId) return false;
    if (category && purchase.category !== category) return false;
    if (location && (purchase.location || '') !== location) return false;
    return true;
  }), [purchases, range, supplierId, category, location]);

  const filtersActive = datePreset !== 'all' || Boolean(supplierId || category || location);

  const stats = useMemo(() => {
    const savedRows = filtered.filter((purchase) => purchase.status === 'saved');
    const drafts = filtered.filter((purchase) => purchase.status === 'draft').length;
    const thisMonth = filtered.filter((purchase) => {
      const day = purchaseDay(purchase);
      if (!day) return false;
      const now = new Date();
      return day.getMonth() === now.getMonth() && day.getFullYear() === now.getFullYear();
    });
    const totalValue = filtered.reduce((sum, purchase) => sum + spendOf(purchase), 0);
    const monthValue = thisMonth.reduce((sum, purchase) => sum + spendOf(purchase), 0);
    const avgValue = filtered.length ? Math.round(totalValue / filtered.length) : 0;
    const bySupplier = new Map();
    filtered.forEach((purchase) => {
      const key = supplierKey(purchase) || supplierLabel(purchase);
      const current = bySupplier.get(key) || { name: supplierLabel(purchase), value: 0 };
      current.value += spendOf(purchase);
      bySupplier.set(key, current);
    });
    const top = [...bySupplier.values()].sort((a, b) => b.value - a.value || a.name.localeCompare(b.name))[0];
    const categories = new Set(filtered.map((purchase) => purchase.category).filter(Boolean));
    const supplierCount = filtersActive ? bySupplier.size : suppliers.length;
    return {
      saved: savedRows.length,
      drafts,
      thisMonthCount: thisMonth.length,
      totalValue,
      monthValue,
      avgValue,
      supplierCount,
      topSupplierName: top?.name || '—',
      topSupplierValue: top?.value || 0,
      categoryCount: categories.size,
      purchaseCount: filtered.length
    };
  }, [filtered, filtersActive, suppliers.length]);

  const selectedSupplier = suppliers.find((supplier) => (supplier.supplierId || supplier.id) === supplierId);
  const dateLabel = DATE_PRESETS.find((preset) => preset.id === datePreset)?.label || 'All time';
  const customLabel = [customFrom, customTo].filter(Boolean).join(' – ');
  const chips = [];
  if (datePreset !== 'all') {
    chips.push({
      id: 'date',
      label: datePreset === 'custom' && customLabel ? customLabel : t(dateLabel),
      clear: () => {
        setDatePreset('all');
        setCustomFrom('');
        setCustomTo('');
      }
    });
  }
  if (supplierId) {
    chips.push({
      id: 'supplier',
      label: selectedSupplier?.name || supplierId,
      clear: () => setSupplierId('')
    });
  }
  if (category) {
    chips.push({ id: 'category', label: t(category), clear: () => setCategory('') });
  }
  if (location) {
    chips.push({ id: 'location', label: location, clear: () => setLocation('') });
  }

  const clearFilters = () => {
    setDatePreset('all');
    setCustomFrom('');
    setCustomTo('');
    setSupplierId('');
    setCategory('');
    setLocation('');
  };

  const reportNote = chips.map((chip) => chip.label).join(' · ');

  const sections = [
    {
      label: 'Purchases Overview',
      kpis: [
        {
          label: 'Total Purchases',
          value: stats.purchaseCount.toLocaleString('en-US'),
          footer: `${stats.saved} saved · ${stats.drafts} drafts`,
          accent: 'var(--primary)',
          icon: 'fa-shopping-cart',
          iconBg: 'rgba(232,93,38,0.12)'
        },
        {
          label: 'Total Spend',
          value: formatXaf(stats.totalValue),
          footer: `avg ${formatXaf(stats.avgValue)} per purchase`,
          accent: 'var(--secondary)',
          icon: 'fa-dollar-sign',
          iconBg: 'rgba(26,60,94,0.1)'
        },
        {
          label: 'This Month',
          value: stats.thisMonthCount,
          footer: formatXaf(stats.monthValue),
          accent: 'var(--success)',
          icon: 'fa-calendar',
          iconBg: 'rgba(46,204,113,0.12)'
        },
        {
          label: 'Drafts',
          value: stats.drafts,
          footer: 'awaiting completion',
          accent: 'var(--accent)',
          icon: 'fa-file-alt',
          iconBg: 'rgba(245,166,35,0.12)'
        }
      ]
    },
    {
      label: 'Suppliers',
      mini: [
        {
          label: 'Suppliers',
          value: stats.supplierCount,
          sub: filtersActive ? 'in this view' : 'in directory'
        },
        { label: 'Categories', value: stats.categoryCount, sub: 'purchase categories' },
        { label: 'Top Supplier', value: stats.topSupplierName, sub: formatXaf(stats.topSupplierValue) },
        { label: 'Saved Orders', value: stats.saved, sub: 'completed purchases' }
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
          {DATE_PRESETS.map((preset) => (
            <option key={preset.id} value={preset.id}>
              {t(preset.label)}
            </option>
          ))}
        </select>
        {datePreset === 'custom' && (
          <>
            <input
              type="date"
              className="inv-activity-mini"
              value={customFrom}
              onChange={(event) => setCustomFrom(event.target.value)}
              aria-label={t('Start date')}
            />
            <input
              type="date"
              className="inv-activity-mini"
              value={customTo}
              onChange={(event) => setCustomTo(event.target.value)}
              aria-label={t('End date')}
            />
          </>
        )}
        <select
          className="filter-select"
          value={supplierId}
          onChange={(event) => setSupplierId(event.target.value)}
          aria-label={t('Supplier')}
        >
          <option value="">{t('All suppliers')}</option>
          {[...suppliers]
            .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')))
            .map((supplier) => {
              const id = supplier.supplierId || supplier.id;
              return (
                <option key={id} value={id}>
                  {supplier.name}
                </option>
              );
            })}
        </select>
        <select
          className="filter-select"
          value={category}
          onChange={(event) => setCategory(event.target.value)}
          aria-label={t('Category')}
        >
          <CategoryFilterOptions allLabel="All categories" />
        </select>
        <select
          className="filter-select"
          value={location}
          onChange={(event) => setLocation(event.target.value)}
          aria-label={t('Location')}
        >
          <option value="">{t('All locations')}</option>
          {locationGroups.map((group) => (
            group.label ? (
              <optgroup key={group.label} label={t(group.label)}>
                {group.items.map((item) => (
                  <option key={`${group.label}-${item.name}`} value={item.name}>
                    {item.name}
                  </option>
                ))}
              </optgroup>
            ) : (
              group.items.map((item) => (
                <option key={item.name} value={item.name}>
                  {item.name}
                </option>
              ))
            )
          ))}
          {locationOptions
            .filter((name) => !locationGroups.some((group) => group.items?.some((item) => item.name === name)))
            .map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
        </select>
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
      title="Purchasing Quick Stats"
      subtitle={`${businessName} · Purchases & supplier metrics`}
      breadcrumbs={[
        { label: 'CargoTrader', to: '/dashboard' },
        { label: 'Purchasing', to: '/purchasing/all' },
        { label: 'Quick Stats', current: true }
      ]}
      backTo="/purchasing/all"
      backLabel="Back to Purchases"
      loading={loading}
      sections={sections}
      exportFilename="purchasing-quick-stats.csv"
      toolbar={toolbar}
      reportNote={reportNote}
      hint={
        <>
          {filtersActive ? `${t('Showing filtered purchasing stats.')} ` : null}
          Live from All Purchases and Suppliers.{' '}
          <Link to="/purchasing/all" style={{ color: 'var(--primary)', fontWeight: 600 }}>View purchases</Link>
          {' · '}
          <Link to="/purchasing/suppliers" style={{ color: 'var(--primary)', fontWeight: 600 }}>Suppliers</Link>
        </>
      }
    />
  );
}
