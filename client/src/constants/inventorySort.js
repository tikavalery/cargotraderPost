/** Inventory toolbar sorts. `cost` options are hidden from roles that cannot see purchase price. */
export const DEFAULT_INVENTORY_SORT = 'updated-desc';

export const INVENTORY_SORT_OPTIONS = [
  { value: 'updated-desc', label: 'Recently updated' },
  { value: 'created-desc', label: 'Newest added' },
  { value: 'created-asc', label: 'Oldest added' },
  { value: 'name-asc', label: 'Name (A–Z)' },
  { value: 'name-desc', label: 'Name (Z–A)' },
  { value: 'sku-asc', label: 'SKU (A–Z)' },
  { value: 'sku-desc', label: 'SKU (Z–A)' },
  { value: 'category-asc', label: 'Category (A–Z)' },
  { value: 'category-desc', label: 'Category (Z–A)' },
  { value: 'group-asc', label: 'Group (A–Z)' },
  { value: 'group-desc', label: 'Group (Z–A)' },
  { value: 'qty-asc', label: 'Quantity (low to high)' },
  { value: 'qty-desc', label: 'Quantity (high to low)' },
  { value: 'location-asc', label: 'Location (A–Z)' },
  { value: 'location-desc', label: 'Location (Z–A)' },
  { value: 'cost-asc', label: 'Purchase price (low to high)', cost: true },
  { value: 'cost-desc', label: 'Purchase price (high to low)', cost: true },
  { value: 'price-asc', label: 'Target price (low to high)' },
  { value: 'price-desc', label: 'Target price (high to low)' },
  { value: 'purchased-desc', label: 'Purchase date (newest)' },
  { value: 'purchased-asc', label: 'Purchase date (oldest)' }
];

export function inventorySortOptions({ includeCost = true, includeLocation = true, includeGroup = true } = {}) {
  return INVENTORY_SORT_OPTIONS.filter((opt) => {
    if (!includeCost && opt.cost) return false;
    if (!includeLocation && String(opt.value).startsWith('location-')) return false;
    if (!includeGroup && String(opt.value).startsWith('group-')) return false;
    return true;
  });
}
