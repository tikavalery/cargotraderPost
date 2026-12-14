import { useMemo, useState, useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import AppShell from '../../layout/AppShell';
import AccountantReadOnlyNotice from '../../components/AccountantReadOnlyNotice';
import PurchasesTable from '../../components/purchasing/PurchasesTable';
import PurchaseViewModal from '../../components/purchasing/PurchaseViewModal';
import PurchaseDeleteModal from '../../components/purchasing/PurchaseDeleteModal';
import TablePagination from '../../components/common/TablePagination';
import { usePurchases } from '../../hooks/usePurchases';
import { useSuppliers } from '../../hooks/useSuppliers';
import { usePurchaseSelection } from '../../hooks/usePurchaseSelection';
import { useSyncedSearch } from '../../context/SearchContext';
import { useToast } from '../../context/ToastContext';
import { usePermissions } from '../../hooks/usePermissions';
import { useT } from '../../i18n/LanguageContext';
import { useGroupedLocations } from '../../hooks/useLocations';
import { CategoryFilterOptions } from '../../components/inventory/CategorySelectOptions';
import {
  DEFAULT_PURCHASE_SORT,
  PURCHASE_DATE_FILTERS,
  PURCHASE_SORT_OPTIONS,
  PURCHASE_STATUS_FILTERS
} from '../../constants/purchaseFilters';
import {
  exportPurchasesCsv,
  printPurchasesReport,
  printSelectedPurchases
} from '../../utils/purchaseExport';

const BREADCRUMBS = [
  { label: 'CargoTrader', to: '/dashboard' },
  { label: 'Purchases', to: '/purchasing/all' },
  { label: 'All Purchases', current: true }
];

export default function AllPurchasesPage() {
  const t = useT();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const supplierFilter = searchParams.get('supplier') || '';
  const { showToast } = useToast();
  const { canManagePurchases, canViewPriceRange, isOperationsReadOnly } = usePermissions();
  const canManage = canManagePurchases && !isOperationsReadOnly;
  const { search, setSearch } = useSyncedSearch();
  const { suppliers } = useSuppliers();
  const { groups: locationGroups } = useGroupedLocations();
  const [category, setCategory] = useState('');
  const [location, setLocation] = useState('');
  const [status, setStatus] = useState('');
  const [datePreset, setDatePreset] = useState('all');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [sort, setSort] = useState(DEFAULT_PURCHASE_SORT);
  const [querySearch, setQuerySearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const { purchases, loading, error, bulkDelete, pagination } = usePurchases({
    supplierId: supplierFilter || undefined,
    search: querySearch,
    category,
    location,
    status,
    sort,
    datePreset,
    customFrom,
    customTo,
    page,
    limit: pageSize
  });
  const [viewId, setViewId] = useState(null);
  const [viewPreview, setViewPreview] = useState(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteSaving, setDeleteSaving] = useState(false);

  useEffect(() => {
    const id = setTimeout(() => setQuerySearch(search.trim()), 300);
    return () => clearTimeout(id);
  }, [search]);

  useEffect(() => {
    setPage(1);
  }, [supplierFilter, querySearch, category, location, status, datePreset, customFrom, customTo, sort]);

  const supplierOptions = useMemo(
    () => [...suppliers].sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''))),
    [suppliers]
  );
  const sortValue = PURCHASE_SORT_OPTIONS.some((opt) => opt.value === sort) ? sort : DEFAULT_PURCHASE_SORT;
  const filtersActive =
    Boolean(supplierFilter || category || location || status || querySearch) ||
    datePreset !== 'all' ||
    sortValue !== DEFAULT_PURCHASE_SORT;
  const selection = usePurchaseSelection(purchases);

  useEffect(() => {
    selection.clearSelection();
  }, [supplierFilter, querySearch, category, location, status, datePreset, customFrom, customTo, sort]);

  const openView = (purchase) => {
    setViewPreview(purchase);
    setViewId(purchase.selectId || purchase.id);
  };

  const handleExportAll = () => {
    if (!purchases.length) {
      showToast('No purchases to export');
      return;
    }
    const ok = exportPurchasesCsv(purchases, {
      filename: `purchases-all-${purchases.length}.csv`,
      includePriceRange: canViewPriceRange
    });
    if (ok) showToast(`Exported ${purchases.length} purchase(s)`, 'success');
  };

  const handlePrintReport = () => {
    if (!purchases.length) {
      showToast('No purchases to print');
      return;
    }
    const ok = printPurchasesReport(purchases, { title: 'Purchase Report', includePriceRange: canViewPriceRange });
    if (!ok) showToast('Allow pop-ups to print the purchase report');
  };

  const handleExportSelected = () => {
    if (!selection.count) {
      showToast('Select purchases to export');
      return;
    }
    const ok = exportPurchasesCsv(selection.selectedRows, {
      filename: `purchases-selected-${selection.count}.csv`,
      includePriceRange: canViewPriceRange
    });
    if (ok) showToast(`Exported ${selection.count} selected purchase(s)`, 'success');
  };

  const handlePrintSelected = () => {
    if (!selection.count) {
      showToast('Select purchases to print');
      return;
    }
    const ok = printSelectedPurchases(selection.selectedRows, { includePriceRange: canViewPriceRange });
    if (!ok) showToast('Allow pop-ups to print selected purchases');
  };

  const handleBulkEdit = () => {
    if (selection.count !== 1) {
      showToast('Select exactly one purchase to edit');
      return;
    }
    const id = selection.firstSelectedId();
    if (id) navigate(`/purchasing/new?edit=${encodeURIComponent(id)}`);
  };

  const deleteLines = selection.selectedRows.map((row) => ({
    id: row.selectId || row.id,
    name: row.itemName || 'Purchase',
    sku: row.sku || '',
    supplier: row.supplier?.name || row.supplierName || '',
    qty: row.quantity ?? 0,
    status: row.status || ''
  }));

  const handleBulkDelete = () => {
    if (!selection.count || deleteSaving) return;
    setDeleteOpen(true);
  };

  const handleDeleteConfirm = async ({ reason, note, ids }) => {
    if (!ids.length) return;
    setDeleteSaving(true);
    try {
      const deleted = await bulkDelete(ids, { reason, note });
      selection.clearSelection();
      setDeleteOpen(false);
      showToast(
        deleted === 1 ? t('Purchase deleted') : t('{count} purchases deleted', { count: deleted }),
        'success'
      );
    } catch (e) {
      showToast(t(e.response?.data?.message || 'Failed to delete purchases'));
    } finally {
      setDeleteSaving(false);
    }
  };

  const closeView = () => {
    setViewId(null);
    setViewPreview(null);
  };

  const setSupplierFilter = (supplierId) => {
    const next = new URLSearchParams(searchParams);
    if (supplierId) next.set('supplier', supplierId);
    else next.delete('supplier');
    setSearchParams(next, { replace: true });
  };

  const clearFilters = () => {
    setSupplierFilter('');
    setSearch('');
    setCategory('');
    setLocation('');
    setStatus('');
    setDatePreset('all');
    setCustomFrom('');
    setCustomTo('');
    setSort(DEFAULT_PURCHASE_SORT);
    selection.clearSelection();
  };

  return (
    <AppShell
      className="app-shell--all-purchases"
      searchPlaceholder="Search purchases, items, SKU…"
      breadcrumbs={BREADCRUMBS}
    >
      <div className="content pur-all-page">
        <div className="page-header pur-all-header">
          <div>
            <h1>All Purchases</h1>
            <p className="page-sub">Full purchase records with all inventory form fields</p>
          </div>
          <div className="header-btns">
            <button
              type="button"
              className="btn-secondary"
              onClick={handleExportAll}
              title="Export All Purchases"
              aria-label="Export All Purchases"
            >
              <i className="fas fa-file-excel" />
              <span className="pur-chrome-label">Export All Purchases</span>
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={handlePrintReport}
              title="Print Purchase Report"
              aria-label="Print Purchase Report"
            >
              <i className="fas fa-print" />
              <span className="pur-chrome-label">Print Purchase Report</span>
            </button>
            <Link
              to="/purchasing/suppliers"
              className="btn-secondary"
              title="Suppliers"
              aria-label="Suppliers"
            >
              <i className="fas fa-address-book" />
              <span className="pur-chrome-label">Suppliers</span>
            </Link>
            {canManage ? (
              <Link
                to="/purchasing/new"
                className="btn-add"
                title="New Purchase"
                aria-label="New Purchase"
              >
                <i className="fas fa-plus" />
                <span className="pur-chrome-label">New Purchase</span>
              </Link>
            ) : null}
          </div>
        </div>

        <AccountantReadOnlyNotice module="purchases" />

        <div className="toolbar inv-action-bar pur-filters">
          <select
            className="filter-select"
            value={supplierFilter}
            aria-label={t('All suppliers')}
            onChange={(e) => setSupplierFilter(e.target.value)}
          >
            <option value="">{t('All suppliers')}</option>
            {supplierFilter && !supplierOptions.some((s) => s.supplierId === supplierFilter) ? (
              <option value={supplierFilter}>{supplierFilter}</option>
            ) : null}
            {supplierOptions.map((supplier) => (
              <option key={supplier.supplierId || supplier.id} value={supplier.supplierId}>
                {supplier.name}
              </option>
            ))}
          </select>
          <select
            className="filter-select"
            value={category}
            aria-label={t('All Categories')}
            onChange={(e) => setCategory(e.target.value)}
          >
            <CategoryFilterOptions allLabel="All Categories" />
          </select>
          <select
            className="filter-select"
            value={location}
            aria-label={t('All Locations')}
            onChange={(e) => setLocation(e.target.value)}
          >
            <option value="">{t('All Locations')}</option>
            {location && !locationGroups.some((group) => group.items.some((item) => item.name === location)) ? (
              <option value={location}>{location}</option>
            ) : null}
            {locationGroups.map((group) =>
              group.label ? (
                <optgroup key={group.label} label={t(group.label)}>
                  {group.items.map((item) => (
                    <option key={`${group.label}-${item.name}`} value={item.name}>
                      {item.name}
                    </option>
                  ))}
                </optgroup>
              ) : (
                group.items.map((item) => (
                  <option key={item.name} value={item.name}>
                    {item.name}
                  </option>
                ))
              )
            )}
          </select>
          <select
            className="filter-select"
            value={status}
            aria-label={t('All record statuses')}
            onChange={(e) => setStatus(e.target.value)}
          >
            {PURCHASE_STATUS_FILTERS.map((opt) => (
              <option key={opt.value || 'all-status'} value={opt.value}>
                {t(opt.label)}
              </option>
            ))}
          </select>
          <select
            className="filter-select"
            value={datePreset}
            aria-label={t('Date range')}
            onChange={(e) => setDatePreset(e.target.value)}
          >
            {PURCHASE_DATE_FILTERS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {t(opt.label)}
              </option>
            ))}
          </select>
          {datePreset === 'custom' && (
            <>
              <input
                type="date"
                className="filter-select txn-date-input"
                value={customFrom}
                max={customTo || undefined}
                onChange={(e) => setCustomFrom(e.target.value)}
                aria-label={t('Start date')}
              />
              <input
                type="date"
                className="filter-select txn-date-input"
                value={customTo}
                min={customFrom || undefined}
                onChange={(e) => setCustomTo(e.target.value)}
                aria-label={t('End date')}
              />
            </>
          )}
          <label className="inv-sort-control">
            <span className="inv-sort-label">{t('Sort by')}</span>
            <select
              className="filter-select inv-sort-select"
              value={sortValue}
              aria-label={t('Sort by')}
              onChange={(e) => setSort(e.target.value)}
            >
              {PURCHASE_SORT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {t(opt.label)}
                </option>
              ))}
            </select>
          </label>
          {filtersActive ? (
            <button type="button" className="link-btn pur-clear-filters" onClick={clearFilters}>
              {t('Clear filters')}
            </button>
          ) : null}
        </div>

        <PurchasesTable
          rows={purchases}
          emptyMessage={filtersActive ? 'No purchases match these filters' : 'No purchases recorded yet'}
          loading={loading}
          error={error}
          selection={selection}
          onRowClick={openView}
          onExportSelected={handleExportSelected}
          onPrintSelected={handlePrintSelected}
          onBulkEdit={canManage ? handleBulkEdit : undefined}
          onBulkDelete={canManage ? handleBulkDelete : undefined}
          readOnly={!canManage}
        />
        <TablePagination
          page={pagination.page || page}
          pages={pagination.pages || 1}
          total={pagination.total ?? purchases.length}
          pageSize={pagination.pageSize || pageSize}
          onPage={setPage}
          onPageSize={(size) => { setPageSize(size); setPage(1); }}
          noun="purchases"
          disabled={loading}
        />
      </div>

      <PurchaseViewModal
        open={Boolean(viewId)}
        purchaseId={viewId}
        preview={viewPreview}
        onClose={closeView}
        canEdit={canManage}
      />
      {canManage ? (
        <PurchaseDeleteModal
          open={deleteOpen}
          lines={deleteLines}
          saving={deleteSaving}
          onClose={() => {
            if (!deleteSaving) setDeleteOpen(false);
          }}
          onConfirm={handleDeleteConfirm}
        />
      ) : null}
    </AppShell>
  );
}
