/** Whitelisted All Purchases sorts. Unknown values fall back to newest purchase date. */

export const DEFAULT_PURCHASE_SORT = 'date-desc';

const PURCHASE_SORTS = {
  'date-desc': [
    { purchaseDate: { sort: 'desc', nulls: 'last' } },
    { createdAt: 'desc' },
    { purchaseId: 'asc' }
  ],
  'date-asc': [
    { purchaseDate: { sort: 'asc', nulls: 'last' } },
    { createdAt: 'asc' },
    { purchaseId: 'asc' }
  ],
  'name-asc': [{ itemName: 'asc' }, { purchaseId: 'asc' }],
  'name-desc': [{ itemName: 'desc' }, { purchaseId: 'asc' }],
  'sku-asc': [{ sku: 'asc' }, { purchaseId: 'asc' }],
  'sku-desc': [{ sku: 'desc' }, { purchaseId: 'asc' }],
  'category-asc': [{ category: 'asc' }, { itemName: 'asc' }],
  'category-desc': [{ category: 'desc' }, { itemName: 'asc' }],
  'supplier-asc': [{ supplier: { name: 'asc' } }, { purchaseDate: 'desc' }],
  'supplier-desc': [{ supplier: { name: 'desc' } }, { purchaseDate: 'desc' }],
  'qty-desc': [{ quantity: 'desc' }, { itemName: 'asc' }],
  'qty-asc': [{ quantity: 'asc' }, { itemName: 'asc' }],
  'location-asc': [{ location: 'asc' }, { itemName: 'asc' }],
  'location-desc': [{ location: 'desc' }, { itemName: 'asc' }],
  'cost-desc': [{ purchasePrice: 'desc' }, { itemName: 'asc' }],
  'cost-asc': [{ purchasePrice: 'asc' }, { itemName: 'asc' }],
  'price-desc': [{ targetPrice: 'desc' }, { itemName: 'asc' }],
  'price-asc': [{ targetPrice: 'asc' }, { itemName: 'asc' }],
  'status-desc': [{ status: 'desc' }, { purchaseDate: 'desc' }],
  'status-asc': [{ status: 'asc' }, { purchaseDate: 'desc' }]
};

export function purchaseOrderBy(raw) {
  const key = String(raw || '').trim();
  return PURCHASE_SORTS[key] || PURCHASE_SORTS[DEFAULT_PURCHASE_SORT];
}

export function parsePurchaseDateBound(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}
