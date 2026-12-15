export const RATES = { XAF: 600, EUR: 655, GBP: 760, USD_EUR: 0.92 };

export const RATE_DISPLAY = [
  { region: 'CM', pair: 'USD / XAF', rate: 600, flag: '🇨🇲' },
  { region: 'EU', pair: 'EUR / XAF', rate: 655, flag: '🇪🇺' },
  { region: 'US', pair: 'USD / EUR', rate: 0.92, flag: '🇺🇸' },
  { region: 'GB', pair: 'GBP / XAF', rate: 760, flag: '🇬🇧' }
];

export const COGS_EXPENSE_CATEGORIES = [
  'Goods / COGS',
  'Freight & Shipping',
  'Customs & Duties',
  'Clearing & Handling'
];

/** Non-cash loss when stock leaves without a sale. Not Cost of Goods Sold. */
export const WRITE_OFF_EXPENSE_CATEGORY = 'Inventory Write-off';
export const WRITE_OFF_EXPENSE_SOURCE = 'Write-off';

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

/** Map retired form labels to current P&L line labels (no amount splitting). */
export const LEGACY_EXPENSE_CATEGORY_ALIASES = {
  'Wages & Payroll': 'Salaries & Wages',
  'Rent & Utilities': 'Rent / Storage',
  Marketing: 'Marketing & Advertising',
  Equipment: 'Office / Software Supplies',
  Operating: 'Vehicle / Delivery',
  Other: 'Others (repairs, fees, misc.)',
  'POS Refunds': 'Others (repairs, fees, misc.)'
};

export const REVENUE_SOURCES = ['POS', 'Wholesale', 'Shipment Sales', 'Manual', 'Other'];

/** Places that are not a store or warehouse, but still a source of revenue or expense. */
export const FINANCE_AREAS = [
  { key: 'area:general', label: 'General business' },
  { key: 'area:wholesale', label: 'Wholesale' },
  { key: 'area:shipping', label: 'Shipping & customs' },
  { key: 'area:purchases', label: 'Purchases' },
  { key: 'area:other', label: 'Other' }
];

export const EXPENSE_GROUPS = {
  Purchases: COGS_EXPENSE_CATEGORIES.filter((c) => c === 'Goods / COGS'),
  Shipping: COGS_EXPENSE_CATEGORIES.filter((c) => c !== 'Goods / COGS'),
  Operating: OPERATING_EXPENSE_CATEGORIES,
  BelowLine: BELOW_LINE_EXPENSE_CATEGORIES
};

export const DONUT_COLORS = ['#1A3C5E', '#E85D26', '#F5A623', '#2ECC71', '#9B59B6', '#3498DB', '#E74C3C', '#16A085'];
