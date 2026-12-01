import { useEffect, useMemo, useState } from 'react';
import { useToast } from '../../context/ToastContext';
import { useLocale, useT } from '../../i18n/LanguageContext';
import { printActivityLogReport } from '../../utils/activityLogExport';
import TablePagination from '../common/TablePagination';

const TYPE_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'inbound', label: 'Inbound' },
  { id: 'outbound', label: 'Outbound' }
];

const SOURCE_FILTERS = [
  { id: 'Purchase', label: 'Purchase' },
  { id: 'Warehouse Transfer', label: 'Warehouse transfer' },
  { id: 'Store Transfer', label: 'Store transfer' },
  { id: 'Store Return', label: 'Store return' },
  { id: 'POS Sale', label: 'POS sale' },
  { id: 'Sales Return', label: 'Sales return' },
  { id: 'Shipment', label: 'Shipment' },
  { id: 'Write-off', label: 'Write-off' }
];

const DATE_PRESETS = [
  { id: 'all', label: 'Any date' },
  { id: 'today', label: 'Today' },
  { id: '7', label: 'Last 7 days' },
  { id: '30', label: 'Last 30 days' },
  { id: 'custom', label: 'Custom range' }
];

const SORTS = [
  { id: 'newest', label: 'Newest first' },
  { id: 'oldest', label: 'Oldest first' },
  { id: 'item', label: 'Item name (A–Z)' },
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

function logDay(log) {
  const raw = String(log?.date || '').slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  if (log?.createdAt) {
    const parsed = new Date(log.createdAt);
    if (!Number.isNaN(parsed.getTime())) return localISO(parsed);
  }
  return '';
}

function logClock(log, locale) {
  if (!log?.createdAt) return '';
  const parsed = new Date(log.createdAt);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' });
}

function logTime(log) {
  if (log?.createdAt) {
    const parsed = new Date(log.createdAt).getTime();
    if (Number.isFinite(parsed)) return parsed;
  }
  const day = logDay(log);
  return day ? new Date(`${day}T12:00:00`).getTime() : 0;
}

function logReference(log) {
  const hits = String(log?.desc || '').match(/\b(?:PUR|TXN)-[A-Za-z0-9-]+\b/gi);
  return hits ? [...new Set(hits)].join(' ') : '';
}

function csvEscape(value) {
  const s = value == null ? '' : String(value);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export default function StoreInventoryLog({ logs, loading, storeName }) {
  const t = useT();
  const locale = useLocale();
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [type, setType] = useState('all');
  const [source, setSource] = useState('all');
  const [datePreset, setDatePreset] = useState('all');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [item, setItem] = useState('');
  const [reference, setReference] = useState('');
  const [user, setUser] = useState('');
  const [minQty, setMinQty] = useState('');
  const [sort, setSort] = useState('newest');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  useEffect(() => {
    setPage(1);
  }, [search, type, source, user, minQty, item, reference, datePreset, customFrom, customTo, sort]);

  const users = useMemo(() => {
    const names = new Set();
    logs.forEach((log) => {
      const name = String(log.user || '').trim();
      if (name) names.add(name);
    });
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [logs]);

  const sources = useMemo(() => {
    const known = new Set(SOURCE_FILTERS.map((row) => row.id));
    const extra = [];
    logs.forEach((log) => {
      const name = String(log.source || '').trim();
      if (name && !known.has(name) && !extra.includes(name)) extra.push(name);
    });
    extra.sort((a, b) => a.localeCompare(b));
    return [
      ...SOURCE_FILTERS,
      ...extra.map((name) => ({ id: name, label: name }))
    ];
  }, [logs]);

  const dateRange = datePreset === 'custom'
    ? { from: customFrom, to: customTo }
    : rangeForPreset(datePreset);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const itemQ = item.trim().toLowerCase();
    const refQ = reference.trim().toLowerCase();
    const min = Number(minQty);
    const rows = logs.filter((log) => {
      if (type !== 'all' && log.type !== type) return false;
      if (source !== 'all' && String(log.source || '') !== source) return false;
      if (user && String(log.user || '') !== user) return false;
      if (Number.isFinite(min) && min > 0 && Math.abs(Number(log.qty) || 0) < min) return false;
      const day = logDay(log);
      if (dateRange.from && (!day || day < dateRange.from)) return false;
      if (dateRange.to && (!day || day > dateRange.to)) return false;
      const desc = String(log.desc || '').toLowerCase();
      if (itemQ && !desc.includes(itemQ)) return false;
      if (refQ && !desc.includes(refQ) && !logReference(log).toLowerCase().includes(refQ)) return false;
      if (q) {
        const hay = `${log.desc || ''} ${log.user || ''} ${log.source || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    rows.sort((a, b) => {
      if (sort === 'oldest') return logTime(a) - logTime(b);
      if (sort === 'item') return String(a.desc || '').localeCompare(String(b.desc || ''));
      if (sort === 'user') return String(a.user || '').localeCompare(String(b.user || ''));
      if (sort === 'qty') return (Number(b.qty) || 0) - (Number(a.qty) || 0) || logTime(b) - logTime(a);
      return logTime(b) - logTime(a);
    });
    return rows;
  }, [logs, search, type, source, user, minQty, item, reference, dateRange.from, dateRange.to, sort]);

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize) || 1);
  const safePage = Math.min(page, pages);
  const pageRows = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const summary = useMemo(() => {
    const next = filtered.reduce(
      (acc, log) => {
        const qty = Math.abs(Number(log.qty) || 0);
        acc.total += 1;
        if (log.type === 'outbound') acc.outbound += qty;
        else acc.inbound += qty;
        return acc;
      },
      { total: 0, inbound: 0, outbound: 0, net: 0 }
    );
    next.net = next.inbound - next.outbound;
    return next;
  }, [filtered]);

  const sourceLabel = (id) => sources.find((row) => row.id === id)?.label || id;
  const dateLabel = () => {
    if (datePreset === 'custom') {
      if (customFrom && customTo) return `${customFrom} – ${customTo}`;
      return customFrom || customTo || '';
    }
    if (datePreset === 'all') return '';
    return DATE_PRESETS.find((p) => p.id === datePreset)?.label || '';
  };

  const chips = [];
  if (search.trim()) chips.push({ id: 'search', label: search.trim(), clear: () => setSearch('') });
  if (type !== 'all') {
    chips.push({
      id: 'type',
      label: t(type === 'inbound' ? 'Inbound' : 'Outbound'),
      clear: () => setType('all')
    });
  }
  if (source !== 'all') {
    chips.push({ id: 'source', label: t(sourceLabel(source)), clear: () => setSource('all') });
  }
  const dateText = dateLabel();
  if (dateText) {
    chips.push({
      id: 'date',
      label: datePreset === 'custom' ? dateText : t(dateText),
      clear: () => {
        setDatePreset('all');
        setCustomFrom('');
        setCustomTo('');
      }
    });
  }
  if (item.trim()) chips.push({ id: 'item', label: item.trim(), clear: () => setItem('') });
  if (reference.trim()) chips.push({ id: 'ref', label: reference.trim(), clear: () => setReference('') });
  if (user) chips.push({ id: 'user', label: user, clear: () => setUser('') });
  if (Number(minQty) > 0) {
    chips.push({ id: 'qty', label: `${t('Min qty')} ${minQty}`, clear: () => setMinQty('') });
  }

  const clearFilters = () => {
    setSearch('');
    setType('all');
    setSource('all');
    setDatePreset('all');
    setCustomFrom('');
    setCustomTo('');
    setItem('');
    setReference('');
    setUser('');
    setMinQty('');
    setSort('newest');
  };

  const filtersActive = chips.length > 0 || sort !== 'newest';
  const net = summary.net;
  const netText = `${net > 0 ? '+' : net < 0 ? '−' : ''}${Math.abs(net)}`;

  const exportCsv = () => {
    if (!filtered.length) {
      showToast(t('No movements to export'));
      return;
    }
    const headers = [t('Date'), t('Type'), t('Description'), t('Source'), t('User'), t('Reference'), t('Qty'), t('When')];
    const lines = [
      headers.map(csvEscape).join(','),
      ...filtered.map((row) =>
        [
          row.date || '',
          row.type || '',
          row.desc || '',
          row.source || '',
          row.user || '',
          logReference(row),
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
    a.download = `store-log-${localISO(new Date())}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const printReport = () => {
    if (!filtered.length) {
      showToast(t('No movements to print'));
      return;
    }
    const sortText = SORTS.find((row) => row.id === sort)?.label || 'Newest first';
    const ok = printActivityLogReport({
      rows: filtered.map((row) => ({
        ...row,
        ago: logClock(row, locale),
        locationName: storeName || row.source || '',
        action: row.source || '',
        purchaseId: logReference(row)
      })),
      summary,
      businessName: storeName || 'CargoTrader',
      filters: chips.length ? chips.map((chip) => chip.label).join(' · ') : t('All movements'),
      sortLabel: t(sortText),
      title: 'Inbound / Outbound Log'
    });
    if (!ok) showToast(t('Allow pop-ups to print the activity report'));
  };

  return (
    <div className="store-inv-log">
      <div className="store-inv-log-head">
        <p className="stock-view-hint store-inv-log-sub">
          {t('Inbound and outbound movements for {name}').replace('{name}', storeName)}
        </p>
        <div className="store-inv-log-head-tools">
          <button type="button" className="btn-ghost inv-activity-export" onClick={printReport} title={t('Print Report')} aria-label={t('Print Report')}>
            <i className="fas fa-print" />
          </button>
          <button type="button" className="btn-ghost inv-activity-export" onClick={exportCsv} title={t('Export')} aria-label={t('Export')}>
            <i className="fas fa-download" />
          </button>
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
        </div>
      </div>

      <div className="store-inv-log-panel">
      <div className="toolbar inv-action-bar inv-activity-toolbar">
        <div className="toolbar-search">
          <i className="fas fa-search search-icon" />
          <input
            type="search"
            placeholder={t('Search description, user, or source…')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label={t('Search description, user, or source…')}
          />
        </div>
        <div className="inv-activity-pills" role="group" aria-label={t('Movement type')}>
          {TYPE_FILTERS.map((filter) => (
            <button
              key={filter.id}
              type="button"
              className={`inv-activity-pill${type === filter.id ? ' active' : ''}`}
              onClick={() => setType(filter.id)}
            >
              {t(filter.label)}
            </button>
          ))}
        </div>
        <select
          className="filter-select"
          value={source}
          onChange={(e) => setSource(e.target.value)}
          aria-label={t('All sources')}
        >
          <option value="all">{t('All sources')}</option>
          {sources.map((filter) => (
            <option key={filter.id} value={filter.id}>
              {t(filter.label)}
            </option>
          ))}
        </select>
      </div>

      <div className="inv-activity-filters">
        <select
          className="filter-select"
          value={datePreset}
          onChange={(e) => setDatePreset(e.target.value)}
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
          value={item}
          placeholder={t('Item or SKU')}
          onChange={(e) => setItem(e.target.value)}
          aria-label={t('Item or SKU')}
        />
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
          {user && !users.includes(user) && <option value={user}>{user}</option>}
          {users.map((name) => (
            <option key={name} value={name}>
              {name}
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
          {SORTS.map((option) => (
            <option key={option.id} value={option.id}>
              {t(option.label)}
            </option>
          ))}
        </select>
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

      {loading && !logs.length ? (
        <div style={{ padding: 32, textAlign: 'center', color: 'var(--text-light)' }}>
          <i className="fas fa-spinner fa-spin" /> {t('Loading movements…')}
        </div>
      ) : !logs.length ? (
        <div className="damage-empty">
          <i className="fas fa-history" />
          <div className="empty-title">{t('No activity logged yet')}</div>
          <div className="empty-sub">{t('Transfers, write-offs, and POS sales will appear in this log')}</div>
        </div>
      ) : !filtered.length ? (
        <div className="damage-empty">
          <i className="fas fa-filter" />
          <div className="empty-title">{t('No movements match your filters.')}</div>
        </div>
      ) : (
        pageRows.map((log) => (
          <div key={log._id || `${log.desc}-${log.date}-${log.qty}`} className="log-entry">
            <div className={`log-icon ${log.type}`}>
              <i className={`fas fa-arrow-${log.type === 'inbound' ? 'down' : 'up'}`} />
            </div>
            <div className="log-info">
              <div className="log-desc">{log.desc}</div>
              <div className="log-meta">
                <span>{log.date}</span>
                <span>{log.user}</span>
                <span>{log.source}</span>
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
        ))
      )}

      <TablePagination
        page={safePage}
        pages={pages}
        total={filtered.length}
        pageSize={pageSize}
        onPage={setPage}
        onPageSize={(size) => {
          setPageSize(size);
          setPage(1);
        }}
        noun="movements"
        disabled={loading}
      />
    </div>
  );
}
