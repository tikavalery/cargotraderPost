import { useEffect, useState } from 'react';
import ModalPortal from '../common/ModalPortal';
import { useBackdropDismiss } from '../common/useBackdropDismiss';
import { CategorySelectOptions } from '../../theme/inventoryConstants';
import { normalizeCategory } from '../../constants/categories';
import { fromXaf, toXaf } from '../../constants/financeConstants';
import { useCurrency } from '../../context/CurrencyContext';
import { useT } from '../../i18n/LanguageContext';
import { usePermissions } from '../../hooks/usePermissions';
import { useToast } from '../../context/ToastContext';
import { localCalendarDay } from '../../constants/timeFilters';

const EMPTY = {
  name: '',
  sku: '',
  category: 'Clothes',
  group: '',
  qty: 1,
  location: '',
  purchasePrice: '',
  targetPrice: '',
  minimumPrice: '',
  purchaseDate: localCalendarDay(),
  notes: ''
};

export default function WarehouseStockItemModal({
  open,
  warehouseName,
  item,
  groups = [],
  onManageGroups,
  onClose,
  onSave,
  saving
}) {
  const t = useT();
  const { isInventoryController, canEditMinimumPrice } = usePermissions();
  const { currency } = useCurrency();
  const { showToast } = useToast();
  const [form, setForm] = useState(EMPTY);
  const isEdit = Boolean(item);
  const dismissBackdrop = useBackdropDismiss(onClose, { disabled: saving });
  const itemId = item?.id || item?._id || item?.selectId || '';

  useEffect(() => {
    if (!open) return;
    if (item) {
      setForm({
        name: item.name || '',
        sku: item.sku || '',
        category: normalizeCategory(item.category, 'Clothes'),
        group: item.group || '',
        qty: item.qty ?? 1,
        location: item.location || warehouseName || '',
        purchasePrice: item.purchasePrice != null && item.purchasePrice !== ''
          ? fromXaf(item.purchasePrice, currency)
          : '',
        targetPrice: item.targetPrice != null && item.targetPrice !== ''
          ? fromXaf(item.targetPrice, currency)
          : '',
        minimumPrice: Number(item.minimumPrice) > 0 ? fromXaf(item.minimumPrice, currency) : '',
        purchaseDate: item.purchaseDate || localCalendarDay(),
        notes: item.notes || ''
      });
    } else {
      setForm({ ...EMPTY, location: warehouseName || '', purchaseDate: localCalendarDay() });
    }
    // Seed when the dialog opens for this item. Later stock refreshes must not wipe typed fields.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, itemId]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <ModalPortal>
    <div className="wh-modal-overlay open" style={{ zIndex: 260 }} {...dismissBackdrop} role="presentation">
      <div
        className="wh-modal wh-modal-lg"
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="wh-modal-header">
          <div>
            <div className="wh-modal-title">{isEdit ? 'Edit Item' : 'Add Item'}</div>
            <div className="wh-modal-sub">{warehouseName}</div>
          </div>
          <button type="button" className="wh-modal-close" onClick={onClose}><i className="fas fa-times" /></button>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (form.minimumPrice !== '' && Number(form.targetPrice) > 0 && Number(form.minimumPrice) > Number(form.targetPrice)) {
              showToast(t('Minimum price cannot be higher than the target price'));
              return;
            }
            const minimumPrice = form.minimumPrice === '' || form.minimumPrice == null
              ? 0
              : toXaf(form.minimumPrice, currency);
            const payload = {
              ...form,
              group: form.group.trim() || null,
              targetPrice: toXaf(form.targetPrice, currency),
              minimumPrice: canEditMinimumPrice ? minimumPrice : undefined
            };
            if (!canEditMinimumPrice) delete payload.minimumPrice;
            delete payload.sku;
            // Qty and purchase cost must not change via stock edit — use proper flows.
            if (isEdit) {
              if (!isInventoryController) delete payload.qty;
              else payload.qty = Math.max(0, Math.floor(Number(form.qty) || 0));
              delete payload.purchaseValue;
              payload.purchasePrice = toXaf(form.purchasePrice, currency);
            } else {
              payload.qty = Number(form.qty) || 1;
              payload.purchasePrice = toXaf(form.purchasePrice, currency);
            }
            onSave(payload);
          }}
        >
          <div className="wh-modal-body">
            <label className="form-label">Item Name *</label>
            <input className="form-input" value={form.name} onChange={set('name')} required />
            <div className="form-grid-2">
              <div>
                <label className="form-label">SKU</label>
                <input
                  className="form-input"
                  value={isEdit ? (form.sku || '') : ''}
                  placeholder={t('Assigned automatically')}
                  readOnly
                  disabled
                />
                <p className="form-hint" style={{ marginTop: 6, fontSize: 11, color: 'var(--text-light)' }}>
                  {t('SKU is assigned automatically and cannot be changed.')}
                </p>
              </div>
              <div>
                <label className="form-label">Category</label>
                <select className="form-select" value={form.category} onChange={set('category')}>
                  <CategorySelectOptions />
                </select>
              </div>
            </div>
            <div className="form-label-row">
              <label className="form-label" htmlFor="wh-item-group-input">Group</label>
              {onManageGroups && (
                <button type="button" className="inv-group-manage-link" onClick={onManageGroups}>
                  <i className="fas fa-plus" /> {t('Add group')}
                </button>
              )}
            </div>
            <select
              id="wh-item-group-input"
              className="form-select"
              value={String(form.group || '').trim()}
              onChange={set('group')}
            >
              <option value="">{t('None')}</option>
              {[...new Set(
                [...groups, form.group].map((name) => String(name || '').trim()).filter(Boolean)
              )]
                .sort((a, b) => a.localeCompare(b))
                .map((name) => (
                  <option key={name} value={name}>{name}</option>
                ))}
            </select>
            <div className="form-grid-2">
              <div>
                <label className="form-label">Qty</label>
                <input
                  type="number"
                  min="1"
                  className="form-input"
                  value={form.qty}
                  onChange={set('qty')}
                  disabled={isEdit && !isInventoryController}
                  readOnly={isEdit && !isInventoryController}
                  title={isEdit && !isInventoryController ? 'Quantity cannot be edited here — use transfers, sales, or returns' : undefined}
                />
                {isEdit && !isInventoryController && (
                  <p style={{ marginTop: 6, fontSize: 11, color: 'var(--text-light)' }}>
                    {t('Quantity is locked. Adjust stock via transfers, sales, or returns.')}
                  </p>
                )}
              </div>
              <div>
                <label className="form-label">Location</label>
                <input className="form-input" value={form.location} onChange={set('location')} />
              </div>
            </div>
            <div className="form-grid-2">
              <div>
                <label className="form-label">{t('Purchase Price')} ({currency})</label>
                <input
                  type="number"
                  className="form-input"
                  value={form.purchasePrice}
                  onChange={set('purchasePrice')}
                />
                {isEdit && (
                  <p style={{ marginTop: 6, fontSize: 11, color: 'var(--text-light)' }}>
                    {t('Changing the purchase price updates the linked purchase, inventory value, and related cash flow records.')}
                  </p>
                )}
              </div>
              <div>
                <label className="form-label">{t('Target Price')} ({currency})</label>
                <input type="number" className="form-input" value={form.targetPrice} onChange={set('targetPrice')} />
              </div>
              {canEditMinimumPrice && (
                <div>
                  <label className="form-label">{t('Minimum Price')} ({currency})</label>
                  <input
                    type="number"
                    min="0"
                    className="form-input"
                    placeholder={t('Optional')}
                    value={form.minimumPrice}
                    onChange={set('minimumPrice')}
                  />
                </div>
              )}
            </div>
            <label className="form-label">Purchased</label>
            <input type="date" className="form-input" value={form.purchaseDate} onChange={set('purchaseDate')} />
            <label className="form-label">Notes</label>
            <textarea className="form-input" rows={2} value={form.notes} onChange={set('notes')} />
          </div>
          <div className="wh-modal-footer">
            <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn-primary-green" disabled={saving}>
              <i className="fas fa-check" /> {isEdit ? 'Save Changes' : 'Add Item'}
            </button>
          </div>
        </form>
      </div>
    </div>
    </ModalPortal>
  );
}
