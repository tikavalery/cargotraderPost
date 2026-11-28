/** Whitelisted inventory list sorts. Unknown values fall back to recently updated. */

function build(field, dir) {
  const rows = [{ [field]: dir }];
  if (field !== 'name') rows.push({ name: 'asc' });
  rows.push({ id: 'asc' });
  return rows;
}

const INVENTORY_SORTS = {
  'updated-desc': () => build('updatedAt', 'desc'),
  'created-desc': () => build('createdAt', 'desc'),
  'created-asc': () => build('createdAt', 'asc'),
  'name-asc': () => build('name', 'asc'),
  'name-desc': () => build('name', 'desc'),
  'sku-asc': () => build('sku', 'asc'),
  'sku-desc': () => build('sku', 'desc'),
  'category-asc': () => build('category', 'asc'),
  'category-desc': () => build('category', 'desc'),
  'group-asc': () => build('group', 'asc'),
  'group-desc': () => build('group', 'desc'),
  'qty-asc': () => build('qty', 'asc'),
  'qty-desc': () => build('qty', 'desc'),
  'location-asc': () => build('location', 'asc'),
  'location-desc': () => build('location', 'desc'),
  'cost-asc': () => build('purchasePrice', 'asc'),
  'cost-desc': () => build('purchasePrice', 'desc'),
  'price-asc': () => build('targetPrice', 'asc'),
  'price-desc': () => build('targetPrice', 'desc'),
  'purchased-desc': () => build('purchaseDate', 'desc'),
  'purchased-asc': () => build('purchaseDate', 'asc')
};

export const DEFAULT_INVENTORY_SORT = 'updated-desc';

export function resolveInventorySort(raw, { allowCost = true } = {}) {
  const requested = String(raw || '').trim();
  let key = INVENTORY_SORTS[requested] ? requested : DEFAULT_INVENTORY_SORT;
  if (!allowCost && key.startsWith('cost-')) key = DEFAULT_INVENTORY_SORT;
  return { key, orderBy: INVENTORY_SORTS[key]() };
}
