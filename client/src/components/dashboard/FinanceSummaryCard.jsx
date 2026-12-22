import { Link } from 'react-router-dom';
import { useT } from '../../i18n/LanguageContext';
import { TIME_FILTERS } from '../../constants/timeFilters';

const CHIPS = [
  { to: '/finance/revenue', label: 'Revenue' },
  { to: '/finance/expenses', label: 'Expenses' },
  { to: '/finance/profit-loss', label: 'Profit & Loss' }
];

/** API sends e.g. "12.5% margin" / "8% net margin" — translate via catalog keys. */
function translatePlSub(sub, t) {
  const raw = String(sub || '').trim();
  if (!raw) return '';
  const margin = raw.match(/^([\d.]+)%\s+margin$/i);
  if (margin) return t('{pct}% margin', { pct: margin[1] });
  const netMargin = raw.match(/^([\d.]+)%\s+net margin$/i);
  if (netMargin) return t('{pct}% net margin', { pct: netMargin[1] });
  return t(raw);
}

export default function FinanceSummaryCard({ finance, loading, period }) {
  const t = useT();
  if (loading) return <div className="dash-card accent-green skeleton" style={{ minHeight: 420 }} />;

  const fin = finance || {};
  const periodLabel = t(TIME_FILTERS.find((option) => option.value === period)?.label || 'Year to Date');

  return (
    <div className="dash-card accent-green">
      <div className="dash-card-head dash-finance-head">
        <div className="dash-card-title">
          <i className="fas fa-wallet" /> {t('Finance Summary')}
        </div>
        <div className="dash-finance-toolbar">
          <Link to="/finance" className="dash-link">{t('View All →')}</Link>
        </div>
      </div>
      <div className="dash-card-body">
        <div className="dash-fin-kpi-strip">
          <div className="dash-fin-kpi">
            <div className="dash-stat-label">{t('Revenue')}</div>
            <div className="dash-stat-value">{fin.revenue || '—'}</div>
            <div className="dash-stat-sub">
              {t('{count} entries · {period}', {
                count: fin.revenueTxnCount ?? 0,
                period: periodLabel
              })}
            </div>
          </div>
          <div className="dash-fin-kpi">
            <div className="dash-stat-label">{t('Expenses')}</div>
            <div className="dash-stat-value">{fin.expenses || '—'}</div>
            <div className="dash-stat-sub">
              {t('Top: {category}', { category: t(fin.topExpenseCategory || '—') })}
            </div>
          </div>
          <div className="dash-fin-kpi">
            <div className="dash-stat-label">{t('Net Profit')}</div>
            <div className={`dash-stat-value ${(fin.marginPct ?? 0) >= 0 ? 'dash-stat-green' : 'dash-stat-red'}`}>
              {fin.profit || '—'}
            </div>
            <div className="dash-stat-sub">{t('{pct}% margin', { pct: fin.marginPct ?? 0 })}</div>
          </div>
        </div>

        <div className="dash-fin-panels">
          <div className="dash-fin-panel">
            <div className="dash-panel-head">
              {t('Revenue')} <Link to="/finance/revenue">{t('Full revenue →')}</Link>
            </div>
            {(fin.revenueBySource || []).length ? fin.revenueBySource.map((s) => (
              <div key={s.source} className="dash-source-row">
                <span>{t(s.source)}</span>
                <div className="dash-cat-bar-track"><div className="dash-cat-bar-fill" style={{ width: `${s.pct}%`, background: 'var(--primary)' }} /></div>
                <span>{s.amount}</span>
              </div>
            )) : <p className="dash-empty">{t('No revenue in period')}</p>}
          </div>

          <div className="dash-fin-panel">
            <div className="dash-panel-head">
              {t('Expenses')} <Link to="/finance/expenses">{t('Full expenses →')}</Link>
            </div>
            <div className="dash-segment-bar">
              {(fin.expenseByCategory || []).map((c) => (
                <div key={c.category} style={{ width: `${c.pct}%`, background: c.color }} title={t(c.category)} />
              ))}
            </div>
            {(fin.expenseByCategory || []).map((c) => (
              <div key={c.category} className="dash-legend-row">
                <span><i style={{ background: c.color }} /> {t(c.category)}</span>
                <span>{c.pct}%</span>
              </div>
            ))}
          </div>

          <div className="dash-fin-panel">
            <div className="dash-panel-head">
              {t('Business P&L')} <Link to="/finance/profit-loss">{t('Full P&L →')}</Link>
            </div>
            {(fin.plSummary?.lines || []).length ? (fin.plSummary.lines).map((r) => (
              <div key={r.key} className={`dash-pl-row${r.bold ? ' dash-pl-row-bold' : ''}`}>
                <span>
                  {t(r.label)}
                  {r.sub ? (
                    <small className="dash-pl-sub"> · {translatePlSub(r.sub, t)}</small>
                  ) : null}
                </span>
                <span className={(r.amountXaf ?? 0) >= 0 && r.tone !== 'neg' ? 'trend-up' : 'trend-down'}>
                  {r.amountFmt}
                </span>
              </div>
            )) : <p className="dash-empty">{t('No P&L activity this period')}</p>}
          </div>
        </div>

        <div className="dash-module-chips">
          {CHIPS.map((c) => (
            <Link key={c.to} to={c.to} className="dash-chip">{t(c.label)}</Link>
          ))}
        </div>
        <Link to="/finance" className="dash-footer-link">{t('Open Finance →')}</Link>
      </div>
    </div>
  );
}
