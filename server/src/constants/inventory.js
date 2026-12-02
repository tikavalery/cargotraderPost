export {
  CATEGORY_GROUPS,
  INVENTORY_CATEGORIES,
  CATEGORIES,
  CATEGORY_STYLE,
  categoryGroupName,
  categoryPrefix,
  categoryMeta,
  isValidCategory,
  normalizeCategory
} from './categories.js';

/** Retail worth of the units on hand right now: target price × current quantity. */
export function currentItemRetailValue(item) {
  const qty = Math.max(Number(item?.qty) || 0, 0);
  const unit = Number(item?.targetPrice) || Number(item?.priceXaf) || 0;
  if (unit) return unit * qty;
  return Number(item?.value) || 0;
}

export function syncItemPricing(data) {
  const qty = Math.max(data.qty || 0, 1);
  if (data.purchasePrice) data.purchaseValue = data.purchasePrice * qty;
  if (data.targetPrice) {
    data.value = data.targetPrice * qty;
    data.priceXaf = data.targetPrice;
  } else if (data.value && qty) {
    data.targetPrice = Math.round(data.value / qty);
    data.priceXaf = data.targetPrice;
  }
  return data;
}
