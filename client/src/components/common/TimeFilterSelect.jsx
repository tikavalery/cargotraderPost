import { useT } from '../../i18n/LanguageContext';
import { TIME_FILTERS } from '../../constants/timeFilters';

/** Shared date-range dropdown used by dashboards, finance, and activity pages. */
export default function TimeFilterSelect({
  value,
  onChange,
  customFrom = '',
  customTo = '',
  onCustomFrom,
  onCustomTo
}) {
  const t = useT();

  return (
    <>
      <select
        className="filter-select"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-label={t('Date range')}
      >
        {TIME_FILTERS.map((option) => (
          <option key={option.value} value={option.value}>{t(option.label)}</option>
        ))}
      </select>
      {value === 'custom' && (
        <>
          <input
            type="date"
            className="inv-activity-mini"
            value={customFrom}
            max={customTo || undefined}
            onChange={(event) => onCustomFrom?.(event.target.value)}
            aria-label={t('Start date')}
          />
          <input
            type="date"
            className="inv-activity-mini"
            value={customTo}
            min={customFrom || undefined}
            onChange={(event) => onCustomTo?.(event.target.value)}
            aria-label={t('End date')}
          />
        </>
      )}
    </>
  );
}
