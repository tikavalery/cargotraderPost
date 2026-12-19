import { DEFAULT_TIME_FILTER, TIME_FILTERS } from './timeFilters';

export const FINANCE_AREAS = [
  { value: 'area:general', label: 'General business' },
  { value: 'area:wholesale', label: 'Wholesale' },
  { value: 'area:shipping', label: 'Shipping & customs' },
  { value: 'area:purchases', label: 'Purchases' },
  { value: 'area:other', label: 'Other' }
];

export const FINANCE_TIME_FILTERS = TIME_FILTERS;

export function periodFromRange(range) {
  if (range === 'month' || range === 'quarter' || range === 'year') return range;
  return range || DEFAULT_TIME_FILTER;
}

const FINANCE_RANGE_VALUES = new Set(FINANCE_TIME_FILTERS.map((option) => option.value));

export function isFinanceRange(value) {
  return FINANCE_RANGE_VALUES.has(value);
}

export function financeTimeLabel(range) {
  return FINANCE_TIME_FILTERS.find((option) => option.value === range)?.label || 'Year to Date';
}

/** Keep the finance source and time on links that open another finance page. */
export function financeScopedPath(path, filters) {
  if (!filters) return path;
  const params = new URLSearchParams();
  params.set('range', isFinanceRange(filters.range) ? filters.range : DEFAULT_TIME_FILTER);
  params.set('location', filters.location || '');
  return `${path}?${params.toString()}`;
}
