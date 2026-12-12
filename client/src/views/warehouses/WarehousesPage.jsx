import { useMemo, useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { usePermissions } from '../../hooks/usePermissions';
import { useWarehouseWorker, warehouseKey, warehouseMatches } from '../../context/WarehouseWorkerContext';
import WarehouseWorkerNotice from '../../components/WarehouseWorkerNotice';
import AccountantReadOnlyNotice from '../../components/AccountantReadOnlyNotice';
import { useToast } from '../../context/ToastContext';
import { useT } from '../../i18n/LanguageContext';
import AppShell from '../../layout/AppShell';
import { warehousesApi } from '../../api';
import { useWarehouses } from '../../hooks/useWarehouses';
import { useStores } from '../../hooks/useStores';
import { storesApi } from '../../services/posApi';
import { warehouseTransferDestinations } from '../../utils/permissions';
import { useShipments } from '../../hooks/useShipments';
import { useWarehouseDetail } from '../../hooks/useWarehouseDetail';
import { DEFAULT_INVENTORY_SORT } from '../../constants/inventorySort';
import { emitInventoryChanged } from '../../utils/inventoryEvents';
import { exportWarehousesCsv } from '../../utils/warehouseExport';
import WarehouseGrid from '../../components/warehouses/WarehouseGrid';
import AddEditWarehouseModal from '../../components/warehouses/AddEditWarehouseModal';
import WarehouseDetailPanel from '../../components/warehouses/WarehouseDetailPanel';
import TransferModal from '../../components/warehouses/TransferModal';
import WarehouseLimitBanner from '../../components/plan/WarehouseLimitBanner';
import { usePlanUsage } from '../../hooks/usePlanUsage';
import { showPlanLimit } from '../../utils/planLimitNotice';

const BREADCRUMBS = [
  { label: 'CargoTrader', to: '/dashboard' },
  { label: 'Warehouses', current: true }
];

export default function WarehousesPage() {
  const t = useT();
  const { user } = useAuth();
  const { canManageWarehouses, canManageInventory, canAdjustInventory, canPickWarehouse, canViewStores, canViewShipments, role } = usePermissions();
  const canEditStock = canManageInventory || canAdjustInventory;
  const canTransferStock = canManageInventory || canAdjustInventory || canPickWarehouse;
  const warehouseCtx = useWarehouseWorker();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const receiveForStoreId = searchParams.get('receiveFor') || '';
  const { warehouses, meta, loading, error, refetch } = useWarehouses();
  const {
    warehouseLimit,
    atWarehouseLimit,
    reload: reloadUsage
  } = usePlanUsage();
  const { stores: listedStores, refetch: refetchStores } = useStores({ lite: true, enabled: canViewStores });
  const [transferStores, setTransferStores] = useState([]);
  const allStores = canViewStores ? listedStores : transferStores;
  const { shipments: activeShipments } = useShipments({ mode: 'active', limit: 100, enabled: canViewShipments });

  useEffect(() => {
    if (canViewStores || !canTransferStock) return undefined;
    let cancelled = false;
    storesApi
      .transferStores()
      .then((res) => {
        if (!cancelled) setTransferStores(res.data?.stores || []);
      })
      .catch(() => {
        if (!cancelled) setTransferStores([]);
      });
    return () => {
      cancelled = true;
    };
  }, [canViewStores, canTransferStock]);
  const [selectedId, setSelectedId] = useState(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [editWh, setEditWh] = useState(null);
  const [saving, setSaving] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [transferCtx, setTransferCtx] = useState({ from: null, items: [] });
  const [transferTick, setTransferTick] = useState(0);
  const [preferredStoreId, setPreferredStoreId] = useState('');
  const [detailCategory, setDetailCategory] = useState('');
  const [detailGroup, setDetailGroup] = useState('');
  const [detailSort, setDetailSort] = useState(DEFAULT_INVENTORY_SORT);
  const [detailSearch, setDetailSearch] = useState('');
  const [detailSearchDebounced, setDetailSearchDebounced] = useState('');
  const [detailPage, setDetailPage] = useState(1);
  const [detailPageSize, setDetailPageSize] = useState(25);

  const filtered = useMemo(
    () => warehouses.map((w) => ({ ...w, selectId: w.id })),
    [warehouses]
  );

  useEffect(() => {
    const id = setTimeout(() => setDetailSearchDebounced(detailSearch.trim()), 300);
    return () => clearTimeout(id);
  }, [detailSearch]);

  useEffect(() => {
    setDetailPage(1);
  }, [detailCategory, detailGroup, detailSort, detailSearchDebounced, selectedId]);

  const detail = useWarehouseDetail(detailOpen ? selectedId : null, {
    category: detailCategory,
    group: detailGroup,
    sort: detailSort,
    search: detailSearchDebounced,
    page: detailPage,
    limit: detailPageSize,
    paginated: true
  });

  const businessName = user?.businessName || 'ThriftShip Cameroon';
  const subtitle = `${businessName} · ${meta.locationCount || warehouses.length} locations across ${meta.countryCount || 1} countries`;

  const openAddWarehouse = () => {
    if (atWarehouseLimit) {
      showPlanLimit('warehouses');
      showToast(
        warehouseLimit != null
          ? `Your plan allows up to ${warehouseLimit} warehouse${warehouseLimit === 1 ? '' : 's'}. Existing warehouses are kept — upgrade or remove one to add another.`
          : 'Warehouse limit reached. Upgrade your plan to add more.'
      );
      return;
    }
    setAddOpen(true);
  };

  useEffect(() => {
    if (searchParams.get('new') !== '1') return;
    const next = new URLSearchParams(searchParams);
    next.delete('new');
    setSearchParams(next, { replace: true });
    if (canManageWarehouses) openAddWarehouse();
  }, [searchParams, canManageWarehouses, atWarehouseLimit]);

  const stockParam = searchParams.get('stock') || '';
  const openedStockRef = useRef('');
  const setWarehouseIdRef = useRef(warehouseCtx?.setWarehouseId);
  setWarehouseIdRef.current = warehouseCtx?.setWarehouseId;

  const openDetail = (wh) => {
    const id = warehouseKey(wh);
    setSelectedId(id);
    setDetailCategory('');
    setDetailGroup('');
    setDetailSort(DEFAULT_INVENTORY_SORT);
    setDetailSearch('');
    setDetailSearchDebounced('');
    setDetailPage(1);
    setDetailPageSize(25);
    setDetailOpen(true);
    openedStockRef.current = id;
    if (warehouseCtx?.canSwitch) warehouseCtx.setWarehouseId(id);
    const next = new URLSearchParams(searchParams);
    if (next.get('stock') !== id) {
      next.set('stock', id);
      setSearchParams(next, { replace: true });
    }
  };

  const closeDetail = () => {
    setDetailOpen(false);
    openedStockRef.current = '';
    if (searchParams.get('stock')) {
      const next = new URLSearchParams(searchParams);
      next.delete('stock');
      setSearchParams(next, { replace: true });
    }
  };

  useEffect(() => {
    if (!stockParam || !warehouses.length) return;
    const match = warehouses.find((w) => warehouseMatches(w, stockParam));
    if (!match) return;
    const id = warehouseKey(match);
    if (!id) return;
    if (openedStockRef.current !== id) {
      openedStockRef.current = id;
      setDetailCategory('');
      setDetailGroup('');
      setDetailSort(DEFAULT_INVENTORY_SORT);
      setDetailSearch('');
      setDetailSearchDebounced('');
      setDetailPage(1);
      setDetailPageSize(25);
    }
    setSelectedId(id);
    setDetailOpen(true);
    setWarehouseIdRef.current?.(id);
  }, [stockParam, warehouses]);

  useEffect(() => {
    const onWarehouseChanged = (event) => {
      if (!detailOpen) return;
      const id = event.detail?.warehouseId;
      if (!id) return;
      const match = warehouses.find((w) => warehouseMatches(w, id));
      if (!match) return;
      const key = warehouseKey(match);
      if (!key) return;
      setSelectedId(key);
      openedStockRef.current = key;
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        if (next.get('stock') === key) return prev;
        next.set('stock', key);
        return next;
      }, { replace: true });
    };
    window.addEventListener('afritrade:warehouse-changed', onWarehouseChanged);
    return () => window.removeEventListener('afritrade:warehouse-changed', onWarehouseChanged);
  }, [detailOpen, warehouses, setSearchParams]);

  const handleAdd = async (form) => {
    if (atWarehouseLimit) {
      showPlanLimit('warehouses');
      showToast(
        warehouseLimit != null
          ? `Your plan allows up to ${warehouseLimit} warehouse${warehouseLimit === 1 ? '' : 's'}. Existing warehouses are kept — upgrade or remove one to add another.`
          : 'Warehouse limit reached. Upgrade your plan to add more.'
      );
      return;
    }
    setSaving(true);
    try {
      const res = await warehousesApi.create(form);
      showToast(`Warehouse added: ${res.data.data.name}`, 'success');
      setAddOpen(false);
      refetch();
      emitInventoryChanged();
      reloadUsage();
    } catch (e) {
      showToast(e.response?.data?.message || 'Failed to add warehouse');
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = async (form) => {
    setSaving(true);
    try {
      await warehousesApi.update(editWh.id, form);
      showToast('Warehouse updated', 'success');
      setEditWh(null);
      refetch();
      emitInventoryChanged();
      detail.reload();
    } catch (e) {
      showToast(e.response?.data?.message || 'Failed to update');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (wh) => {
    if (!window.confirm(`Delete warehouse "${wh.name}" and all linked stock?`)) return;
    try {
      await warehousesApi.remove(wh.id);
      showToast('Warehouse deleted', 'success');
      if (selectedId === wh.id) closeDetail();
      refetch();
      emitInventoryChanged();
      reloadUsage();
    } catch (e) {
      showToast(e.response?.data?.message || 'Failed to delete');
    }
  };

  const handleExportAll = () => {
    if (!filtered.length) {
      showToast('No warehouses to export');
      return;
    }
    const ok = exportWarehousesCsv(filtered, {
      filename: `warehouses-all-${filtered.length}.csv`
    });
    if (ok) showToast(`Exported ${filtered.length} warehouse(s)`, 'success');
  };

  const startTransfer = (from, items = []) => {
    setTransferCtx({ from, items });
    setTransferOpen(true);
  };

  useEffect(() => {
    if (!receiveForStoreId || !warehouses.length) return;
    setPreferredStoreId(receiveForStoreId);
    setSelectedId(warehouses[0].id);
    setDetailOpen(true);
    showToast('Select items in the warehouse, then transfer to your store', 'success');
    setSearchParams({}, { replace: true });
  }, [receiveForStoreId, warehouses, setSearchParams, showToast]);

  const confirmTransfer = async ({ toDestinationId, destinationType, notes, items, itemIds }) => {
    setSaving(true);
    try {
      const lines = (items || []).map((i) => ({
        itemId: String(i.itemId || i.id || i._id || ''),
        qty: i.qty
      })).filter((i) => i.itemId);
      const res = await warehousesApi.transfer({
        fromWarehouseId: transferCtx.from.id,
        toDestinationId,
        destinationType,
        items: lines,
        itemIds: itemIds?.length ? itemIds : lines.map((i) => i.itemId),
        notes
      });
      showToast(res.data?.message || 'Transfer completed successfully!', 'success');
      setTransferTick((t) => t + 1);
      setPreferredStoreId('');
      refetch();
      refetchStores();
      detail.reload();
      emitInventoryChanged();
      return res.data?.message;
    } catch (e) {
      showToast(e.response?.data?.message || 'Transfer failed');
      throw e;
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell
      className="app-shell--warehouses"
      hideSearch
      breadcrumbs={BREADCRUMBS}
      navbarRight={
        canManageWarehouses ? (
          <button
            type="button"
            className="btn-add-warehouse-nav"
            onClick={openAddWarehouse}
            title={t('Add Warehouse')}
            aria-label={t('Add Warehouse')}
          >
            <i className="fas fa-plus" />
            <span className="wh-chrome-label">{t('Add Warehouse')}</span>
          </button>
        ) : null
      }
    >
      <div className="content wh-list-page">
        <div className="page-header wh-list-desktop-header">
          <div className="wh-list-title-block">
            <h1>{t('Warehouses')}</h1>
            <p className="page-header-sub">{subtitle}</p>
          </div>
          <div className="page-header-actions">
            <button
              type="button"
              className="btn-wh-export"
              onClick={handleExportAll}
              title={t('Export All Warehouses')}
              aria-label={t('Export All Warehouses')}
            >
              <i className="fas fa-file-excel" />
              <span className="wh-chrome-label">{t('Export All Warehouses')}</span>
            </button>
          </div>
        </div>

        <WarehouseLimitBanner />

        <WarehouseWorkerNotice />
        <AccountantReadOnlyNotice module="warehouses" />

        {loading && <p style={{ color: 'var(--text-light)' }}><i className="fas fa-spinner fa-spin" /> {t('Loading warehouses…')}</p>}
        {error && <p style={{ color: 'var(--danger)' }}>{error}</p>}
        {!loading && !error && (
          <WarehouseGrid
            warehouses={filtered}
            totalCount={warehouses.length}
            selectedId={detailOpen ? selectedId : null}
            toolbarRight={(
              <button
                type="button"
                className="btn-wh-export wh-list-mobile-export"
                onClick={handleExportAll}
                title={t('Export All Warehouses')}
                aria-label={t('Export All Warehouses')}
              >
                <i className="fas fa-file-excel" />
                <span className="wh-chrome-label">{t('Export All Warehouses')}</span>
              </button>
            )}
            onOpen={openDetail}
            onEdit={canManageWarehouses ? (wh) => setEditWh(wh) : undefined}
            onDelete={canManageWarehouses ? handleDelete : undefined}
          />
        )}
      </div>

      <WarehouseDetailPanel
        open={detailOpen}
        warehouseId={selectedId}
        allWarehouses={warehouses}
        detail={detail}
        category={detailCategory}
        group={detailGroup}
        sort={detailSort}
        groups={detail.groups}
        stockSearch={detailSearch}
        onCategoryChange={setDetailCategory}
        onGroupChange={setDetailGroup}
        onSortChange={setDetailSort}
        onStockSearchChange={setDetailSearch}
        page={detailPage}
        pageSize={detailPageSize}
        onPage={setDetailPage}
        onPageSize={(size) => {
          setDetailPageSize(size);
          setDetailPage(1);
        }}
        onClose={closeDetail}
        onTransfer={startTransfer}
        onRefresh={refetch}
        transferTick={transferTick}
        warehousesApi={warehousesApi}
        showToast={showToast}
        readOnly={!canEditStock}
        canTransfer={canTransferStock}
      />

      <AddEditWarehouseModal open={addOpen} onClose={() => setAddOpen(false)} onSave={handleAdd} saving={saving} />
      <AddEditWarehouseModal open={Boolean(editWh)} warehouse={editWh} onClose={() => setEditWh(null)} onSave={handleEdit} saving={saving} />

      <TransferModal
        open={transferOpen}
        fromWarehouse={transferCtx.from}
        selectedItems={transferCtx.items}
        allWarehouses={warehouses}
        allStores={allStores}
        activeShipments={activeShipments}
        defaultDestType={preferredStoreId ? 'store' : 'warehouse'}
        defaultDestId={preferredStoreId}
        allowedDestTypes={warehouseTransferDestinations(role)}
        onClose={() => setTransferOpen(false)}
        onConfirm={confirmTransfer}
        saving={saving}
      />
    </AppShell>
  );
}
