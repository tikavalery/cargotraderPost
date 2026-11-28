import { useEffect, useRef, useState } from 'react';
import { parseScanPayload } from '../../utils/parseScanPayload';
import {
  describeCameraError,
  startQrScanner,
  stopQrScanner
} from '../../utils/startQrScanner';
import { useT } from '../../i18n/LanguageContext';

const SCANNER_ID = 'pos-qr-reader';

export default function QrScanModal({ open, onClose, onScan }) {
  const t = useT();
  const onScanRef = useRef(onScan);
  const onCloseRef = useRef(onClose);
  const [manual, setManual] = useState('');
  const [status, setStatus] = useState('');
  const [cameraReady, setCameraReady] = useState(false);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return undefined;

    let cancelled = false;
    let scanner = null;
    setStatus(t('Point your camera at the item QR code'));
    setManual('');
    setCameraReady(false);

    const timer = window.setTimeout(async () => {
      if (cancelled || !document.getElementById(SCANNER_ID)) return;
      try {
        scanner = await startQrScanner(SCANNER_ID, (decoded) => {
          const code = parseScanPayload(decoded);
          if (!code || cancelled) return;
          onScanRef.current(code);
          onCloseRef.current();
        });
        if (cancelled) {
          await stopQrScanner(scanner);
          scanner = null;
          return;
        }
        setCameraReady(true);
        setStatus(t('Point your camera at the item QR code'));
      } catch (err) {
        console.warn('[scan] camera start failed', err);
        if (!cancelled) {
          setCameraReady(false);
          setStatus(t(describeCameraError(err)));
        }
      }
    }, 60);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      stopQrScanner(scanner);
    };
  }, [open, retryKey, t]);

  const handleManual = () => {
    const code = parseScanPayload(manual);
    if (code) {
      onScanRef.current(code);
      onCloseRef.current();
      return;
    }
    if (!cameraReady) setRetryKey((key) => key + 1);
  };

  if (!open) return null;

  return (
    <div className="pos-modal-overlay open" onClick={onClose} role="presentation">
      <div className="pos-modal pos-modal-lg" onClick={(e) => e.stopPropagation()} role="dialog">
        <div className="pos-modal-header">
          <div className="pos-modal-title">{t('Scan QR Code')}</div>
          <button type="button" className="pos-modal-close" onClick={onClose} aria-label={t('Close')}>
            <i className="fas fa-times" />
          </button>
        </div>
        <div className="pos-modal-body">
          <div id={SCANNER_ID} className="pos-qr-viewport" />
          <p className="pos-qr-status">{status}</p>
          <div className="pos-qr-manual">
            <input
              type="text"
              className="pos-promo-input"
              placeholder={t('Enter SKU manually…')}
              value={manual}
              onChange={(e) => setManual(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleManual()}
            />
            <button type="button" className="pos-btn-scan" onClick={handleManual}>
              {manual.trim() || cameraReady ? t('Find') : t('Start camera')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
