import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import AppShell from '../../layout/AppShell';
import { useT } from '../../i18n/LanguageContext';
import { warehousesApi } from '../../api';

export default function WarehouseDetailPage() {
  const t = useT();
  const { warehouseId } = useParams();
  const [warehouse, setWarehouse] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    warehousesApi
      .get(warehouseId)
      .then((res) => {
        if (!cancelled) setWarehouse(res.data.data || null);
      })
      .catch((err) => {
        if (!cancelled) {
          setWarehouse(null);
          setError(err.response?.data?.message || t('Warehouse not found'));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [warehouseId, t]);

  const employees = Array.isArray(warehouse?.employees) ? warehouse.employees : [];

  return (
    <AppShell
      className="app-shell--warehouses"
      hideSearch
      breadcrumbs={[
        { label: 'CargoTrader', to: '/dashboard' },
        { label: 'Warehouses', to: '/warehouses' },
        { label: warehouse?.name || 'Warehouse', current: true }
      ]}
      navbarRight={
        <Link to="/warehouses" className="btn-ghost qs-back-btn" title={t('All Warehouses')} aria-label={t('All Warehouses')}>
          <i className="fas fa-arrow-left" />
          <span className="wh-chrome-label">{t('All Warehouses')}</span>
        </Link>
      }
    >
      <div className="content store-detail-page">
        {loading && (
          <p style={{ color: 'var(--text-light)' }}>
            <i className="fas fa-spinner fa-spin" /> {t('Loading…')}
          </p>
        )}
        {!loading && error && <p style={{ color: 'var(--danger)' }}>{error}</p>}
        {!loading && warehouse && (
          <>
            <div className="page-header">
              <div>
                <h1>
                  {warehouse.flag || '🏭'} {warehouse.name}
                </h1>
                <p className="page-header-sub">{warehouse.country || t('Warehouse details')}</p>
              </div>
            </div>

            <div className="store-detail-grid">
              <div className="store-detail-card">
                <span>{t('Address')}</span>
                <strong>{warehouse.address || '—'}</strong>
              </div>
              <div className="store-detail-card">
                <span>{t('Country')}</span>
                <strong>{warehouse.country || '—'}</strong>
              </div>
              <div className="store-detail-card">
                <span>{t('Manager')}</span>
                <strong>{warehouse.manager && warehouse.manager !== '—' ? warehouse.manager : '—'}</strong>
              </div>
              <div className="store-detail-card">
                <span>{t('Phone')}</span>
                <strong>{warehouse.phone || '—'}</strong>
              </div>
              <div className="store-detail-card">
                <span>{t('Capacity (m³)')}</span>
                <strong>{warehouse.capacityM3 || 200}</strong>
              </div>
            </div>

            <div className="store-detail-staff">
              <h2>{t('Employees')}</h2>
              {employees.length === 0 ? (
                <p className="store-detail-empty">{t('No employees yet.')}</p>
              ) : (
                <div className="table-scroll-x">
                  <table className="sup-table">
                    <thead>
                      <tr>
                        <th>{t('Name')}</th>
                        <th>{t('Title')}</th>
                        <th>{t('Phone')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {employees.map((employee, index) => (
                        <tr key={`${employee.name}-${employee.phone}-${index}`}>
                          <td>{employee.name || '—'}</td>
                          <td>{employee.title || '—'}</td>
                          <td>{employee.phone || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
