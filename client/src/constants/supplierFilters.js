export const DEFAULT_SUPPLIER_SORT = 'name-asc';

export const SUPPLIER_ACTIVITY_FILTERS = [
  { value: '', label: 'All suppliers' },
  { value: 'active', label: 'With purchases' },
  { value: 'unused', label: 'No purchases yet' }
];

export const SUPPLIER_SORT_OPTIONS = [
  { value: 'name-asc', label: 'Name (A–Z)' },
  { value: 'name-desc', label: 'Name (Z–A)' },
  { value: 'city-asc', label: 'City (A–Z)' },
  { value: 'city-desc', label: 'City (Z–A)' },
  { value: 'country-asc', label: 'Country (A–Z)' },
  { value: 'country-desc', label: 'Country (Z–A)' },
  { value: 'purchases-desc', label: 'Purchases (high to low)' },
  { value: 'purchases-asc', label: 'Purchases (low to high)' },
  { value: 'value-desc', label: 'Total value (high to low)' },
  { value: 'value-asc', label: 'Total value (low to high)' },
  { value: 'created-desc', label: 'Newest added' },
  { value: 'created-asc', label: 'Oldest added' }
];
