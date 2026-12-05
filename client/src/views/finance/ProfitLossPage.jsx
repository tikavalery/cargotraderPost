import { useEffect, useMemo, useRef, useState } from 'react';
import FinanceLayout from '../../components/finance/FinanceLayout';
import FinanceScopeBar from '../../components/finance/FinanceScopeBar';
import ProfitLossKpiCard from '../../components/finance/ProfitLossKpiCard';
import ProfitLossStatement from '../../components/finance/ProfitLossStatement';
import { ExportButtons } from '../../components/finance/FinanceNavbar';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useT } from '../../i18n/LanguageContext';
import { financeApi } from '../../services/financeApi';
import { useCurrency } from '../../context/CurrencyContext';
import { useFinanceFilters } from '../../context/FinanceFilterContext';
import { financeScopedPath, financeTimeLabel } from '../../constants/financeFilters';
import { useFinanceSourceLabel } from '../../components/finance/FinanceSourceSelect';
import FinanceSortSelect from '../../components/finance/FinanceSortSelect';
import { emptyProfitLossData, normalizeProfitLossData } from '../../utils/normalizeProfitLoss';
import {
  copyProfitLossSummary,
  emailProfitLossToAccountant,
  exportProfitLossExcel,
  exportProfitLossPdf
} from '../../utils/profitLossExport';

function monthStart(d = new Date()) {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

function toInputDate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatDisplayDate(iso) {
  if (!iso) return '—';
  const d = new Date(`${iso}T12:00:00`);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

const PL_SORT_OPTIONS = [
  { value: 'statement', label: 'Statement order' },
  { value: 'amount-desc', label: 'Amount (high to low)' },
  { value: 'amount-asc', label: 'Amount (low to high)' },
  { value: 'name-asc', label: 'Line (A–Z)' },
  { value: 'name-desc', label: 'Line (Z–A)' }
];

function sortPlStatement(rows, sort) {
  if (!sort || sort === 'statement') return rows;
  const out = [];
  let lines = [];
  const flush = () => {
    if (!lines.length) return;
    const sorted = [...lines].sort((a, b) => {
      if (sort.startsWith('amount')) {
        const av = Math.abs(Number(a.amountXaf) || 0);
        const bv = Math.abs(Number(b.amountXaf) || 0);
        const mult = sort.endsWith('asc') ? 1 : -1;
        if (av !== bv) return (av - bv) * mult;
      }
      const cmp = String(a.label || '').localeCompare(String(b.label || ''), undefined, { sensitivity: 'base' });
      return sort.endsWith('desc') ? -cmp : cmp;
    });
    out.push(...sorted);
    lines = [];
  };
  for (const row of rows || []) {
    if (row.type === 'line') lines.push(row);
    else {
      flush();
      out.push(row);
    }
  }
  flush();
  return out;
}

function formatRangeLabel(range) {
  const now = new Date();
  if (range === 'month') {
    const start = monthStart(now);
    const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    return `${formatDisplayDate(toInputDate(start))} – ${formatDisplayDate(toInputDate(end))}`;
  }
  if (range === 'last_month') {
    const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const end = new Date(now.getFullYear(), now.getMonth(), 0);
    return `${formatDisplayDate(toInputDate(start))} – ${formatDisplayDate(toInputDate(end))}`;
  }
  if (range === 'quarter') {
    const q = Math.floor(now.getMonth() / 3);
    const start = new Date(now.getFullYear(), q * 3, 1);
    const end = new Date(now.getFullYear(), q * 3 + 3, 0);
    return `${formatDisplayDate(toInputDate(start))} – ${formatDisplayDate(toInputDate(end))}`;
  }
  if (range === 'ytd') {
    const start = new Date(now.getFullYear(), 0, 1);
    return `${formatDisplayDate(toInputDate(start))} – ${formatDisplayDate(toInputDate(now))}`;
  }
  return financeTimeLabel(range);
}

function SendAccountantModal({ open, onClose, onExcel, onPdf, onCopy, onEmail }) {
  if (!open) return null;
  return (
    <div className="pos-modal-overlay open" onClick={onClose} role="presentation">
      <div className="pos-modal fin-expense-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-labelledby="pl-share-title">
        <div className="pos-modal-header">
          <div>
            <div className="pos-modal-title" id="pl-share-title">Send to Accountant</div>
            <p className="fin-modal-sub">Share or export this Profit &amp; Loss statement</p>
          </div>
          <button type="button" className="pos-modal-close" onClick={onClose} aria-label="Close">
            <i className="fas fa-times" />
          </button>
        </div>
        <div className="pos-modal-body">
          <div className="pl-share-choices">
            <button type="button" className="pl-share-choice" onClick={onExcel}>
              <i className="fas fa-file-excel" />
              <strong>Export Excel</strong>
              <span>Download CSV for spreadsheets</span>
            </button>
            <button type="button" className="pl-share-choice" onClick={onPdf}>
              <i className="fas fa-file-pdf" />
              <strong>Export PDF</strong>
              <span>Print or save as PDF</span>
            </button>
            <button type="button" className="pl-share-choice" onClick={onCopy}>
              <i className="fas fa-copy" />
              <strong>Copy Summary</strong>
              <span>Copy text to clipboard</span>
            </button>
            <button type="button" className="pl-share-choice" onClick={onEmail}>
              <i className="fas fa-envelope" />
              <strong>Email Accountant</strong>
              <span>Open email with P&amp;L summary</span>
            </button>
          </div>
        </div>
        <div className="pos-modal-footer">
          <button type="button" className="pos-btn-outline" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}

export default function ProfitLossPage() {
  const t = useT();
  const { user } = useAuth();
  const { currency } = useCurrency();
  const { showToast } = useToast();
  const businessName = user?.businessName || 'That Store';
  const { range, location } = useFinanceFilters();
  const sourceLabel = useFinanceSourceLabel();
  const timeLabel = financeTimeLabel(range);
  const sourceName = location ? (sourceLabel(location) || 'Selected source') : 'All sources';
  const financeTo = (path) => financeScopedPath(path, { range, location });
  const dataRef = useRef(emptyProfitLossData(currency));
  const metaRef = useRef({ rangeLabel: '', businessName });
  const [shareOpen, setShareOpen] = useState(false);

  const exportOpts = () => ({
    businessName: metaRef.current.businessName || businessName,
    rangeLabel: metaRef.current.rangeLabel || '',
    currency
  });

  const handleExport = (fmt) => {
    const data = dataRef.current;
    if (!data) {
      showToast('P&L data not loaded yet');
      return;
    }
    if (fmt === 'excel') {
      const ok = exportProfitLossExcel(data, {
        ...exportOpts(),
        filename: `profit-loss-${stampSafe()}.csv`
      });
      if (ok) showToast('Excel export downloaded', 'success');
      else showToast('Could not export Excel');
      return;
    }
    if (fmt === 'pdf') {
      const ok = exportProfitLossPdf(data, exportOpts());
      if (!ok) showToast('Allow pop-ups to export PDF');
      else showToast('Print dialog opened — save as PDF', 'success');
    }
  };

  const handleCopy = async () => {
    try {
      const ok = await copyProfitLossSummary(dataRef.current, exportOpts());
      if (ok) showToast('P&L summary copied to clipboard', 'success');
      else showToast('Could not copy to clipboard');
    } catch {
      showToast('Could not copy to clipboard');
    }
    setShareOpen(false);
  };

  const handleEmail = () => {
    emailProfitLossToAccountant(dataRef.current, exportOpts());
    showToast('Email draft opened', 'success');
    setShareOpen(false);
  };

  return (
    <>
      <FinanceLayout
        breadcrumbs={[
          { label: 'CargoTrader', to: '/dashboard' },
          { label: 'Finance', to: financeTo('/finance') },
          { label: 'Profit & Loss', current: true }
        ]}
        title={t('Profit & Loss Statement')}
        subtitle={`${t(sourceName)} · ${t(timeLabel)}`}
        hideGlobalFilters
        headerRight={(
          <div className="pl-header-actions">
            <ExportButtons onExport={handleExport} />
            <button
              type="button"
              className="pl-send-accountant"
              onClick={() => setShareOpen(true)}
              title={t('Send to Accountant')}
              aria-label={t('Send to Accountant')}
            >
              <i className="fas fa-paper-plane" />
              <span className="fin-chrome-label">{t('Send to Accountant')}</span>
            </button>
          </div>
        )}
      >
        {({ tick }) => (
          <PlBody
            tick={tick}
            businessName={businessName}
            dataRef={dataRef}
            metaRef={metaRef}
            onOpenShare={() => setShareOpen(true)}
          />
        )}
      </FinanceLayout>

      <SendAccountantModal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        onExcel={() => {
          handleExport('excel');
          setShareOpen(false);
        }}
        onPdf={() => {
          handleExport('pdf');
          setShareOpen(false);
        }}
        onCopy={handleCopy}
        onEmail={handleEmail}
      />
    </>
  );
}

function stampSafe() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
}

function PlBody({ tick, businessName, dataRef, metaRef, onOpenShare }) {
  const t = useT();
  const { currency } = useCurrency();
  const { query } = useFinanceFilters();
  const range = query.range || 'month';
  const [data, setData] = useState(() => emptyProfitLossData(currency));
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [plSort, setPlSort] = useState('statement');

  const rangeLabel = formatRangeLabel(range);

  useEffect(() => {
    if (metaRef) metaRef.current = { businessName, rangeLabel };
  }, [businessName, rangeLabel, metaRef]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    financeApi.profitLoss(query)
      .then((res) => {
        if (cancelled) return;
        const next = normalizeProfitLossData(res.data?.data, currency);
        setData(next);
        if (dataRef) dataRef.current = next;
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(err.response?.data?.message || 'Could not load profit & loss data');
          const empty = emptyProfitLossData(currency);
          setData(empty);
          if (dataRef) dataRef.current = empty;
        }
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [query, tick, dataRef, currency]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        financeApi.profitLoss(query)
          .then((res) => {
            const next = normalizeProfitLossData(res.data?.data, currency);
            setData(next);
            if (dataRef) dataRef.current = next;
          })
          .catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [query, dataRef, currency]);

  const { kpis, statement } = data;
  const statementRows = useMemo(() => sortPlStatement(statement, plSort), [statement, plSort]);

  return (
    <>
      <FinanceScopeBar />
      <div className="pl-toolbar">
        <div className="pl-toolbar-left">
          <div className="pl-date-range">
            <i className="fas fa-calendar" />
            {rangeLabel}
          </div>
          <FinanceSortSelect
            value={plSort}
            onChange={setPlSort}
            options={PL_SORT_OPTIONS}
            label="Sort lines"
          />
        </div>
        <button
          type="button"
          className="pl-send-accountant pl-send-accountant-secondary"
          onClick={onOpenShare}
          title={t('Send to Accountant')}
          aria-label={t('Send to Accountant')}
        >
          <i className="fas fa-paper-plane" />
          <span className="fin-chrome-label">{t('Send to Accountant')}</span>
        </button>
      </div>

      {loading && <div className="pl-banner loading"><i className="fas fa-spinner fa-spin" /> Loading statement…</div>}
      {loadError && !loading && <div className="pl-banner error" role="alert">{loadError}</div>}

      <div className="pl-kpi-row pl-kpi-row-statement">
        <ProfitLossKpiCard
          label="Total Revenue"
          amountXaf={kpis.revenue}
          currency={currency}
          tone="revenue"
        />
        <ProfitLossKpiCard
          label="Cost of Goods Sold"
          amountXaf={kpis.cogs}
          currency={currency}
          tone="goods"
        />
        <ProfitLossKpiCard
          label="Total Op. Expenses"
          amountXaf={kpis.operatingExpenses}
          currency={currency}
          tone="ship"
        />
        <ProfitLossKpiCard
          label="Net Profit"
          amountXaf={kpis.netProfit}
          currency={currency}
          tone="profit"
        />
        <ProfitLossKpiCard
          label="Gross Margin"
          amountXaf={0}
          currency={currency}
          tone="margin"
          customValue={`${kpis.grossMarginPct}%`}
        />
      </div>

      <ProfitLossStatement rows={statementRows} />
    </>
  );
}
