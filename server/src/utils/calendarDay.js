import { AsyncLocalStorage } from 'node:async_hooks';

const calendarStore = new AsyncLocalStorage();

/** YYYY-MM-DD in a time zone. Without one, uses the server's local calendar. */
export function calendarDay(value = new Date(), timeZone) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const options = { year: 'numeric', month: '2-digit', day: '2-digit' };
  if (timeZone) options.timeZone = timeZone;
  try {
    const parts = new Intl.DateTimeFormat('en-US', options).formatToParts(date);
    const year = parts.find((part) => part.type === 'year')?.value;
    const month = parts.find((part) => part.type === 'month')?.value;
    const day = parts.find((part) => part.type === 'day')?.value;
    if (year && month && day) {
      return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
    }
  } catch {
    /* Invalid time zone, or Intl is unavailable. */
  }
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function requestTimeZone(req) {
  const header = req?.headers?.['x-timezone'] || req?.headers?.['x-time-zone'];
  const raw = Array.isArray(header) ? header[0] : header;
  const name = String(raw || '').trim();
  if (!name || name.length > 80) return undefined;
  try {
    Intl.DateTimeFormat('en-US', { timeZone: name }).format(new Date());
    return name;
  } catch {
    return undefined;
  }
}

export function calendarDayContext(req, _res, next) {
  calendarStore.run({ timeZone: requestTimeZone(req) }, () => next());
}

export function currentTimeZone() {
  return calendarStore.getStore()?.timeZone;
}

/** Calendar day of "now" for the viewer who sent this request. */
export function todayCalendarDay() {
  return calendarDay(new Date(), currentTimeZone());
}

/**
 * Day a log should use in filters and on screen.
 * Automatic stamps were saved as the UTC day (`toISOString` date). When that
 * matches the UTC day of createdAt, show the viewer's calendar day instead.
 * A date that was chosen on purpose is left as stored.
 */
export function observedCalendarDay(dateValue, createdAt, timeZone = currentTimeZone()) {
  const raw = String(dateValue ?? '').slice(0, 10);
  const hasDay = /^\d{4}-\d{2}-\d{2}$/.test(raw);
  const created = createdAt ? new Date(createdAt) : null;
  if (created && !Number.isNaN(created.getTime())) {
    const utcDay = created.toISOString().slice(0, 10);
    const localDay = calendarDay(created, timeZone);
    if (hasDay && raw === utcDay) return localDay;
    if (!hasDay) return localDay;
  }
  return hasDay ? raw : '';
}

function zoneOffsetMs(date, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  }).formatToParts(date);
  const pick = (type) => parts.find((part) => part.type === type)?.value;
  let hour = Number(pick('hour'));
  if (hour === 24) hour = 0;
  const asUtc = Date.UTC(
    Number(pick('year')),
    Number(pick('month')) - 1,
    Number(pick('day')),
    hour,
    Number(pick('minute')),
    Number(pick('second'))
  );
  return asUtc - date.getTime();
}

/** Start or end of a YYYY-MM-DD in the viewer's time zone. */
export function zonedDayBoundary(iso, timeZone, end = false) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  if (!match) return null;
  if (!timeZone) {
    const local = new Date(
      `${match[1]}-${match[2]}-${match[3]}T${end ? '23:59:59.999' : '00:00:00.000'}`
    );
    return Number.isNaN(local.getTime()) ? null : local;
  }
  const utcGuess = Date.UTC(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
    end ? 23 : 0,
    end ? 59 : 0,
    end ? 59 : 0,
    end ? 999 : 0
  );
  const first = utcGuess - zoneOffsetMs(new Date(utcGuess), timeZone);
  return new Date(utcGuess - zoneOffsetMs(new Date(first), timeZone));
}
