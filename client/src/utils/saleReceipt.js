import { formatXaf } from './format';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function receiptLines(receipt) {
  const rows = Array.isArray(receipt?.lines) ? receipt.lines : [];
  return rows.map((line) => {
    const qty = Number(line.qty) || 0;
    const price = Number(line.price) || 0;
    const lineTotal = Number(line.lineTotal);
    return {
      name: line.name || line.sku || 'Item',
      sku: line.sku || '',
      qty,
      price,
      lineTotal: Number.isFinite(lineTotal) ? lineTotal : Math.round(price * qty)
    };
  });
}

/** Build the customer receipt from a stored copy or from the sale itself. */
export function receiptFromTransaction(txn) {
  const stored = txn?.receipt;
  if (stored && typeof stored === 'object' && Array.isArray(stored.lines)) return stored;
  const lines = receiptLines(txn);
  return {
    transactionId: txn?.transactionId || '',
    date: txn?.date || txn?.createdAt || '',
    businessName: txn?.businessName || 'CargoTrader',
    storeName: txn?.storeName || '',
    storeAddress: txn?.storeAddress || '',
    storePhone: txn?.storePhone || '',
    taxId: txn?.taxId || '',
    cashierName: txn?.cashierName || '',
    customerName: txn?.customerName || 'Walk-in Customer',
    lines,
    subtotal: Number(txn?.subtotal) || 0,
    discount: Number(txn?.discount) || 0,
    tax: Number(txn?.tax) || 0,
    total: Number(txn?.total) || 0,
    itemCount: Number(txn?.itemCount) || lines.reduce((sum, line) => sum + line.qty, 0),
    payment: txn?.payment || 'Cash',
    tendered: Number(txn?.tendered) || 0,
    change: Number(txn?.change) || 0,
    promoCode: txn?.promoCode || ''
  };
}

function row(label, value, { strong = false } = {}) {
  const shown = strong ? `<strong>${escapeHtml(value)}</strong>` : escapeHtml(value);
  return `<div class="pos-receipt-row"><span>${escapeHtml(label)}</span><span>${shown}</span></div>`;
}

/** Same receipt document that is printed for the customer. */
export function saleReceiptDocument(source, { t, locale = 'en-US' } = {}) {
  const translate = typeof t === 'function' ? t : (key, vars) => {
    const text = String(key ?? '');
    if (!vars) return text;
    return text.replace(/\{(\w+)\}/g, (_, name) => (vars[name] != null ? String(vars[name]) : `{${name}}`));
  };
  const receipt = receiptFromTransaction(source);
  const lines = receiptLines(receipt);
  const when = receipt.date ? new Date(receipt.date) : null;
  const whenText = when && !Number.isNaN(when.getTime())
    ? when.toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })
    : '';
  const qty = lines.reduce((sum, line) => sum + line.qty, 0);
  const itemLabel = qty === 1
    ? translate('1 item')
    : translate('{count} items', { count: receipt.itemCount || qty });

  const brand = [
    `<strong>${escapeHtml(receipt.businessName || 'CargoTrader')}</strong>`,
    receipt.storeName ? `<div>${escapeHtml(receipt.storeName)}</div>` : '',
    receipt.storeAddress ? `<div>${escapeHtml(receipt.storeAddress)}</div>` : '',
    receipt.storePhone ? `<div>${escapeHtml(receipt.storePhone)}</div>` : '',
    receipt.taxId ? `<div>${escapeHtml(receipt.taxId)}</div>` : ''
  ].join('');

  const items = lines.map((line) => `
    <div class="pos-receipt-item">
      <div class="pos-receipt-item-name">${escapeHtml(line.name)}</div>
      ${line.sku ? `<div class="pos-receipt-sku">${escapeHtml(line.sku)}</div>` : ''}
      <div class="pos-receipt-item-row">
        <span>${escapeHtml(`${line.qty} × ${formatXaf(line.price)}`)}</span>
        <span>${escapeHtml(formatXaf(line.lineTotal))}</span>
      </div>
    </div>`).join('');

  const discount = Number(receipt.discount) > 0
    ? row(
      `${translate('Discount')}${receipt.promoCode ? ` (${receipt.promoCode})` : ''}`,
      `−${formatXaf(receipt.discount)}`
    )
    : '';
  const tax = Number(receipt.tax) > 0 ? row(translate('Tax'), formatXaf(receipt.tax)) : '';

  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>${escapeHtml(translate('Receipt'))} ${escapeHtml(receipt.transactionId || '')}</title>
<style>
  body { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; color: #1a2332; padding: 16px; max-width: 300px; margin: 0 auto; }
  .pos-receipt-brand, .pos-receipt-thanks { text-align: center; }
  .pos-receipt-brand strong { display: block; font-size: 15px; }
  .pos-receipt-brand div, .pos-receipt-sku, .pos-receipt-meta { color: #5c6b7a; }
  .pos-receipt-rule { border: none; border-top: 1px dashed #9aa6b2; margin: 8px 0; }
  .pos-receipt-row, .pos-receipt-item-row { display: flex; justify-content: space-between; gap: 12px; margin: 3px 0; }
  .pos-receipt-item { margin: 8px 0; }
  .pos-receipt-item-name { font-weight: 700; }
  .pos-receipt-total { font-weight: 800; font-size: 14px; margin-top: 4px; }
  .pos-receipt-thanks { margin-top: 12px; }
</style></head><body>
  <div class="pos-receipt">
    <div class="pos-receipt-brand">${brand}</div>
    <hr class="pos-receipt-rule" />
    <div class="pos-receipt-meta">
      ${row(translate('Receipt'), receipt.transactionId || '', { strong: true })}
      ${whenText ? row(translate('Date'), whenText) : ''}
      ${receipt.cashierName ? row(translate('Cashier'), receipt.cashierName) : ''}
      ${row(translate('Customer'), translate(receipt.customerName || 'Walk-in Customer'))}
    </div>
    <hr class="pos-receipt-rule" />
    <div class="pos-receipt-items">${items}</div>
    <hr class="pos-receipt-rule" />
    <div class="pos-receipt-totals">
      ${row(translate('Subtotal'), formatXaf(receipt.subtotal))}
      ${discount}
      ${tax}
      <div class="pos-receipt-row pos-receipt-total"><span>${escapeHtml(translate('Total'))}</span><span>${escapeHtml(formatXaf(receipt.total))}</span></div>
      ${row(translate(receipt.payment || 'Cash'), itemLabel)}
      ${row(translate('Tendered'), formatXaf(receipt.tendered))}
      ${row(translate('Change'), formatXaf(receipt.change))}
    </div>
    <p class="pos-receipt-thanks">${escapeHtml(translate('Thank you for your purchase'))}</p>
  </div>
</body></html>`;
}

/** Open the customer receipt in a print window so the user can print or save it. */
export function printSaleReceipt(source, options) {
  const receipt = receiptFromTransaction(source);
  const html = saleReceiptDocument(receipt, options).replace(
    '</body>',
    `<script>
      window.addEventListener('load', function () {
        setTimeout(function () { window.focus(); window.print(); }, 250);
      });
    </script></body>`
  );
  const blob = new Blob([html], { type: 'text/html' });
  const url = URL.createObjectURL(blob);
  const win = window.open(url, '_blank', 'width=420,height=720');
  if (!win) {
    URL.revokeObjectURL(url);
    return false;
  }
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return true;
}
