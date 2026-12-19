import { RATES, LEGACY_EXPENSE_CATEGORY_ALIASES, OPERATING_EXPENSE_CATEGORIES, BELOW_LINE_EXPENSE_CATEGORIES } from '../constants/financeConstants.js';
import { CURRENCY_SYMBOLS, normalizeCurrency, xafPerUnit } from '../constants/currencies.js';
import { groupDigits } from './numberFormat.js';

/** Normalize business id for filters (PostgreSQL string PKs). */
export function toBusinessObjectId(businessId) {
  return businessId == null ? businessId : String(businessId);
}

/**
 * Keep a purchase on the calendar day that was chosen.
 * Date-only values (`2026-11-29`) parse as UTC midnight, which falls on the
 * previous local day and drops out of "Today". Noon UTC stays on that day
 * in every timezone the app is used in.
 */
export function purchaseExpenseDate(value) {
  if (value == null || value === '') return new Date();
  if (typeof value === 'string') {
    const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (match) {
      return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12, 0, 0));
    }
  }
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 12, 0, 0));
}

export function toXaf(amount, currency = 'XAF') {
  const n = Number(amount) || 0;
  const code = normalizeCurrency(currency);
  const rate = xafPerUnit(code);
  if (code === 'XAF' || code === 'XOF') return Math.round(n * rate);
  if (rate >= 10) return Math.round(n * rate);
  return Math.round(n * rate);
}

export function fromXaf(xaf, currency = 'USD') {
  const n = Number(xaf) || 0;
  const code = normalizeCurrency(currency, 'USD');
  if (code === 'XAF' || code === 'XOF') return Math.round(n);
  const rate = xafPerUnit(code);
  if (!rate) return Math.round((n / (RATES.XAF || 600)) * 100) / 100;
  const converted = n / rate;
  return rate >= 10 ? Math.round(converted * 100) / 100 : Math.round(converted * 100) / 100;
}

export function fmtCurrency(currency, amountXaf) {
  const code = normalizeCurrency(currency);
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

export function parseDate(d) {
  if (!d) return null;
  const t = new Date(d);
  return Number.isNaN(t.getTime()) ? null : t;
}

export function inPeriod(date, period) {
  const d = parseDate(date);
  if (!d) return true;
  const bounds = rangeToDateBounds(period || 'ytd');
  if (!bounds) return true;
  return d >= bounds.$gte && d <= bounds.$lte;
}

export function inLastMonth(date) {
  const d = parseDate(date);
  if (!d) return true;
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const end = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);
  return d >= start && d <= end;
}

export function inCustomRange(date, start, end) {
  const d = parseDate(date);
  if (!d) return true;
  const s = parseDate(start);
  const e = parseDate(end);
  if (s) {
    const startDay = new Date(s);
    startDay.setHours(0, 0, 0, 0);
    if (d < startDay) return false;
  }
  if (e) {
    const endDay = new Date(e);
    endDay.setHours(23, 59, 59, 999);
    if (d > endDay) return false;
  }
  return true;
}

export function inDateRange(date, range) {
  const d = parseDate(date);
  if (!d) return true;
  const bounds = rangeToDateBounds(range);
  if (!bounds) return true;
  if (bounds.$gte && d < bounds.$gte) return false;
  if (bounds.$lte && d > bounds.$lte) return false;
  return true;
}

/**
 * Convert finance range/period/custom dates into Mongo date filter bounds.
 * Returns null when unbounded (avoid full-collection scans when possible).
 */
function startOfDay(date) {
  const day = new Date(date);
  day.setHours(0, 0, 0, 0);
  return day;
}

function endOfDay(date) {
  const day = new Date(date);
  day.setHours(23, 59, 59, 999);
  return day;
}

export function rangeToDateBounds(range, start, end, period) {
  const now = new Date();
  if (range === 'custom') {
    const bounds = {};
    const s = parseDate(start);
    const e = parseDate(end);
    if (s) bounds.$gte = startOfDay(s);
    if (e) bounds.$lte = endOfDay(e);
    return Object.keys(bounds).length ? bounds : null;
  }

  const key = range || period || 'ytd';
  if (key === 'all') return null;

  if (key === 'today') return { $gte: startOfDay(now), $lte: endOfDay(now) };
  if (key === 'week') {
    const gte = startOfDay(now);
    const weekday = gte.getDay();
    gte.setDate(gte.getDate() - (weekday === 0 ? 6 : weekday - 1));
    return { $gte: gte, $lte: endOfDay(now) };
  }
  if (key === '7') {
    const gte = startOfDay(now);
    gte.setDate(gte.getDate() - 6);
    return { $gte: gte, $lte: endOfDay(now) };
  }
  if (key === 'month') {
    return {
      $gte: new Date(now.getFullYear(), now.getMonth(), 1),
      $lte: endOfDay(new Date(now.getFullYear(), now.getMonth() + 1, 0))
    };
  }
  if (key === 'last_month') {
    return {
      $gte: new Date(now.getFullYear(), now.getMonth() - 1, 1),
      $lte: endOfDay(new Date(now.getFullYear(), now.getMonth(), 0))
    };
  }
  if (key === '30' || key === 'last_30') {
    const gte = startOfDay(now);
    gte.setDate(gte.getDate() - 29);
    return { $gte: gte, $lte: endOfDay(now) };
  }
  if (key === '90' || key === 'last_90') {
    const gte = startOfDay(now);
    gte.setDate(gte.getDate() - 89);
    return { $gte: gte, $lte: endOfDay(now) };
  }
  if (key === 'quarter') {
    const month = Math.floor(now.getMonth() / 3) * 3;
    return {
      $gte: new Date(now.getFullYear(), month, 1),
      $lte: endOfDay(new Date(now.getFullYear(), month + 3, 0))
    };
  }
  if (key === 'last_quarter') {
    const month = Math.floor(now.getMonth() / 3) * 3 - 3;
    return {
      $gte: new Date(now.getFullYear(), month, 1),
      $lte: endOfDay(new Date(now.getFullYear(), month + 3, 0))
    };
  }
  if (key === 'ytd') {
    return { $gte: new Date(now.getFullYear(), 0, 1), $lte: endOfDay(now) };
  }
  if (key === 'year') {
    return {
      $gte: new Date(now.getFullYear(), 0, 1),
      $lte: endOfDay(new Date(now.getFullYear(), 11, 31))
    };
  }
  if (key === 'last_year') {
    return {
      $gte: new Date(now.getFullYear() - 1, 0, 1),
      $lte: endOfDay(new Date(now.getFullYear() - 1, 11, 31))
    };
  }
  return { $gte: new Date(now.getFullYear(), 0, 1), $lte: endOfDay(now) };
}

/** Mongo filter fragment: { date: { $gte, $lte } } or {}. */
export function rangeToMongoDateFilter(range, start, end, period) {
  const bounds = rangeToDateBounds(range, start, end, period);
  return bounds ? { date: bounds } : {};
}

/** Prior-period window for P&L comparisons (mirrors filterPreviousPeriod). */
export function previousRangeToDateBounds(range) {
  const now = new Date();
  if (!range || range === 'all' || range === 'custom') return null;
  if (range === 'today') {
    const y = new Date(now);
    y.setDate(now.getDate() - 1);
    return { $gte: startOfDay(y), $lte: endOfDay(y) };
  }
  if (range === 'week' || range === '7') {
    const current = rangeToDateBounds(range);
    const gte = new Date(current.$gte);
    gte.setDate(gte.getDate() - 7);
    const lte = new Date(current.$lte);
    lte.setDate(lte.getDate() - 7);
    return { $gte: gte, $lte: lte };
  }
  if (range === 'month') return rangeToDateBounds('last_month');
  if (range === 'last_month') {
    return {
      $gte: new Date(now.getFullYear(), now.getMonth() - 2, 1),
      $lte: endOfDay(new Date(now.getFullYear(), now.getMonth() - 1, 0))
    };
  }
  if (range === '30' || range === 'last_30' || range === '90' || range === 'last_90') {
    const days = range === '90' || range === 'last_90' ? 90 : 30;
    const current = rangeToDateBounds(range);
    const gte = new Date(current.$gte);
    gte.setDate(gte.getDate() - days);
    const lte = new Date(current.$gte);
    lte.setMilliseconds(-1);
    return { $gte: startOfDay(gte), $lte: lte };
  }
  if (range === 'quarter') return rangeToDateBounds('last_quarter');
  if (range === 'last_quarter') {
    const month = Math.floor(now.getMonth() / 3) * 3 - 6;
    return {
      $gte: new Date(now.getFullYear(), month, 1),
      $lte: endOfDay(new Date(now.getFullYear(), month + 3, 0))
    };
  }
  if (range === 'ytd') {
    const prev = new Date(now);
    prev.setFullYear(now.getFullYear() - 1);
    return { $gte: new Date(now.getFullYear() - 1, 0, 1), $lte: endOfDay(prev) };
  }
  if (range === 'year') return rangeToDateBounds('last_year');
  if (range === 'last_year') {
    return {
      $gte: new Date(now.getFullYear() - 2, 0, 1),
      $lte: endOfDay(new Date(now.getFullYear() - 2, 11, 31))
    };
  }
  return null;
}

export function normalizeSource(src) {
  const raw = String(src || '').trim();
  const known = ['POS', 'Wholesale', 'Shipment Sales', 'Manual', 'Other'];
  const exact = known.find((k) => k.toLowerCase() === raw.toLowerCase());
  if (exact) return exact;
  const s = raw.toLowerCase();
  if (s.includes('pos')) return 'POS';
  if (s.includes('market')) return 'Other';
  if (s.includes('wholesale')) return 'Wholesale';
  if (s.includes('ship')) return 'Shipment Sales';
  if (s.includes('manual')) return 'Manual';
  return raw || 'Other';
}

export function canonicalizeExpenseCategory(category) {
  const cat = String(category || '').trim();
  return LEGACY_EXPENSE_CATEGORY_ALIASES[cat] || cat;
}

export function normalizeExpenseGroup(category, source) {
  const cat = canonicalizeExpenseCategory(category);
  const src = String(source || '');
  if (src === 'Purchases' || src === 'Inventory' || cat === 'Goods / COGS') return 'Purchases';
  if (src === 'Shipping' || cat === 'Freight & Shipping' || cat === 'Customs & Duties' || cat === 'Clearing & Handling') return 'Shipping';
  if (OPERATING_EXPENSE_CATEGORIES.includes(cat)) return 'Operating';
  if (BELOW_LINE_EXPENSE_CATEGORIES.includes(cat)) return 'BelowLine';
  return 'Other';
}

export function convertAmount(amount, from, to) {
  const xaf = toXaf(amount, from);
  if (normalizeCurrency(to) === 'XAF') return xaf;
  return fromXaf(xaf, to);
}

export function monthKey(date) {
  const d = parseDate(date) || new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function last6Months() {
  const months = [];
  const now = new Date();
  for (let i = 5; i >= 0; i -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }
  return months;
}
