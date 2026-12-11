import { Link } from 'react-router-dom';
import { shipmentIsCompleted } from '../../constants/shipmentFilters';
import { shipmentLandedCostLabel } from '../../utils/shipmentExport';
import { shipmentStatusBadgeClass } from '../../utils/shipmentStatusBadge';
import Td from '../common/Td';

function formatLocationUpdated(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit'
    });
  } catch {
    return '';
  }
}

function CargoLocationCell({ shipment: s, onRefreshLocation, refreshing }) {
  const label =
    s.currentLocation ||
    [s.currentCity, s.currentCountry].filter(Boolean).join(', ') ||
    '';
  const updated = formatLocationUpdated(s.lastLocationUpdate);
  const hasTracking = Boolean(String(s.trackingNumber || s.container || '').trim());
  const canRefresh = hasTracking && !s.isTraveler && s.status !== 'Draft' && s.status !== 'Cancelled';

  return (
    <div className="ship-location-cell">
      <div className="ship-location-main">
        <i className="fas fa-map-marker-alt ship-location-icon" aria-hidden />
        <div className="ship-location-text">
          {label ? (
            <>
              <span className="ship-location-place">{label}</span>
              {s.vesselName && !(s.trackingNote || '').includes(s.vesselName) ? (
                <span className="ship-location-updated">
                  {s.vesselName}{s.voyage ? ` · ${s.voyage}` : ''}
                </span>
              ) : null}
              {s.trackingNote ? (
                <span className="ship-location-updated">{s.trackingNote}</span>
              ) : updated ? (
                <span className="ship-location-updated">Updated {updated}</span>
              ) : null}
              {s.trackingMode === 'test' ? (
                <span className="ship-track-demo-chip is-test">Test</span>
              ) : s.trackingMode === 'live' ? (
                <span className="ship-track-demo-chip">Live</span>
              ) : s.trackingDemo && (s.trackingProvider === 'mock' || s.trackingNote) ? (
                <span className="ship-track-demo-chip">Demo</span>
              ) : null}
            </>
          ) : (
            <span className="ship-location-empty">
              {canRefresh
                ? 'No location yet — refresh'
                : hasTracking
                  ? '—'
                  : 'Add tracking #'}
            </span>
          )}
        </div>
      </div>
      {canRefresh && onRefreshLocation ? (
        <button
          type="button"
          className="ship-location-refresh"
          onClick={(e) => {
            e.stopPropagation();
            onRefreshLocation(s);
          }}
          disabled={refreshing}
          title="Refresh location from the ocean carrier"
          aria-label="Refresh cargo location"
        >
          <i className={`fas ${refreshing ? 'fa-spinner fa-spin' : 'fa-sync-alt'}`} aria-hidden />
        </button>
      ) : null}
    </div>
  );
}

function ShipmentActions({ shipment: s, onView, onEdit, onDelete, onStart, onCancel, stop, pickerMode }) {
  const finished = shipmentIsCompleted(s);
  const canStart = s.status === 'Draft';
  const canCancel = ['Active', 'In Transit', 'Delayed', 'At Customs'].includes(s.status);
  return (
    <div className="action-cell" onClick={stop}>
      <button
        type="button"
        className="tbl-btn tbl-btn-icon tbl-btn-view"
        onClick={(e) => { e.stopPropagation(); onView(s); }}
        aria-label="View shipment"
        title="View"
      >
        <i className="fas fa-eye" aria-hidden />
      </button>
      {onEdit && (
        <button
          type="button"
          className="tbl-btn tbl-btn-icon tbl-btn-edit"
          onClick={(e) => { e.stopPropagation(); onEdit?.(s); }}
          aria-label="Edit shipment"
          title="Edit"
        >
          <i className="fas fa-pen" aria-hidden />
        </button>
      )}
      {!pickerMode && (
      <Link
        to={`/shipping/documents?shipment=${s.shipmentId || s.id}`}
        className="tbl-btn tbl-btn-icon tbl-btn-docs"
        onClick={stop}
        aria-label="View documents"
        title="Documents"
      >
        <i className="fas fa-file-alt" aria-hidden />
      </Link>
      )}
      {!finished && canStart && onStart && (
        <button
          type="button"
          className="tbl-btn tbl-btn-icon tbl-btn-view"
          onClick={(e) => { e.stopPropagation(); onStart(s); }}
          aria-label="Start shipment"
          title="Start"
        >
          <i className="fas fa-play" aria-hidden />
        </button>
      )}
      {!finished && canCancel && onCancel && (
        <button
          type="button"
          className="tbl-btn tbl-btn-icon tbl-btn-delete"
          onClick={(e) => { e.stopPropagation(); onCancel(s); }}
          aria-label="Cancel shipment"
          title="Cancel"
        >
          <i className="fas fa-ban" aria-hidden />
        </button>
      )}
      {onDelete && (
        <button
          type="button"
          className="tbl-btn tbl-btn-icon tbl-btn-delete"
          onClick={(e) => { e.stopPropagation(); onDelete(s); }}
          aria-label="Delete shipment"
          title="Delete"
        >
          <i className="fas fa-trash" aria-hidden />
        </button>
      )}
    </div>
  );
}

export default function ShipmentTableRow({
  shipment: s,
  onView,
  onEdit,
  onDelete,
  onStart,
  onCancel,
  onRefreshLocation,
  refreshingLocationId,
  selectable = false,
  pickerMode = false,
  hideLandedCost = false,
  selected = false,
  onToggleSelect
}) {
  const stop = (e) => e.stopPropagation();
  const finished = shipmentIsCompleted(s);
  const rowId = s.shipmentId || s.id;
  const refreshing = refreshingLocationId === rowId;

  const handleRowClick = (e) => {
    if (e.target.closest('.action-cell, .at-card-actions, .ship-location-refresh, .ship-check-cell')) return;
    onView(s);
  };

  return (
    <tr
      className={`${s.rowTint || ''}${selected ? ' selected-row' : ''}`.trim()}
      onClick={handleRowClick}
      style={{ cursor: 'pointer' }}
    >
      {selectable && (
        <Td label="" hideLabel className="ship-check-cell" onClick={stop}>
          <input
            type="checkbox"
            checked={selected}
            onChange={() => onToggleSelect?.()}
            aria-label={`Select shipment ${rowId}`}
          />
        </Td>
      )}
      <Td label="Shipment ID">
        <span className="ship-id-cell">{s.shipmentId || s.id}</span>
      </Td>
      <Td label="Items" className="ship-items-col">
        <strong>{s.items ?? 0}</strong>
      </Td>
      <Td label="Origin → Destination">
        <div className="route-cell">
          <span className="route-leg">
            {pickerMode && s.warehouseName ? s.warehouseName : <>{s.originFlag} {s.origin}</>}
          </span>
          <span className="route-arrow" aria-hidden><i className="fas fa-long-arrow-alt-right" /></span>
          <span className="route-leg">{s.destFlag} {s.dest}</span>
          {!pickerMode && (s.shippingMethod === 'traveler' || s.isTraveler) && (
            <i className="fas fa-plane route-traveler-icon" aria-hidden />
          )}
        </div>
      </Td>
      {!pickerMode && (
      <Td label="Carrier" className="carrier-cell">
        <span className="carrier-name">{s.carrier}</span>
        {s.isTraveler && <span className="badge badge-traveler">Traveler</span>}
      </Td>
      )}
      <Td label="Status">
        {pickerMode ? (
          <span className={`badge ${s.pickNeeded === false ? 'badge-arrived' : 'badge-transit'}`}>
            {s.pickNeeded === false ? 'Picking done' : 'Picking needed'}
          </span>
        ) : (
        <span className={`badge ${shipmentStatusBadgeClass(s.status)}`}>
          {(s.status === 'In Transit' || s.status === 'Active') && <i className="fas fa-circle" style={{ fontSize: 6 }} />}
          {s.status === 'Delayed' && <i className="fas fa-exclamation-triangle" style={{ fontSize: 9 }} />}
          {s.status === 'Arrived' && <i className="fas fa-check" style={{ fontSize: 9 }} />}
          {s.status === 'Draft' && <i className="fas fa-pencil-alt" style={{ fontSize: 9 }} />}
          {s.status === 'Cancelled' && <i className="fas fa-ban" style={{ fontSize: 9 }} />}
          {s.status}
        </span>
        )}
      </Td>
      {!pickerMode && (
      <Td label="Location" className="location-cell">
        <CargoLocationCell
          shipment={s}
          onRefreshLocation={onRefreshLocation}
          refreshing={refreshing}
        />
      </Td>
      )}
      {!pickerMode && (
      <Td label="ETA" className="eta-cell">
        {finished ? (
          <>
            {s.eta}
            <i className="fas fa-check" style={{ color: 'var(--success)', fontSize: 9, marginLeft: 4 }} />
          </>
        ) : (
          <>
            {s.status === 'Delayed' && <span style={{ color: 'var(--danger)' }}>* </span>}
            {s.eta}
          </>
        )}
      </Td>
      )}
      {!pickerMode && !hideLandedCost && (
      <Td label="Landed Cost" className="cost-cell">
        {shipmentLandedCostLabel(s)}
      </Td>
      )}
      <Td label="Updated" className="updated-cell">{s.updated}</Td>
      <Td label="Actions" className="at-card-actions">
        <ShipmentActions
          shipment={s}
          onView={onView}
          onEdit={onEdit}
          onDelete={onDelete}
          onStart={onStart}
          onCancel={onCancel}
          stop={stop}
          pickerMode={pickerMode}
        />
      </Td>
    </tr>
  );
}
