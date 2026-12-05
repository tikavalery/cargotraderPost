import { txnDateRange, TXN_DATE_FILTERS } from './transactionFilters';

export const DEFAULT_PURCHASE_SORT = 'date-desc';

export const PURCHASE_DATE_FILTERS = TXN_DATE_FILTERS;

export const PURCHASE_STATUS_FILTERS = [
  { value: '', label: 'All record statuses' },
  { value: 'saved', label: 'Saved' },
  { value: 'draft', label: 'Draft' }
];

export const PURCHASE_SORT_OPTIONS = [
  { value: 'date-desc', label: 'Purchase date (newest)' },
  { value: 'date-asc', label: 'Purchase date (oldest)' },
  { value: 'name-asc', label: 'Item name (A–Z)' },
  { value: 'name-desc', label: 'Item name (Z–A)' },
  { value: 'sku-asc', label: 'SKU (A–Z)' },
  { value: 'sku-desc', label: 'SKU (Z–A)' },
  { value: 'category-asc', label: 'Category (A–Z)' },
  { value: 'category-desc', label: 'Category (Z–A)' },
  { value: 'supplier-asc', label: 'Supplier (A–Z)' },
  { value: 'supplier-desc', label: 'Supplier (Z–A)' },
  { value: 'qty-desc', label: 'Quantity (high to low)' },
  { value: 'qty-asc', label: 'Quantity (low to high)' },
  { value: 'location-asc', label: 'Location (A–Z)' },
  { value: 'location-desc', label: 'Location (Z–A)' },
  { value: 'cost-desc', label: 'Purchase price (high to low)' },
  { value: 'cost-asc', label: 'Purchase price (low to high)' },
  { value: 'price-desc', label: 'Target price (high to low)' },
  { value: 'price-asc', label: 'Target price (low to high)' },
  { value: 'status-desc', label: 'Saved first' },
  { value: 'status-asc', label: 'Drafts first' }
];

export function purchaseListQuery({
  supplierId,
  search,
  category,
  location,
  status,
  sort,
  datePreset,
  customFrom,
  customTo,
  page = 1,
  limit = 25
} = {}) {
  const query = { page, limit, sort: sort || DEFAULT_PURCHASE_SORT };
  if (supplierId) query.supplierId = supplierId;
  if (search) query.search = search;
  if (category) query.category = category;
  if (location) query.location = location;
  if (status) query.status = status;
  const range = txnDateRange(datePreset, new Date(), { from: customFrom, to: customTo });
  if (range.dateFrom) query.dateFrom = range.dateFrom;
  if (range.dateTo) query.dateTo = range.dateTo;
  return query;
}
