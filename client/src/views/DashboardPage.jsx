import { Link } from 'react-router-dom';
import { useState } from 'react';
import AppShell from '../layout/AppShell';
import { useDashboard } from '../hooks/useDashboard';
import DashboardKpiRow from '../components/dashboard/DashboardKpiRow';
import InventorySummaryCard from '../components/dashboard/InventorySummaryCard';
import WarehouseSummaryCard from '../components/dashboard/WarehouseSummaryCard';
import ShippingSummaryCard from '../components/dashboard/ShippingSummaryCard';
import FinanceSummaryCard from '../components/dashboard/FinanceSummaryCard';
import { useLanguage, useT } from '../i18n/LanguageContext';
import { usePermissions } from '../hooks/usePermissions';
import TimeFilterSelect from '../components/common/TimeFilterSelect';
import { DEFAULT_TIME_FILTER } from '../constants/timeFilters';

function formatShortDate(lang) {
  return new Date().toLocaleDateString(lang === 'fr' ? 'fr-FR' : 'en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
}

export default function DashboardPage() {
  const t = useT();
  const { lang } = useLanguage();
  const { canViewShipments } = usePermissions();
  const [financePeriod, setFinancePeriod] = useState(DEFAULT_TIME_FILTER);
  const [financeFrom, setFinanceFrom] = useState('');
  const [financeTo, setFinanceTo] = useState('');
  const { data, isLoading, isError, refetch } = useDashboard(financePeriod, { from: financeFrom, to: financeTo });

  return (
    <AppShell
      hideSearch
      title={
        <span className="dash-navbar-title">
          <span className="dash-brand-a">A</span>
          {t('CargoTrader — Comprehensive Dashboard')}
        </span>
      }
    >
      <div className="content dash-content">
        <div className="dash-page">
        <header className="dash-page-header">
          <div className="dash-header-actions">
            <TimeFilterSelect
              value={financePeriod}
              onChange={setFinancePeriod}
              customFrom={financeFrom}
              customTo={financeTo}
              onCustomFrom={setFinanceFrom}
              onCustomTo={setFinanceTo}
            />
            <span className="dash-date-badge">{formatShortDate(lang)}</span>
          </div>
        </header>

        {isError && (
          <div className="dash-error">
            {t('Unable to load dashboard.')}{' '}
            <button type="button" onClick={() => refetch()}>{t('Retry')}</button>
          </div>
        )}

        <DashboardKpiRow kpis={data?.kpis} loading={isLoading} period={financePeriod} />

        <div className="dash-summary-stack">
          <InventorySummaryCard inventory={data?.inventory} loading={isLoading} />
          <WarehouseSummaryCard warehouses={data?.warehouses} loading={isLoading} />
          {canViewShipments && <ShippingSummaryCard shipping={data?.shipping} loading={isLoading} />}
          <FinanceSummaryCard
            finance={data?.finance}
            loading={isLoading}
            period={financePeriod}
          />
        </div>

        <footer className="dash-footer">
          <Link to="/dashboard">{t('Home')}</Link>
          <span>·</span>
          <Link to="/terms">{t('Terms')}</Link>
          <span>·</span>
          <Link to="/privacy">{t('Privacy')}</Link>
          <span>·</span>
          <Link to="/contact">{t('Contact')}</Link>
          <span>·</span>
          <span>{t('© 2026 CargoTrader')}</span>
        </footer>
        </div>
      </div>
    </AppShell>
  );
}
