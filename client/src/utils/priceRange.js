import { formatXaf } from './format';

/** Label for the bargaining range. Empty when no minimum is set. */
export function priceRangeLabel(minimumPrice, targetPrice, t) {
  const min = Number(minimumPrice) || 0;
  const target = Number(targetPrice) || 0;
  if (!(min > 0) || !(target > 0) || min > target) return '';
  return t('Min: {min} | Target: {target}', {
    min: formatXaf(min),
    target: formatXaf(target)
  });
}
