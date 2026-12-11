import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import AppShell from '../../layout/AppShell';
import { shippingApi } from '../../services/shippingApi';
import { useAuth } from '../../context/AuthContext';
import { usePermissions } from '../../hooks/usePermissions';
import { printShippingActivityReport } from '../../utils/activityLogExport';
import { useLocale, useT } from '../../i18n/LanguageContext';
import AccountantReadOnlyNotice from '../../components/AccountantReadOnlyNotice';
import TablePagination from '../../components/common/TablePagination';

const ACTIONS = [
  { id: 'all', label: 'All' },
  { id: 'created', label: 'Created' },
  { id: 'updated', label: 'Updated' },
  { id: 'started', label: 'Started' },
  { id: 'status_changed', label: 'Status Changed' },
  { id: 'cancelled', label: 'Cancelled' },
  { id: 'deleted', label: 'Deleted' },
  { id: 'items', label: 'Items Updated' },
  { id: 'documents', label: 'Documents' },
  { id: 'tracking', label: 'Tracking Update' },
  { id: 'landed_cost', label: 'Landed Cost' }
];

const PILLS = [
  { id: 'all', label: 'All' },
  { id: 'created', label: 'Created' },
  { id: 'started', label: 'Started' },
  { id: 'status_changed', label: 'Status Changed' },
  { id: 'cancelled', label: 'Cancelled' },
  { id: 'items', label: 'Items Updated' },
  { id: 'documents', label: 'Documents' }
];

const DATE_PRESETS = [
  { id: 'all', label: 'All time' },
  { id: 'today', label: 'Today' },
  { id: 'week', label: 'This week' },
  { id: 'month', label: 'This month' },
  { id: '30', label: 'Last 30 days' },
  { id: 'custom', label: 'Custom' }
];

const SORTS = [
  { id: 'newest', label: 'Newest first' },
  { id: 'oldest', label: 'Oldest first' },
  { id: 'shipment', label: 'Shipment ID (A–Z)' },
  { id: 'action', label: 'Activity type (A–Z)' }
];

const ICONS = {
  created: { icon: 'fa-plus', tone: 'inbound' },
  updated: { icon: 'fa-pen', tone: 'neutral' },
  started: { icon: 'fa-play', tone: 'inbound' },
  status_changed: { icon: 'fa-exchange-alt', tone: 'neutral' },
  cancelled: { icon: 'fa-ban', tone: 'outbound' },
  deleted: { icon: 'fa-trash', tone: 'outbound' },
  items: { icon: 'fa-box', tone: 'neutral' },
  documents: { icon: 'fa-file-alt', tone: 'neutral' },
  tracking: { icon: 'fa-map-marker-alt', tone: 'neutral' },
  landed_cost: { icon: 'fa-calculator', tone: 'neutral' }
};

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
  if (preset === '30') {
    const start = new Date(today);
    start.setDate(start.getDate() - 29);
    return { from: localISO(start), to: end };
  }
  if (preset === 'week') {
    const start = new Date(today);
    const day = start.getDay();
    start.setDate(start.getDate() - (day === 0 ? 6 : day - 1));
    return { from: localISO(start), to: end };
  }
  if (preset === 'month') {
    return { from: localISO(new Date(today.getFullYear(), today.getMonth(), 1)), to: end };
  }
  return { from: '', to: '' };
}

function logClock(row, locale) {
  if (!row?.occurredAt) return '';
  const parsed = new Date(row.occurredAt);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' });
}

function csvEscape(value) {
  const s = value == null ? '' : String(value);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function entryTone(row) {
  if (row.action === 'items') {
    return /^Removed /i.test(row.desc || '') ? 'outbound' : 'inbound';
  }
  return ICONS[row.action]?.tone || 'neutral';
}

function shipmentHref(row) {
  if (!row.shipmentId || row.action === 'deleted') return '';
  return `/shipping?shipment=${encodeURIComponent(row.shipmentId)}`;
}

export default function ShippingActivityLogPage() {
  const t = useT();
  const locale = useLocale();
  const { user: authUser } = useAuth();
  const { isWarehouseManager, isWarehouseSupervisor, isInventoryController } = usePermissions();
  const warehouseScopedLog = isWarehouseManager || isWarehouseSupervisor || isInventoryController;
  const [logs, setLogs] = useState([]);
  const [summary, setSummary] = useState({ total: 0, created: 0, statusChanges: 0, cancellations: 0, documents: 0 });
  const [facets, setFacets] = useState({ users: [], shipments: [], statuses: [] });
  const [pagination, setPagination] = useState({ page: 1, pageSize: 25, total: 0, pages: 1 });
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState('');
  const [searchDebounced, setSearchDebounced] = useState('');
  const [datePreset, setDatePreset] = useState('all');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [shipmentId, setShipmentId] = useState('');
  const [shipmentDebounced, setShipmentDebounced] = useState('');
  const [user, setUser] = useState('');
  const [status, setStatus] = useState('');
  const [action, setAction] = useState('all');
  const [sort, setSort] = useState('newest');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  useEffect(() => {
    const id = setTimeout(() => setSearchDebounced(search.trim()), 300);
    return () => clearTimeout(id);
  }, [search]);

  useEffect(() => {
    const id = setTimeout(() => setShipmentDebounced(shipmentId.trim()), 300);
    return () => clearTimeout(id);
  }, [shipmentId]);

  const dateRange = useMemo(() => {
    if (datePreset === 'custom') return { from: customFrom, to: customTo };
    return rangeForPreset(datePreset);
  }, [datePreset, customFrom, customTo]);

  const query = useMemo(
    () => ({
      search: searchDebounced || undefined,
      from: dateRange.from || undefined,
      to: dateRange.to || undefined,
      shipmentId: shipmentDebounced || undefined,
      user: user || undefined,
      status: status || undefined,
      action: action !== 'all' ? action : undefined,
      sort
    }),
    [searchDebounced, dateRange.from, dateRange.to, shipmentDebounced, user, status, action, sort]
  );

  useEffect(() => {
    setPage(1);
  }, [query]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    shippingApi
      .activity({ ...query, page, limit: pageSize })
      .then((res) => {
        if (cancelled) return;
        const p = res.data?.pagination || {};
        setLogs(res.data?.data || []);
        setSummary(res.data?.summary || { total: 0, created: 0, statusChanges: 0, cancellations: 0, documents: 0 });
        setFacets(res.data?.facets || { users: [], shipments: [], statuses: [] });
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
        setSummary({ total: 0, created: 0, statusChanges: 0, cancellations: 0, documents: 0 });
        setPagination({ page: 1, pageSize, total: 0, pages: 1 });
        setError(err.response?.data?.message || t('Could not load the shipping activity log'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [query, page, pageSize, t]);

  useEffect(() => {
    let cancelled = false;
    const timer = setInterval(() => {
      shippingApi.activity({ ...query, page, limit: pageSize }).then((res) => {
        if (cancelled) return;
        const p = res.data?.pagination || {};
        setLogs(res.data?.data || []);
        setSummary(res.data?.summary || { total: 0, created: 0, statusChanges: 0, cancellations: 0, documents: 0 });
        setFacets(res.data?.facets || { users: [], shipments: [], statuses: [] });
        setPagination({
          page: Number(p.page) || page,
          pageSize: Number(p.pageSize || p.limit) || pageSize,
          total: Number(p.total) || 0,
          pages: Number(p.pages) || 1
        });
      }).catch(() => {});
    }, 30000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [query, page, pageSize]);

  const actionLabel = (id) => ACTIONS.find((a) => a.id === id)?.label || id;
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
  if (action !== 'all') chips.push({ id: 'action', label: t(actionLabel(action)), clear: () => setAction('all') });
  if (shipmentDebounced) chips.push({ id: 'shipment', label: shipmentDebounced, clear: () => setShipmentId('') });
  if (user) chips.push({ id: 'user', label: user, clear: () => setUser('') });
  if (status) chips.push({ id: 'status', label: status, clear: () => setStatus('') });

  const clearFilters = () => {
    setSearch('');
    setDatePreset('all');
    setCustomFrom('');
    setCustomTo('');
    setShipmentId('');
    setUser('');
    setStatus('');
    setAction('all');
    setSort('newest');
  };

  const filtersActive = chips.length > 0 || sort !== 'newest';
  const emptyHint = filtersActive
    ? t('No shipping activity matches your filters.')
    : t('No shipping activity yet. Creating or editing a shipment, changing its status, transferring goods, and uploading documents appear here.');

  const loadFiltered = async () => {
    const res = await shippingApi.activity({ ...query, all: 1, page: 1, limit: 500 });
    return (res.data?.data || []).map((row) => ({ ...row, time: logClock(row, locale) }));
  };

  const exportCsv = async () => {
    setExporting(true);
    try {
      const rows = await loadFiltered();
      if (!rows.length) return;
      const headers = [t('Date'), t('Time'), t('Activity'), t('Description'), t('Shipment'), t('Route'), t('User'), t('Status'), t('Details')];
      const lines = [
        headers.map(csvEscape).join(','),
        ...rows.map((row) =>
          [row.date, row.time, t(actionLabel(row.action)), row.desc, row.shipmentId, row.route, row.user, row.status, row.details]
            .map(csvEscape)
            .join(',')
        )
      ];
      const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `shipping-activity-${localISO(new Date())}.csv`;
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
      const rows = await loadFiltered();
      if (!rows.length) return;
      const sortText = SORTS.find((s) => s.id === sort)?.label || 'Newest first';
      const ok = printShippingActivityReport({
        rows,
        summary,
        businessName: authUser?.businessName || 'CargoTrader',
        filters: chips.length ? chips.map((chip) => chip.label).join(' · ') : t('All activities'),
        sortLabel: t(sortText),
        actionLabel: (id) => t(actionLabel(id))
      });
      if (!ok) setError(t('Allow pop-ups to print the activity report'));
    } catch (err) {
      setError(err.response?.data?.message || t('Could not print the log'));
    } finally {
      setPrinting(false);
    }
  };

  return (
    <AppShell searchPlaceholder={t('Search description, shipment, user, route…')}>
      <div className="content inv-scroll-layout inv-activity-page">
        <AccountantReadOnlyNotice module="shipping" />

        <div className="inv-page-sticky inv-activity-chrome">
          <div className="inv-activity-chrome-strip">
            <div className="page-header">
              <div>
                <h1>{t('Shipping Activity Log')}</h1>
                <p className="page-sub page-chrome-dense-hide">
                  {warehouseScopedLog
                    ? t('Activity for shipments linked to your assigned warehouses. Log entries cannot be edited or deleted.')
                    : t('Created, edited, started, status changes, cancellations, item transfers, documents, tracking, and landed cost updates for every shipment.')}
                </p>
              </div>
            </div>

            <div className="inv-activity-summary" aria-label={t('Total Activities')}>
              <div className="inv-activity-kpi">
                <span>{t('Total Activities')}</span>
                <strong>{summary.total}</strong>
              </div>
              <div className="inv-activity-kpi inbound">
                <span>{t('Shipments Created')}</span>
                <strong>{summary.created}</strong>
              </div>
              <div className="inv-activity-kpi">
                <span>{t('Status Changes')}</span>
                <strong>{summary.statusChanges}</strong>
              </div>
              <div className="inv-activity-kpi outbound">
                <span>{t('Cancellations')}</span>
                <strong>{summary.cancellations}</strong>
              </div>
              <div className="inv-activity-kpi">
                <span>{t('Documents Added')}</span>
                <strong>{summary.documents}</strong>
              </div>
            </div>

            <div className="toolbar inv-action-bar inv-activity-toolbar">
              <div className="toolbar-search">
                <i className="fas fa-search search-icon" />
                <input
                  type="search"
                  placeholder={t('Search description, shipment, user, route…')}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <div className="inv-activity-pills" role="group" aria-label={t('Activity type')}>
                {PILLS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    className={`inv-activity-pill${action === f.id ? ' active' : ''}`}
                    onClick={() => setAction(f.id)}
                  >
                    {t(f.label)}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="inv-activity-filters">
            <select className="filter-select" value={datePreset} onChange={(e) => setDatePreset(e.target.value)} aria-label={t('Date range')}>
              {DATE_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>{t(p.label)}</option>
              ))}
            </select>
            {datePreset === 'custom' && (
              <>
                <input type="date" className="inv-activity-mini" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} aria-label={t('Start date')} />
                <input type="date" className="inv-activity-mini" value={customTo} onChange={(e) => setCustomTo(e.target.value)} aria-label={t('End date')} />
              </>
            )}
            <input
              className="inv-activity-mini"
              list="shipping-activity-shipments"
              value={shipmentId}
              placeholder={t('Shipment ID')}
              onChange={(e) => setShipmentId(e.target.value)}
              aria-label={t('Shipment ID')}
            />
            <datalist id="shipping-activity-shipments">
              {(facets.shipments || []).map((id) => (
                <option key={id} value={id} />
              ))}
            </datalist>
            <select className="filter-select" value={user} onChange={(e) => setUser(e.target.value)} aria-label={t('User')}>
              <option value="">{t('All users')}</option>
              {user && !(facets.users || []).includes(user) && <option value={user}>{user}</option>}
              {(facets.users || []).map((name) => (
                <option key={name} value={name}>{name}</option>
              ))}
            </select>
            <select className="filter-select" value={status} onChange={(e) => setStatus(e.target.value)} aria-label={t('Status')}>
              <option value="">{t('All statuses')}</option>
              {status && !(facets.statuses || []).includes(status) && <option value={status}>{status}</option>}
              {(facets.statuses || []).map((name) => (
                <option key={name} value={name}>{name}</option>
              ))}
            </select>
            <select className="filter-select" value={action} onChange={(e) => setAction(e.target.value)} aria-label={t('Activity type')}>
              {ACTIONS.map((f) => (
                <option key={f.id} value={f.id}>{f.id === 'all' ? t('All activities') : t(f.label)}</option>
              ))}
            </select>
            <select className="filter-select" value={sort} onChange={(e) => setSort(e.target.value)} aria-label={t('Sort by')}>
              {SORTS.map((s) => (
                <option key={s.id} value={s.id}>{t('Sort by')}: {t(s.label)}</option>
              ))}
            </select>
            <div className="inv-activity-actions">
              <button type="button" className="btn-ghost inv-activity-export" onClick={printReport} disabled={printing || exporting || loading}>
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
                {t('Clear all filters')}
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
              <i className="fas fa-spinner fa-spin" /> {t('Loading activity…')}
            </div>
          )}
          {!loading && !logs.length && (
            <div className="inv-activity-empty">
              <i className="fas fa-history" />
              <p>{emptyHint}</p>
              {filtersActive && (
                <button type="button" className="btn-ghost" onClick={clearFilters}>
                  {t('Clear all filters')}
                </button>
              )}
            </div>
          )}
          {!loading && logs.map((log) => {
            const tone = entryTone(log);
            const icon = ICONS[log.action]?.icon || 'fa-history';
            const href = shipmentHref(log);
            return (
              <div key={log.id} className={`log-entry ${tone}`}>
                <div className={`log-icon ${tone}`}>
                  <i className={`fas ${icon}`} />
                </div>
                <div className="log-info">
                  <div className="log-desc">{log.desc}</div>
                  <div className="log-meta">
                    {log.route && (
                      <span className="inv-activity-loc">
                        <i className="fas fa-route" />
                        {log.route}
                      </span>
                    )}
                    {log.shipmentId && (
                      href ? <Link className="log-link" to={href}>{log.shipmentId}</Link> : <span>{log.shipmentId}</span>
                    )}
                    <span>{log.date}</span>
                    <span>{log.user}</span>
                    <span>{t(actionLabel(log.action))}</span>
                    {log.status && <span>{log.status}</span>}
                    {log.details && <span>{log.details}</span>}
                  </div>
                </div>
                <div className="log-right">
                  <div className={`log-qty ${tone}`}>{log.shipmentId || t(actionLabel(log.action))}</div>
                  <div className="log-date">{logClock(log, locale)}</div>
                </div>
              </div>
            );
          })}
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
          noun="activities"
          disabled={loading}
        />
      </div>
    </AppShell>
  );
}
