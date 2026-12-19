import { useFinanceFilters } from '../../context/FinanceFilterContext';
import FinanceSourceSelect from './FinanceSourceSelect';
import TimeFilterSelect from '../common/TimeFilterSelect';

export default function FinanceScopeBar() {
  const { range, setRange, customFrom, setCustomFrom, customTo, setCustomTo, location, setLocation } = useFinanceFilters();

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
        <TimeFilterSelect
          value={range}
          onChange={setRange}
          customFrom={customFrom}
          customTo={customTo}
          onCustomFrom={setCustomFrom}
          onCustomTo={setCustomTo}
        />
      </div>
    </div>
  );
}
