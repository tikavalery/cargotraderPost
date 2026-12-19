import { normalizeCategory } from './categories';
import { TIME_FILTERS, timeFilterBounds } from './timeFilters';

export const DEFAULT_TXN_SORT = 'date-desc';

export const TXN_SORT_OPTIONS = [
  { value: 'date-desc', label: 'Newest first' },
  { value: 'date-asc', label: 'Oldest first' },
  { value: 'total-desc', label: 'Total (high to low)' },
  { value: 'total-asc', label: 'Total (low to high)' },
  { value: 'items-desc', label: 'Items (high to low)' },
  { value: 'items-asc', label: 'Items (low to high)' },
  { value: 'customer-asc', label: 'Customer (A–Z)' },
  { value: 'customer-desc', label: 'Customer (Z–A)' },
  { value: 'cashier-asc', label: 'Cashier (A–Z)' },
  { value: 'cashier-desc', label: 'Cashier (Z–A)' },
  { value: 'store-asc', label: 'Store (A–Z)' },
  { value: 'store-desc', label: 'Store (Z–A)' }
];

export const TXN_STATUS_FILTERS = [
  { value: '', label: 'All statuses' },
  { value: 'completed', label: 'Completed' },
  { value: 'partially_returned', label: 'Partially Returned' },
  { value: 'returned', label: 'Returned' },
  { value: 'voided', label: 'Voided' },
  { value: 'pending', label: 'Pending' }
];

export const TXN_PAYMENT_FILTERS = [
  { value: '', label: 'All payments' },
  { value: 'Cash', label: 'Cash' },
  { value: 'Store Credit', label: 'Store Credit' }
];

export const TXN_DATE_FILTERS = TIME_FILTERS;

export function txnDateRange(preset, now = new Date(), custom = {}) {
  const { start, end } = timeFilterBounds(preset, now, custom);
  const range = {};
  if (start) range.dateFrom = start.toISOString();
  if (end) range.dateTo = end.toISOString();
  return range;
}

export function txnListQuery({
  storeId,
  search,
  status,
  payment,
  cashier,
  category,
  sort,
  datePreset,
  customFrom,
  customTo,
  page = 1,
  limit = 25
} = {}) {
  const query = { page, limit, sort: sort || DEFAULT_TXN_SORT };
  if (storeId) query.storeId = storeId;
  if (search) query.search = search;
  if (status) query.status = status;
  if (payment) query.payment = payment;
  if (cashier) query.cashier = cashier;
  if (category) query.category = category;
  const range = txnDateRange(datePreset, new Date(), { from: customFrom, to: customTo });
  if (range.dateFrom) query.dateFrom = range.dateFrom;
  if (range.dateTo) query.dateTo = range.dateTo;
  return query;
}

export function txnMatchesCategory(txn, category) {
  const wanted = normalizeCategory(category);
  if (!wanted) return true;
  return (txn?.lines || []).some(
    (line) => normalizeCategory(line?.category || line?.catLabel) === wanted
  );
}
