import { useEffect, useMemo, useState } from 'react';
import ModalPortal from '../common/ModalPortal';
import { warehousesApi } from '../../api';

function rowKey(row) {
  return String(row?._id || row?.id || row?.sku || '');
}

export default function AddShipmentItemsModal({
  open,
  shipmentId,
  warehouses = [],
  onClose,
  onAdded,
  showToast
}) {
  const [warehouseId, setWarehouseId] = useState('');
  const [search, setSearch] = useState('');
  const [searchDebounced, setSearchDebounced] = useState('');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [qtyById, setQtyById] = useState({});
  const [selected, setSelected] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSearch('');
    setSearchDebounced('');
    setRows([]);
    setQtyById({});
    setSelected({});
    setWarehouseId(warehouses.length === 1 ? (warehouses[0].warehouseId || warehouses[0].id || '') : '');
  }, [open, warehouses]);

  useEffect(() => {
    if (!open) return undefined;
    const id = setTimeout(() => setSearchDebounced(search.trim()), 300);
    return () => clearTimeout(id);
  }, [open, search]);

  useEffect(() => {
    if (!open || !warehouseId) {
      setRows([]);
      return undefined;
    }
    let cancelled = false;
    setLoading(true);
    warehousesApi.stock(warehouseId, { search: searchDebounced || undefined, limit: 100, page: 1 })
      .then((res) => {
        if (cancelled) return;
        const list = (res.data?.data || []).filter((row) => Number(row.qty) > 0);
        setRows(list);
        setQtyById((prev) => {
          const next = { ...prev };
          list.forEach((row) => {
            const key = rowKey(row);
            if (key && next[key] == null) next[key] = 1;
          });
          return next;
        });
      })
      .catch((err) => {
        if (!cancelled) {
          setRows([]);
          showToast?.(err.response?.data?.message || 'Could not load warehouse stock');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, warehouseId, searchDebounced, showToast]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const chosen = useMemo(
    () => rows.filter((row) => selected[rowKey(row)]),
    [rows, selected]
  );

  if (!open) return null;

  const setLineQty = (key, available, value) => {
    const n = parseInt(value, 10);
    if (!Number.isFinite(n)) {
      setQtyById((prev) => ({ ...prev, [key]: '' }));
      return;
    }
    setQtyById((prev) => ({ ...prev, [key]: Math.min(available, Math.max(1, n)) }));
  };

  const handleAdd = async () => {
    if (!shipmentId || !warehouseId || !chosen.length || saving) return;
    const items = chosen.map((row) => {
      const key = rowKey(row);
      const available = Math.max(1, Number(row.qty) || 1);
      const raw = Number(qtyById[key]);
      const qty = Number.isFinite(raw) ? Math.min(available, Math.max(1, Math.floor(raw))) : 1;
      return { itemId: String(row._id || row.id), qty };
    }).filter((line) => line.itemId);
    if (!items.length) return;
    setSaving(true);
    try {
      const res = await warehousesApi.transfer({
        sourceType: 'warehouse',
        fromWarehouseId: warehouseId,
        destinationType: 'shipment',
        toDestinationId: shipmentId,
        items,
        itemIds: items.map((line) => line.itemId)
      });
      showToast?.(res.data?.message || 'Items added to the shipment', 'success');
      onAdded?.();
      onClose?.();
    } catch (err) {
      showToast?.(err.response?.data?.message || 'Could not add items to the shipment');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalPortal>
      <div className="wh-modal-overlay open transfer-modal-overlay" onClick={onClose} role="presentation">
        <div
          className="wh-modal wh-modal-lg transfer-modal"
          onClick={(e) => e.stopPropagation()}
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-shipment-items-title"
        >
          <div className="wh-modal-header">
            <div className="wh-modal-header-text">
              <div className="wh-modal-title" id="add-shipment-items-title">Add items</div>
              <div className="wh-modal-sub">Load stock from an assigned warehouse onto {shipmentId}</div>
            </div>
            <button type="button" className="wh-modal-close" onClick={onClose} aria-label="Close">
              <i className="fas fa-times" />
            </button>
          </div>
          <div className="wh-modal-body">
            <div className="transfer-from" style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
              <label className="inv-sort-control">
                <span className="inv-sort-label">Warehouse</span>
                <select
                  className="table-filter-select"
                  value={warehouseId}
                  onChange={(e) => {
                    setWarehouseId(e.target.value);
                    setSelected({});
                  }}
                  aria-label="Source warehouse"
                >
                  <option value="">Select warehouse</option>
                  {warehouses.map((wh) => {
                    const id = wh.warehouseId || wh.id;
                    return (
                      <option key={id} value={id}>
                        {wh.flag ? `${wh.flag} ` : ''}{wh.name}
                      </option>
                    );
                  })}
                </select>
              </label>
              <label className="inv-sort-control" style={{ flex: 1, minWidth: 180 }}>
                <span className="inv-sort-label">Search</span>
                <input
                  className="table-filter-select"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Name or SKU"
                  aria-label="Search warehouse stock"
                />
              </label>
            </div>
            {!warehouses.length ? (
              <p className="xfer-empty-dest">No warehouses assigned.</p>
            ) : loading ? (
              <p style={{ color: 'var(--text-light)', textAlign: 'center', padding: 24 }}>
                <i className="fas fa-spinner fa-spin" /> Loading stock…
              </p>
            ) : !warehouseId ? (
              <p className="xfer-empty-dest">Choose a warehouse to see its stock.</p>
            ) : !rows.length ? (
              <p className="xfer-empty-dest">No stock in this warehouse matches the search.</p>
            ) : (
              <div className="ship-table-wrapper" style={{ marginTop: 12 }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th />
                      <th>Item</th>
                      <th>SKU</th>
                      <th>Available</th>
                      <th>Qty to add</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => {
                      const key = rowKey(row);
                      const available = Math.max(0, Number(row.qty) || 0);
                      return (
                        <tr key={key}>
                          <td>
                            <input
                              type="checkbox"
                              checked={Boolean(selected[key])}
                              onChange={() => setSelected((prev) => ({ ...prev, [key]: !prev[key] }))}
                              aria-label={`Select ${row.name || row.sku}`}
                            />
                          </td>
                          <td>{row.name}</td>
                          <td>{row.sku || '—'}</td>
                          <td>{available}</td>
                          <td>
                            <input
                              type="number"
                              min="1"
                              max={available || undefined}
                              value={qtyById[key] ?? 1}
                              disabled={!selected[key]}
                              onChange={(e) => setLineQty(key, available, e.target.value)}
                              aria-label={`Quantity to add for ${row.name || row.sku}`}
                              style={{ width: 72 }}
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
          <div className="wh-modal-footer">
            <button type="button" className="btn-ghost" onClick={onClose} disabled={saving}>Cancel</button>
            <button
              type="button"
              className="btn-primary-orange"
              onClick={handleAdd}
              disabled={saving || !chosen.length || !warehouseId}
            >
              <i className={`fas ${saving ? 'fa-spinner fa-spin' : 'fa-plus'}`} />
              {saving ? 'Adding…' : `Add ${chosen.length || ''}`.trim()}
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
