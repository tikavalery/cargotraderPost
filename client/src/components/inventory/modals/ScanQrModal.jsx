import { useEffect, useId, useRef, useState } from 'react';
import { parseScanPayload } from '../../../utils/parseScanPayload';
import {
  describeCameraError,
  startQrScanner,
  stopQrScanner
} from '../../../utils/startQrScanner';
import ModalShell from './ModalShell';

export default function ScanQrModal({ open, onClose, onScan, loading = false }) {
  const reactId = useId();
  const scannerId = `inv-qr-reader-${reactId.replace(/:/g, '')}`;
  const scannerRef = useRef(null);
  const handledRef = useRef(false);
  const onScanRef = useRef(onScan);
  const loadingRef = useRef(loading);
  const [manual, setManual] = useState('');
  const [status, setStatus] = useState('Starting camera…');
  const [cameraReady, setCameraReady] = useState(false);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  useEffect(() => {
    loadingRef.current = loading;
  }, [loading]);

  useEffect(() => {
    if (!open) {
      setManual('');
      setStatus('Starting camera…');
      setCameraReady(false);
      handledRef.current = false;
      return undefined;
    }

    let cancelled = false;
    let scanner = null;

    const onDecode = async (decoded) => {
      if (cancelled || handledRef.current || loadingRef.current) return;
      const code = parseScanPayload(decoded);
      if (!code) return;
      handledRef.current = true;
      setStatus('Looking up product…');
      const ok = await onScanRef.current(code);
      if (cancelled) return;
      if (!ok) {
        handledRef.current = false;
        setStatus('Product not found — try another code, or type the SKU and press Find Product');
      }
    };

    const timer = window.setTimeout(async () => {
      if (cancelled || !document.getElementById(scannerId)) return;
      setCameraReady(false);
      setStatus('Starting camera…');
      try {
        scanner = await startQrScanner(scannerId, onDecode);
        if (cancelled) {
          await stopQrScanner(scanner);
          scanner = null;
          return;
        }
        scannerRef.current = scanner;
        setCameraReady(true);
        setStatus('Scanning — hold the QR code inside the frame');
      } catch (err) {
        console.warn('[scan] camera start failed', err);
        if (!cancelled) {
          setCameraReady(false);
          setStatus(describeCameraError(err));
        }
      }
    }, 60);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      const active = scanner || scannerRef.current;
      scanner = null;
      scannerRef.current = null;
      stopQrScanner(active);
    };
  }, [open, scannerId, retryKey]);

  const submitManual = async () => {
    if (loading) return;
    const typed = manual.trim();
    if (!typed) {
      if (!cameraReady) {
        setRetryKey((key) => key + 1);
        return;
      }
      setStatus('Hold the QR code inside the frame. Scanning is automatic.');
      return;
    }
    handledRef.current = true;
    setStatus('Looking up product…');
    const ok = await onScanRef.current(typed);
    if (!ok) {
      handledRef.current = false;
      setStatus('Product not found — check the code and try again');
    }
  };

  const typed = manual.trim();
  const primaryLabel = !typed && !cameraReady ? 'Start camera' : 'Find Product';

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title="Scan Product QR Code"
      subtitle="The camera scans on its own. You can also type a SKU and press Find Product."
      size="inv-modal-lg"
      footer={
        <>
          <button type="button" className="btn-ghost" onClick={onClose} disabled={loading}>
            Cancel
          </button>
          <button
            type="button"
            className="btn-scan"
            onClick={submitManual}
            disabled={loading}
          >
            {loading ? (
              <>
                <i className="fas fa-spinner fa-spin" /> Searching…
              </>
            ) : (
              <>
                <i className={primaryLabel === 'Start camera' ? 'fas fa-camera' : 'fas fa-search'} /> {primaryLabel}
              </>
            )}
          </button>
        </>
      }
    >
      <div className="inv-scan-modal">
        <div
          id={scannerId}
          className={`inv-qr-camera${cameraReady ? ' ready' : ''}`}
          aria-hidden={!open}
        />
        <p className="inv-qr-status">{loading ? 'Searching database…' : status}</p>
        <div className="inv-qr-manual">
          <input
            type="text"
            className="form-input"
            placeholder="Or enter SKU / scan code manually…"
            value={manual}
            onChange={(e) => setManual(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && submitManual()}
            disabled={loading}
          />
        </div>
        <p className="inv-qr-hint">
          Point the camera at the label. Scanned codes match product labels
          (SKU format: <code>afritrade:item/YOUR-SKU</code>).
        </p>
      </div>
    </ModalShell>
  );
}
