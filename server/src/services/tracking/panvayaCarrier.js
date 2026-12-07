import { detectCarrierCode } from './carrierTypes.js';

const PANVAYA_URL = 'https://api.panvaya.com/api/v1/track/ocean';

const PREFIX_SCAC = [
  ['MAEU', 'MAEU'],
  ['MSKU', 'MAEU'],
  ['MRKU', 'MAEU'],
  ['COSU', 'COSU'],
  ['CSNU', 'COSU'],
  ['CBHU', 'COSU'],
  ['MSCU', 'MSCU'],
  ['MEDU', 'MSCU'],
  ['CMAU', 'CMDU'],
  ['ECMU', 'CMDU'],
  ['EGLV', 'EGLV'],
  ['EGHU', 'EGLV'],
  ['HLCU', 'HLCU'],
  ['HLXU', 'HLCU'],
  ['ONEY', 'ONEY'],
  ['ONEU', 'ONEY']
];

const CODE_SCAC = {
  maersk: 'MAEU',
  cosco: 'COSU',
  msc: 'MSCU',
  'cma-cgm': 'CMDU',
  evergreen: 'EGLV'
};

function clean(value) {
  return String(value || '').trim();
}

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

export function shippingLineScac(carrier = '', trackingNumber = '') {
  const prefix = clean(trackingNumber).toUpperCase().slice(0, 4);
  const hit = PREFIX_SCAC.find(([start]) => prefix.startsWith(start));
  if (hit) return hit[1];
  const code = detectCarrierCode(carrier, trackingNumber);
  return CODE_SCAC[code] || '';
}

function mapOceanStatus(event) {
  const code = clean(event?.code).toUpperCase();
  const name = clean(event?.description).toLowerCase();
  if (/custom/.test(name) || code === 'CUST') return 'At Customs';
  if (/deliver|empty return|returned empty/.test(name)) return 'Delivered';
  if (['ARRI', 'DISC'].includes(code)) return 'Arrived';
  if (['LOAD', 'DEPA', 'GTIN', 'GTOT', 'STRP', 'DROP'].includes(code) || name) return 'In Transit';
  return 'Pending';
}

function readPayload(body) {
  const root = body?.data && typeof body.data === 'object' && !Array.isArray(body.data) ? body.data : body || {};
  const containers = asArray(root.containers || root.container);
  const container = containers[0] || (root.events ? root : null);
  return {
    locations: asArray(root.locations || container?.locations),
    transports: asArray(root.transports || container?.transports),
    events: asArray(container?.events || root.events)
  };
}

function byId(rows) {
  const map = new Map();
  rows.forEach((row) => {
    if (row?.id != null) map.set(String(row.id), row);
  });
  return map;
}

function placeFrom(location) {
  if (!location) return { city: '', country: '' };
  const city = clean(location.name || location.city || location.locode || location.unlocode);
  const country = clean(location.country || location.country_name || location.country_code);
  return { city, country };
}

function errorMessage(status, body) {
  const nested = body?.error;
  const message = clean(
    (typeof nested === 'string' ? nested : nested?.message)
    || body?.message
    || body?.detail
  );
  if (status === 402) return message || 'Panvaya credits or the free shipment allowance are used up.';
  if (status === 404) return message || 'Panvaya has no ocean record for that container.';
  if (status === 429) return message || 'Panvaya rate limit reached. Wait a minute and check tracking again.';
  return message || `Panvaya returned ${status}`;
}

/**
 * Ocean container tracking through Panvaya.
 * pv_test_ and pv_live_ use the same endpoint. The key prefix is the sandbox switch.
 * A successful lookup uses credits even with a test key.
 */
export async function trackWithPanvaya({ trackingNumber, carrier, keyMode = 'test' }) {
  const apiKey = clean(process.env.PANVAYA_API_KEY);
  const reference = clean(trackingNumber).toUpperCase().replace(/\s/g, '');
  const carrierCode = detectCarrierCode(carrier, reference);

  if (!apiKey) {
    return {
      ok: false,
      provider: 'panvaya',
      mode: keyMode,
      carrierCode,
      trackingNumber: reference,
      events: [],
      error: 'PANVAYA_API_KEY is not set',
      errorCode: 'CONFIG'
    };
  }

  const isContainer = /^[A-Z]{4}\d{7}$/.test(reference);
  const body = isContainer
    ? { container: reference, include_route_data: false }
    : { bol: reference, include_route_data: false };
  const scac = shippingLineScac(carrier, reference);
  if (scac) body.shipping_line_scac = scac;

  let response;
  try {
    response = await fetch(PANVAYA_URL, {
      method: 'POST',
      headers: {
        'X-API-Key': apiKey,
        Accept: 'application/json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body)
    });
  } catch (err) {
    return {
      ok: false,
      provider: 'panvaya',
      mode: keyMode,
      carrierCode,
      trackingNumber: reference,
      events: [],
      error: err.message || 'Could not reach Panvaya',
      errorCode: 'NETWORK'
    };
  }

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    return {
      ok: false,
      provider: 'panvaya',
      mode: keyMode,
      carrierCode,
      trackingNumber: reference,
      events: [],
      error: errorMessage(response.status, payload),
      errorCode: String(response.status)
    };
  }

  const { locations, transports, events: rawEvents } = readPayload(payload);
  const locationById = byId(locations);
  const transportById = byId(transports);

  const events = rawEvents
    .map((event) => {
      const location = locationById.get(String(event.location_id || event.locationId || ''));
      const transport = transportById.get(String(event.transport_id || event.transportId || ''));
      const place = placeFrom(location);
      const vesselName = clean(transport?.name || transport?.vessel_name || event.vessel_name);
      const voyage = clean(transport?.voyage || event.voyage);
      const code = clean(event.event_code || event.code);
      const title = clean(event.event_name || event.description || code || 'Ocean update');
      const description = [title, vesselName, voyage ? `voyage ${voyage}` : ''].filter(Boolean).join(' · ');
      const occurredAt = event.event_time || event.event_datetime || event.occurred_at || new Date().toISOString();
      return {
        status: mapOceanStatus({ code, description: title }),
        description,
        city: place.city,
        country: place.country,
        occurredAt,
        actual: event.actual !== false,
        vesselName,
        voyage,
        code
      };
    })
    .sort((a, b) => {
      const left = new Date(a.occurredAt).getTime();
      const right = new Date(b.occurredAt).getTime();
      return (Number.isFinite(left) ? left : 0) - (Number.isFinite(right) ? right : 0);
    });

  const actualEvents = events.filter((event) => event.actual);
  const sourceEvents = actualEvents.length ? actualEvents : events;
  const timeline = sourceEvents.map((event) => {
    const status = actualEvents.length
      ? event.status
      : (event.status === 'Delivered' || event.status === 'Arrived' ? 'In Transit' : event.status);
    return {
      carrierStatus: event.code || status,
      status,
      description: event.description,
      city: event.city,
      country: event.country,
      location: [event.city, event.country].filter(Boolean).join(', '),
      occurredAt: event.occurredAt
    };
  });
  const withVessel = [...sourceEvents].reverse().find((event) => event.vesselName);

  return {
    ok: true,
    provider: 'panvaya',
    mode: keyMode,
    carrierCode,
    trackingNumber: reference,
    vesselName: withVessel?.vesselName || '',
    voyage: withVessel?.voyage || '',
    events: timeline
  };
}
