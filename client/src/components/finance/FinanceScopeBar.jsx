import { useT } from '../../i18n/LanguageContext';
import { useFinanceFilters } from '../../context/FinanceFilterContext';
import { FINANCE_TIME_FILTERS } from '../../constants/financeFilters';
import FinanceSourceSelect from './FinanceSourceSelect';

export default function FinanceScopeBar() {
  const t = useT();
  const { range, setRange, location, setLocation } = useFinanceFilters();

  return (
    <div className="fin-filters">
      <div className="inv-activity-filters">
        <FinanceSourceSelect
          value={location}
          onChange={(event) => setLocation(event.target.value)}
          allowAll
          allLabel="All sources"
          className="filter-select"
          ariaLabel="Source"
        />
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
