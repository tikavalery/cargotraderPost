import { EASYPOST_TEST_NUMBERS, isEasypostTestNumber } from './trackingEnv.js';

/**
 * EasyPost adapter — ready when EASYPOST_API_KEY is set.
 * Test keys (EZTK) only accept EasyPost sample tracking codes.
 * Docs: https://docs.easypost.com/docs/trackers
 */
const STATUS_MAP = {
  unknown: 'Pending',
  pre_transit: 'Pending',
  in_transit: 'In Transit',
  out_for_delivery: 'In Transit',
  available_for_pickup: 'Arrived',
  delivered: 'Delivered',
  return_to_sender: 'Delayed',
  failure: 'Delayed',
  cancelled: 'Cancelled',
  error: 'Delayed'
};

export function easypostSupports() {
  return Boolean(process.env.EASYPOST_API_KEY);
}

export async function trackWithEasyPost({ trackingNumber, carrier, keyMode = 'live' }) {
  const apiKey = process.env.EASYPOST_API_KEY;
  if (!apiKey) {
    return {
      ok: false,
      provider: 'easypost',
      mode: 'test',
      trackingNumber,
      events: [],
      error: 'EASYPOST_API_KEY not configured',
      errorCode: 'UNSUPPORTED'
    };
  }

  const rawNumber = String(trackingNumber || '').trim();
  const testMode = keyMode === 'test';
  if (testMode && !isEasypostTestNumber(rawNumber)) {
    return {
      ok: false,
      provider: 'easypost',
      mode: 'test',
      trackingNumber: rawNumber,
      events: [],
      error: `EasyPost test mode accepts only ${EASYPOST_TEST_NUMBERS.join(', ')}. Real container numbers need the live key on the deployed server.`,
      errorCode: 'TEST_NUMBER'
    };
  }

  try {
    const auth = Buffer.from(`${apiKey}:`).toString('base64');
    const tracker = { tracking_code: rawNumber };
    if (!testMode && carrier) tracker.carrier = carrier;
    const res = await fetch('https://api.easypost.com/v2/trackers', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ tracker })
    });

    if (!res.ok) {
      let message = `EasyPost API error (${res.status})`;
      try {
        const body = await res.json();
        message = body?.error?.message || body?.message || message;
      } catch {
        /* keep the status message */
      }
      return {
        ok: false,
        provider: 'easypost',
        mode: testMode ? 'test' : 'live',
        trackingNumber: rawNumber,
        events: [],
        error: message,
        errorCode: res.status === 404 ? 'NOT_FOUND' : 'API_DOWN'
      };
    }

    const data = await res.json();
    const details = data.tracking_details || [];
    const events = details.map((d) => {
      const city = d.tracking_location?.city || '';
      const country = d.tracking_location?.country || '';
      return {
        carrierStatus: d.status || d.message || 'unknown',
        status: STATUS_MAP[String(d.status || '').toLowerCase()] || 'In Transit',
        description: d.message || d.status || 'Update',
        city,
        country,
        location: [city, country].filter(Boolean).join(', ') || '',
        occurredAt: d.datetime ? new Date(d.datetime) : new Date()
      };
    });

    return {
      ok: true,
      provider: 'easypost',
      mode: testMode ? 'test' : 'live',
      trackingNumber: rawNumber,
      carrierCode: data.carrier || '',
      events
    };
  } catch (err) {
    return {
      ok: false,
      provider: 'easypost',
      mode: testMode ? 'test' : 'live',
      trackingNumber: rawNumber,
      events: [],
      error: err.message || 'EasyPost request failed',
      errorCode: 'API_DOWN'
    };
  }
}
