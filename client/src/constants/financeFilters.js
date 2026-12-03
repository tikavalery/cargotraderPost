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
