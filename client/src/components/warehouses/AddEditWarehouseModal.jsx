import { useEffect, useState } from 'react';
import ModalPortal from '../common/ModalPortal';
import { useBackdropDismiss } from '../common/useBackdropDismiss';

const EMPTY_EMPLOYEE = { name: '', title: '', phone: '' };

const EMPTY = {
  name: '',
  address: '',
  country: '',
  capacityM3: 200,
  manager: '',
  phone: '',
  employees: [{ ...EMPTY_EMPLOYEE }]
};

function employeesFromWarehouse(warehouse) {
  const rows = Array.isArray(warehouse?.employees) ? warehouse.employees : [];
  const cleaned = rows.map((row) => ({
    name: row?.name || '',
    title: row?.title || '',
    phone: row?.phone || ''
  }));
  return cleaned.length ? cleaned : [{ ...EMPTY_EMPLOYEE }];
}

export default function AddEditWarehouseModal({ open, warehouse, onClose, onSave, saving }) {
  const [form, setForm] = useState(EMPTY);
  const isEdit = Boolean(warehouse);
  const dismissBackdrop = useBackdropDismiss(onClose, { disabled: saving });
  const warehouseId = warehouse?.id || warehouse?._id || '';

  useEffect(() => {
    if (!open) return;
    if (warehouse) {
      setForm({
        name: warehouse.name || '',
        address: warehouse.address || '',
        country: warehouse.country || '',
        capacityM3: warehouse.capacityM3 || 200,
        manager: warehouse.manager === '—' ? '' : warehouse.manager || '',
        phone: warehouse.phone || '',
        employees: employeesFromWarehouse(warehouse)
      });
    } else {
      setForm({ ...EMPTY, employees: [{ ...EMPTY_EMPLOYEE }] });
    }
    // Seed once when the dialog opens. A new warehouse object on later renders must not wipe typed fields.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, warehouseId]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const updateEmployee = (index, key, value) => {
    setForm((current) => ({
      ...current,
      employees: current.employees.map((row, i) => (i === index ? { ...row, [key]: value } : row))
    }));
  };

  const addEmployee = () => {
    setForm((current) => ({
      ...current,
      employees: [...current.employees, { ...EMPTY_EMPLOYEE }]
    }));
  };

  const removeEmployee = (index) => {
    setForm((current) => {
      const next = current.employees.filter((_, i) => i !== index);
      return { ...current, employees: next.length ? next : [{ ...EMPTY_EMPLOYEE }] };
    });
  };

  return (
    <ModalPortal>
      <div className="wh-modal-overlay open" {...dismissBackdrop} role="presentation">
        <div
          className="wh-modal wh-modal-lg"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          role="dialog"
          aria-modal="true"
        >
          <div className="wh-modal-header">
            <div>
              <div className="wh-modal-title">{isEdit ? 'Edit Warehouse' : 'Add New Warehouse'}</div>
              <div className="wh-modal-sub">{isEdit ? 'Update warehouse details' : 'Register a new storage location'}</div>
            </div>
            <button type="button" className="wh-modal-close" onClick={onClose} aria-label="Close">
              <i className="fas fa-times" />
            </button>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onSave({
                ...form,
                employees: form.employees.filter((row) => row.name.trim() || row.title.trim() || row.phone.trim())
              });
            }}
          >
            <div className="wh-modal-body">
              <label className="form-label">Warehouse Name *</label>
              <input className="form-input" placeholder="Warehouse E — Kribi Depot" value={form.name} onChange={set('name')} required />
              <label className="form-label">Address</label>
              <input className="form-input" placeholder="Street, City" value={form.address} onChange={set('address')} />
              {!isEdit && (
                <>
                  <label className="form-label">Country *</label>
                  <input
                    className="form-input"
                    placeholder="Cameroon"
                    value={form.country}
                    onChange={set('country')}
                    required
                  />
                </>
              )}
              <div className="form-grid-2">
                <div>
                  <label className="form-label">Capacity (m³)</label>
                  <input type="number" min="50" className="form-input" value={form.capacityM3} onChange={set('capacityM3')} />
                </div>
                <div>
                  <label className="form-label">Manager</label>
                  <input className="form-input" value={form.manager} onChange={set('manager')} />
                </div>
              </div>
              <label className="form-label">Phone</label>
              <input className="form-input" placeholder="+237 …" value={form.phone} onChange={set('phone')} />
              <div className="store-staff-block">
                <div className="store-staff-head">
                  <label className="form-label">Employees</label>
                  <button type="button" className="store-staff-add" onClick={addEmployee}>
                    <i className="fas fa-plus" /> Add employee
                  </button>
                </div>
                <div className="store-staff-list">
                  {form.employees.map((employee, index) => (
                    <div className="store-staff-row" key={index}>
                      <input
                        className="form-input"
                        placeholder="Name"
                        value={employee.name}
                        onChange={(e) => updateEmployee(index, 'name', e.target.value)}
                        aria-label={`Employee ${index + 1} name`}
                      />
                      <input
                        className="form-input"
                        placeholder="Title"
                        value={employee.title}
                        onChange={(e) => updateEmployee(index, 'title', e.target.value)}
                        aria-label={`Employee ${index + 1} title`}
                      />
                      <input
                        className="form-input"
                        placeholder="Phone"
                        value={employee.phone}
                        onChange={(e) => updateEmployee(index, 'phone', e.target.value)}
                        aria-label={`Employee ${index + 1} phone`}
                      />
                      <button
                        type="button"
                        className="icon-action-btn danger"
                        title="Remove employee"
                        aria-label="Remove employee"
                        onClick={() => removeEmployee(index)}
                      >
                        <i className="fas fa-times" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <div className="wh-modal-footer">
              <button type="button" className="btn-ghost" onClick={onClose} disabled={saving}>Cancel</button>
              <button type="submit" className="btn-primary-green" disabled={saving}>
                {saving ? (
                  <>
                    <i className="fas fa-spinner fa-spin" /> Saving…
                  </>
                ) : (
                  <>
                    <i className="fas fa-check" /> {isEdit ? 'Save Changes' : 'Save Warehouse'}
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}
