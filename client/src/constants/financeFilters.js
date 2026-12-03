import { EXPENSE_CATEGORIES, REVENUE_SOURCES } from './financeConstants';

export const FINANCE_DATE_FILTERS = [
  { value: 'all', label: 'All time' },
  { value: 'today', label: 'Today' },
  { value: 'week', label: 'This week' },
  { value: 'month', label: 'This month' },
  { value: 'last_month', label: 'Last month' },
  { value: 'quarter', label: 'This quarter' },
  { value: 'ytd', label: 'Year to date' },
  { value: 'custom', label: 'Custom range' }
];

export const FINANCE_SOURCE_OPTIONS = [
  ...REVENUE_SOURCES,
  'Purchases',
  'Inventory',
  'Shipping'
];

export const FINANCE_ENTRY_TYPES = [
  { value: '', label: 'All types' },
  { value: 'revenue', label: 'Income' },
  { value: 'expense', label: 'Expenses' },
  { value: 'refund', label: 'Refunds' }
];

export const FINANCE_STATUS_FILTERS = [
  { value: '', label: 'All statuses' },
  { value: 'recorded', label: 'Recorded' },
  { value: 'synced', label: 'Synced' }
];

export const FINANCE_SORT_OPTIONS = [
  { value: 'date-desc', label: 'Newest first' },
  { value: 'date-asc', label: 'Oldest first' },
  { value: 'amount-desc', label: 'Amount (high to low)' },
  { value: 'amount-asc', label: 'Amount (low to high)' },
  { value: 'source-asc', label: 'Source (A–Z)' },
  { value: 'source-desc', label: 'Source (Z–A)' },
  { value: 'category-asc', label: 'Category (A–Z)' },
  { value: 'category-desc', label: 'Category (Z–A)' },
  { value: 'description-asc', label: 'Description (A–Z)' },
  { value: 'description-desc', label: 'Description (Z–A)' },
  { value: 'related-asc', label: 'Related (A–Z)' },
  { value: 'related-desc', label: 'Related (Z–A)' },
  { value: 'status-asc', label: 'Status (recorded first)' },
  { value: 'status-desc', label: 'Status (synced first)' },
  { value: 'statement', label: 'Statement order' }
];

export const FINANCE_PAGE_FILTERS = {
  dashboard: { source: true, category: true, entryType: true, status: true },
  revenue: { source: true, category: false, entryType: false, status: true },
  expenses: { source: true, category: true, entryType: false, status: true },
  cashflow: { source: true, category: true, entryType: true, status: true },
  'profit-loss': { source: true, category: true, entryType: true, status: true }
};

export { EXPENSE_CATEGORIES };

export const DEFAULT_FINANCE_FILTERS = {
  datePreset: 'month',
  customFrom: '',
  customTo: '',
  source: '',
  category: '',
  entryType: '',
  status: '',
  sort: 'date-desc'
};
