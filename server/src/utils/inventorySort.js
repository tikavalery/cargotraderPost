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

function sortText(value) {
  return String(value ?? '').trim().toLowerCase();
}

function sortNum(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function sortTime(value) {
  if (!value) return 0;
  const t = new Date(value).getTime();
  return Number.isFinite(t) ? t : 0;
}

const ITEM_COMPARATORS = {
  'updated-desc': (a, b) => sortTime(b.updatedAt) - sortTime(a.updatedAt),
  'created-desc': (a, b) => sortTime(b.createdAt) - sortTime(a.createdAt),
  'created-asc': (a, b) => sortTime(a.createdAt) - sortTime(b.createdAt),
  'name-asc': (a, b) => sortText(a.name).localeCompare(sortText(b.name)),
  'name-desc': (a, b) => sortText(b.name).localeCompare(sortText(a.name)),
  'sku-asc': (a, b) => sortText(a.sku).localeCompare(sortText(b.sku)),
  'sku-desc': (a, b) => sortText(b.sku).localeCompare(sortText(a.sku)),
  'category-asc': (a, b) => sortText(a.category).localeCompare(sortText(b.category)),
  'category-desc': (a, b) => sortText(b.category).localeCompare(sortText(a.category)),
  'group-asc': (a, b) => sortText(a.group).localeCompare(sortText(b.group)),
  'group-desc': (a, b) => sortText(b.group).localeCompare(sortText(a.group)),
  'qty-asc': (a, b) => sortNum(a.qty) - sortNum(b.qty),
  'qty-desc': (a, b) => sortNum(b.qty) - sortNum(a.qty),
  'location-asc': (a, b) => sortText(a.location).localeCompare(sortText(b.location)),
  'location-desc': (a, b) => sortText(b.location).localeCompare(sortText(a.location)),
  'cost-asc': (a, b) => sortNum(a.purchasePrice) - sortNum(b.purchasePrice),
  'cost-desc': (a, b) => sortNum(b.purchasePrice) - sortNum(a.purchasePrice),
  'price-asc': (a, b) => sortNum(a.targetPrice || a.priceXaf) - sortNum(b.targetPrice || b.priceXaf),
  'price-desc': (a, b) => sortNum(b.targetPrice || b.priceXaf) - sortNum(a.targetPrice || a.priceXaf),
  'purchased-desc': (a, b) => sortTime(b.purchaseDate) - sortTime(a.purchaseDate),
  'purchased-asc': (a, b) => sortTime(a.purchaseDate) - sortTime(b.purchaseDate)
};

/** In-memory sort for lists that are already loaded (store shelf). */
export function compareInventoryItems(a, b, sortKey) {
  const key = ITEM_COMPARATORS[sortKey] ? sortKey : DEFAULT_INVENTORY_SORT;
  return (
    ITEM_COMPARATORS[key](a, b) ||
    sortText(a.name).localeCompare(sortText(b.name)) ||
    sortText(a.sku).localeCompare(sortText(b.sku))
  );
}
