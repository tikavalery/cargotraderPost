import { isShippoTestNumber, SHIPPO_TEST_NUMBERS } from './trackingEnv.js';

/**
 * Shippo adapter — ready when SHIPPO_API_KEY is set.
 * Test keys (shippo_test_) only accept Shippo's sample tracking numbers.
 * Docs: https://docs.goshippo.com/tracking/tracking
 */
const STATUS_MAP = {
  UNKNOWN: 'Pending',
  PRE_TRANSIT: 'Pending',
  TRANSIT: 'In Transit',
  FAILURE: 'Delayed',
  RETURNED: 'Delayed',
  AVAILABLE_FOR_PICKUP: 'Arrived',
  DELIVERED: 'Delivered'
};

export function shippoSupports() {
  return Boolean(process.env.SHIPPO_API_KEY);
}

export async function trackWithShippo({ trackingNumber, carrier, keyMode = 'live' }) {
  const apiKey = process.env.SHIPPO_API_KEY;
  if (!apiKey) {
    return {
      ok: false,
      provider: 'shippo',
      mode: 'test',
      trackingNumber,
      events: [],
      error: 'SHIPPO_API_KEY not configured',
      errorCode: 'UNSUPPORTED'
    };
  }

  const rawNumber = String(trackingNumber || '').trim();
  const testMode = keyMode === 'test';
  if (testMode && !isShippoTestNumber(rawNumber)) {
    return {
      ok: false,
      provider: 'shippo',
      mode: 'test',
      trackingNumber: rawNumber,
      events: [],
      error: `Shippo test mode accepts only ${SHIPPO_TEST_NUMBERS.join(', ')}. Real container numbers need the live key on the deployed server.`,
      errorCode: 'TEST_NUMBER'
    };
  }

  try {
    const carrierSlug = encodeURIComponent(testMode ? 'shippo' : carrier || 'shippo');
    const tn = encodeURIComponent(rawNumber);
    const res = await fetch(`https://api.goshippo.com/tracks/${carrierSlug}/${tn}/`, {
      headers: {
        Authorization: `ShippoToken ${apiKey}`,
        'Content-Type': 'application/json'
      }
    });

    if (!res.ok) {
      return {
        ok: false,
        provider: 'shippo',
        mode: testMode ? 'test' : 'live',
        trackingNumber: rawNumber,
        events: [],
        error: `Shippo API error (${res.status})`,
        errorCode: res.status === 404 ? 'NOT_FOUND' : 'API_DOWN'
      };
    }

    const data = await res.json();
    const history = data.tracking_history || [];
    const events = history.map((h) => {
      const city = h.location?.city || '';
      const country = h.location?.country || h.location?.country_iso2 || '';
      return {
        carrierStatus: h.status || h.status_details || 'UNKNOWN',
        status: STATUS_MAP[h.status] || 'In Transit',
        description: h.status_details || h.status || 'Update',
        city,
        country,
        location: [city, country].filter(Boolean).join(', ') || '',
        occurredAt: h.status_date ? new Date(h.status_date) : new Date()
      };
    });

    return {
      ok: true,
      provider: 'shippo',
      mode: testMode ? 'test' : 'live',
      trackingNumber: rawNumber,
      carrierCode: data.carrier || (testMode ? 'shippo' : ''),
      events
    };
  } catch (err) {
    return {
      ok: false,
      provider: 'shippo',
      mode: testMode ? 'test' : 'live',
      trackingNumber: rawNumber,
      events: [],
      error: err.message || 'Shippo request failed',
      errorCode: 'API_DOWN'
    };
  }
}
