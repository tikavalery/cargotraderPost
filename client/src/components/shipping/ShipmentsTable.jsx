import { useT } from '../../i18n/LanguageContext';
import MobileSelectAllBar from '../common/MobileSelectAllBar';
import ShipmentTableRow from './ShipmentTableRow';

export default function ShipmentsTable({
  shipments,
  loading,
  emptyMessage = 'No shipments found',
  onView,
  onEdit,
  onDelete,
  onStart,
  onCancel,
  onRefreshLocation,
  refreshingLocationId,
  selection,
  bulkBar,
  selectable = false,
  pickerMode = false,
  hideLandedCost = false
}) {
  const t = useT();
  const hasSelection = Boolean(selection) && selectable && !pickerMode;
  const colCount = (pickerMode ? 6 : (hasSelection ? 11 : 10)) - (!pickerMode && hideLandedCost ? 1 : 0);
  const visibleIds = selection?.visibleIds || [];

  return (
    <div className="ship-card">
      <div className="ship-card-header">
        <div className="ship-card-title">
          <i className="fas fa-list" /> {t('Shipments')}
        </div>
      </div>
      {hasSelection && selection.count > 0 && bulkBar}

      <div className="ship-table-wrapper">
        {hasSelection && (
          <MobileSelectAllBar
            checked={selection.allVisibleSelected && shipments.length > 0}
            indeterminate={selection.someVisibleSelected}
            onChange={() => selection.toggleAll(visibleIds)}
            disabled={!shipments.length}
            countLabel={
              shipments.length
                ? `${shipments.length} shipment${shipments.length !== 1 ? 's' : ''}`
                : ''
            }
          />
        )}
        <table className="ship-table at-responsive-table">
          <thead>
            <tr>
              {hasSelection && (
                <th className="ship-check-col">
                  <input
                    type="checkbox"
                    checked={selection.allVisibleSelected && shipments.length > 0}
                    ref={(el) => {
                      if (el) el.indeterminate = selection.someVisibleSelected;
                    }}
                    onChange={() => selection.toggleAll(visibleIds)}
                    aria-label="Select all shipments"
                    disabled={!shipments.length}
                  />
                </th>
              )}
              <th>{t('Shipment ID')}</th>
              <th>{t('Items')}</th>
              <th>{t('Origin → Destination')}</th>
              {!pickerMode && <th>{t('Carrier')}</th>}
              <th>{t('Status')}</th>
              {!pickerMode && <th>{t('Location')}</th>}
              {!pickerMode && <th>{t('ETA')}</th>}
              {!pickerMode && !hideLandedCost && <th>{t('Landed Cost')}</th>}
              <th>{t('Updated')}</th>
              <th>{t('Actions')}</th>
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr>
                <td colSpan={colCount} className="ship-empty-cell">
                  <i className="fas fa-spinner fa-spin" /> {t('Loading…')}
                </td>
              </tr>
            )}
            {!loading && !shipments.length && (
              <tr>
                <td colSpan={colCount} className="ship-empty-cell">{t(emptyMessage)}</td>
              </tr>
            )}
            {!loading && shipments.map((s) => {
              const sid = s.selectId || s.shipmentId || s.id;
              const selected = hasSelection && selection.selectedIds.has(sid);
              return (
                <ShipmentTableRow
                  key={sid}
                  shipment={s}
                  onView={onView}
                  onEdit={onEdit}
                  onDelete={onDelete}
                  onStart={onStart}
                  onCancel={onCancel}
                  onRefreshLocation={onRefreshLocation}
                  refreshingLocationId={refreshingLocationId}
                  selectable={hasSelection}
                  pickerMode={pickerMode}
                  hideLandedCost={hideLandedCost}
                  selected={selected}
                  onToggleSelect={hasSelection ? () => selection.toggleRow(sid) : undefined}
                />
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
