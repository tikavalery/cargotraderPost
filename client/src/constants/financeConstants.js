import { CURRENCY_SYMBOLS, XAF_PER_UNIT } from '../theme/authConstants.js';
import { groupDigits } from '../utils/numberFormat';

export const COGS_EXPENSE_CATEGORIES = [
  'Goods / COGS',
  'Freight & Shipping',
  'Customs & Duties',
  'Clearing & Handling'
];

/** Non-cash loss when stock leaves without a sale. Not Cost of Goods Sold. */
export const WRITE_OFF_EXPENSE_CATEGORY = 'Inventory Write-off';

export const OPERATING_EXPENSE_CATEGORIES = [
  'Salaries & Wages',
  'Rent / Storage',
  'Utilities & Internet',
  'Marketing & Advertising',
  'Insurance',
  'Vehicle / Delivery',
  'Office / Software Supplies',
  'Others (repairs, fees, misc.)',
  WRITE_OFF_EXPENSE_CATEGORY
];

export const BELOW_LINE_EXPENSE_CATEGORIES = [
  'Interest Expense',
  'Taxes (estimated)'
];

export const EXPENSE_CATEGORIES = [
  ...COGS_EXPENSE_CATEGORIES,
  ...OPERATING_EXPENSE_CATEGORIES,
  ...BELOW_LINE_EXPENSE_CATEGORIES
];

export const EXPENSE_CATEGORY_GROUPS = [
  { label: 'Cost of Goods Sold', options: COGS_EXPENSE_CATEGORIES },
  { label: 'Operating Expenses', options: OPERATING_EXPENSE_CATEGORIES },
  { label: 'Below the Line', options: BELOW_LINE_EXPENSE_CATEGORIES }
];

export const LEGACY_EXPENSE_CATEGORY_ALIASES = {
  'Wages & Payroll': 'Salaries & Wages',
  'Rent & Utilities': 'Rent / Storage',
  Marketing: 'Marketing & Advertising',
  Equipment: 'Office / Software Supplies',
  Operating: 'Vehicle / Delivery',
  Other: 'Others (repairs, fees, misc.)',
  'POS Refunds': 'Others (repairs, fees, misc.)'
};

export function resolveExpenseCategory(category) {
  const cat = String(category || '').trim();
  return LEGACY_EXPENSE_CATEGORY_ALIASES[cat] || cat;
}

export const REVENUE_SOURCES = ['POS', 'Wholesale', 'Shipment Sales', 'Manual', 'Other'];

export const DONUT_COLORS = ['#1A3C5E', '#E85D26', '#F5A623', '#2ECC71', '#9B59B6', '#3498DB'];

export const XAF_PER_USD = XAF_PER_UNIT.USD;

/** Convert a display-currency amount into XAF for storage. */
export function toXaf(amount, currency = 'XAF') {
  const n = Number(amount) || 0;
  const code = String(currency || 'XAF').toUpperCase();
  if (code === 'XAF' || code === 'XOF') return Math.round(n);
  const rate = XAF_PER_UNIT[code] ?? XAF_PER_USD;
  return Math.round(n * rate);
}

/** Show a US-dollar estimate in the user's current display currency. */
export function displayFromUsd(usd, currency = 'USD') {
  return fromXaf(toXaf(usd, 'USD'), currency || 'USD');
}

/** Convert a stored XAF amount into a display currency. */
export function fromXaf(xaf, currency = 'USD') {
  const n = Number(xaf) || 0;
  const code = String(currency || 'USD').toUpperCase();
  if (code === 'XAF' || code === 'XOF') return Math.round(n);
  const rate = XAF_PER_UNIT[code] ?? XAF_PER_USD;
  return Math.round((n / rate) * 100) / 100;
}

/** Format an amount that is already in `currency` (no XAF conversion). */
export function formatNativeAmount(amount, currency = 'USD') {
  const code = String(currency || 'USD').toUpperCase();
  const n = Number(amount) || 0;
  const cents = code !== 'XAF' && code !== 'XOF' && !Number.isInteger(n);
  const num = groupDigits(n, cents ? { maximumFractionDigits: 2, minimumFractionDigits: 2 } : {});
  if (code === 'XAF') return `${num} XAF`;
  if (code === 'XOF') return `${num} XOF`;
  if (code === 'EUR') return `€${num}`;
  if (code === 'GBP') return `£${num}`;
  if (code === 'USD') return `$${num}`;
  const sym = CURRENCY_SYMBOLS[code] || '';
  return `${sym}${num} ${code}`.trim();
}

export function fmtCurrency(currency, amountXaf) {
  const code = String(currency || 'USD').toUpperCase();
  const amt = fromXaf(amountXaf, code);
  // Whole currencies stay integers. Dollar/euro/pound amounts keep cents so
  // $2.70 is not shown as $3, which made shelf totals look short.
  const cents = code !== 'XAF' && code !== 'XOF' && !Number.isInteger(amt);
  const num = groupDigits(amt, cents ? { maximumFractionDigits: 2, minimumFractionDigits: 2 } : {});
  if (code === 'XAF') return `${num} XAF`;
  if (code === 'XOF') return `${num} XOF`;
  if (code === 'EUR') return `€${num}`;
  if (code === 'GBP') return `£${num}`;
  if (code === 'USD') return `$${num}`;
  const sym = CURRENCY_SYMBOLS[code] || '';
  return `${sym}${num} ${code}`.trim();
}
