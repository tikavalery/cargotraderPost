import { Link } from 'react-router-dom';
import { useT } from '../../i18n/LanguageContext';

export default function InventorySummaryCard({ inventory, loading }) {
  const t = useT();
  if (loading) return <div className="dash-card accent-orange skeleton" style={{ minHeight: 220 }} />;

  const inv = inventory || {};
  const whCount = inv.warehouseCount ?? 0;

  return (
    <div className="dash-card accent-orange">
      <div className="dash-card-head">
        <div className="dash-card-title">
          <i className="fas fa-boxes" /> {t('Inventory Summary')}
        </div>
        <Link to="/inventory/items" className="dash-link">{t('View All →')}</Link>
      </div>
      <div className="dash-card-body">
        <div className="dash-stat-grid">
          <div className="dash-stat">
            <div className="dash-stat-label">{t('Total Items')}</div>
            <div className="dash-stat-value">{inv.totalRecords ?? 0}</div>
            <div className="dash-stat-sub">
              {t('across {count} warehouses', { count: whCount })}
            </div>
          </div>
          <div className="dash-stat">
            <div className="dash-stat-label">{t('Total Value')}</div>
            <div className="dash-stat-value dash-stat-green">{inv.totalValueFmt || '—'}</div>
          </div>
        </div>
        <Link to="/inventory/items" className="dash-footer-link">{t('Manage Inventory →')}</Link>
      </div>
    </div>
  );
}
