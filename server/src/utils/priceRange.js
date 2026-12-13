import ApiError from './ApiError.js';

/** Whole currency units. Empty or non-positive values mean "not set". */
export function roundMoney(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.round(n);
}

/** Minimum is optional. When it is set, it cannot exceed the target price. */
export function assertMinimumPrice(minimumPrice, targetPrice) {
  const minimum = roundMoney(minimumPrice);
  const target = roundMoney(targetPrice);
  if (minimum > 0 && target > 0 && minimum > target) {
    throw new ApiError(400, 'Minimum price cannot be higher than the target price');
  }
  return minimum;
}

/**
 * Actual unit price for a POS line. Defaults to the target price.
 * Staff may bargain down to the minimum, and not above the target.
 */
export function resolveBargainedPrice(line, item) {
  const target = roundMoney(item?.targetPrice || item?.priceXaf);
  const storedMin = roundMoney(item?.minimumPrice);
  const floor = storedMin > 0 && (target <= 0 || storedMin <= target) ? storedMin : 0;
  if (floor <= 0) {
    const asking = target || roundMoney(line?.price);
    return { price: asking, targetPrice: target || asking, minimumPrice: 0 };
  }
  const raw = line?.price != null && line.price !== '' ? Number(line.price) : target;
  const price = Number.isFinite(raw) && raw > 0 ? Math.round(raw) : target;
  const name = item?.name || 'Item';
  if (target > 0 && price > target) {
    throw new Error(`"${name}" cannot be sold above the target price`);
  }
  if (floor > 0 && price < floor) {
    throw new Error(`"${name}" cannot be sold below the minimum price`);
  }
  return { price, targetPrice: target, minimumPrice: floor };
}
