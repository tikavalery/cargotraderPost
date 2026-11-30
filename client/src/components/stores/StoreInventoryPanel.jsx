import { useMemo, useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { formatXaf } from '../../utils/format';
import { storeStatusBadgeClass } from '../../utils/utilizationColors';
import { usePurchaseSelection } from '../../hooks/usePurchaseSelection';
import { useStoreInventory } from '../../hooks/useStoreInventory';
import { useStoreLogs } from '../../hooks/useStoreLogs';
import { useToast } from '../../context/ToastContext';
import { CategoryFilterOptions } from '../../theme/inventoryConstants';
import { categoryLabel } from '../../constants/categories';
import { inventorySortOptions } from '../../constants/inventorySort';
import { UNGROUPED_FILTER } from '../../hooks/useInventory';
import { usePermissions } from '../../hooks/usePermissions';
import {
  exportInventoryCsv,
  printInventoryLabels,
  printInventoryReport
} from '../../utils/inventoryExport';
import { inventoryItemsApi } from '../../api';
import { emitInventoryChanged } from '../../utils/inventoryEvents';
import { useT } from '../../i18n/LanguageContext';
import ItemPhotoCell from '../inventory/ItemPhotoCell';
import Td from '../common/Td';
import MobileSelectAllBar from '../common/MobileSelectAllBar';
import TablePagination from '../common/TablePagination';
import StockBulkSelectionBar from '../common/StockBulkSelectionBar';

const TAB_DEFS = [
  { id: 'stock', label: 'Stock List', icon: 'fa-boxes' },
  { id: 'log', label: 'Inbound/Outbound Log', icon: 'fa-history' }
];

export default function StoreInventoryPanel({
  storeId,
  onViewItem,
  onTransfer,
  canTransfer = false,
  canDelete = false,
  transferTick = 0,
  onDeleted
}) {
  const t = useT();
  const { showToast } = useToast();
  const { canViewCost } = usePermissions();
  const [tab, setTab] = useState('stock');
  const [category, setCategory] = useState('');
  const [group, setGroup] = useState('');
  const [sort, setSort] = useState('updated-desc');
  const [stockSearch, setStockSearch] = useState('');
  const [searchDebounced, setSearchDebounced] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const sortOptions = inventorySortOptions({ includeCost: canViewCost, includeLocation: false });

  useEffect(() => {
    const id = setTimeout(() => setSearchDebounced(stockSearch.trim()), 300);
    return () => clearTimeout(id);
  }, [stockSearch]);

  useEffect(() => {
    setPage(1);
  }, [category, group, sort, searchDebounced, storeId]);

  const { items, groups, store, pagination, loading, error, refetch } = useStoreInventory(storeId, {
    category,
    group,
    sort,
    search: searchDebounced,
    page,
    limit: pageSize,
    paginated: true
  });
  const { logs, loading: logsLoading } = useStoreLogs(storeId);

  const stockRows = useMemo(
    () => items.map((r) => ({ ...r, selectId: r._id || r.id })),
    [items]
  );

  const selection = usePurchaseSelection(stockRows);
  const addressLine = store?.address || store?.city || '—';

  useEffect(() => {
    if (transferTick > 0) selection.clearSelection();
  }, [transferTick]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setTab('stock');
    setCategory('');
    setGroup('');
    setSort('updated-desc');
    setStockSearch('');
    setSearchDebounced('');
    setPage(1);
    setPageSize(25);
    selection.clearSelection();
  }, [storeId]); // eslint-disable-line react-hooks/exhaustive-deps

  const tabCount = (id) => {
    if (id === 'stock') return pagination.total ?? items.length;
    return logs.length;
  };

  const openTransfer = (rows = selection.selectedRows) => {
    if (!rows.length || !store) return;
    onTransfer?.(store, rows);
  };

  const openViewSelected = () => {
    const row = selection.selectedRows[0];
    if (row) onViewItem?.(row);
  };

  const handleExportAll = () => {
    if (!stockRows.length) {
      showToast('No items to export');
      return;
    }
    const slug = (store?.name || storeId || 'store').replace(/\s+/g, '-').toLowerCase();
    const ok = exportInventoryCsv(stockRows, {
      filename: `store-inventory-${slug}-${stockRows.length}.csv`
    });
    if (ok) showToast(`Exported ${stockRows.length} item(s)`, 'success');
  };

  const handlePrintReport = () => {
    if (!stockRows.length) {
      showToast('No items to print');
      return;
    }
    const ok = printInventoryReport(stockRows, {
      title: t('Store Inventory Report — {name}', {
        name: store?.name || t('Store')
      })
    });
    if (!ok) showToast('Allow pop-ups to print the store report');
  };

  const handleExportSelected = () => {
    if (!selection.count) {
      showToast('Select items to export');
      return;
    }
    const ok = exportInventoryCsv(selection.selectedRows, {
      filename: `store-inventory-selected-${selection.count}.csv`
    });
    if (ok) showToast(`Exported ${selection.count} selected item(s)`, 'success');
  };

  const handlePrintLabels = async () => {
    if (!selection.count) {
      showToast('Select items to print labels');
      return;
    }
    try {
      const ok = await printInventoryLabels(selection.selectedRows);
      if (!ok) showToast('Allow pop-ups to print labels');
    } catch {
      showToast('Could not generate labels');
    }
  };

  const handleDeleteSelected = async () => {
    if (!selection.count || !canDelete) return;
    if (
      !window.confirm(
        `Delete ${selection.count} selected item(s) from store inventory? This cannot be undone.`
      )
    ) {
      return;
    }
    try {
      const ids = selection.selectedRows.map((r) => r._id || r.id).filter(Boolean);
      await inventoryItemsApi.bulkDelete(ids);
      showToast(
        ids.length === 1 ? 'Item deleted' : `${ids.length} item(s) deleted`,
        'success'
      );
      selection.clearSelection();
      emitInventoryChanged();
      await refetch?.();
      onDeleted?.();
    } catch (e) {
      showToast(e.response?.data?.message || 'Delete failed');
    }
  };

  if (loading && !store) {
    return (
      <div className="store-inventory-panel">
        <div style={{ padding: 48, textAlign: 'center' }}>
          <i className="fas fa-spinner fa-spin" /> Loading store inventory…
        </div>
      </div>
    );
  }

  if (error && !store) {
    return (
      <div className="store-inventory-panel">
        <div style={{ padding: 48, textAlign: 'center', color: 'var(--danger)' }}>{error}</div>
      </div>
    );
  }

  if (!store) {
    return (
      <div className="store-inventory-panel">
        <div className="damage-empty">
          <i className="fas fa-store" />
          <div className="empty-title">Select a store</div>
          <div className="empty-sub">Choose a store from the navbar to view shelf inventory</div>
        </div>
      </div>
    );
  }

  return (
    <div className="store-inventory-panel">
      <div className="store-inv-chrome">
        <div className="fw-modal-summary">
          <div className="fw-modal-summary-left">
            <div className="fw-modal-wh-icon store-inv-icon">
              <span style={{ fontSize: 20 }}>{store.flag || store.icon || '🏪'}</span>
            </div>
            <div className="store-inv-identity">
              <div className="fw-modal-wh-name">{store.name}</div>
              <div className="fw-modal-wh-loc">
                {store.city ? `${store.city} · ` : ''}
                {addressLine}
              </div>
              <span className={`badge ${storeStatusBadgeClass(store.status)}`}>
                {store.status}
              </span>
            </div>
          </div>
        </div>

        <div className="fw-modal-tabs">
          <div className="fw-tab-row">
            {TAB_DEFS.map((tabDef) => (
              <button
                key={tabDef.id}
                type="button"
                className={`fw-tab-btn${tab === tabDef.id ? ' active' : ''}`}
                onClick={() => setTab(tabDef.id)}
                aria-current={tab === tabDef.id ? 'page' : undefined}
              >
                <i className={`fas ${tabDef.icon}`} /> {t(tabDef.label)}
                <span className="tab-count">{tabCount(tabDef.id)}</span>
              </button>
            ))}
          </div>
          <div className="fw-modal-tabs-right" />
        </div>

        <div className="header-btns store-inv-header-btns">
          <button
            type="button"
            className="btn-secondary store-inv-icon-btn"
            onClick={handleExportAll}
            title="Export Store Inventory"
            aria-label="Export Store Inventory"
          >
            <i className="fas fa-file-excel" />
          </button>
          <button
            type="button"
            className="btn-secondary store-inv-icon-btn"
            onClick={handlePrintReport}
            title="Print Store Report"
            aria-label="Print Store Report"
          >
            <i className="fas fa-print" />
          </button>
          <Link to="/stores" className="btn-secondary store-inv-banner-nav" title="All Stores" aria-label="All Stores">
            <i className="fas fa-store" />
            <span className="store-inv-chrome-label">All Stores</span>
          </Link>
          <Link
            to={storeId ? `/stores/pos?store=${encodeURIComponent(storeId)}` : '/stores/pos'}
            className="btn-add store-inv-banner-nav"
            title="Open POS"
            aria-label="Open POS"
          >
            <i className="fas fa-cash-register" />
            <span className="store-inv-chrome-label">Open POS</span>
          </Link>
        </div>
      </div>

      <div className="fw-modal-body">
        {tab === 'stock' && (
          <>
        <div className="toolbar inv-action-bar store-inv-filters">
          <div className="toolbar-search">
            <i className="fas fa-search search-icon" />
            <input
              type="search"
              placeholder={t('Filter items…')}
              value={stockSearch}
              onChange={(e) => setStockSearch(e.target.value)}
              aria-label={t('Filter items…')}
            />
          </div>
          <select
            className="filter-select"
            value={category}
            aria-label={t('All Categories')}
            onChange={(e) => setCategory(e.target.value)}
          >
            <CategoryFilterOptions allLabel={t('All Categories')} />
          </select>
          <select
            className="filter-select inv-group-filter"
            value={group}
            aria-label={t('Filter by Group')}
            onChange={(e) => setGroup(e.target.value)}
          >
            <option value="">{t('All Groups')}</option>
            <option value={UNGROUPED_FILTER}>{t('Ungrouped')}</option>
            {groups.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
          <label className="inv-sort-control">
            <span className="inv-sort-label">{t('Sort by')}</span>
            <select
              className="filter-select inv-sort-select"
              value={sortOptions.some((opt) => opt.value === sort) ? sort : 'updated-desc'}
              aria-label={t('Sort by')}
              onChange={(e) => setSort(e.target.value)}
            >
              {sortOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {t(opt.label)}
                </option>
              ))}
            </select>
          </label>
        </div>
        {selection.count > 0 && (
          <StockBulkSelectionBar
            count={selection.count}
            onClear={selection.clearSelection}
            actions={[
              {
                key: 'export',
                icon: 'fa-download',
                label: 'Export Selected',
                shortLabel: 'Export',
                onClick: handleExportSelected
              },
              {
                key: 'transfer',
                icon: 'fa-exchange-alt',
                label: 'Transfer Selected',
                shortLabel: 'Transfer',
                onClick: () => openTransfer(),
                hidden: !canTransfer
              },
              {
                key: 'labels',
                icon: 'fa-tags',
                label: 'Print Labels',
                shortLabel: 'Labels',
                onClick: handlePrintLabels
              },
              {
                key: 'view',
                icon: 'fa-eye',
                label: 'View',
                onClick: openViewSelected,
                hidden: selection.count !== 1
              },
              {
                key: 'delete',
                icon: 'fa-trash',
                label: 'Delete Selected',
                shortLabel: 'Delete',
                onClick: handleDeleteSelected,
                danger: true,
                hidden: !canDelete
              }
            ]}
          />
        )}

        {error && <p style={{ color: 'var(--danger)', marginBottom: 12 }}>{error}</p>}

        <div className="fw-table-card">
          <div className="table-scroll-x">
            <MobileSelectAllBar
              checked={selection.allVisibleSelected && stockRows.length > 0}
              indeterminate={selection.someVisibleSelected}
              onChange={() => selection.toggleAll(selection.visibleIds)}
              disabled={!stockRows.length}
              countLabel={stockRows.length ? `${stockRows.length} item${stockRows.length !== 1 ? 's' : ''}` : ''}
            />
            <table className="stock-table at-responsive-table wh-stock-table">
              <colgroup>
                <col className="wh-stock-col-check" />
                <col className="wh-stock-col-photo" />
                <col className="wh-stock-col-name" />
                <col className="wh-stock-col-sku" />
                <col className="wh-stock-col-category" />
                <col className="wh-stock-col-qty" />
                <col className="wh-stock-col-price" />
                <col className="wh-stock-col-price" />
                <col className="wh-stock-col-date" />
                <col className="wh-stock-col-actions" />
              </colgroup>
              <thead>
                <tr>
                  <th className="wh-stock-check-cell">
                    <input
                      type="checkbox"
                      checked={selection.allVisibleSelected && stockRows.length > 0}
                      ref={(el) => {
                        if (el) el.indeterminate = selection.someVisibleSelected;
                      }}
                      onChange={() => selection.toggleAll(selection.visibleIds)}
                      aria-label="Select all"
                    />
                  </th>
                  <th className="wh-stock-photo-cell">{t('Photo')}</th>
                  <th className="wh-stock-name-cell">{t('Item Name')}</th>
                  <th>{t('SKU')}</th>
                  <th>{t('Category')}</th>
                  <th>{t('Qty')}</th>
                  <th>{t('Purchase Price')}</th>
                  <th>{t('Target Price')}</th>
                  <th>{t('Purchased')}</th>
                  <th>{t('Actions')}</th>
                </tr>
              </thead>
              <tbody>
                {!stockRows.length && !loading && (
                  <tr>
                    <td colSpan={10} style={{ textAlign: 'center', padding: 32, color: 'var(--text-light)' }}>
                      {category || group || searchDebounced
                        ? t('No items match these filters.')
                        : 'No items on this store shelf yet — transfer stock from a warehouse'}
                    </td>
                  </tr>
                )}
                {loading && !stockRows.length && (
                  <tr>
                    <td colSpan={10} style={{ textAlign: 'center', padding: 32, color: 'var(--text-light)' }}>
                      <i className="fas fa-spinner fa-spin" /> Loading…
                    </td>
                  </tr>
                )}
                {stockRows.map((row) => {
                  const sid = row.selectId;
                  const selected = selection.selectedIds.has(sid);
                  return (
                    <tr
                      key={sid}
                      className={selected ? 'selected-row' : ''}
                      onClick={() => selection.toggleRow(sid)}
                    >
                      <Td label="" hideLabel className="wh-stock-check-cell" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={selected}
                          onChange={() => selection.toggleRow(sid)}
                        />
                      </Td>
                      <Td label="Photo" hideLabel className="wh-stock-photo-cell">
                        <ItemPhotoCell photos={row.photos} category={row.category} size={32} />
                      </Td>
                      <Td label="Item Name" className="item-name wh-stock-name-cell" title={row.name}>
                        {row.name}
                      </Td>
                      <Td label="SKU" className="sku-code">
                        {row.sku}
                      </Td>
                      <Td label="Category">
                        <span className="cat-chip">{categoryLabel(row.category, t) || '—'}</span>
                      </Td>
                      <Td label="Qty">{row.qty}</Td>
                      <Td label="Purchase Price" className="val-cell">
                        {formatXaf(row.purchasePrice)}
                      </Td>
                      <Td label="Target Price" className="val-cell">
                        {formatXaf(row.targetPrice)}
                      </Td>
                      <Td label="Purchased">{row.purchaseDate || '—'}</Td>
                      <Td label="Actions" className="at-card-actions" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          className="btn-action-icon"
                          title="View"
                          onClick={() => onViewItem?.(row)}
                        >
                          <i className="fas fa-eye" />
                        </button>
                        {canTransfer && (
                          <button
                            type="button"
                            className="btn-action-icon"
                            title="Transfer stock"
                            onClick={() => openTransfer([row])}
                          >
                            <i className="fas fa-exchange-alt" />
                          </button>
                        )}
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <TablePagination
            page={pagination.page || page}
            pages={pagination.pages || 1}
            total={pagination.total ?? stockRows.length}
            pageSize={pagination.pageSize || pageSize}
            onPage={setPage}
            onPageSize={(size) => {
              setPageSize(size);
              setPage(1);
            }}
            noun="items"
            disabled={loading}
          />
        </div>
          </>
        )}

        {tab === 'log' && (
          <div>
            <div className="stock-toolbar">
              <span className="stock-view-hint">
                {t('Inbound and outbound movements for {name}').replace('{name}', store.name)}
              </span>
            </div>
            {logsLoading && !logs.length ? (
              <div style={{ padding: 32, textAlign: 'center', color: 'var(--text-light)' }}>
                <i className="fas fa-spinner fa-spin" /> Loading log…
              </div>
            ) : !logs.length ? (
              <div className="damage-empty">
                <i className="fas fa-history" />
                <div className="empty-title">No activity logged yet</div>
                <div className="empty-sub">Transfers and POS sales will appear in this log</div>
              </div>
            ) : (
              logs.map((log) => (
                <div key={log._id} className="log-entry">
                  <div className={`log-icon ${log.type}`}>
                    <i className={`fas fa-arrow-${log.type === 'inbound' ? 'down' : 'up'}`} />
                  </div>
                  <div className="log-info">
                    <div className="log-desc">{log.desc}</div>
                    <div className="log-meta">
                      <span>{log.date}</span>
                      <span>{log.user}</span>
                      <span>{log.source}</span>
                    </div>
                  </div>
                  <div className="log-right">
                    <div className={`log-qty ${log.type}`}>
                      {log.type === 'inbound' ? '+' : '-'}
                      {log.qty}
                    </div>
                    <div className="log-date">{log.ago}</div>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}
