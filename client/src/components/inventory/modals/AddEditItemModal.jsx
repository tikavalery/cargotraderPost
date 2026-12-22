import { useEffect, useState } from 'react';
import ModalShell from './ModalShell';
import { CategorySelectOptions } from '../../../theme/inventoryConstants';
import { normalizeCategory } from '../../../constants/categories';
import { normalizeImageFile } from '../../../utils/imageUpload';
import { resolvePhotosForSave } from '../../../utils/cloudinaryUpload';
import { useToast } from '../../../context/ToastContext';
import { useCurrency } from '../../../context/CurrencyContext';
import { fromXaf, toXaf } from '../../../constants/financeConstants';
import { useT } from '../../../i18n/LanguageContext';
import { usePermissions } from '../../../hooks/usePermissions';
import { localCalendarDay } from '../../../constants/timeFilters';

const emptyForm = () => ({
  name: '',
  sku: '',
  category: 'Clothes',
  group: '',
  qty: 1,
  location: '',
  purchasePrice: '',
  targetPrice: '',
  minimumPrice: '',
  supplierId: '',
  purchaseDate: localCalendarDay(),
  notes: '',
  photos: []
});

export default function AddEditItemModal({
  open,
  mode,
  item,
  locations,
  suppliers,
  groups = [],
  onClose,
  onSave,
  onManageGroups,
  minimumPriceOnly = false
}) {
  const t = useT();
  const { isInventoryController, canEditMinimumPrice } = usePermissions();
  const { currency } = useCurrency();
  const { showToast } = useToast();
  const [form, setForm] = useState(emptyForm());
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (mode === 'edit' && item) {
      const targetXaf = Number(item.targetPrice ?? item.priceXaf) || 0;
      const purchaseXaf = Number(item.purchasePrice) || 0;
      setForm({
        name: item.name || '',
        sku: item.sku || '',
        category: normalizeCategory(item.category, 'Clothes'),
        group: item.group || '',
        qty: item.qty ?? 1,
        location: item.location || '',
        // Prices are stored in XAF; show them in the user's preferred currency.
        purchasePrice: purchaseXaf ? fromXaf(purchaseXaf, currency) : '',
        targetPrice: targetXaf ? fromXaf(targetXaf, currency) : '',
        minimumPrice: Number(item.minimumPrice) > 0 ? fromXaf(item.minimumPrice, currency) : '',
        supplierId: item.supplierId || '',
        purchaseDate: item.purchaseDate || localCalendarDay(),
        notes: item.notes || '',
        photos: item.photos || []
      });
    } else {
      setForm({ ...emptyForm(), location: locations[0] || '' });
    }
  }, [open, mode, item, locations, currency]);

  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));

  const handlePhotos = async (e) => {
    const files = [...e.target.files].slice(0, 12 - form.photos.length);
    e.target.value = '';
    if (!files.length) return;
    setUploading(true);
    try {
      const normalized = await Promise.all(files.map((f) => normalizeImageFile(f)));
      setForm((f) => ({ ...f, photos: [...f.photos, ...normalized].slice(0, 12) }));
    } catch {
      showToast('Could not process one or more photos');
    } finally {
      setUploading(false);
    }
  };

  const removePhoto = (idx) => {
    setForm((f) => ({ ...f, photos: f.photos.filter((_, i) => i !== idx) }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    setSaving(true);
    try {
      if (form.minimumPrice !== '' && Number(form.targetPrice) > 0 && Number(form.minimumPrice) > Number(form.targetPrice)) {
        showToast(t('Minimum price cannot be higher than the target price'));
        return;
      }
      const minimumPrice = form.minimumPrice === '' || form.minimumPrice == null
        ? 0
        : toXaf(Number(form.minimumPrice) || 0, currency);
      if (minimumPriceOnly) {
        await onSave({ minimumPrice });
        onClose();
        return;
      }
      let photos = form.photos;
      try {
        photos = await resolvePhotosForSave(photos);
      } catch (upErr) {
        showToast(upErr.response?.data?.message || 'Photo upload failed');
        return;
      }

      const payload = {
        ...form,
        photos,
        group: form.group.trim() || null,
        // Convert display currency → XAF so dashboard / finance totals stay consistent.
        targetPrice: toXaf(Number(form.targetPrice) || 0, currency),
        minimumPrice: canEditMinimumPrice ? minimumPrice : undefined
      };
      if (!canEditMinimumPrice) delete payload.minimumPrice;
      delete payload.sku;
      if (mode === 'edit') {
        if (!isInventoryController) delete payload.qty;
        else payload.qty = Math.max(0, Math.floor(Number(form.qty) || 0));
        delete payload.purchaseValue;
        payload.purchasePrice = toXaf(Number(form.purchasePrice) || 0, currency);
      } else {
        payload.qty = Number(form.qty) || 0;
        payload.purchasePrice = toXaf(Number(form.purchasePrice) || 0, currency);
      }
      await onSave(payload);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const isEdit = mode === 'edit';
  const selectedGroup = String(form.group || '').trim();
  const groupChoices = [...new Set(
    [...groups, selectedGroup].map((name) => String(name || '').trim()).filter(Boolean)
  )].sort((a, b) => a.localeCompare(b));

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title={minimumPriceOnly ? t('Minimum Price') : isEdit ? 'Edit Item' : 'Add New Item'}
      subtitle={minimumPriceOnly ? item?.name : isEdit ? 'Update inventory record' : 'Add loose stock from a purchase'}
      size="inv-modal-lg"
      footer={
        <>
          <button type="button" className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="add-item-form" className="btn-add" disabled={saving || uploading}>
            <i className={`fas ${saving || uploading ? 'fa-spinner fa-spin' : isEdit ? 'fa-save' : 'fa-plus'}`} />
            {isEdit ? 'Save Changes' : 'Add Item'}
          </button>
        </>
      }
    >
      <form id="add-item-form" className="inv-add-item-form" onSubmit={handleSubmit}>
        <div className="form-grid-2">
          <div className="form-group form-group-full">
            <label className="form-label">Item Name *</label>
            <input className="form-input" value={form.name} onChange={set('name')} required disabled={minimumPriceOnly} />
          </div>
          <div className="form-group">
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
          <div className="form-group">
            <label className="form-label">Category</label>
            <select className="form-select" value={form.category} onChange={set('category')} disabled={minimumPriceOnly}>
              <CategorySelectOptions />
            </select>
          </div>
          <div className="form-group">
            <div className="form-label-row">
              <label className="form-label" htmlFor="item-group-input">Group / Bale (optional)</label>
              {onManageGroups && (
                <button
                  type="button"
                  className="inv-group-manage-link"
                  onClick={onManageGroups}
                >
                  <i className="fas fa-plus" /> Add group
                </button>
              )}
            </div>
            <select
              id="item-group-input"
              className="form-select"
              value={selectedGroup}
              onChange={set('group')}
              disabled={minimumPriceOnly}
            >
              <option value="">{t('None')}</option>
              {groupChoices.map((name) => (
                <option key={name} value={name}>{name}</option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Quantity</label>
            <input
              className="form-input"
              type="number"
              min="0"
              value={form.qty}
              onChange={set('qty')}
              disabled={minimumPriceOnly || (isEdit && !isInventoryController)}
              readOnly={isEdit && !isInventoryController}
              title={isEdit && !isInventoryController ? 'Quantity cannot be edited here — use transfers or sales' : undefined}
            />
            {isEdit && !isInventoryController && (
              <p className="form-hint" style={{ marginTop: 6, fontSize: 11, color: 'var(--text-light)' }}>
                {t('Quantity is locked to protect stock and financial values. Adjust stock via transfers or sales.')}
              </p>
            )}
          </div>
          <div className="form-group">
            <label className="form-label">Location</label>
            <select className="form-select" value={form.location} onChange={set('location')} disabled={minimumPriceOnly}>
              <option value="">Select location</option>
              {locations.map((loc) => (
                <option key={loc} value={loc}>
                  {loc}
                </option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">{t('Purchase Price')} ({currency})</label>
            <input
              className="form-input"
              type="number"
              min="0"
              step="any"
              value={form.purchasePrice}
              onChange={set('purchasePrice')}
              disabled={minimumPriceOnly}
            />
            {isEdit && (
              <p className="form-hint" style={{ marginTop: 6, fontSize: 11, color: 'var(--text-light)' }}>
                {t('Changing the purchase price updates the linked purchase, inventory value, and related cash flow records.')}
              </p>
            )}
          </div>
          <div className="form-group">
            <label className="form-label">{t('Target Price')} ({currency})</label>
            <input
              className="form-input"
              type="number"
              min="0"
              step="any"
              value={form.targetPrice}
              onChange={set('targetPrice')}
              disabled={minimumPriceOnly}
              readOnly={minimumPriceOnly}
            />
          </div>
          {(canEditMinimumPrice || minimumPriceOnly) && (
          <div className="form-group">
            <label className="form-label">{t('Minimum Price')} ({currency})</label>
            <input
              className="form-input"
              type="number"
              min="0"
              step="any"
              placeholder={t('Optional')}
              value={form.minimumPrice}
              onChange={set('minimumPrice')}
              disabled={!canEditMinimumPrice}
            />
            <p className="form-hint" style={{ marginTop: 6, fontSize: 11, color: 'var(--text-light)' }}>
              {t('Optional. Lowest price staff may accept. Leave blank to sell at the target price only.')}
            </p>
          </div>
          )}
          <div className="form-group">
            <label className="form-label">Supplier</label>
            <select className="form-select" value={form.supplierId} onChange={set('supplierId')} disabled={minimumPriceOnly}>
              <option value="">—</option>
              {suppliers.map((s) => (
                <option key={s._id} value={s._id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Date Purchased</label>
            <input className="form-input" type="date" value={form.purchaseDate} onChange={set('purchaseDate')} disabled={minimumPriceOnly} />
          </div>
          <div className="form-group form-group-full">
            <label className="form-label">Photos (up to 12){uploading ? ' · compressing…' : ''}</label>
            <input className="form-input" type="file" accept="image/*" multiple onChange={handlePhotos} disabled={uploading || minimumPriceOnly} />
            {form.photos.length > 0 && (
              <div className="inv-add-item-photos">
                {form.photos.map((src, i) => (
                  <div key={i} className="inv-add-item-photo">
                    <img src={src} alt="" />
                    <button
                      type="button"
                      onClick={() => removePhoto(i)}
                      aria-label="Remove photo"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="form-group form-group-full">
            <label className="form-label">Notes</label>
            <textarea className="form-input" value={form.notes} onChange={set('notes')} rows={2} disabled={minimumPriceOnly} />
          </div>
        </div>
      </form>
    </ModalShell>
  );
}
