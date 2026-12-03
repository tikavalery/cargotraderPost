import { useMemo } from 'react';
import { useT } from '../../i18n/LanguageContext';
import { useFinanceFilters } from '../../context/FinanceFilterContext';
import {
  EXPENSE_CATEGORIES,
  FINANCE_DATE_FILTERS,
  FINANCE_ENTRY_TYPES,
  FINANCE_PAGE_FILTERS,
  FINANCE_SORT_OPTIONS,
  FINANCE_SOURCE_OPTIONS,
  FINANCE_STATUS_FILTERS
} from '../../constants/financeFilters';

const DATE_LABELS = Object.fromEntries(FINANCE_DATE_FILTERS.map((option) => [option.value, option.label]));

export default function FinanceFilterBar({ page = 'dashboard' }) {
  const t = useT();
  const { filters, setFilter, clearFilters, filtersActive } = useFinanceFilters();
  const shown = FINANCE_PAGE_FILTERS[page] || FINANCE_PAGE_FILTERS.dashboard;
  const sortOptions = page === 'profit-loss'
    ? FINANCE_SORT_OPTIONS
    : FINANCE_SORT_OPTIONS.filter((option) => option.value !== 'statement');

  const chips = useMemo(() => {
    const next = [];
    if (filters.datePreset !== 'month') {
      const customLabel = [filters.customFrom, filters.customTo].filter(Boolean).join(' – ');
      next.push({
        id: 'date',
        label: filters.datePreset === 'custom' && customLabel
          ? customLabel
          : t(DATE_LABELS[filters.datePreset] || 'All time'),
        clear: () => setFilter('datePreset', 'month')
      });
    }
    if (filters.source) {
      next.push({ id: 'source', label: filters.source, clear: () => setFilter('source', '') });
    }
    if (filters.category) {
      next.push({ id: 'category', label: t(filters.category), clear: () => setFilter('category', '') });
    }
    if (filters.entryType) {
      const type = FINANCE_ENTRY_TYPES.find((option) => option.value === filters.entryType);
      next.push({ id: 'type', label: t(type?.label || filters.entryType), clear: () => setFilter('entryType', '') });
    }
    if (filters.status) {
      const status = FINANCE_STATUS_FILTERS.find((option) => option.value === filters.status);
      next.push({ id: 'status', label: t(status?.label || filters.status), clear: () => setFilter('status', '') });
    }
    if (filters.sort && filters.sort !== 'date-desc' && filters.sort !== 'statement') {
      const sort = FINANCE_SORT_OPTIONS.find((option) => option.value === filters.sort);
      next.push({ id: 'sort', label: t(sort?.label || 'Sort by'), clear: () => setFilter('sort', 'date-desc') });
    }
    if (filters.sort === 'statement') {
      next.push({ id: 'sort', label: t('Statement order'), clear: () => setFilter('sort', 'date-desc') });
    }
    return next;
  }, [filters, setFilter, t]);

  return (
    <div className="fin-filters qs-filters">
      <div className="inv-activity-filters">
        <select
          className="filter-select"
          value={filters.datePreset}
          onChange={(event) => setFilter('datePreset', event.target.value)}
          aria-label={t('Date range')}
        >
          {FINANCE_DATE_FILTERS.map((option) => (
            <option key={option.value} value={option.value}>{t(option.label)}</option>
          ))}
        </select>
        {filters.datePreset === 'custom' && (
          <>
            <input
              type="date"
              className="inv-activity-mini"
              value={filters.customFrom}
              max={filters.customTo || undefined}
              onChange={(event) => setFilter('customFrom', event.target.value)}
              aria-label={t('Start date')}
            />
            <input
              type="date"
              className="inv-activity-mini"
              value={filters.customTo}
              min={filters.customFrom || undefined}
              onChange={(event) => setFilter('customTo', event.target.value)}
              aria-label={t('End date')}
            />
          </>
        )}
        {shown.source && (
          <select
            className="filter-select"
            value={filters.source}
            onChange={(event) => setFilter('source', event.target.value)}
            aria-label={t('All sources')}
          >
            <option value="">{t('All sources')}</option>
            {FINANCE_SOURCE_OPTIONS.map((source) => (
              <option key={source} value={source}>{t(source)}</option>
            ))}
          </select>
        )}
        {shown.entryType && (
          <select
            className="filter-select"
            value={filters.entryType}
            onChange={(event) => setFilter('entryType', event.target.value)}
            aria-label={t('All types')}
          >
            {FINANCE_ENTRY_TYPES.map((option) => (
              <option key={option.value || 'all-types'} value={option.value}>{t(option.label)}</option>
            ))}
          </select>
        )}
        {shown.category && (
          <select
            className="filter-select"
            value={filters.category}
            onChange={(event) => setFilter('category', event.target.value)}
            aria-label={t('All categories')}
          >
            <option value="">{t('All categories')}</option>
            {EXPENSE_CATEGORIES.map((category) => (
              <option key={category} value={category}>{t(category)}</option>
            ))}
          </select>
        )}
        {shown.status && (
          <select
            className="filter-select"
            value={filters.status}
            onChange={(event) => setFilter('status', event.target.value)}
            aria-label={t('All statuses')}
          >
            {FINANCE_STATUS_FILTERS.map((option) => (
              <option key={option.value || 'all-status'} value={option.value}>{t(option.label)}</option>
            ))}
          </select>
        )}
        <label className="inv-sort-control">
          <span className="inv-sort-label">{t('Sort by')}</span>
          <select
            className="filter-select inv-sort-select"
            value={sortOptions.some((option) => option.value === filters.sort) ? filters.sort : 'date-desc'}
            onChange={(event) => setFilter('sort', event.target.value)}
            aria-label={t('Sort by')}
          >
            {sortOptions.map((option) => (
              <option key={option.value} value={option.value}>{t(option.label)}</option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="inv-activity-chip-clear"
          onClick={clearFilters}
          disabled={!filtersActive && filters.sort !== 'statement'}
        >
          {t('Clear all filters')}
        </button>
      </div>
      {chips.length > 0 && (
        <div className="inv-activity-chips" aria-label={t('Active filters')}>
          {chips.map((chip) => (
            <span key={chip.id} className="inv-activity-chip">
              {chip.label}
              <button type="button" onClick={chip.clear} aria-label={t('Remove filter')}>
                <i className="fas fa-times" />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
