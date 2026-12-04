export const FINANCE_AREAS = [
  { value: 'area:general', label: 'General business' },
  { value: 'area:marketplace', label: 'Marketplace' },
  { value: 'area:wholesale', label: 'Wholesale' },
  { value: 'area:shipping', label: 'Shipping & customs' },
  { value: 'area:purchases', label: 'Purchases' },
  { value: 'area:other', label: 'Other' }
];

export const FINANCE_TIME_FILTERS = [
  { value: 'today', label: 'Today' },
  { value: 'week', label: 'This week' },
  { value: 'month', label: 'This month' },
  { value: 'last_month', label: 'Last month' },
  { value: 'quarter', label: 'This quarter' },
  { value: 'ytd', label: 'Year to date' },
  { value: 'all', label: 'All time' }
];

export function periodFromRange(range) {
  if (range === 'quarter') return 'quarter';
  if (range === 'ytd' || range === 'all' || range === 'year') return 'year';
  return 'month';
}

const FINANCE_RANGE_VALUES = new Set(FINANCE_TIME_FILTERS.map((option) => option.value));

export function isFinanceRange(value) {
  return FINANCE_RANGE_VALUES.has(value);
}

export function financeTimeLabel(range) {
  return FINANCE_TIME_FILTERS.find((option) => option.value === range)?.label || 'This month';
}

/** Keep the finance source and time on links that open another finance page. */
export function financeScopedPath(path, filters) {
  if (!filters) return path;
  const params = new URLSearchParams();
  params.set('range', isFinanceRange(filters.range) ? filters.range : 'month');
  params.set('location', filters.location || '');
  return `${path}?${params.toString()}`;
}
