import { useEffect, useState } from 'react';
import ModalPortal from '../common/ModalPortal';
import { shippingApi } from '../../services/shippingApi';
import { useWarehouses } from '../../hooks/useWarehouses';

const METHODS = [
  { id: 'ocean', label: 'Ocean Freight', icon: 'fa-ship' }
];

const FLAG_MAP = { China: '🇨🇳', Turkey: '🇹🇷', UAE: '🇦🇪', USA: '🇺🇸', France: '🇫🇷', Cameroon: '🇨🇲', Nigeria: '🇳🇬' };

const STATUSES = [
  'Pending',
  'In Transit',
  'Delayed',
  'Arrived',
  'At Customs',
  'Delivered',
  'Closed',
  'Offloaded'
];

const EMPTY_FORM = {
  shipmentId: '',
  origin: 'Guangzhou',
  originCountry: 'China',
  dest: 'Douala',
  destCountry: 'Cameroon',
  shippingMethod: 'ocean',
  carrier: '',
  container: '',
  eta: '',
  weight: '',
  status: 'Draft',
  warehouseId: '',
  warehouseName: ''
};

function toDateInput(eta) {
  if (!eta) return '';
  const d = new Date(eta);
  if (Number.isNaN(d.getTime())) return String(eta).slice(0, 10);
  return d.toISOString().slice(0, 10);
}

function shipmentToForm(shipment) {
  if (!shipment) return { ...EMPTY_FORM };
  return {
    shipmentId: shipment.shipmentId || shipment.id || '',
    origin: shipment.origin || '',
    originCountry: shipment.originCountry || 'China',
    dest: shipment.dest || '',
    destCountry: shipment.destCountry || 'Cameroon',
    shippingMethod: shipment.shippingMethod || 'ocean',
    carrier: shipment.carrier || '',
    container: shipment.container || shipment.trackingNumber || '',
    eta: toDateInput(shipment.etaRaw || shipment.eta),
    weight: shipment.weight === '—' ? '' : shipment.weight || '',
    status: shipment.status || 'In Transit',
    warehouseId: shipment.warehouseId || '',
    warehouseName: shipment.warehouseName || '',
    currentCity: shipment.currentCity || '',
    currentCountry: shipment.currentCountry || '',
    carrierNotes: shipment.carrierNotes || ''
  };
}

export default function NewShipmentModal({
  open,
  shipment,
  trackingOnly = false,
  onClose,
  onCreated,
  onUpdated,
  showToast
}) {
  const isEdit = Boolean(shipment);
  const { warehouses } = useWarehouses();
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (isEdit) {
      setForm(shipmentToForm(shipment));
    } else {
      setForm({ ...EMPTY_FORM });
      shippingApi.nextId().then((res) => {
        setForm((f) => ({ ...f, shipmentId: res.data?.shipmentId || '' }));
      }).catch(() => {});
    }
    // Only re-init when opening or switching which shipment is edited — not on parent re-renders.
  }, [open, isEdit, shipment?.shipmentId, shipment?.id]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  const isCompletedStatus = ['Delivered', 'Closed', 'Offloaded'].includes(form.status);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const handleWarehousePick = (warehouseId) => {
    const wh = warehouses.find((w) => w.id === warehouseId);
    setForm((f) => ({
      ...f,
      warehouseId: warehouseId || '',
      warehouseName: wh?.name || ''
    }));
  };

  const isDraftRecord = !isEdit || form.status === 'Draft' || shipment?.status === 'Draft';

  const startMissing = () => {
    const missing = [];
    if (!String(form.origin || '').trim()) missing.push('origin city');
    if (!String(form.dest || '').trim()) missing.push('destination city');
    if (!String(form.carrier || '').trim()) missing.push('carrier');
    if (!String(form.container || '').trim()) missing.push('container or tracking number');
    return missing;
  };

  const buildPayload = (status = form.status) => ({
    ...(trackingOnly ? {} : {
    origin: form.origin,
    originFlag: FLAG_MAP[form.originCountry] || '🇨🇳',
    originCountry: form.originCountry,
    dest: form.dest,
    destFlag: FLAG_MAP[form.destCountry] || '🇨🇲',
    destCountry: form.destCountry,
    shippingMethod: form.shippingMethod,
    carrier: form.carrier || 'TBD',
    container: form.container,
    trackingNumber: form.container,
    eta: form.eta,
    weight: String(form.weight || '').trim(),
    status,
    statusNote: status === 'In Transit' && (shipment?.status === 'Draft' || !isEdit) ? 'Shipment started' : undefined,
    warehouseId: form.warehouseId,
    warehouseName: form.warehouseName
    }),
    eta: form.eta,
    status,
    statusNote: status === 'In Transit' && (shipment?.status === 'Draft' || !isEdit) ? 'Shipment started' : undefined,
    currentCity: form.currentCity,
    currentCountry: form.currentCountry,
    carrierNotes: form.carrierNotes
  });

  const handleSubmit = async (event, intent) => {
    event.preventDefault();
    const starting = intent === 'start';
    if (starting) {
      const missing = startMissing();
      if (missing.length) {
        showToast?.(`Add ${missing.join(', ')} before starting this shipment`);
        return;
      }
    }
    const nextStatus = intent === 'draft'
      ? 'Draft'
      : starting
        ? 'In Transit'
        : form.status;
    setSaving(true);
    try {
      if (isEdit) {
        const id = shipment.shipmentId || shipment.id;
        const res = await shippingApi.update(id, buildPayload(nextStatus));
        showToast?.(starting ? 'Shipment started' : intent === 'draft' ? 'Draft saved' : 'Shipment updated', 'success');
        onUpdated?.(res.data.data);
      } else {
        const res = await shippingApi.create(buildPayload(nextStatus));
        showToast?.(starting ? 'Shipment started' : 'Draft saved', 'success');
        onCreated?.(res.data.data);
      }
      onClose();
    } catch (err) {
      const msg = err.response?.data?.message || `Failed to ${isEdit ? 'update' : 'create'} shipment`;
      showToast?.(msg);
      if (!isEdit && err.response?.status === 409) {
        shippingApi.nextId().then((res) => {
          setForm((f) => ({ ...f, shipmentId: res.data?.shipmentId || '' }));
        }).catch(() => {});
      }
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  const closeFromBackdrop = (e) => {
    if (e.target === e.currentTarget) onClose();
  };

  return (
    <ModalPortal>
      <div
        className="ship-modal-overlay"
        onMouseDown={closeFromBackdrop}
        role="presentation"
      >
        <div
          className="ship-modal ship-modal-lg"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          role="dialog"
          aria-modal="true"
          aria-labelledby="ship-modal-title"
        >
          <div className="ship-modal-header">
            <div className="ship-modal-header-text">
              <div className="ship-modal-title" id="ship-modal-title">
                {trackingOnly ? 'Update Tracking' : isEdit ? 'Edit Shipment' : 'Create New Shipment'}
              </div>
              <div className="ship-modal-sub">
                {trackingOnly
                  ? 'Update status, location, ETA, and carrier notes'
                  : isEdit
                  ? 'Update freight details, status, and delivery information'
                  : 'Register international freight for tracking'}
              </div>
            </div>
            <button type="button" className="ship-modal-close" onClick={onClose} aria-label="Close">
              <i className="fas fa-times" />
            </button>
          </div>
          <form className="ship-modal-form" onSubmit={(event) => handleSubmit(event, !trackingOnly && isDraftRecord ? 'draft' : 'save')}>
            <div className="ship-modal-body">
              <label className="form-label" htmlFor="ship-form-id">Shipment ID</label>
              <input
                id="ship-form-id"
                className="form-input ship-id-input"
                value={form.shipmentId}
                placeholder="Assigned automatically"
                readOnly
                disabled
              />
              <p className="form-hint" style={{ marginTop: 0, marginBottom: 12, fontSize: 11, color: 'var(--text-light)' }}>
                Shipment ID is assigned automatically and cannot be changed.
              </p>

              <div className="form-grid-2">
                <div>
                  <label className="form-label" htmlFor="ship-form-origin">Origin City</label>
                  <input id="ship-form-origin" className="form-input" value={form.origin} onChange={set('origin')} readOnly={trackingOnly} disabled={trackingOnly} />
                </div>
                <div>
                  <label className="form-label" htmlFor="ship-form-origin-country">Origin Country</label>
                  <input
                    id="ship-form-origin-country"
                    className="form-input"
                    value={form.originCountry}
                    onChange={set('originCountry')}
                    placeholder="e.g. China"
                    readOnly={trackingOnly}
                    disabled={trackingOnly}
                  />
                </div>
              </div>
              <div className="form-grid-2">
                <div>
                  <label className="form-label" htmlFor="ship-form-dest">Destination City</label>
                  <input id="ship-form-dest" className="form-input" value={form.dest} onChange={set('dest')} readOnly={trackingOnly} disabled={trackingOnly} />
                </div>
                <div>
                  <label className="form-label" htmlFor="ship-form-dest-country">Destination Country</label>
                  <input
                    id="ship-form-dest-country"
                    className="form-input"
                    value={form.destCountry}
                    onChange={set('destCountry')}
                    placeholder="e.g. Cameroon"
                    readOnly={trackingOnly}
                    disabled={trackingOnly}
                  />
                </div>
              </div>

              {isEdit && (!isDraftRecord || trackingOnly) && (
                <div>
                  <label className="form-label" htmlFor="ship-form-status">Status</label>
                  <select id="ship-form-status" className="form-input" value={form.status} onChange={set('status')}>
                    {form.status === 'Cancelled' ? <option value="Cancelled">Cancelled</option> : null}
                    {STATUSES.filter((s) => form.status !== 'Cancelled' || s === form.status).map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
              )}

              <label className="form-label">Shipping Method</label>
              <div className="method-chips" role="group" aria-label="Shipping method">
                {METHODS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className={`method-chip${form.shippingMethod === m.id ? ' active' : ''}`}
                    disabled={trackingOnly}
                    onClick={() => {
                      if (trackingOnly) return;
                      setForm((f) => ({ ...f, shippingMethod: m.id }));
                    }}
                  >
                    <i className={`fas ${m.icon}`} /> {m.label}
                  </button>
                ))}
              </div>
              <div className="form-grid-2">
                <div>
                  <label className="form-label" htmlFor="ship-form-carrier">Carrier</label>
                  <input id="ship-form-carrier" className="form-input" placeholder="COSCO, MSC…" value={form.carrier} onChange={set('carrier')} readOnly={trackingOnly} disabled={trackingOnly} />
                </div>
                <div>
                  <label className="form-label" htmlFor="ship-form-tracking">Container / Tracking</label>
                  <input id="ship-form-tracking" className="form-input" value={form.container} onChange={set('container')} readOnly={trackingOnly} disabled={trackingOnly} />
                </div>
              </div>
              <div>
                <label className="form-label" htmlFor="ship-form-eta">
                  {isCompletedStatus ? 'Delivered / Arrival Date' : 'Expected ETA'}
                </label>
                <input id="ship-form-eta" type="date" className="form-input" value={form.eta} onChange={set('eta')} />
              </div>
              <div>
                <label className="form-label" htmlFor="ship-form-weight">Cargo Weight</label>
                <input
                  id="ship-form-weight"
                  className="form-input"
                  placeholder="e.g. 142 kg or 2.4 MT"
                  value={form.weight}
                  onChange={set('weight')}
                  readOnly={trackingOnly}
                  disabled={trackingOnly}
                />
              </div>
              {trackingOnly && (
                <>
                  <div className="form-grid-2">
                    <div>
                      <label className="form-label" htmlFor="ship-form-city">Current city</label>
                      <input id="ship-form-city" className="form-input" value={form.currentCity || ''} onChange={set('currentCity')} />
                    </div>
                    <div>
                      <label className="form-label" htmlFor="ship-form-country">Current country</label>
                      <input id="ship-form-country" className="form-input" value={form.currentCountry || ''} onChange={set('currentCountry')} />
                    </div>
                  </div>
                  <div>
                    <label className="form-label" htmlFor="ship-form-notes">Carrier notes</label>
                    <textarea id="ship-form-notes" className="form-input" rows={3} value={form.carrierNotes || ''} onChange={set('carrierNotes')} />
                  </div>
                </>
              )}

              {isEdit && isCompletedStatus && (
                <div>
                  <label className="form-label" htmlFor="ship-form-warehouse">Offload Warehouse</label>
                  <select
                    id="ship-form-warehouse"
                    className="form-input"
                    value={form.warehouseId}
                    onChange={(e) => handleWarehousePick(e.target.value)}
                    disabled={trackingOnly}
                  >
                    <option value="">— Select warehouse —</option>
                    {warehouses.map((w) => (
                      <option key={w.id} value={w.id}>{w.flag} {w.name}</option>
                    ))}
                  </select>
                </div>
              )}

            </div>
            <div className="ship-modal-footer">
              <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
              {isDraftRecord && !trackingOnly ? (
                <>
                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={saving}
                    onClick={(event) => handleSubmit(event, 'start')}
                  >
                    <i className="fas fa-play" />
                    {saving ? 'Saving…' : 'Start Shipment'}
                  </button>
                  <button type="submit" className="btn-primary-green" disabled={saving}>
                    <i className="fas fa-save" />
                    {saving ? 'Saving…' : 'Save as Draft'}
                  </button>
                </>
              ) : (
                <button type="submit" className="btn-primary-green" disabled={saving}>
                  <i className="fas fa-save" />
                  {saving ? 'Saving…' : 'Save Changes'}
                </button>
              )}
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}
