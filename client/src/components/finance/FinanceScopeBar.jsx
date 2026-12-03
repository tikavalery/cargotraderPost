import { useT } from '../../i18n/LanguageContext';
import { useFinanceFilters } from '../../context/FinanceFilterContext';
import { useStores } from '../../hooks/useStores';
import { FINANCE_TIME_FILTERS } from '../../constants/financeFilters';

export default function FinanceScopeBar() {
  const t = useT();
  const { range, setRange, storeId, setStoreId } = useFinanceFilters();
  const { stores } = useStores({ lite: true });

  return (
    <div className="fin-filters">
      <div className="inv-activity-filters">
        <select
          className="filter-select"
          value={storeId}
          onChange={(event) => setStoreId(event.target.value)}
          aria-label={t('All stores')}
        >
          <option value="">{t('All stores')}</option>
          {stores.map((store) => (
            <option key={store.storeId || store.id} value={store.storeId || store.id}>
              {store.name}
            </option>
          ))}
        </select>
        <select
          className="filter-select"
          value={range}
          onChange={(event) => setRange(event.target.value)}
          aria-label={t('Date range')}
        >
          {FINANCE_TIME_FILTERS.map((option) => (
            <option key={option.value} value={option.value}>{t(option.label)}</option>
          ))}
        </select>
      </div>
    </div>
  );
}
