import { trackWithMock } from './mockCarrier.js';
import { trackWithShippo } from './shippoCarrier.js';
import { trackWithEasyPost } from './easypostCarrier.js';
import { trackWithPanvaya } from './panvayaCarrier.js';
import { resolveTrackingAccount } from './trackingEnv.js';

const RUNNERS = {
  shippo: trackWithShippo,
  easypost: trackWithEasyPost,
  panvaya: trackWithPanvaya
};

/**
 * What the Active Shipments page should tell the user.
 * demo = built-in journey, test = provider sandbox, live = production key.
 */
export function trackingConnection() {
  const account = resolveTrackingAccount();
  return {
    mode: account.mode,
    provider: account.provider,
    kind: account.kind || 'demo',
    label: account.label,
    testNumbers: account.testNumbers || [],
    notice: account.notice || '',
    message: account.error || ''
  };
}

/**
 * Resolve carrier provider from TRACKING_PROVIDER and the key prefix.
 * A test key calls the provider sandbox. A live key is used only in production.
 * Demo mode is the built-in journey when no provider key is configured.
 */
export async function trackShipment(req) {
  const account = resolveTrackingAccount();

  if (account.blocked) {
    return {
      ok: false,
      provider: account.provider,
      mode: 'blocked',
      trackingNumber: req.trackingNumber,
      events: [],
      error: account.error,
      errorCode: 'LIVE_KEY_BLOCKED'
    };
  }

  if (account.mode === 'demo') {
    const result = await trackWithMock(req);
    return { ...result, mode: 'demo' };
  }

  const runner = RUNNERS[account.provider];
  if (!runner) {
    return {
      ok: false,
      provider: account.provider,
      mode: account.mode,
      trackingNumber: req.trackingNumber,
      events: [],
      error: 'No tracking provider is configured',
      errorCode: 'CONFIG'
    };
  }
  const result = await runner({ ...req, keyMode: account.keyMode });
  return { ...result, mode: account.mode, provider: account.provider };
}
