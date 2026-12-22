import { formatXaf } from './format';
import { fromXaf } from '../constants/financeConstants';
import { readStoredCurrency } from './resolveCurrency';

function csvEscape(value) {
  const s = value == null ? '' : String(value);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function downloadTextFile(filename, content, mime = 'text/csv;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function stamp() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function statusLabel(status) {
  if (status === 'saved') return 'Saved';
  if (status === 'draft') return 'Draft';
  return status || '—';
}

function supplierName(p) {
  return p.supplier?.name || p.supplierName || '';
}

function openPrintWindow(title, bodyHtml) {
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    body { font-family: Segoe UI, Arial, sans-serif; color: #1a2b3c; margin: 24px; }
    h1 { font-size: 20px; margin: 0 0 4px; color: #1A3C5E; }
    .sub { color: #8A97A8; font-size: 12px; margin-bottom: 18px; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { border: 1px solid #E5EAF0; padding: 8px 10px; text-align: left; vertical-align: top; }
    th { background: #FAFBFC; color: #8A97A8; text-transform: uppercase; font-size: 10px; letter-spacing: 0.4px; }
    .kpi { display: flex; gap: 16px; flex-wrap: wrap; margin-bottom: 16px; }
    .kpi div { background: #F4F7FA; border-radius: 8px; padding: 10px 14px; min-width: 120px; }
    .kpi strong { display: block; font-size: 18px; color: #1A3C5E; }
    .kpi span { font-size: 11px; color: #8A97A8; }
    @media print {
      body { margin: 12px; }
      .no-print { display: none !important; }
    }
  </style>
</head>
<body>
  ${bodyHtml}
  <script>
    window.addEventListener('load', function () {
      setTimeout(function () { window.focus(); window.print(); }, 250);
    });
  </script>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html' });
  const url = URL.createObjectURL(blob);
  const win = window.open(url, '_blank', 'width=900,height=700');
  if (!win) {
    URL.revokeObjectURL(url);
    return false;
  }
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
}

export function purchasesExportRows(purchases = [], { includePriceRange = false } = {}) {
  const currency = readStoredCurrency() || 'USD';
  const money = (xaf) => fromXaf(xaf, currency);
  return purchases.map((p) => ({
    ID: p.purchaseId || p.id || '',
    Item: p.itemName || '',
    SKU: p.sku || '',
    Category: p.category || '',
    Supplier: supplierName(p),
    Qty: p.quantity ?? 0,
    Location: p.location || '',
    [`Purchase Price (${currency})`]: money(p.purchasePrice || 0),
    ...(includePriceRange
      ? { [`Minimum Price (${currency})`]: money(p.minimumPrice || 0) }
      : {}),
    [`Target Price (${currency})`]: money(p.targetPrice || 0),
    [`Purchase Value (${currency})`]: money(p.purchaseValue || 0),
    Purchased: p.purchaseDate || '',
    Status: statusLabel(p.status),
    Notes: p.notes || ''
  }));
}

/** Download purchases as CSV (opens in Excel). */
export function exportPurchasesCsv(purchases, { filename, includePriceRange = false } = {}) {
  const rows = purchasesExportRows(purchases, { includePriceRange });
  if (!rows.length) return false;

  const headers = Object.keys(rows[0]);
  const lines = [
    headers.map(csvEscape).join(','),
    ...rows.map((row) => headers.map((h) => csvEscape(row[h])).join(','))
  ];
  const csv = `\uFEFF${lines.join('\r\n')}`;
  downloadTextFile(filename || `purchases-${stamp()}.csv`, csv);
  return true;
}

/** Print selected purchases as a table, in the same layout as the inventory report. */
export function printSelectedPurchases(purchases = [], { includePriceRange = false } = {}) {
  if (!purchases.length) return false;

  const totalQty = purchases.reduce((sum, p) => sum + (Number(p.quantity) || 0), 0);
  const totalCost = purchases.reduce((sum, p) => sum + (Number(p.purchaseValue) || 0), 0);
  const rows = purchases
    .map((p) => {
      const cells = [
        escapeHtml(p.purchaseId || p.id || ''),
        escapeHtml(p.itemName || ''),
        escapeHtml(p.sku || ''),
        escapeHtml(p.category || '—'),
        escapeHtml(supplierName(p) || '—'),
        p.quantity ?? 0,
        escapeHtml(p.location || '—'),
        escapeHtml(formatXaf(p.purchasePrice || 0)),
        ...(includePriceRange
          ? [escapeHtml(Number(p.minimumPrice) > 0 ? formatXaf(p.minimumPrice) : '—')]
          : []),
        escapeHtml(formatXaf(p.targetPrice || 0)),
        escapeHtml(p.purchaseDate || '—'),
        escapeHtml(statusLabel(p.status)),
        escapeHtml(p.notes || '—')
      ];
      return `<tr>${cells.map((cell) => `<td>${cell}</td>`).join('')}</tr>`;
    })
    .join('');

  const head = [
    'ID',
    'Item',
    'SKU',
    'Category',
    'Supplier',
    'Qty',
    'Location',
    'Purchase',
    ...(includePriceRange ? ['Minimum'] : []),
    'Target',
    'Date',
    'Status',
    'Notes'
  ]
    .map((label) => `<th>${label}</th>`)
    .join('');
  const colCount = includePriceRange ? 13 : 12;

  return openPrintWindow(
    'Selected Purchases',
    `<h1>Selected Purchases</h1>
     <p class="sub">Generated ${escapeHtml(new Date().toLocaleString())} · CargoTrader</p>
     <div class="kpi">
       <div><strong>${purchases.length}</strong><span>Purchases</span></div>
       <div><strong>${totalQty}</strong><span>Total units</span></div>
       <div><strong>${escapeHtml(formatXaf(totalCost))}</strong><span>Purchase value</span></div>
     </div>
     <table>
       <thead><tr>${head}</tr></thead>
       <tbody>${rows || `<tr><td colspan="${colCount}">No purchases</td></tr>`}</tbody>
     </table>`
  );
}

/** Print a purchases summary report. */
export function printPurchasesReport(purchases = [], { title = 'Purchase Report', includePriceRange = false } = {}) {
  const totalQty = purchases.reduce((s, p) => s + (Number(p.quantity) || 0), 0);
  const totalCost = purchases.reduce((s, p) => s + (Number(p.purchaseValue) || 0), 0);
  const totalTarget = purchases.reduce((s, p) => s + (Number(p.value) || 0), 0);
  const saved = purchases.filter((p) => p.status === 'saved').length;
  const drafts = purchases.filter((p) => p.status === 'draft').length;

  const rows = purchases
    .map((p) => {
      const cells = [
        escapeHtml(p.purchaseId || p.id || ''),
        escapeHtml(p.itemName || ''),
        escapeHtml(p.sku || ''),
        escapeHtml(supplierName(p) || '—'),
        p.quantity ?? 0,
        escapeHtml(p.location || '—'),
        escapeHtml(formatXaf(p.purchasePrice || 0)),
        ...(includePriceRange
          ? [escapeHtml(Number(p.minimumPrice) > 0 ? formatXaf(p.minimumPrice) : '—')]
          : []),
        escapeHtml(formatXaf(p.targetPrice || 0)),
        escapeHtml(p.purchaseDate || '—'),
        escapeHtml(statusLabel(p.status))
      ];
      return `<tr>${cells.map((c) => `<td>${c}</td>`).join('')}</tr>`;
    })
    .join('');

  const head = [
    'ID',
    'Item',
    'SKU',
    'Supplier',
    'Qty',
    'Location',
    'Purchase',
    ...(includePriceRange ? ['Minimum'] : []),
    'Target',
    'Date',
    'Status'
  ]
    .map((h) => `<th>${h}</th>`)
    .join('');

  return openPrintWindow(
    title,
    `<h1>${escapeHtml(title)}</h1>
     <p class="sub">Generated ${escapeHtml(new Date().toLocaleString())} · CargoTrader</p>
     <div class="kpi">
       <div><strong>${purchases.length}</strong><span>Purchases</span></div>
       <div><strong>${totalQty}</strong><span>Total units</span></div>
       <div><strong>${escapeHtml(formatXaf(totalCost))}</strong><span>Purchase value</span></div>
       <div><strong>${escapeHtml(formatXaf(totalTarget))}</strong><span>Target value</span></div>
       <div><strong>${saved}</strong><span>Saved</span></div>
       <div><strong>${drafts}</strong><span>Drafts</span></div>
     </div>
     <table>
       <thead><tr>${head}</tr></thead>
       <tbody>${rows || '<tr><td colspan="10">No purchases</td></tr>'}</tbody>
     </table>`
  );
}
