import { useSyncedSearch } from '../../context/SearchContext';
import { useT } from '../../i18n/LanguageContext';
import {
  ACTIVE_SHIPMENT_STATUSES,
  COMPLETED_SHIPMENT_STATUSES,
  DEFAULT_SHIPMENT_SORT,
  SHIPMENT_SORT_OPTIONS,
  SHIPMENT_STATUSES
} from '../../constants/shipmentFilters';

export default function ShipmentFilterBar({
  variant = 'active',
  status,
  carrier,
  destination,
  sort = DEFAULT_SHIPMENT_SORT,
  carriers = [],
  destinations = [],
  onStatus,
  onCarrier,
  onDestination,
  onSort,
  onClear,
  chipActive = false,
  hideCarrier = false
}) {
  const t = useT();
  const { search, setSearch } = useSyncedSearch();
  const statuses = variant === 'completed'
    ? COMPLETED_SHIPMENT_STATUSES
    : variant === 'active'
      ? ACTIVE_SHIPMENT_STATUSES
      : SHIPMENT_STATUSES;
  const sortValue = SHIPMENT_SORT_OPTIONS.some((opt) => opt.value === sort) ? sort : DEFAULT_SHIPMENT_SORT;
  const filtersActive = Boolean(
    String(search || '').trim()
    || status
    || carrier
    || destination
    || sortValue !== DEFAULT_SHIPMENT_SORT
    || chipActive
  );

  return (
    <div className="toolbar inv-action-bar ship-filters">
      <div className="toolbar-search">
        <i className="fas fa-search search-icon" />
        <input
          type="search"
          placeholder={t('Filter shipments…')}
          aria-label={t('Filter shipments…')}
          value={search || ''}
          onChange={(e) => setSearch?.(e.target.value)}
        />
      </div>
      {!hideCarrier && (
      <select
        className="filter-select"
        value={carrier}
        aria-label={t('All carriers')}
        onChange={(e) => onCarrier(e.target.value)}
      >
        <option value="">{t('All carriers')}</option>
        {carrier && !carriers.some((name) => name.toLowerCase() === carrier.toLowerCase()) ? (
          <option value={carrier}>{carrier}</option>
        ) : null}
        {carriers.map((name) => (
          <option key={name} value={name}>{name}</option>
        ))}
      </select>
      )}
      <select
        className="filter-select"
        value={destination}
        aria-label={t('All destinations')}
        onChange={(e) => onDestination(e.target.value)}
      >
        <option value="">{t('All destinations')}</option>
        {destination && !destinations.some((name) => name.toLowerCase() === destination.toLowerCase()) ? (
          <option value={destination}>{destination}</option>
        ) : null}
        {destinations.map((name) => (
          <option key={name} value={name}>{name}</option>
        ))}
      </select>
      <select
        className="filter-select"
        value={status}
        aria-label={t('All statuses')}
        onChange={(e) => onStatus(e.target.value)}
      >
        {statuses.map((opt) => (
          <option key={opt.value || 'all-status'} value={opt.value}>
            {t(opt.label)}
          </option>
        ))}
        {status && !statuses.some((opt) => opt.value === status) ? (
          <option value={status}>{t(status)}</option>
        ) : null}
      </select>
      <label className="inv-sort-control">
        <span className="inv-sort-label">{t('Sort by')}</span>
        <select
          className="filter-select inv-sort-select"
          value={sortValue}
          aria-label={t('Sort by')}
          onChange={(e) => onSort(e.target.value)}
        >
          {SHIPMENT_SORT_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {t(opt.label)}
            </option>
          ))}
        </select>
      </label>
      {filtersActive ? (
        <button type="button" className="link-btn ship-clear-filters" onClick={() => { setSearch?.(''); onClear?.(); }}>
          {t('Clear filters')}
        </button>
      ) : null}
    </div>
  );
}
