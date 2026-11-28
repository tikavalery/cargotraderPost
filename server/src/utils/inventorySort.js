/** Whitelisted inventory list sorts. Unknown values fall back to recently updated. */

function textOrder(field, dir, nulls) {
  const spec = { sort: dir, mode: 'insensitive' };
  if (nulls) spec.nulls = nulls;
  return { [field]: spec };
}

function valueOrder(field, dir, nulls) {
  if (!nulls) return { [field]: dir };
  return { [field]: { sort: dir, nulls } };
}

function build(field, dir, { text = false, nulls } = {}) {
  const rows = [text ? textOrder(field, dir, nulls) : valueOrder(field, dir, nulls)];
  if (field !== 'name') rows.push(textOrder('name', 'asc'));
  rows.push({ id: 'asc' });
  return rows;
}

const INVENTORY_SORTS = {
  'updated-desc': () => build('updatedAt', 'desc'),
  'created-desc': () => build('createdAt', 'desc'),
  'created-asc': () => build('createdAt', 'asc'),
  'name-asc': () => build('name', 'asc', { text: true }),
  'name-desc': () => build('name', 'desc', { text: true }),
  'sku-asc': () => build('sku', 'asc', { text: true }),
  'sku-desc': () => build('sku', 'desc', { text: true }),
  'category-asc': () => build('category', 'asc', { text: true }),
  'category-desc': () => build('category', 'desc', { text: true }),
  'group-asc': () => build('group', 'asc', { text: true, nulls: 'last' }),
  'group-desc': () => build('group', 'desc', { text: true, nulls: 'last' }),
  'qty-asc': () => build('qty', 'asc'),
  'qty-desc': () => build('qty', 'desc'),
  'location-asc': () => build('location', 'asc', { text: true }),
  'location-desc': () => build('location', 'desc', { text: true }),
  'cost-asc': () => build('purchasePrice', 'asc'),
  'cost-desc': () => build('purchasePrice', 'desc'),
  'price-asc': () => build('targetPrice', 'asc'),
  'price-desc': () => build('targetPrice', 'desc'),
  'purchased-desc': () => build('purchaseDate', 'desc', { text: true, nulls: 'last' }),
  'purchased-asc': () => build('purchaseDate', 'asc', { text: true, nulls: 'last' })
};

export const DEFAULT_INVENTORY_SORT = 'updated-desc';

export function resolveInventorySort(raw, { allowCost = true } = {}) {
  const requested = String(raw || '').trim();
  let key = INVENTORY_SORTS[requested] ? requested : DEFAULT_INVENTORY_SORT;
  if (!allowCost && key.startsWith('cost-')) key = DEFAULT_INVENTORY_SORT;
  return { key, orderBy: INVENTORY_SORTS[key]() };
}
