/** Whitelisted Suppliers sorts. Unknown values fall back to name A–Z. */

export const DEFAULT_SUPPLIER_SORT = 'name-asc';

function text(value) {
  return String(value || '').trim().toLowerCase();
}

function compareText(a, b) {
  return text(a).localeCompare(text(b), undefined, { sensitivity: 'base' });
}

function compareNum(a, b) {
  return (Number(a) || 0) - (Number(b) || 0);
}

function compareTime(a, b) {
  const at = new Date(a || 0).getTime();
  const bt = new Date(b || 0).getTime();
  return (Number.isFinite(at) ? at : 0) - (Number.isFinite(bt) ? bt : 0);
}

export function sortSupplierRows(rows, sortKey) {
  const key = String(sortKey || '').trim();
  const list = [...(rows || [])];
  list.sort((a, b) => {
    let cmp = 0;
    if (key === 'name-desc') cmp = compareText(b.name, a.name);
    else if (key === 'city-asc') cmp = compareText(a.city, b.city);
    else if (key === 'city-desc') cmp = compareText(b.city, a.city);
    else if (key === 'country-asc') cmp = compareText(a.country, b.country);
    else if (key === 'country-desc') cmp = compareText(b.country, a.country);
    else if (key === 'purchases-desc') cmp = compareNum(b.purchaseCount, a.purchaseCount);
    else if (key === 'purchases-asc') cmp = compareNum(a.purchaseCount, b.purchaseCount);
    else if (key === 'value-desc') cmp = compareNum(b.totalPurchaseValue, a.totalPurchaseValue);
    else if (key === 'value-asc') cmp = compareNum(a.totalPurchaseValue, b.totalPurchaseValue);
    else if (key === 'created-desc') cmp = compareTime(b.createdAt, a.createdAt);
    else if (key === 'created-asc') cmp = compareTime(a.createdAt, b.createdAt);
    else cmp = compareText(a.name, b.name);
    if (cmp) return cmp;
    return compareText(a.supplierId || a.id, b.supplierId || b.id);
  });
  return list;
}

export function supplierMatchesSearch(supplier, query) {
  const needle = String(query || '').trim().toLowerCase();
  if (!needle) return true;
  const fields = [
    supplier?.name,
    supplier?.supplierId,
    supplier?.address,
    supplier?.city,
    supplier?.country,
    supplier?.email,
    supplier?.phone,
    supplier?.website
  ];
  return fields.some((field) => String(field || '').toLowerCase().includes(needle));
}

export function samePlace(a, b) {
  return text(a) === text(b);
}
