import { usePermissions } from '../hooks/usePermissions';
import { useT } from '../i18n/LanguageContext';

/** Shown when a warehouse worker has no warehouses assigned yet. */
export default function WarehouseWorkerNotice() {
  const t = useT();
  const { isWarehouseWorker, assignedWarehouseIds } = usePermissions();

  if (!isWarehouseWorker) return null;

  if (!assignedWarehouseIds.length) {
    return (
      <div
        className="inv-fetch-error"
        style={{
          margin: '0 0 16px',
          padding: '12px 16px',
          borderRadius: 8,
          background: '#fffbeb',
          border: '1px solid #fde68a',
          color: '#92400e',
          fontSize: 14
        }}
        role="alert"
      >
        <strong>{t('No warehouses assigned.')}</strong>{' '}
        {t('Your business owner must assign at least one warehouse under')}{' '}
        <strong>{t('Settings → Users & Staff')}</strong>{' '}
        {t('before you can view inventory.')}
      </div>
    );
  }

  return null;
}
