import { usePermissions } from '../../hooks/usePermissions';
import { useWarehouseWorker, warehouseKey } from '../../context/WarehouseWorkerContext';
import { useT } from '../../i18n/LanguageContext';

/** Assigned warehouse badge / switcher for warehouse workers — top navbar. */
export default function WarehouseWorkerNavbarPill() {
  const t = useT();
  const { isWarehouseWorker, assignedWarehouseIds, assignedWarehousesLabel } = usePermissions();
  const ctx = useWarehouseWorker();

  if (!isWarehouseWorker || !assignedWarehouseIds.length) return null;

  const canSwitch = Boolean(ctx?.canSwitch);
  const activeName = ctx?.activeWarehouse?.name;
  const label = activeName || assignedWarehousesLabel || t('Your warehouse');

  if (!canSwitch) {
    return (
      <span
        className="pos-store-pill clerk-store-pill warehouse-worker-pill"
        title={t('Your assigned warehouse')}
      >
        <span aria-hidden="true">{ctx?.activeWarehouse?.flag || '🏭'}</span>
        <span>{label}</span>
      </span>
    );
  }

  const options = (ctx?.warehouses || [])
    .map((wh) => ({ id: warehouseKey(wh), name: wh.name || label, flag: wh.flag || '🏭' }))
    .filter((wh) => wh.id);
  const selected = options.some((wh) => wh.id === ctx?.warehouseId) ? ctx.warehouseId : '';

  return (
    <select
      className="pos-store-pill warehouse-worker-pill warehouse-worker-pill-switch"
      value={selected}
      title={t('Change warehouse')}
      aria-label={t('Change warehouse')}
      onChange={(event) => {
        if (event.target.value) ctx.setWarehouseId(event.target.value);
      }}
    >
      {!selected && <option value="">{label}</option>}
      {options.map((wh) => (
        <option key={wh.id} value={wh.id}>
          {wh.flag} {wh.name}
        </option>
      ))}
    </select>
  );
}
