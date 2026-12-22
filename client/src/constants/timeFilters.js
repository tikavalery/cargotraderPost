/** Shared time filter for pages that already filter historical or aggregated data. */

export const DEFAULT_TIME_FILTER = 'ytd';

export const TIME_FILTERS = [
  { value: 'today', id: 'today', label: 'Today' },
  { value: 'week', id: 'week', label: 'This week' },
  { value: 'month', id: 'month', label: 'This month' },
  { value: 'last_month', id: 'last_month', label: 'Last month' },
  { value: '30', id: '30', label: 'Last 30 days' },
  { value: '90', id: '90', label: 'Last 90 days' },
  { value: 'quarter', id: 'quarter', label: 'This quarter' },
  { value: 'last_quarter', id: 'last_quarter', label: 'Last quarter' },
  { value: 'year', id: 'year', label: 'This year' },
  { value: 'ytd', id: 'ytd', label: 'Year to Date' },
  { value: 'last_year', id: 'last_year', label: 'Last year' },
  { value: 'custom', id: 'custom', label: 'Custom date range' },
  { value: 'all', id: 'all', label: 'All time' }
];

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
}

function endOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999);
}

export function localCalendarDay(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function localISO(date) {
  return localCalendarDay(date);
}

/**
 * Day shown and filtered for an activity log.
 * Stamps saved with the UTC date are read back on the viewer's calendar day.
 * A date that does not match that UTC stamp is kept.
 */
export function recordedCalendarDay(dateValue, createdAt) {
  const raw = String(dateValue ?? '').slice(0, 10);
  const hasDay = /^\d{4}-\d{2}-\d{2}$/.test(raw);
  const created = createdAt ? new Date(createdAt) : null;
  if (created && !Number.isNaN(created.getTime())) {
    const utcDay = created.toISOString().slice(0, 10);
    const localDay = localCalendarDay(created);
    if (hasDay && raw === utcDay) return localDay;
    if (!hasDay) return localDay;
  }
  return hasDay ? raw : '';
}

function parseDay(value, end) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value || ''));
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (Number.isNaN(date.getTime())) return null;
  return end ? endOfDay(date) : startOfDay(date);
}

function quarterStartMonth(date, offset = 0) {
  return Math.floor(date.getMonth() / 3) * 3 + offset * 3;
}

/**
 * Inclusive local window for a preset.
 * Year to Date is 1 January of the current year through today.
 * This year is the full calendar year. All time has no bounds.
 */
export function timeFilterBounds(preset, now = new Date(), custom = {}) {
  const today = startOfDay(now);
  const todayEnd = endOfDay(now);
  if (!preset || preset === 'all') return { start: null, end: null };
  if (preset === 'custom') {
    let start = parseDay(custom.from, false);
    let end = parseDay(custom.to, true);
    if (start && end && start > end) {
      const swappedStart = parseDay(custom.to, false);
      const swappedEnd = parseDay(custom.from, true);
      start = swappedStart;
      end = swappedEnd;
    }
    return { start, end };
  }
  if (preset === 'today') return { start: today, end: todayEnd };
  if (preset === 'week') {
    const start = new Date(today);
    const weekday = start.getDay();
    start.setDate(start.getDate() - (weekday === 0 ? 6 : weekday - 1));
    return { start, end: todayEnd };
  }
  if (preset === '7') {
    const start = new Date(today);
    start.setDate(start.getDate() - 6);
    return { start, end: todayEnd };
  }
  if (preset === 'month') {
    return {
      start: new Date(today.getFullYear(), today.getMonth(), 1),
      end: endOfDay(new Date(today.getFullYear(), today.getMonth() + 1, 0))
    };
  }
  if (preset === 'last_month') {
    return {
      start: new Date(today.getFullYear(), today.getMonth() - 1, 1),
      end: endOfDay(new Date(today.getFullYear(), today.getMonth(), 0))
    };
  }
  if (preset === '30' || preset === 'last_30') {
    const start = new Date(today);
    start.setDate(start.getDate() - 29);
    return { start, end: todayEnd };
  }
  if (preset === '90' || preset === 'last_90') {
    const start = new Date(today);
    start.setDate(start.getDate() - 89);
    return { start, end: todayEnd };
  }
  if (preset === 'quarter') {
    const month = quarterStartMonth(today, 0);
    return {
      start: new Date(today.getFullYear(), month, 1),
      end: endOfDay(new Date(today.getFullYear(), month + 3, 0))
    };
  }
  if (preset === 'last_quarter') {
    const month = quarterStartMonth(today, -1);
    return {
      start: new Date(today.getFullYear(), month, 1),
      end: endOfDay(new Date(today.getFullYear(), month + 3, 0))
    };
  }
  if (preset === 'ytd') {
    return { start: new Date(today.getFullYear(), 0, 1), end: todayEnd };
  }
  if (preset === 'year') {
    return {
      start: new Date(today.getFullYear(), 0, 1),
      end: endOfDay(new Date(today.getFullYear(), 11, 31))
    };
  }
  if (preset === 'last_year') {
    return {
      start: new Date(today.getFullYear() - 1, 0, 1),
      end: endOfDay(new Date(today.getFullYear() - 1, 11, 31))
    };
  }
  return { start: null, end: null };
}

/** Date-only bounds used by activity logs (`from` / `to` query params). */
export function timeFilterDays(preset, now = new Date(), custom = {}) {
  const { start, end } = timeFilterBounds(preset, now, custom);
  return {
    from: start ? localISO(start) : '',
    to: end ? localISO(end) : ''
  };
}
