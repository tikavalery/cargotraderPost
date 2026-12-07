/**
 * Test vs live tracking keys, same idea as Stripe sk_test_ / sk_live_.
 * The key prefix selects the provider sandbox. Live keys are used only when
 * NODE_ENV is production (the deployed server).
 */

export const SHIPPO_TEST_NUMBERS = [
  'SHIPPO_PRE_TRANSIT',
  'SHIPPO_TRANSIT',
  'SHIPPO_DELIVERED',
  'SHIPPO_RETURNED',
  'SHIPPO_FAILURE',
  'SHIPPO_UNKNOWN'
];

export const EASYPOST_TEST_NUMBERS = [
  'EZ1000000001',
  'EZ2000000002',
  'EZ3000000003',
  'EZ4000000004',
  'EZ5000000005',
  'EZ6000000006',
  'EZ7000000007'
];

function clean(value) {
  return String(value || '').trim();
}

export function shippoKeyMode(key = process.env.SHIPPO_API_KEY) {
  const value = clean(key);
  if (!value) return 'missing';
  if (value.startsWith('shippo_test_')) return 'test';
  if (value.startsWith('shippo_live_')) return 'live';
  return 'unknown';
}

export function easypostKeyMode(key = process.env.EASYPOST_API_KEY) {
  const value = clean(key);
  if (!value) return 'missing';
  if (value.startsWith('EZTK')) return 'test';
  if (value.startsWith('EZAK')) return 'live';
  return 'unknown';
}

export function panvayaKeyMode(key = process.env.PANVAYA_API_KEY) {
  const value = clean(key);
  if (!value) return 'missing';
  if (value.startsWith('pv_test_')) return 'test';
  if (value.startsWith('pv_live_')) return 'live';
  return 'unknown';
}

export function isShippoTestNumber(trackingNumber) {
  return SHIPPO_TEST_NUMBERS.includes(clean(trackingNumber).toUpperCase());
}

export function isEasypostTestNumber(trackingNumber) {
  return EASYPOST_TEST_NUMBERS.includes(clean(trackingNumber).toUpperCase());
}

function blockedLive(providerLabel) {
  return {
    provider: providerLabel.toLowerCase(),
    mode: 'blocked',
    kind: providerLabel === 'Panvaya' ? 'ocean' : 'parcel',
    label: providerLabel,
    blocked: true,
    keyMode: 'live',
    testNumbers: [],
    error: `A ${providerLabel} live key is set, but this server is not the deployed production app. Use the test key until you deploy.`
  };
}

function unknownKey(providerLabel, hint) {
  return {
    provider: providerLabel.toLowerCase(),
    mode: 'blocked',
    kind: providerLabel === 'Panvaya' ? 'ocean' : 'parcel',
    label: providerLabel,
    blocked: true,
    keyMode: 'unknown',
    testNumbers: [],
    error: hint
  };
}

/**
 * Which tracker this process should call.
 * demo = built-in journey, test = provider sandbox, live = production key on the deployed server.
 */
export function resolveTrackingAccount() {
  let preferred = clean(process.env.TRACKING_PROVIDER || 'mock').toLowerCase();
  const panvayaKey = clean(process.env.PANVAYA_API_KEY);
  if ((preferred === 'mock' || preferred === 'demo' || !preferred) && panvayaKey) {
    preferred = 'panvaya';
  }
  const isProd = process.env.NODE_ENV === 'production';

  if (preferred === 'panvaya') {
    const keyMode = panvayaKeyMode();
    if (keyMode === 'missing') {
      return {
        provider: 'demo',
        mode: 'demo',
        kind: 'demo',
        label: 'Demo carrier',
        blocked: false,
        keyMode,
        testNumbers: [],
        notice: 'TRACKING_PROVIDER is panvaya, but PANVAYA_API_KEY is empty. Demo tracking is still in use.'
      };
    }
    if (keyMode === 'unknown') {
      return unknownKey(
        'Panvaya',
        'Unrecognized Panvaya key. Sandbox keys start with pv_test_. Live keys start with pv_live_ and belong on the deployed server.'
      );
    }
    if (keyMode === 'live' && !isProd) return blockedLive('Panvaya');
    return {
      provider: 'panvaya',
      mode: keyMode === 'live' ? 'live' : 'test',
      kind: 'ocean',
      label: 'Panvaya',
      blocked: false,
      keyMode,
      testNumbers: []
    };
  }

  if (preferred === 'shippo') {
    const keyMode = shippoKeyMode();
    if (keyMode === 'missing') {
      return {
        provider: 'demo',
        mode: 'demo',
        label: 'Demo carrier',
        kind: 'demo',
        blocked: false,
        keyMode,
        testNumbers: [],
        notice: 'TRACKING_PROVIDER is shippo, but SHIPPO_API_KEY is empty. Demo tracking is still in use.'
      };
    }
    if (keyMode === 'unknown') {
      return unknownKey(
        'Shippo',
        'Unrecognized Shippo key. Test keys start with shippo_test_. Live keys start with shippo_live_ and belong on the deployed server.'
      );
    }
    if (keyMode === 'live' && !isProd) return blockedLive('Shippo');
    return {
      provider: 'shippo',
      mode: keyMode === 'live' ? 'live' : 'test',
      label: 'Shippo',
      kind: 'parcel',
      blocked: false,
      keyMode,
      testNumbers: keyMode === 'test' ? SHIPPO_TEST_NUMBERS : []
    };
  }

  if (preferred === 'easypost') {
    const keyMode = easypostKeyMode();
    if (keyMode === 'missing') {
      return {
        provider: 'demo',
        mode: 'demo',
        label: 'Demo carrier',
        kind: 'demo',
        blocked: false,
        keyMode,
        testNumbers: [],
        notice: 'TRACKING_PROVIDER is easypost, but EASYPOST_API_KEY is empty. Demo tracking is still in use.'
      };
    }
    if (keyMode === 'unknown') {
      return unknownKey(
        'EasyPost',
        'Unrecognized EasyPost key. Test keys start with EZTK. Live keys start with EZAK and belong on the deployed server.'
      );
    }
    if (keyMode === 'live' && !isProd) return blockedLive('EasyPost');
    return {
      provider: 'easypost',
      mode: keyMode === 'live' ? 'live' : 'test',
      label: 'EasyPost',
      kind: 'parcel',
      blocked: false,
      keyMode,
      testNumbers: keyMode === 'test' ? EASYPOST_TEST_NUMBERS : []
    };
  }

  return {
    provider: 'demo',
    mode: 'demo',
    kind: 'demo',
    label: 'Demo carrier',
    blocked: false,
    keyMode: 'missing',
    testNumbers: []
  };
}
