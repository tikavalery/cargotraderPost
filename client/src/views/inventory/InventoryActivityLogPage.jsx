import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import AppShell from '../../layout/AppShell';
import { inventoryItemsApi } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { usePermissions } from '../../hooks/usePermissions';
import { printActivityLogReport } from '../../utils/activityLogExport';
import { useLocale, useT } from '../../i18n/LanguageContext';
import AccountantReadOnlyNotice from '../../components/AccountantReadOnlyNotice';
import TablePagination from '../../components/common/TablePagination';

const TYPE_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'inbound', label: 'Inbound' },
  { id: 'outbound', label: 'Outbound' }
];

const LOCATION_FILTERS = [
  { id: 'all', label: 'All locations' },
  { id: 'warehouse', label: 'Warehouses' },
  { id: 'store', label: 'Stores' },
  { id: 'shipment', label: 'Shipments' }
];

const DATE_PRESETS = [
  { id: 'all', label: 'Any date' },
  { id: 'today', label: 'Today' },
  { id: '7', label: 'Last 7 days' },
  { id: '30', label: 'Last 30 days' },
  { id: 'custom', label: 'Custom range' }
];

const ACTION_FILTERS = [
  { id: 'all', label: 'All actions' },
  { id: 'purchase_received', label: 'Purchase received' },
  { id: 'purchase_deleted', label: 'Purchase deleted' },
  { id: 'sale', label: 'Sale' },
  { id: 'return', label: 'Return' },
  { id: 'transfer', label: 'Transfer' },
  { id: 'adjustment', label: 'Manual adjustment' },
  { id: 'shipping', label: 'Shipping' },
  { id: 'manual', label: 'Inventory change' }
];

const SORTS = [
  { id: 'newest', label: 'Newest first' },
  { id: 'oldest', label: 'Oldest first' },
  { id: 'item', label: 'Item name (A–Z)' },
  { id: 'location', label: 'Location (A–Z)' },
  { id: 'user', label: 'User (A–Z)' },
  { id: 'qty', label: 'Largest quantity change' }
];

function localISO(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function rangeForPreset(preset) {
  const today = new Date();
  const end = localISO(today);
  if (preset === 'today') return { from: end, to: end };
  if (preset === '7' || preset === '30') {
    const start = new Date(today);
    start.setDate(start.getDate() - (preset === '7' ? 6 : 29));
    return { from: localISO(start), to: end };
  }
  return { from: '', to: '' };
}

function logClock(log, locale) {
  if (!log?.createdAt) return '';
  const parsed = new Date(log.createdAt);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' });
}

function csvEscape(value) {
  const s = value == null ? '' : String(value);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function LinkedDesc({ log }) {
  const { canViewPurchases } = usePermissions();
  const desc = String(log.desc || '');
  const tokens = [];
  if (log.itemName) tokens.push({ text: log.itemName, kind: 'item' });
  if (log.purchaseId) tokens.push({ text: log.purchaseId, kind: 'purchase' });
  if (!tokens.length) return desc;

  const hits = [];
  const lower = desc.toLowerCase();
  for (const token of tokens) {
    const idx = lower.indexOf(token.text.toLowerCase());
    if (idx >= 0) hits.push({ ...token, idx, len: token.text.length });
  }
  hits.sort((a, b) => a.idx - b.idx || b.len - a.len);
  const used = [];
  for (const hit of hits) {
    if (used.some((u) => hit.idx < u.idx + u.len && hit.idx + hit.len > u.idx)) continue;
    used.push(hit);
  }

  const nodes = [];
  let cursor = 0;
  used.forEach((hit, i) => {
    if (hit.idx > cursor) nodes.push(desc.slice(cursor, hit.idx));
    const label = desc.slice(hit.idx, hit.idx + hit.len);
    if (hit.kind === 'item') {
      const to = log.itemId
        ? `/inventory/items?item=${encodeURIComponent(log.itemId)}`
        : `/inventory/items?search=${encodeURIComponent(log.itemName)}`;
      nodes.push(
        <Link key={`item-${i}`} className="log-link" to={to}>
          {label}
        </Link>
      );
    } else if (hit.kind === 'purchase' && canViewPurchases) {
      nodes.push(
        <Link
          key={`pur-${i}`}
          className="log-link"
          to={`/purchasing/new?edit=${encodeURIComponent(log.purchaseId)}`}
        >
          {label}
        </Link>
      );
    } else {
      nodes.push(label);
    }
    cursor = hit.idx + hit.len;
  });
  if (cursor < desc.length) nodes.push(desc.slice(cursor));
  return nodes;
}

export default function InventoryActivityLogPage() {
  const t = useT();
  const locale = useLocale();
  const { user: authUser } = useAuth();
  const { isStoreScoped, assignedStoreName, isWarehouseWorker, assignedWarehousesLabel } = usePermissions();
  const storeLogLabel = assignedStoreName || 'Your store';
  const warehouseLogLabel = assignedWarehousesLabel || 'Your warehouses';
  const [logs, setLogs] = useState([]);
  const [summary, setSummary] = useState({ total: 0, inbound: 0, outbound: 0, net: 0 });
  const [facets, setFacets] = useState({ users: [], items: [] });
  const [pagination, setPagination] = useState({ page: 1, pageSize: 25, total: 0, pages: 1 });
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [error, setError] = useState(null);
  const [type, setType] = useState('all');
  const [locationKind, setLocationKind] = useState('all');
  const [search, setSearch] = useState('');
  const [searchDebounced, setSearchDebounced] = useState('');
  const [datePreset, setDatePreset] = useState('all');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [item, setItem] = useState('');
  const [itemDebounced, setItemDebounced] = useState('');
  const [reference, setReference] = useState('');
  const [referenceDebounced, setReferenceDebounced] = useState('');
  const [user, setUser] = useState('');
  const [action, setAction] = useState('all');
  const [minQty, setMinQty] = useState('');
  const [minQtyDebounced, setMinQtyDebounced] = useState('');
  const [sort, setSort] = useState('newest');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  useEffect(() => {
    const id = setTimeout(() => setSearchDebounced(search.trim()), 300);
    return () => clearTimeout(id);
  }, [search]);

  useEffect(() => {
    const id = setTimeout(() => setItemDebounced(item.trim()), 300);
    return () => clearTimeout(id);
  }, [item]);

  useEffect(() => {
    const id = setTimeout(() => setReferenceDebounced(reference.trim()), 300);
    return () => clearTimeout(id);
  }, [reference]);

  useEffect(() => {
    const id = setTimeout(() => setMinQtyDebounced(String(minQty || '').trim()), 300);
    return () => clearTimeout(id);
  }, [minQty]);

  const dateRange = useMemo(() => {
    if (datePreset === 'custom') return { from: customFrom, to: customTo };
    return rangeForPreset(datePreset);
  }, [datePreset, customFrom, customTo]);

  const query = useMemo(
    () => ({
      type,
      locationKind: isWarehouseWorker || isStoreScoped ? undefined : locationKind,
      search: searchDebounced || undefined,
      from: dateRange.from || undefined,
      to: dateRange.to || undefined,
      item: itemDebounced || undefined,
      ref: referenceDebounced || undefined,
      user: user || undefined,
      action: action !== 'all' ? action : undefined,
      minQty: Number(minQtyDebounced) > 0 ? Number(minQtyDebounced) : undefined,
      sort
    }),
    [
      type,
      isWarehouseWorker,
      isStoreScoped,
      locationKind,
      searchDebounced,
      dateRange.from,
      dateRange.to,
      itemDebounced,
      referenceDebounced,
      user,
      action,
      minQtyDebounced,
      sort
    ]
  );

  useEffect(() => {
    setPage(1);
  }, [query]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    inventoryItemsApi
      .activityLog({ ...query, page, limit: pageSize })
      .then((res) => {
        if (cancelled) return;
        const p = res.data?.pagination || {};
        setLogs(res.data?.data || []);
        setSummary(res.data?.summary || { total: 0, inbound: 0, outbound: 0, net: 0 });
        setFacets(res.data?.facets || { users: [], items: [] });
        setPagination({
          page: Number(p.page) || page,
          pageSize: Number(p.pageSize || p.limit) || pageSize,
          total: Number(p.total) || 0,
          pages: Number(p.pages) || 1
        });
      })
      .catch((err) => {
        if (cancelled) return;
        setLogs([]);
        setSummary({ total: 0, inbound: 0, outbound: 0, net: 0 });
        setPagination({ page: 1, pageSize, total: 0, pages: 1 });
        setError(err.response?.data?.message || 'Could not load activity log');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [query, page, pageSize]);

  const actionLabel = (id) => ACTION_FILTERS.find((a) => a.id === id)?.label || id;
  const dateLabel = () => {
    if (datePreset === 'custom') {
      if (customFrom && customTo) return `${customFrom} – ${customTo}`;
      if (customFrom) return customFrom;
      if (customTo) return customTo;
      return '';
    }
    if (datePreset === 'all') return '';
    return DATE_PRESETS.find((p) => p.id === datePreset)?.label || '';
  };

  const chips = [];
  if (searchDebounced) chips.push({ id: 'search', label: searchDebounced, clear: () => setSearch('') });
  if (type !== 'all') chips.push({ id: 'type', label: t(type === 'inbound' ? 'Inbound' : 'Outbound'), clear: () => setType('all') });
  if (locationKind !== 'all') {
    const loc = LOCATION_FILTERS.find((f) => f.id === locationKind);
    chips.push({ id: 'location', label: t(loc?.label || locationKind), clear: () => setLocationKind('all') });
  }
  const dateText = dateLabel();
  if (dateText) {
    chips.push({
      id: 'date',
      label: t(dateText) === dateText && datePreset === 'custom' ? dateText : t(dateText),
      clear: () => {
        setDatePreset('all');
        setCustomFrom('');
        setCustomTo('');
      }
    });
  }
  if (itemDebounced) chips.push({ id: 'item', label: itemDebounced, clear: () => setItem('') });
  if (referenceDebounced) chips.push({ id: 'ref', label: referenceDebounced, clear: () => setReference('') });
  if (user) chips.push({ id: 'user', label: user, clear: () => setUser('') });
  if (action !== 'all') chips.push({ id: 'action', label: t(actionLabel(action)), clear: () => setAction('all') });
  if (Number(minQtyDebounced) > 0) {
    chips.push({
      id: 'qty',
      label: `${t('Min qty')} ${minQtyDebounced}`,
      clear: () => setMinQty('')
    });
  }

  const clearFilters = () => {
    setType('all');
    setLocationKind('all');
    setSearch('');
    setDatePreset('all');
    setCustomFrom('');
    setCustomTo('');
    setItem('');
    setReference('');
    setUser('');
    setAction('all');
    setMinQty('');
    setSort('newest');
  };

  const filtersActive = chips.length > 0 || sort !== 'newest';

  const emptyHint = filtersActive
    ? t('No movements match your filters.')
    : t('No stock movements yet. Purchases, sales, deletes, and returns that change on-hand inventory appear here.');

  const net = Number(summary.net) || 0;
  const netText = `${net > 0 ? '+' : net < 0 ? '−' : ''}${Math.abs(net)}`;

  const exportCsv = async () => {
    setExporting(true);
    try {
      const res = await inventoryItemsApi.activityLog({ ...query, all: 1, page: 1, limit: 500 });
      const rows = res.data?.data || [];
      if (!rows.length) return;
      const headers = [
        t('Date'),
        t('Type'),
        t('Item'),
        t('SKU'),
        t('Description'),
        t('Location'),
        t('User'),
        t('Action'),
        t('Reference'),
        t('Qty'),
        t('When')
      ];
      const lines = [
        headers.map(csvEscape).join(','),
        ...rows.map((row) =>
          [
            row.date || '',
            row.type || '',
            row.itemName || '',
            row.sku || '',
            row.desc || '',
            row.locationName || '',
            row.user || '',
            t(actionLabel(row.action)),
            row.purchaseId || (row.refs || []).join(' '),
            row.type === 'outbound' ? `-${row.qty}` : `+${row.qty}`,
            logClock(row, locale)
          ]
            .map(csvEscape)
            .join(',')
        )
      ];
      const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `activity-log-${localISO(new Date())}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.response?.data?.message || t('Could not export the log'));
    } finally {
      setExporting(false);
    }
  };

  const printReport = async () => {
    setPrinting(true);
    try {
      const res = await inventoryItemsApi.activityLog({ ...query, all: 1, page: 1, limit: 500 });
      const rows = res.data?.data || [];
      if (!rows.length) return;
      const sortText = SORTS.find((s) => s.id === sort)?.label || 'Newest first';
      const ok = printActivityLogReport({
        rows: rows.map((row) => ({ ...row, ago: logClock(row, locale) })),
        summary: res.data?.summary || summary,
        businessName: authUser?.businessName || 'CargoTrader',
        filters: chips.length ? chips.map((chip) => chip.label).join(' · ') : t('All movements'),
        sortLabel: t(sortText),
        title: 'Inbound / Outbound Log'
      });
      if (!ok) setError(t('Allow pop-ups to print the activity report'));
    } catch (err) {
      setError(err.response?.data?.message || t('Could not print the log'));
    } finally {
      setPrinting(false);
    }
  };

  return (
    <AppShell searchPlaceholder={t('Search inventory…')}>
      <div className="content inv-scroll-layout inv-activity-page">
        <AccountantReadOnlyNotice module="inventory" />

        <div className="inv-page-sticky inv-activity-chrome">
          <div className="inv-activity-chrome-strip">
            <div className="page-header">
              <div>
                <h1>{t('Inbound / Outbound Log')}</h1>
                <p className="page-sub page-chrome-dense-hide">
                  {t(
                    'Inbound: stock entering inventory (purchases, qty increases, returns). Outbound: stock leaving (sales, deletes, qty decreases). Transfers, adjustments, and shipping show up when you filter by that action.'
                  )}
                </p>
              </div>
            </div>

            <div className="inv-activity-summary" aria-label={t('Movement summary')}>
              <div className="inv-activity-kpi">
                <span>{t('Shown')}</span>
                <strong>{summary.total}</strong>
              </div>
              <div className="inv-activity-kpi inbound">
                <span>{t('Inbound')}</span>
                <strong>+{summary.inbound}</strong>
              </div>
              <div className="inv-activity-kpi outbound">
                <span>{t('Outbound')}</span>
                <strong>−{summary.outbound}</strong>
              </div>
              <div className={`inv-activity-kpi net${net < 0 ? ' neg' : ''}`} title={t('Units in minus units out')}>
                <span>{t('Net change')}</span>
                <strong>{netText}</strong>
              </div>
            </div>

            <div className="toolbar inv-action-bar inv-activity-toolbar">
              <div className="toolbar-search">
                <i className="fas fa-search search-icon" />
                <input
                  type="search"
                  placeholder={t('Search description, user, source, location…')}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <div className="inv-activity-pills" role="group" aria-label={t('Movement type')}>
                {TYPE_FILTERS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    className={`inv-activity-pill${type === f.id ? ' active' : ''}`}
                    onClick={() => setType(f.id)}
                  >
                    {t(f.label)}
                  </button>
                ))}
              </div>
              {isStoreScoped || isWarehouseWorker ? (
                <span className="filter-select" aria-label={t('Location type')}>
                  {isWarehouseWorker ? warehouseLogLabel : storeLogLabel}
                </span>
              ) : (
                <select
                  className="filter-select"
                  value={locationKind}
                  onChange={(e) => setLocationKind(e.target.value)}
                  aria-label={t('Location type')}
                >
                  {LOCATION_FILTERS.map((f) => (
                    <option key={f.id} value={f.id}>
                      {t(f.label)}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          <div className="inv-activity-filters">
            <select
              className="filter-select"
              value={datePreset}
              onChange={(e) => setDatePreset(e.target.value)}
              aria-label={t('Date range')}
            >
              {DATE_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {t(p.label)}
                </option>
              ))}
            </select>
            {datePreset === 'custom' && (
              <>
                <input
                  type="date"
                  className="inv-activity-mini"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  aria-label={t('Start date')}
                />
                <input
                  type="date"
                  className="inv-activity-mini"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  aria-label={t('End date')}
                />
              </>
            )}
            <input
              className="inv-activity-mini inv-activity-grow"
              list="activity-item-options"
              value={item}
              placeholder={t('Item or SKU')}
              onChange={(e) => setItem(e.target.value)}
              aria-label={t('Item or SKU')}
            />
            <datalist id="activity-item-options">
              {(facets.items || []).map((opt) => {
                const value = opt.sku ? `${opt.name} · ${opt.sku}` : opt.name;
                return <option key={value} value={value} />;
              })}
            </datalist>
            <input
              className="inv-activity-mini"
              value={reference}
              placeholder={t('Purchase or reference')}
              onChange={(e) => setReference(e.target.value)}
              aria-label={t('Purchase or reference')}
            />
            <select
              className="filter-select"
              value={user}
              onChange={(e) => setUser(e.target.value)}
              aria-label={t('User')}
            >
              <option value="">{t('All users')}</option>
              {user && !(facets.users || []).includes(user) && <option value={user}>{user}</option>}
              {(facets.users || []).map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
            <select
              className="filter-select"
              value={action}
              onChange={(e) => setAction(e.target.value)}
              aria-label={t('Action type')}
            >
              {(isWarehouseWorker ? ACTION_FILTERS.filter((f) => f.id !== 'sale' && f.id !== 'return') : ACTION_FILTERS).map((f) => (
                <option key={f.id} value={f.id}>
                  {t(f.label)}
                </option>
              ))}
            </select>
            <input
              type="number"
              min="1"
              className="inv-activity-mini inv-activity-qty"
              value={minQty}
              placeholder={t('Min qty')}
              onChange={(e) => setMinQty(e.target.value)}
              aria-label={t('Minimum quantity change')}
            />
            <select
              className="filter-select"
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              aria-label={t('Sort by')}
            >
              {SORTS.map((s) => (
                <option key={s.id} value={s.id}>
                  {t('Sort by')}: {t(s.label)}
                </option>
              ))}
            </select>
            <div className="inv-activity-actions">
              <button
                type="button"
                className="btn-ghost inv-activity-export"
                onClick={printReport}
                disabled={printing || exporting || loading}
              >
                <i className={`fas ${printing ? 'fa-spinner fa-spin' : 'fa-print'}`} />
                {t('Print Report')}
              </button>
              <button type="button" className="btn-ghost inv-activity-export" onClick={exportCsv} disabled={exporting || printing || loading}>
                <i className={`fas ${exporting ? 'fa-spinner fa-spin' : 'fa-download'}`} />
                {t('Export')}
              </button>
            </div>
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
              <button type="button" className="inv-activity-chip-clear" onClick={clearFilters}>
                {t('Clear filters')}
              </button>
            </div>
          )}
        </div>

        {error && (
          <div className="inv-fetch-error" style={{ marginBottom: 12 }}>
            {error}
          </div>
        )}

        <div className="inv-activity-list">
          {loading && (
            <div className="inv-activity-empty">
              <i className="fas fa-spinner fa-spin" /> {t('Loading movements…')}
            </div>
          )}
          {!loading && !logs.length && (
            <div className="inv-activity-empty">
              <i className="fas fa-history" />
              <p>{emptyHint}</p>
              {filtersActive && (
                <button type="button" className="btn-ghost" onClick={clearFilters}>
                  {t('Clear filters')}
                </button>
              )}
            </div>
          )}
          {!loading &&
            logs.map((log) => (
              <div key={log.id || log._id} className={`log-entry ${log.type || ''}`}>
                <div className={`log-icon ${log.type}`}>
                  <i className={`fas fa-arrow-${log.type === 'inbound' ? 'down' : 'up'}`} />
                </div>
                <div className="log-info">
                  <div className="log-desc">
                    <LinkedDesc log={log} />
                  </div>
                  <div className="log-meta">
                    <span className="inv-activity-loc">
                      <i
                        className={`fas ${
                          log.locationKind === 'store'
                            ? 'fa-store'
                            : log.locationKind === 'shipment'
                              ? 'fa-ship'
                              : 'fa-warehouse'
                        }`}
                      />
                      {log.locationName}
                    </span>
                    <span>{log.date}</span>
                    <span>{log.user}</span>
                    <span>{t(actionLabel(log.action))}</span>
                  </div>
                </div>
                <div className="log-right">
                  <div className={`log-qty ${log.type}`}>
                    {log.type === 'inbound' ? '+' : '-'}
                    {log.qty}
                  </div>
                  <div className="log-date">{logClock(log, locale)}</div>
                </div>
              </div>
            ))}
        </div>

        <TablePagination
          page={pagination.page || page}
          pages={pagination.pages || 1}
          total={pagination.total ?? summary.total}
          pageSize={pagination.pageSize || pageSize}
          onPage={setPage}
          onPageSize={(size) => {
            setPageSize(size);
            setPage(1);
          }}
          noun="movements"
          disabled={loading}
        />
      </div>
    </AppShell>
  );
}
