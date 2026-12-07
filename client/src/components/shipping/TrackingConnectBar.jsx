import { useEffect, useState } from 'react';
import { useT } from '../../i18n/LanguageContext';
import { shippingApi } from '../../services/shippingApi';

const EMPTY_LINK = {
  mode: 'demo',
  kind: 'demo',
  label: 'Demo carrier',
  testNumbers: [],
  notice: '',
  message: ''
};

export function listTrackingTargets(shipments, { includeFinished = false } = {}) {
  return shipments.filter((shipment) => {
    if (shipment.isTraveler) return false;
    if (
      !includeFinished
      && ['Draft', 'Delivered', 'Closed', 'Offloaded', 'Cancelled'].includes(shipment.status)
    ) {
      return false;
    }
    return String(shipment.trackingNumber || shipment.container || '').trim().length >= 4;
  }).slice(0, 8);
}

export async function checkListedShipments(targets, { advanceMock }) {
  let moved = 0;
  let lastPlace = '';
  let lastStatus = '';
  let firstError = '';
  for (const shipment of targets) {
    const id = shipment.shipmentId || shipment.id;
    try {
      const res = await shippingApi.refreshTracking(id, { advanceMock });
      const data = res.data || {};
      if (data.ok === false) {
        if (!firstError) firstError = data.error || '';
        continue;
      }
      moved += 1;
      lastPlace = data.currentLocation
        || [data.currentCity, data.currentCountry].filter(Boolean).join(', ')
        || lastPlace;
      lastStatus = data.status || lastStatus;
    } catch {
      /* one container should not stop the rest */
    }
  }
  return { moved, lastPlace, lastStatus, firstError };
}

function connectCopy(link, t) {
  if (link.mode === 'live' && link.kind === 'ocean') {
    return t('Container numbers are checked with the ocean carrier. Status, port, and vessel update from that result.');
  }
  if (link.mode === 'live') {
    return t('Container and tracking numbers are checked with the carrier, and status and location update from that result.');
  }
  if (link.mode === 'test' && link.kind === 'ocean') {
    return t('A pv_test_ key checks real container numbers on the Panvaya sandbox. Each successful check uses credits. Put pv_live_ only on the deployed server.');
  }
  if (link.mode === 'test') {
    return t('Use a test tracking number, then check tracking. Real container numbers work only after you deploy with the live key. Test numbers: {numbers}', {
      numbers: link.testNumbers.join(', ')
    });
  }
  if (link.mode === 'blocked') {
    return link.message || t('Use the test key on this server. Put the live key only on the deployed server.');
  }
  return t('A container or tracking number is sent to the demo carrier. Run a demo step to move status and location one stage, the same way a live carrier API would.');
}

export default function TrackingConnectBar({ canManage, busy, onCheck }) {
  const t = useT();
  const [link, setLink] = useState(EMPTY_LINK);

  useEffect(() => {
    let cancelled = false;
    if (typeof shippingApi.trackingStatus !== 'function') return undefined;
    shippingApi.trackingStatus()
      .then((res) => {
        if (cancelled || !res.data?.mode) return;
        setLink({
          mode: res.data.mode,
          kind: res.data.kind || 'demo',
          label: res.data.label || 'Demo carrier',
          testNumbers: Array.isArray(res.data.testNumbers) ? res.data.testNumbers : [],
          notice: res.data.notice || '',
          message: res.data.message || ''
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const title = link.mode === 'live'
    ? (link.kind === 'ocean'
      ? t('Live ocean tracking is connected ({provider}).', { provider: link.label })
      : t('Live carrier tracking is connected.'))
    : link.mode === 'test'
      ? (link.kind === 'ocean'
        ? t('Test ocean tracking is connected ({provider}).', { provider: link.label })
        : t('Test tracking is connected ({provider}).', { provider: link.label }))
      : link.mode === 'blocked'
        ? t('Live tracking key is not used on this server.')
        : t('Demo tracking is connected.');

  const buttonLabel = busy
    ? t('Checking tracking…')
    : link.mode === 'test'
      ? t('Check test tracking')
      : link.mode === 'live'
        ? t('Check tracking')
        : t('Run tracking demo');

  return (
    <div
      className={`ship-track-connect${link.mode === 'test' ? ' is-test' : ''}${link.mode === 'blocked' ? ' is-blocked' : ''}`}
      role="status"
    >
      <i className="fas fa-satellite-dish ship-track-connect-icon" aria-hidden />
      <div className="ship-track-connect-copy">
        <strong>{title}</strong>
        <p>
          {connectCopy(link, t)}
          {link.notice ? ` ${link.notice}` : ''}
        </p>
      </div>
      {canManage && link.mode !== 'blocked' && (
        <button
          type="button"
          className="btn-ghost ship-track-demo-btn"
          onClick={() => onCheck(link)}
          disabled={busy}
        >
          <i className={`fas ${busy ? 'fa-spinner fa-spin' : 'fa-route'}`} aria-hidden />
          {buttonLabel}
        </button>
      )}
    </div>
  );
}
