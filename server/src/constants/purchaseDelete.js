export const PURCHASE_DELETE_REASONS = [
  'Entered by mistake',
  'Duplicate record',
  'Wrong supplier',
  'Wrong item or quantity',
  'Purchase cancelled',
  'Other'
];

export function normalizePurchaseDeleteReason(value) {
  const reason = String(value || '').trim();
  return PURCHASE_DELETE_REASONS.includes(reason) ? reason : '';
}

export function normalizePurchaseDeleteNote(value) {
  return String(value || '').trim().slice(0, 500);
}
