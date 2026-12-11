import { useEffect, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { usePermissions } from '../../hooks/usePermissions';
import AppShell from '../../layout/AppShell';
import { useT } from '../../i18n/LanguageContext';
import { storesApi } from '../../services/posApi';

export default function StoreDetailPage() {
  const t = useT();
  const { isInventoryController } = usePermissions();
  const { storeId } = useParams();
  const [store, setStore] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    storesApi
      .get(storeId)
      .then((res) => {
        if (!cancelled) setStore(res.data.data || null);
      })
      .catch((err) => {
        if (!cancelled) {
          setStore(null);
          setError(err.response?.data?.message || t('Store not found'));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [storeId, t]);

  const employees = Array.isArray(store?.employees) ? store.employees : [];
  const address = store?.streetAddress || store?.address || '—';
  if (isInventoryController) return <Navigate to="/stores" replace />;

  return (
    <AppShell
      className="app-shell--stores"
      hideSearch
      breadcrumbs={[
        { label: 'CargoTrader', to: '/dashboard' },
        { label: 'Stores', to: '/stores' },
        { label: store?.name || 'Store', current: true }
      ]}
      navbarRight={
        <Link to="/stores" className="btn-ghost qs-back-btn" title={t('All Stores')} aria-label={t('All Stores')}>
          <i className="fas fa-arrow-left" />
          <span className="stores-chrome-label">{t('All Stores')}</span>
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
        {!loading && store && (
          <>
            <div className="page-header">
              <div>
                <h1>
                  {store.flag || store.icon || '🏪'} {store.name}
                </h1>
                <p className="page-header-sub">{store.city || t('Store details')}</p>
              </div>
            </div>

            <div className="store-detail-grid">
              <div className="store-detail-card">
                <span>{t('Address')}</span>
                <strong>{address}</strong>
              </div>
              <div className="store-detail-card">
                <span>{t('City')}</span>
                <strong>{store.city || '—'}</strong>
              </div>
              <div className="store-detail-card">
                <span>{t('Manager')}</span>
                <strong>{store.manager && store.manager !== '—' ? store.manager : '—'}</strong>
              </div>
              <div className="store-detail-card">
                <span>{t('Phone')}</span>
                <strong>{store.phone || '—'}</strong>
              </div>
              <div className="store-detail-card">
                <span>{t('Shelf target')}</span>
                <strong>{store.shelfTarget || 100}</strong>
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
