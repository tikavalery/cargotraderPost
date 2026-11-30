import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';

const SCAN_FORMATS = [
  Html5QrcodeSupportedFormats.QR_CODE,
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
  Html5QrcodeSupportedFormats.CODABAR,
  Html5QrcodeSupportedFormats.ITF,
  Html5QrcodeSupportedFormats.DATA_MATRIX
];

/**
 * Scan box must fit inside the live preview.
 * A fixed box (the old 240×240) is taller than a phone preview, and html5-qrcode
 * then throws inside the video "playing" handler — the preview stays up, but
 * the decode loop never starts.
 */
export function qrboxForViewfinder(viewfinderWidth, viewfinderHeight) {
  const width = Number(viewfinderWidth) || 0;
  const height = Number(viewfinderHeight) || 0;
  const edge = Math.min(width, height);
  if (edge <= 0) return { width: 0, height: 0 };
  if (edge < 50) return { width: edge, height: edge };
  const size = Math.min(Math.floor(edge * 0.72), edge - 2);
  const box = Math.max(50, size);
  return { width: box, height: box };
}

/**
 * Labeled rear cameras first, then the rear facingMode (phones), then any
 * other camera id (laptop webcams), then the front camera.
 */
export function rankCameraAttempts(cameras = []) {
  const list = (Array.isArray(cameras) ? cameras : []).filter((cam) => cam?.id);
  const isBack = (cam) => /back|rear|environment|world/i.test(cam.label || '');
  const back = list.filter(isBack);
  const others = list.filter((cam) => !isBack(cam));
  return [
    ...back.map((cam) => cam.id),
    { facingMode: 'environment' },
    ...others.map((cam) => cam.id),
    { facingMode: 'user' }
  ];
}

function releasePreviewTracks(scanner) {
  const root = scanner?.element
    || (scanner?.elementId ? document.getElementById(scanner.elementId) : null);
  const video = root?.querySelector?.('video');
  const stream = video?.srcObject;
  if (stream && typeof stream.getTracks === 'function') {
    stream.getTracks().forEach((track) => {
      try { track.stop(); } catch { /* already stopped */ }
    });
  }
}

export async function stopQrScanner(scanner) {
  if (!scanner) return;
  try {
    await scanner.stop();
  } catch {
    releasePreviewTracks(scanner);
  }
  try {
    scanner.clear();
  } catch {
    /* element already cleared or scan still winding down */
  }
}

function isPermissionError(err) {
  const name = err?.name || '';
  const message = String(err?.message || err || '');
  return (
    name === 'NotAllowedError'
    || name === 'PermissionDeniedError'
    || /notallowed|permission denied/i.test(message)
  );
}

function scanConfig() {
  return {
    fps: 10,
    qrbox: qrboxForViewfinder,
    disableFlip: false
  };
}

/**
 * Open the first camera that actually starts.
 * `{ facingMode: 'environment' }` alone fails on laptops (no rear camera)
 * and the old modal treated that as "camera unavailable".
 */
function prepareScannerBox(elementId) {
  const el = document.getElementById(elementId);
  if (!el) return;
  const width = el.clientWidth || 320;
  if (el.clientHeight < 180) {
    el.style.height = `${Math.max(240, Math.round(width * 0.75))}px`;
  }
}

export async function startQrScanner(elementId, onDecode) {
  if (!document.getElementById(elementId)) {
    throw new Error('Scanner view is not on the page');
  }
  prepareScannerBox(elementId);

  let cameras = [];
  try {
    cameras = await Html5Qrcode.getCameras();
  } catch {
    cameras = [];
  }

  const attempts = rankCameraAttempts(cameras);
  let lastError = null;

  for (const camera of attempts) {
    const scanner = new Html5Qrcode(elementId, {
      verbose: false,
      formatsToSupport: SCAN_FORMATS
    });
    try {
      await scanner.start(
        camera,
        scanConfig(),
        onDecode,
        () => {}
      );
      const video = document.getElementById(elementId)?.querySelector('video');
      if (video && video.clientHeight < 50) {
        video.style.setProperty('height', '240px', 'important');
        video.style.setProperty('min-height', '240px', 'important');
      }
      return scanner;
    } catch (err) {
      lastError = err;
      await stopQrScanner(scanner);
      if (isPermissionError(err)) break;
    }
  }

  throw lastError || new Error('No camera available');
}

export function describeCameraError(err) {
  const name = err?.name || '';
  const message = String(err?.message || err || '');
  if (
    name === 'NotAllowedError'
    || name === 'PermissionDeniedError'
    || /notallowed|permission denied|permission/i.test(message)
  ) {
    return 'Camera permission denied. Allow camera access in the browser, then press Start camera.';
  }
  if (typeof window !== 'undefined' && window.isSecureContext === false) {
    return 'The camera only works on a secure (HTTPS) page. Type the SKU and press Find Product.';
  }
  if (name === 'NotFoundError' || /not found|no camera|requested device|devices not found/i.test(message)) {
    return 'No camera was found. Type the SKU and press Find Product.';
  }
  return 'Camera did not start. Press Start camera, or type the SKU and press Find Product.';
}
