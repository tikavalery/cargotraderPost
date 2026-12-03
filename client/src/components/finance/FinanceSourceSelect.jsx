import { useMemo } from 'react';
import { useT } from '../../i18n/LanguageContext';
import { useStores } from '../../hooks/useStores';
import { useWarehouses } from '../../hooks/useWarehouses';
import { FINANCE_AREAS } from '../../constants/financeFilters';

export function useFinanceSources() {
  const { stores } = useStores({ lite: true });
  const { warehouses } = useWarehouses();

  return useMemo(() => {
    const storeOptions = (stores || [])
      .filter((store) => store.storeId || store.id)
      .map((store) => ({
        value: `store:${store.storeId || store.id}`,
        label: store.name || store.storeId || store.id
      }));
    const warehouseOptions = (warehouses || [])
      .filter((warehouse) => warehouse.warehouseId)
      .map((warehouse) => ({
        value: `warehouse:${warehouse.warehouseId}`,
        label: warehouse.name || warehouse.warehouseId
      }));
    return [
      { label: 'Stores', options: storeOptions },
      { label: 'Warehouses', options: warehouseOptions },
      { label: 'Other areas', options: FINANCE_AREAS.map((area) => ({ value: area.value, label: area.label })) }
    ];
  }, [stores, warehouses]);
}

export function useFinanceSourceLabel() {
  const groups = useFinanceSources();
  return useMemo(() => {
    const labels = new Map();
    for (const group of groups) {
      for (const option of group.options) labels.set(option.value, option.label);
    }
    return (key) => (key ? labels.get(key) || '' : '');
  }, [groups]);
}

export default function FinanceSourceSelect({
  value,
  onChange,
  required = false,
  allowAll = false,
  allLabel = 'All sources',
  className = 'fin-input',
  ariaLabel = 'Source'
}) {
  const t = useT();
  const groups = useFinanceSources();

  return (
    <select
      className={className}
      value={value}
      onChange={onChange}
      required={required}
      aria-label={t(ariaLabel)}
    >
      {allowAll ? <option value="">{t(allLabel)}</option> : <option value="">{t('Select source')}</option>}
      {groups.map((group) => (
        group.options.length ? (
          <optgroup key={group.label} label={t(group.label)}>
            {group.options.map((option) => (
              <option key={option.value} value={option.value}>{t(option.label)}</option>
            ))}
          </optgroup>
        ) : null
      ))}
    </select>
  );
}
