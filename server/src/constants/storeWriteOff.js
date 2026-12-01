export const WRITE_OFF_REASONS = [
  'Damaged',
  'Stolen',
  'Lost',
  'Expired',
  'Count correction',
  'Other'
];

export function normalizeWriteOffReason(value) {
  const reason = String(value || '').trim();
  return WRITE_OFF_REASONS.includes(reason) ? reason : '';
}

export function normalizeWriteOffNote(value) {
  return String(value || '').trim().slice(0, 500);
}
