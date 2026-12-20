import { useMemo, useState, useCallback, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { inventoryItemsApi } from '../../api';
import { useToast } from '../../context/ToastContext';
import { useSyncedSearch } from '../../context/SearchContext';
import { CATEGORIES } from '../../theme/inventoryConstants';
import { emitInventoryChanged } from '../../utils/inventoryEvents';
import {
  exportInventoryCsv,
  printInventoryLabels,
  printInventoryReport
} from '../../utils/inventoryExport';
import { useInventoryItems, useInventoryMeta, useInventorySelection } from '../../hooks/useInventory';
import AppShell from '../../layout/AppShell';
import ItemsTable from '../../components/inventory/ItemsTable';
import TablePagination from '../../components/common/TablePagination';
import AddEditItemModal from '../../components/inventory/modals/AddEditItemModal';
import ManageGroupsModal from '../../components/inventory/modals/ManageGroupsModal';
import ViewItemModal from '../../components/inventory/modals/ViewItemModal';
import ScanQrModal from '../../components/inventory/modals/ScanQrModal';
import ViewQrModal from '../../components/inventory/modals/ViewQrModal';
import { useInventoryQr } from '../../hooks/useInventoryQr';
import { useInventoryScanHandlers } from '../../hooks/useInventoryScanHandlers';
import { filterItemsForScan } from '../../utils/scanFilter';
import { usePermissions } from '../../hooks/usePermissions';
import { useT } from '../../i18n/LanguageContext';
import ClerkStoreNotice from '../../components/ClerkStoreNotice';
import AccountantReadOnlyNotice from '../../components/AccountantReadOnlyNotice';
import InventoryLimitBanner from '../../components/plan/InventoryLimitBanner';
import StoreWriteOffModal from '../../components/stores/StoreWriteOffModal';
import { DEFAULT_INVENTORY_SORT } from '../../constants/inventorySort';

const SHIPMENT_DELETE_MESSAGE = 'This item is currently on a shipment. Move it to a warehouse or store before deleting it.';

function itemOnShipment(item) {
  if (!item) return false;
  const status = String(item.status || '');
  if (item.shipment || item.shipmentId) return true;
  if (status === 'On Ship' || status === 'In Transit') return true;
  return /transit/i.test(String(item.location || ''));
}

export default function IndividualItemsPage() {
  const {
    inventoryReadOnly,
    canManageInventory,
    canWriteOffInventory,
    isOperationsReadOnly,
    canViewCost,
    canViewPriceRange
  } = usePermissions();
  const canDeleteItems = (canManageInventory || canWriteOffInventory) && !isOperationsReadOnly;
  const t = useT();
  const [searchParams, setSearchParams] = useSearchParams();
  const { search, setSearch } = useSyncedSearch();
  const { showToast } = useToast();
  const [category, setCategory] = useState('');
  const [location, setLocation] = useState('');
  const [group, setGroup] = useState('');
  const [sort, setSort] = useState(DEFAULT_INVENTORY_SORT);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const resetFilters = useCallback(() => {
    setSearch('');
    setCategory('');
    setLocation('');
    setGroup('');
    setPage(1);
  }, [setSearch]);

  const {
    scanOpen,
    setScanOpen,
    lookupLoading,
    handleScanCode,
    scanMatch,
    scanFilterActive,
    scanFilterLabel,
    clearScanFilter
  } = useInventoryScanHandlers({ resetFilters });

  const filters = useMemo(
    () =>
      scanMatch
        ? { search: '', category: '', location: '', group: '', sort, page, pageSize }
        : { search, category, location, group, sort, page, pageSize },
    [scanMatch, search, category, location, group, sort, page, pageSize]
  );
  const { items, pagination, loading, error, refetch } = useInventoryItems(filters);
  const { locations, suppliers, groups, reloadMeta } = useInventoryMeta();
  const { qrRecord, qrOpen, openQr, closeQr } = useInventoryQr();

  useEffect(() => {
    setPage(1);
  }, [search, category, location, group, sort, scanMatch]);

  useEffect(() => {
    if (!canViewCost && sort.startsWith('cost-')) setSort(DEFAULT_INVENTORY_SORT);
  }, [canViewCost, sort]);

  const [editOpen, setEditOpen] = useState(false);
  const [writeOffOpen, setWriteOffOpen] = useState(false);
  const [writeOffSaving, setWriteOffSaving] = useState(false);
  const [writeOffLines, setWriteOffLines] = useState([]);
  const [groupsOpen, setGroupsOpen] = useState(false);
  const [editItem, setEditItem] = useState(null);
  const [viewItemId, setViewItemId] = useState(null);
  const [viewItemPreview, setViewItemPreview] = useState(null);

  useEffect(() => {
    const id = searchParams.get('item');
    const q = searchParams.get('search');
    if (!id && !q) return;
    if (q) setSearch(q);
    if (id) {
      setViewItemId(id);
      setViewItemPreview(null);
    }
    const next = new URLSearchParams(searchParams);
    next.delete('item');
    next.delete('search');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearch, setSearchParams]);

  const refreshAll = async () => {
    await refetch();
    await reloadMeta();
  };

  const handleGroupsChanged = async (change) => {
    const previousName = change?.previousName;
    const nextName = change?.name;
    const renamed =
      previousName &&
      nextName &&
      group.toLowerCase() === String(previousName).toLowerCase();
    if (renamed) setGroup(nextName);
    if (change?.removed && group.toLowerCase() === String(change.removed).toLowerCase()) setGroup('');
    await reloadMeta();
    if (!renamed) await refetch();
  };

  const openView = (item) => {
    if (!item?._id) return;
    setViewItemId(item._id);
    setViewItemPreview(item);
  };

  const closeView = () => {
    setViewItemId(null);
    setViewItemPreview(null);
  };

  const displayItems = useMemo(
    () => filterItemsForScan(items, scanMatch),
    [items, scanMatch]
  );

  const selection = useInventorySelection(displayItems);

  const handleAction = (action, item) => {
    if (action === 'export-all') {
      if (!displayItems.length) {
        showToast('No items to export');
        return;
      }
      const ok = exportInventoryCsv(displayItems, {
        filename: `inventory-all-${displayItems.length}.csv`,
        includeCost: canViewCost,
        includePriceRange: canViewPriceRange
      });
      if (ok) showToast(`Exported ${displayItems.length} item(s)`, 'success');
      return;
    }
    if (action === 'print-report') {
      if (!displayItems.length) {
        showToast('No items to print');
        return;
      }
      const ok = printInventoryReport(displayItems, {
        includeCost: canViewCost,
        includePriceRange: canViewPriceRange,
        title: t('Individual Items Inventory Report')
      });
      if (!ok) showToast('Allow pop-ups to print the inventory report');
      return;
    }
    if (action === 'export-selected') {
      if (!selection.count) {
        showToast('Select items to export');
        return;
      }
      const ok = exportInventoryCsv(selection.selectedItems, {
        filename: `inventory-selected-${selection.count}.csv`,
        includeCost: canViewCost,
        includePriceRange: canViewPriceRange
      });
      if (ok) showToast(`Exported ${selection.count} selected item(s)`, 'success');
      return;
    }
    if (action === 'print-labels') {
      if (!selection.count) {
        showToast('Select items to print labels');
        return;
      }
      printInventoryLabels(selection.selectedItems)
        .then((ok) => {
          if (!ok) showToast('Allow pop-ups to print labels');
        })
        .catch(() => showToast('Could not generate labels'));
      return;
    }

    if (action === 'manage-groups') {
      if (!canManageInventory) return;
      setGroupsOpen(true);
      return;
    }
    if (action === 'bulk-edit' || action === 'bulk-delete') return;
    if (inventoryReadOnly && action !== 'view' && action !== 'bulk-view') return;
    if (action === 'view' && item) {
      openView(item);
      return;
    }
    if (action === 'bulk-view') {
      if (selection.count !== 1) {
        showToast('Select exactly one item to view');
        return;
      }
      openView(selection.selectedItems[0]);
      return;
    }
    if (action === 'bulk-edit') {
      if (selection.count !== 1) {
        showToast('Select exactly one item to edit');
        return;
      }
      setEditItem(selection.selectedItems[0]);
      setEditOpen(true);
      return;
    }
    if (action === 'bulk-delete') {
      if (!canDeleteItems) return;
      const rows = selection.selectedItems.filter((row) => Math.floor(Number(row.qty) || 0) > 0);
      if (!rows.length) {
        showToast(t('Select items to delete'));
        return;
      }
      if (rows.some(itemOnShipment)) {
        showToast(t(SHIPMENT_DELETE_MESSAGE));
        return;
      }
      setWriteOffLines(rows.map((row) => ({
        id: row._id || row.id,
        name: row.name || t('Item'),
        sku: row.sku || '',
        location: row.location || '',
        onHand: Math.max(1, Math.floor(Number(row.qty) || 1))
      })));
      setWriteOffOpen(true);
    }
  };

  const handleWriteOff = async ({ reason, note, lines }) => {
    if (!canDeleteItems) return;
    setWriteOffSaving(true);
    try {
      const res = await inventoryItemsApi.writeOff({ reason, note, lines });
      const units = Number(res.data?.units) || lines.reduce((sum, line) => sum + (Number(line.qty) || 0), 0);
      showToast(
        units === 1 ? t('1 unit written off') : t('{count} units written off', { count: units }),
        'success'
      );
      setWriteOffOpen(false);
      selection.clear();
      emitInventoryChanged();
      await refreshAll();
    } catch (err) {
      showToast(t(err.response?.data?.message || 'Could not write off this stock'));
    } finally {
      setWriteOffSaving(false);
    }
  };

  const handleSave = async (data) => {
    if (!editItem?._id) return;
    try {
      await inventoryItemsApi.update(editItem._id, data);
      showToast('Item updated', 'success');
      setEditItem(null);
      setEditOpen(false);
      selection.clear();
      emitInventoryChanged();
      await refreshAll();
    } catch (err) {
      showToast(t(err.response?.data?.message || 'Save failed'));
      throw err;
    }
  };

  return (
    <AppShell searchPlaceholder="Search items, SKU…">
      <div className="content inv-scroll-layout inv-items-page">
        <ClerkStoreNotice />
        <AccountantReadOnlyNotice module="inventory" />
        <InventoryLimitBanner />
        {error && (
          <div
            className="inv-fetch-error"
            style={{
              margin: '0 0 16px',
              padding: '12px 16px',
              borderRadius: 8,
              background: '#fef2f2',
              border: '1px solid #fecaca',
              color: '#991b1b',
              fontSize: 14
            }}
          >
            <strong>Could not load items.</strong> {error}
            <button
              type="button"
              className="btn-secondary"
              style={{ marginLeft: 12 }}
              onClick={() => refetch()}
            >
              Retry
            </button>
          </div>
        )}
        <ItemsTable
          items={displayItems}
          loading={loading}
          selection={selection}
          onRowClick={handleAction}
          category={category}
          location={location}
          group={group}
          sort={sort}
          categories={CATEGORIES}
          locations={locations}
          groups={groups}
          onCategory={setCategory}
          onLocation={setLocation}
          onGroup={setGroup}
          onSort={(value) => {
            setSort(value);
            setPage(1);
          }}
          onScan={() => setScanOpen(true)}
          onShowQr={openQr}
          error={error}
          scanFilterLabel={scanFilterActive ? scanFilterLabel : ''}
          onClearScanFilter={clearScanFilter}
        />
        <TablePagination
          page={pagination.page || page}
          pages={pagination.pages || 1}
          total={pagination.total ?? displayItems.length}
          pageSize={pagination.pageSize || pageSize}
          onPage={setPage}
          onPageSize={(size) => { setPageSize(size); setPage(1); }}
          noun="items"
          disabled={loading}
        />

        <StoreWriteOffModal
          open={writeOffOpen}
          lines={writeOffLines}
          saving={writeOffSaving}
          title="Write off inventory"
          subtitle="These units will be written off at the location shown. Inventory value drops by their cost, and that cost is recorded as an Inventory Write-off expense. No cash leaves the business."
          notePlaceholder="Why are these goods leaving inventory?"
          onClose={() => {
            if (!writeOffSaving) setWriteOffOpen(false);
          }}
          onConfirm={handleWriteOff}
        />

        {!inventoryReadOnly && (
          <>
            <AddEditItemModal
              open={editOpen && !!editItem}
              mode="edit"
              item={editItem}
              locations={locations}
              suppliers={suppliers}
              groups={groups}
              onClose={() => {
                setEditOpen(false);
                setEditItem(null);
              }}
              onSave={handleSave}
              onManageGroups={() => setGroupsOpen(true)}
            />
            <ManageGroupsModal
              open={groupsOpen}
              groups={groups}
              onClose={() => setGroupsOpen(false)}
              onChanged={handleGroupsChanged}
            />
          </>
        )}

        <ViewItemModal
          open={!!viewItemId}
          itemId={viewItemId}
          previewItem={viewItemPreview}
          suppliers={suppliers}
          onClose={closeView}
          onShowQr={openQr}
        />

        <ViewQrModal open={qrOpen} record={qrRecord} onClose={closeQr} />

        <ScanQrModal
          open={scanOpen}
          onClose={() => setScanOpen(false)}
          onScan={handleScanCode}
          loading={lookupLoading}
        />
      </div>
    </AppShell>
  );
}
