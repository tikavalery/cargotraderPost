import fr from '../i18n/fr';
import { formatMessage, readStoredLang } from '../i18n/storage';

const ACTION_LABELS = {
  purchase_received: 'Purchase received',
  purchase_deleted: 'Purchase deleted',
  sale: 'Sale',
  return: 'Return',
  transfer: 'Transfer',
  adjustment: 'Manual adjustment',
  shipping: 'Shipping',
  manual: 'Inventory change'
};

function reportLang() {
  return readStoredLang() === 'fr' ? 'fr' : 'en';
}

function reportLocale() {
  return reportLang() === 'fr' ? 'fr-FR' : 'en-US';
}

function tr(key, vars) {
  const source = key == null ? '' : String(key);
  const translated = reportLang() === 'en' ? source : fr[source] ?? source;
  return formatMessage(translated, vars);
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function openPrintWindow(title, bodyHtml) {
  const html = `<!DOCTYPE html>
<html lang="${reportLang()}">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    body { font-family: Segoe UI, Arial, sans-serif; color: #1a2b3c; margin: 24px; }
    h1 { font-size: 20px; margin: 0 0 4px; color: #1A3C5E; }
    .sub { color: #8A97A8; font-size: 12px; margin: 0 0 6px; }
    .filters { color: #5A6A7A; font-size: 12px; margin: 0 0 16px; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { border: 1px solid #E5EAF0; padding: 8px 10px; text-align: left; vertical-align: top; }
    th { background: #FAFBFC; color: #8A97A8; text-transform: uppercase; font-size: 10px; letter-spacing: 0.4px; }
    tr { break-inside: avoid; page-break-inside: avoid; }
    .kpi { display: flex; gap: 12px; flex-wrap: wrap; margin-bottom: 16px; }
    .kpi div { background: #F4F7FA; border-radius: 8px; padding: 10px 14px; min-width: 110px; }
    .kpi strong { display: block; font-size: 18px; color: #1A3C5E; }
    .kpi span { font-size: 11px; color: #8A97A8; text-transform: uppercase; letter-spacing: 0.3px; }
    .kpi .in strong { color: #1e7a45; }
    .kpi .out strong { color: #c2410c; }
    .qty { font-weight: 700; white-space: nowrap; }
    .qty.in { color: #1e7a45; }
    .qty.out { color: #c2410c; }
    .sku { color: #8A97A8; font-size: 10px; margin-top: 2px; }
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

function actionLabel(action) {
  return tr(ACTION_LABELS[action] || action || '—');
}

function qtyText(row) {
  const qty = Math.abs(Number(row.qty) || 0);
  return row.type === 'outbound' ? `−${qty}` : `+${qty}`;
}

/** Print the filtered, sorted inbound/outbound log in a paper-friendly window. */
export function printActivityLogReport({
  rows = [],
  summary = {},
  businessName = 'CargoTrader',
  filters = '',
  sortLabel = '',
  title = 'Inbound / Outbound Log'
} = {}) {
  if (!rows.length) return false;

  const heading = tr(title);
  const generated = tr('Generated {when} · CargoTrader', {
    when: new Date().toLocaleString(reportLocale())
  });
  const net = Number(summary.net) || 0;
  const netText = `${net > 0 ? '+' : net < 0 ? '−' : ''}${Math.abs(net)}`;
  const filterLine = filters || tr('All movements');
  const sortLine = sortLabel || tr('Newest first');

  const head = [
    tr('Date'),
    tr('Description'),
    tr('Qty'),
    tr('Location'),
    tr('User'),
    tr('Type'),
    tr('Reference')
  ]
    .map((h) => `<th>${escapeHtml(h)}</th>`)
    .join('');

  const body = rows
    .map((row) => {
      const when = [row.date, row.ago].filter(Boolean).join(' · ');
      const desc = escapeHtml(row.desc || row.itemName || '');
      const sku = row.sku ? `<div class="sku">${escapeHtml(row.sku)}</div>` : '';
      const qtyClass = row.type === 'outbound' ? 'out' : 'in';
      const reference = row.purchaseId || (Array.isArray(row.refs) ? row.refs.join(', ') : '');
      return `<tr>
        <td>${escapeHtml(when || '—')}</td>
        <td>${desc}${sku}</td>
        <td class="qty ${qtyClass}">${escapeHtml(qtyText(row))}</td>
        <td>${escapeHtml(row.locationName || '—')}</td>
        <td>${escapeHtml(row.user || '—')}</td>
        <td>${escapeHtml(actionLabel(row.action))}</td>
        <td>${escapeHtml(reference || '—')}</td>
      </tr>`;
    })
    .join('');

  return openPrintWindow(
    heading,
    `<h1>${escapeHtml(heading)}</h1>
     <p class="sub">${escapeHtml(businessName)} · ${escapeHtml(generated)}</p>
     <p class="filters">${escapeHtml(tr('Filters'))}: ${escapeHtml(filterLine)} · ${escapeHtml(tr('Sort by'))}: ${escapeHtml(sortLine)}</p>
     <div class="kpi">
       <div><strong>${Number(summary.total) || rows.length}</strong><span>${escapeHtml(tr('Shown'))}</span></div>
       <div class="in"><strong>+${Number(summary.inbound) || 0}</strong><span>${escapeHtml(tr('Inbound'))}</span></div>
       <div class="out"><strong>−${Number(summary.outbound) || 0}</strong><span>${escapeHtml(tr('Outbound'))}</span></div>
       <div class="${net < 0 ? 'out' : 'in'}"><strong>${escapeHtml(netText)}</strong><span>${escapeHtml(tr('Net change'))}</span></div>
     </div>
     <table>
       <thead><tr>${head}</tr></thead>
       <tbody>${body}</tbody>
     </table>
     <p class="sub no-print">${escapeHtml(tr('Use your browser’s print dialog → Save as PDF.'))}</p>`
  );
}

/** Print the filtered shipping activity log. */
export function printShippingActivityReport({
  rows = [],
  summary = {},
  businessName = 'CargoTrader',
  filters = '',
  sortLabel = '',
  actionLabel = (action) => action
} = {}) {
  if (!rows.length) return false;
  const heading = tr('Shipping Activity Log');
  const generated = tr('Generated {when} · CargoTrader', {
    when: new Date().toLocaleString(reportLocale())
  });
  const head = [tr('Date'), tr('Activity'), tr('Description'), tr('Shipment'), tr('Route'), tr('User'), tr('Details')]
    .map((h) => `<th>${escapeHtml(h)}</th>`)
    .join('');
  const body = rows
    .map((row) => {
      const when = [row.date, row.time].filter(Boolean).join(' · ');
      return `<tr>
        <td>${escapeHtml(when || '—')}</td>
        <td>${escapeHtml(actionLabel(row.action))}</td>
        <td>${escapeHtml(row.desc || '')}</td>
        <td>${escapeHtml(row.shipmentId || '—')}</td>
        <td>${escapeHtml(row.route || '—')}</td>
        <td>${escapeHtml(row.user || '—')}</td>
        <td>${escapeHtml(row.details || row.status || '—')}</td>
      </tr>`;
    })
    .join('');
  return openPrintWindow(
    heading,
    `<h1>${escapeHtml(heading)}</h1>
     <p class="sub">${escapeHtml(businessName)} · ${escapeHtml(generated)}</p>
     <p class="filters">${escapeHtml(tr('Filters'))}: ${escapeHtml(filters || tr('All activities'))} · ${escapeHtml(tr('Sort by'))}: ${escapeHtml(sortLabel || tr('Newest first'))}</p>
     <div class="kpi">
       <div><strong>${Number(summary.total) || rows.length}</strong><span>${escapeHtml(tr('Total Activities'))}</span></div>
       <div class="in"><strong>${Number(summary.created) || 0}</strong><span>${escapeHtml(tr('Shipments Created'))}</span></div>
       <div><strong>${Number(summary.statusChanges) || 0}</strong><span>${escapeHtml(tr('Status Changes'))}</span></div>
       <div class="out"><strong>${Number(summary.cancellations) || 0}</strong><span>${escapeHtml(tr('Cancellations'))}</span></div>
       <div><strong>${Number(summary.documents) || 0}</strong><span>${escapeHtml(tr('Documents Added'))}</span></div>
     </div>
     <table>
       <thead><tr>${head}</tr></thead>
       <tbody>${body}</tbody>
     </table>
     <p class="sub no-print">${escapeHtml(tr('Use your browser’s print dialog → Save as PDF.'))}</p>`
  );
}
