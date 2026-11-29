/** Build scan payload compatible with POS lookup and parseScanPayload(). */
export function buildItemQrPayload({ sku, itemId }) {
  const code = String(sku || itemId || '').trim();
  if (!code) return '';
  return `afritrade:item/${code}`;
}

export function toQrRecord(record, options = {}) {
  if (!record) return null;
  const sku = String(options.sku ?? record.sku ?? '').trim();
  const itemId = String(record.itemId || record.productId || '').trim();
  return {
    name: record.name || 'Product',
    sku,
    itemId,
    type: 'item',
    subtitle: options.subtitle || record.category || 'Individual Item'
  };
}
