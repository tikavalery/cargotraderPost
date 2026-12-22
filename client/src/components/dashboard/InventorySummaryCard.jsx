import { Link } from 'react-router-dom';
import { useT } from '../../i18n/LanguageContext';

function placeCount(count, one, many, t) {
  return count === 1 ? t(one) : t(many, { count });
}

function locationSubtitle(inv, t) {
  if (inv.locationCount == null) {
    return t('across {count} warehouses', { count: inv.warehouseCount ?? 0 });
  }

  const parts = [];
  const warehouses = inv.warehouseLocationCount ?? 0;
  const stores = inv.storeLocationCount ?? 0;
  const shipments = inv.shipmentLocationCount ?? 0;
  const other = inv.otherLocationCount ?? 0;
  if (warehouses) parts.push(placeCount(warehouses, '1 warehouse', '{count} warehouses', t));
  if (stores) parts.push(placeCount(stores, '1 store', '{count} stores', t));
  if (shipments) parts.push(placeCount(shipments, '1 shipment', '{count} shipments', t));
  if (other) parts.push(placeCount(other, '1 other location', '{count} other locations', t));

  if (!parts.length) return t('across 0 locations');
  if (parts.length === 1) return t('across {places}', { places: parts[0] });
  if (parts.length === 2) return t('across {first} and {second}', { first: parts[0], second: parts[1] });
  return t('across {places}, and {last}', {
    places: parts.slice(0, -1).join(', '),
    last: parts[parts.length - 1]
  });
}

export default function InventorySummaryCard({ inventory, loading }) {
  const t = useT();
  if (loading) return <div className="dash-card accent-orange skeleton" style={{ minHeight: 220 }} />;

  const inv = inventory || {};

  return (
    <div className="dash-card accent-orange">
      <div className="dash-card-head">
        <div className="dash-card-title">
          <i className="fas fa-boxes" /> {t('Inventory Summary')}
        </div>
        <Link to="/inventory/items" className="dash-link">{t('View All →')}</Link>
      </div>
      <div className="dash-card-body">
        <div className="dash-stat-grid dash-inventory-stats">
          <div className="dash-stat">
            <div className="dash-stat-label">{t('Total Items')}</div>
            <div className="dash-stat-value">{inv.uniqueItemCount ?? inv.totalRecords ?? 0}</div>
            <div className="dash-stat-sub">
              {locationSubtitle(inv, t)}
            </div>
          </div>
          <div className="dash-stat dash-stat-units">
            <div className="dash-stat-label">{t('Total Units')}</div>
            <div className="dash-stat-value">{inv.totalUnits ?? 0}</div>
          </div>
          <div className="dash-stat dash-stat-value-col">
            <div className="dash-stat-label">{t('Total Value')}</div>
            <div className="dash-stat-value dash-stat-green">{inv.totalValueFmt || '—'}</div>
          </div>
        </div>
        <Link to="/inventory/items" className="dash-footer-link">{t('Manage Inventory →')}</Link>
      </div>
    </div>
  );
}
