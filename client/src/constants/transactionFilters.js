import { normalizeCategory } from './categories';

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
  { value: 'Mobile Money', label: 'Mobile Money' },
  { value: 'Card', label: 'Card' },
  { value: 'Store Credit', label: 'Store Credit' }
];

export const TXN_DATE_FILTERS = [
  { value: 'all', label: 'All time' },
  { value: 'today', label: 'Today' },
  { value: 'week', label: 'This week' },
  { value: '7', label: 'Last 7 days' },
  { value: 'month', label: 'This month' },
  { value: 'last_month', label: 'Last month' },
  { value: '30', label: 'Last 30 days' },
  { value: '90', label: 'Last 90 days' },
  { value: 'year', label: 'This year' },
  { value: 'custom', label: 'Custom date range' }
];

function dayBound(isoDate, end) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoDate || ''));
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day, end ? 23 : 0, end ? 59 : 0, end ? 59 : 0, end ? 999 : 0);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function txnDateRange(preset, now = new Date(), custom = {}) {
  if (preset === 'custom') {
    let start = dayBound(custom.from, false);
    let end = dayBound(custom.to, true);
    if (start && end && start > end) {
      const from = dayBound(custom.to, false);
      const to = dayBound(custom.from, true);
      start = from;
      end = to;
    }
    const range = {};
    if (start) range.dateFrom = start.toISOString();
    if (end) range.dateTo = end.toISOString();
    return range;
  }
  if (!preset || preset === 'all') return {};
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const end = new Date(now);
  end.setHours(23, 59, 59, 999);
  if (preset === 'today') {
    // start and end already bound today
  } else if (preset === 'week') {
    const weekday = start.getDay();
    const mondayOffset = weekday === 0 ? 6 : weekday - 1;
    start.setDate(start.getDate() - mondayOffset);
    end.setTime(start.getTime());
    end.setDate(start.getDate() + 6);
    end.setHours(23, 59, 59, 999);
  } else if (preset === '7') start.setDate(start.getDate() - 6);
  else if (preset === '30') start.setDate(start.getDate() - 29);
  else if (preset === '90') start.setDate(start.getDate() - 89);
  else if (preset === 'month') start.setDate(1);
  else if (preset === 'last_month') {
    start.setMonth(start.getMonth() - 1, 1);
    end.setTime(new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999).getTime());
  } else if (preset === 'year') {
    start.setMonth(0, 1);
    end.setMonth(11, 31);
    end.setHours(23, 59, 59, 999);
  } else return {};
  return { dateFrom: start.toISOString(), dateTo: end.toISOString() };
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
