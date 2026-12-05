import { useNavigate } from 'react-router-dom';
import { useT } from '../../i18n/LanguageContext';

export default function WarehouseCard({
  warehouse: wh,
  selected,
  checked = false,
  onToggleSelect,
  onOpen,
  onEdit,
  onDelete
}) {
  const t = useT();
  const navigate = useNavigate();
  const stop = (e) => e.stopPropagation();

  const openDetails = () => {
    const id = wh.warehouseId || wh.id;
    if (!id) return;
    navigate(`/warehouses/${encodeURIComponent(id)}`);
  };

  return (
    <div className={`wh-card${selected ? ' selected' : ''}${checked ? ' checked' : ''}`}>
      <div className="wh-card-header">
        <div className="wh-card-header-left">
          {onToggleSelect && (
            <label className="wh-card-check" onClick={stop} onKeyDown={stop}>
              <input
                type="checkbox"
                checked={checked}
                onChange={() => onToggleSelect(wh.selectId || wh.id)}
                aria-label={`Select ${wh.name}`}
              />
            </label>
          )}
          <div>
            <div className="wh-name">
              <span>{wh.flag}</span> {wh.name}
            </div>
            <div className="wh-address">
              <i className="fas fa-map-marker-alt" /> {wh.address}
            </div>
          </div>
        </div>
      </div>
      <div className="wh-card-body">
        <div className="store-footer">
          <div className="store-quick-links">
            <button type="button" className="btn-open-pos" onClick={() => onOpen(wh)}>
              <i className="fas fa-boxes" /> {t('Stock')}
            </button>
            <button type="button" className="btn-store-inventory" onClick={openDetails}>
              <i className="fas fa-id-card" /> {t('Details')}
            </button>
          </div>
          {(onEdit || onDelete) && (
            <div className="store-actions">
              {onEdit && (
                <button type="button" className="icon-action-btn" title={t('Edit')} onClick={() => onEdit(wh)}>
                  <i className="fas fa-pen" />
                </button>
              )}
              {onDelete && (
                <button type="button" className="icon-action-btn danger" title={t('Delete')} onClick={() => onDelete(wh)}>
                  <i className="fas fa-trash" />
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
