import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import AppShell from '../../layout/AppShell';
import AccountantReadOnlyNotice from '../../components/AccountantReadOnlyNotice';
import { usePermissions } from '../../hooks/usePermissions';
import { useSyncedSearch } from '../../context/SearchContext';
import { useToast } from '../../context/ToastContext';
import { useT } from '../../i18n/LanguageContext';
import { useShipments } from '../../hooks/useShipments';
import { usePurchaseSelection } from '../../hooks/usePurchaseSelection';
import { shippingApi } from '../../services/shippingApi';
import { filterShipments, sortShipments } from '../../utils/shipmentStatusBadge';
import { DEFAULT_SHIPMENT_SORT, shipmentCarrierOptions, shipmentDestinationOptions, shipmentIsCompleted } from '../../constants/shipmentFilters';
import ShippingNavbarExtras from '../../components/shipping/ShippingNavbarExtras';
import ShipmentFilterBar from '../../components/shipping/ShipmentFilterBar';
import ShipmentsTable from '../../components/shipping/ShipmentsTable';
import ShipmentPagination from '../../components/shipping/ShipmentPagination';
import NewShipmentModal from '../../components/shipping/NewShipmentModal';
import ShipmentDetailModal from '../../components/shipping/ShipmentDetailModal';
import PlanLimitBanner from '../../components/plan/PlanLimitBanner';
import TrackingConnectBar, { checkListedShipments, listTrackingTargets } from '../../components/shipping/TrackingConnectBar';
import ShipmentDecisionModal from '../../components/shipping/ShipmentDecisionModal';
import { showPlanLimit } from '../../utils/planLimitNotice';
import { usePlanUsage } from '../../hooks/usePlanUsage';
import { exportShipmentsCsv, printShipmentsReport } from '../../utils/shipmentExport';

export default function ActiveShipmentsPage() {
  const t = useT();
  const { user } = useAuth();
  const {
    canManageShipments,
    canPrepareShipments,
    canOperateShipments,
    canManageInventory,
    canReceiveWarehouse,
    canViewCost,
    isOperationsReadOnly,
    isPicker,
    isWarehouseSupervisor,
    isWarehouseManager,
    isInventoryController
  } = usePermissions();
  const showLandedCost = !isPicker && !isWarehouseSupervisor && !isInventoryController;
  const canPrepare = canPrepareShipments || canManageShipments;
  const canOperate = canOperateShipments || canManageShipments;
  const canEditShipment = canPrepare || canOperate;
  const { showToast } = useToast();
  const { search } = useSyncedSearch();
  const [searchParams, setSearchParams] = useSearchParams();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [statusFilter, setStatusFilter] = useState('');
  const [carrierFilter, setCarrierFilter] = useState('');
  const [destFilter, setDestFilter] = useState('');
  const [sort, setSort] = useState(DEFAULT_SHIPMENT_SORT);
  const { shipments, facets, pagination, loading, refetch, remove } = useShipments({
    mode: '',
    page,
    limit: pageSize,
    search,
    status: statusFilter,
    carrier: carrierFilter,
    dest: destFilter,
    sort
  });
  const { planId, shipmentLimit, shipmentsUsed, atShipmentLimit, reload: reloadUsage } = usePlanUsage();
  const [alertDismissed, setAlertDismissed] = useState(false);
  const [newOpen, setNewOpen] = useState(false);
  const [editShipment, setEditShipment] = useState(null);
  const [detail, setDetail] = useState(null);
  const [refreshingLocationId, setRefreshingLocationId] = useState('');
  const [bulkBusy, setBulkBusy] = useState(false);
  const [demoRunning, setDemoRunning] = useState(false);
  const [decision, setDecision] = useState(null);
  const [decisionBusy, setDecisionBusy] = useState(false);
  const locationHydrateAttempted = useRef(false);
  const detailRef = useRef(null);
  detailRef.current = detail;

  const filtered = useMemo(
    () => sortShipments(
      filterShipments(shipments, { search, statusFilter, carrierFilter, destFilter }),
      sort
    ),
    [shipments, search, statusFilter, carrierFilter, destFilter, sort]
  );
  const carrierOptions = useMemo(
    () => shipmentCarrierOptions(shipments, facets?.carriers),
    [shipments, facets]
  );
  const destinationOptions = useMemo(
    () => shipmentDestinationOptions(shipments, facets?.destinations),
    [shipments, facets]
  );
  const filtersActive = Boolean(
    String(search || '').trim()
    || statusFilter
    || carrierFilter
    || destFilter
    || sort !== DEFAULT_SHIPMENT_SORT
  );

  const selectableShipments = useMemo(
    () => filtered.map((s) => ({ ...s, selectId: s.shipmentId || s.id })),
    [filtered]
  );

  const selection = usePurchaseSelection(selectableShipments);

  useEffect(() => {
    setPage(1);
  }, [statusFilter, carrierFilter, destFilter, sort, search]);

  useEffect(() => {
    selection.clearSelection();
  }, [statusFilter, carrierFilter, destFilter, sort, search, page, pageSize]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Fill empty Location cells once in demo mode. Ocean lookups wait for Check tracking so sandbox credits are not spent on page load. */
  useEffect(() => {
    if (loading || locationHydrateAttempted.current) return undefined;
    let cancelled = false;

    (async () => {
      let mode = 'demo';
      try {
        const status = await shippingApi.trackingStatus();
        mode = status.data?.mode || 'demo';
      } catch {
        mode = 'demo';
      }
      if (cancelled) return;
      if (mode !== 'demo') {
        locationHydrateAttempted.current = true;
        return;
      }

      const needLocation = shipments.filter(
        (s) =>
          !s.currentCity &&
          !s.currentCountry &&
          !s.isTraveler &&
          !shipmentIsCompleted(s) &&
          !['Draft', 'Cancelled'].includes(s.status) &&
          String(s.trackingNumber || s.container || '').trim().length >= 4
      );
      locationHydrateAttempted.current = true;
      if (!needLocation.length) return;

      for (const s of needLocation.slice(0, 12)) {
        if (cancelled) break;
        const id = s.shipmentId || s.id;
        try {
          await shippingApi.refreshTracking(id, { advanceMock: false });
        } catch {
          /* shipment may lack a valid tracking number */
        }
      }
      if (!cancelled) refetch({ soft: true });
    })();

    return () => {
      cancelled = true;
    };
  }, [loading, shipments, refetch]);

  /** The server poller writes status and location. Pull those onto the open page. */
  useEffect(() => {
    const timer = setInterval(() => {
      refetch({ soft: true });
    }, 30000);
    return () => clearInterval(timer);
  }, [refetch]);

  useEffect(() => {
    const current = detailRef.current;
    const id = current?.shipmentId || current?.id;
    if (!id) return undefined;
    const fresh = shipments.find((s) => (s.shipmentId || s.id) === id);
    if (fresh) {
      setDetail(fresh);
      return undefined;
    }
    if (loading) return undefined;
    let cancelled = false;
    shippingApi.get(id).then((res) => {
      if (cancelled) return;
      const openId = detailRef.current?.shipmentId || detailRef.current?.id;
      if (openId === id && res.data?.data) setDetail(res.data.data);
    }).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [shipments, loading]);

  const delayedCount = shipments.filter((s) => s.status === 'Delayed').length;
  const businessName = user?.businessName || 'ThriftShip Cameroon';

  const handleNewShipment = () => {
    if (atShipmentLimit) {
      showPlanLimit('shipments');
      showToast(
        shipmentLimit != null
          ? `Your plan allows ${shipmentLimit} shipment${shipmentLimit === 1 ? '' : 's'} per year (${shipmentsUsed} used). Existing shipments are kept — upgrade to create more.`
          : 'Shipment limit reached. Upgrade your plan to add more.'
      );
      return;
    }
    setNewOpen(true);
  };

  const linkedShipment = searchParams.get('shipment') || '';
  useEffect(() => {
    if (!linkedShipment) return undefined;
    let cancelled = false;
    shippingApi.get(linkedShipment).then((res) => {
      if (cancelled) return;
      if (res.data?.data) setDetail(res.data.data);
      else showToast('Could not open that shipment');
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        next.delete('shipment');
        return next;
      }, { replace: true });
    }).catch(() => {
      if (!cancelled) showToast('Could not open that shipment');
    });
    return () => {
      cancelled = true;
    };
  }, [linkedShipment]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (searchParams.get('new') !== '1') return;
    const next = new URLSearchParams(searchParams);
    next.delete('new');
    setSearchParams(next, { replace: true });
    if (canPrepare) handleNewShipment();
  }, [searchParams, canPrepare, atShipmentLimit]);

  const handleEdit = async (s) => {
    setDetail(null);
    try {
      const res = await shippingApi.get(s.shipmentId || s.id);
      setEditShipment(res.data?.data || s);
    } catch {
      setEditShipment(s);
      showToast('Could not load full shipment details — using list preview', 'warning');
    }
  };

  const handleUpdated = (updated) => {
    refetch();
    if (detail && (detail.shipmentId || detail.id) === (updated.shipmentId || updated.id)) {
      setDetail(updated);
    }
  };

  const handleDelete = (s) => {
    setDecision({ mode: 'delete', shipments: [s] });
  };

  const handleStart = (s) => {
    if (s.status !== 'Draft') return;
    setDecision({ mode: 'start', shipments: [s] });
  };

  const handleCancelShipment = (s) => {
    if (!['Active', 'In Transit', 'Delayed', 'At Customs'].includes(s.status)) {
      showToast(s.status === 'Arrived' ? 'Arrived shipments cannot be cancelled.' : 'This shipment cannot be cancelled.');
      return;
    }
    setDecision({ mode: 'cancel', shipments: [s] });
  };

  const closeDecision = () => {
    if (!decisionBusy) setDecision(null);
  };

  const confirmDecision = async (reason) => {
    const rows = decision?.shipments || [];
    if (!rows.length) return;
    setDecisionBusy(true);
    try {
      if (decision.mode === 'delete') {
        let okCount = 0;
        let firstError = '';
        for (const s of rows) {
          try {
            await remove(s.shipmentId || s.id);
            okCount += 1;
          } catch (e) {
            if (!firstError) firstError = e.response?.data?.message || 'Delete failed';
          }
        }
        if (okCount) {
          showToast(
            okCount === 1
              ? 'Shipment deleted. Goods still on it were returned. Goods already in a warehouse or store were left there, and shipment expenses were removed.'
              : `Deleted ${okCount} shipments. Goods still on them were returned. Goods already in a warehouse or store were left there, and shipment expenses were removed.`,
            'success'
          );
          selection.clearSelection();
          setDecision(null);
        }
        if (firstError) showToast(firstError);
      } else if (decision.mode === 'start') {
        const s = rows[0];
        const res = await shippingApi.updateStatus(s.shipmentId || s.id, {
          status: 'In Transit',
          note: 'Shipment started'
        });
        showToast('Shipment started', 'success');
        setDecision(null);
        refetch();
        if (detail && (detail.shipmentId || detail.id) === (s.shipmentId || s.id)) {
          setDetail(res.data?.data || { ...s, status: 'In Transit' });
        }
      } else if (decision.mode === 'cancel') {
        const s = rows[0];
        const res = await shippingApi.updateStatus(s.shipmentId || s.id, {
          status: 'Cancelled',
          note: reason
        });
        showToast('Shipment cancelled', 'success');
        setDecision(null);
        refetch();
        const updated = res.data?.data;
        if (updated && detail && (detail.shipmentId || detail.id) === (updated.shipmentId || updated.id)) {
          setDetail(updated);
        }
      }
    } catch (e) {
      showToast(e.response?.data?.message || 'Could not update the shipment');
    } finally {
      setDecisionBusy(false);
    }
  };

  const handleExportAll = () => {
    if (!filtered.length) {
      showToast('No shipments to export');
      return;
    }
    const ok = exportShipmentsCsv(filtered, {
      filename: `shipments-${filtered.length}.csv`,
      includeLandedCost: showLandedCost
    });
    if (ok) showToast(`Exported ${filtered.length} shipment(s)`, 'success');
  };

  const handlePrintDocs = () => {
    if (!filtered.length) {
      showToast('No shipments to print');
      return;
    }
    const ok = printShipmentsReport(selectableShipments, { title: 'Shipments Report', includeLandedCost: showLandedCost });
    if (!ok) showToast('Allow pop-ups to print documents');
  };

  const handleMarkArrived = async (s) => {
    const id = s.shipmentId || s.id;
    try {
      const res = await shippingApi.updateStatus(id, {
        status: 'Arrived',
        note: 'Marked arrived'
      });
      const updated = res.data?.data || { ...s, status: 'Arrived' };
      showToast('Shipment marked as arrived', 'success');
      setDetail(updated);
      refetch();
    } catch (e) {
      showToast(e.response?.data?.message || 'Could not mark shipment as arrived');
      throw e;
    }
  };

  const handleRunTrackingDemo = async (link) => {
    const mode = link?.mode || 'demo';
    const targets = listTrackingTargets(shipments);
    if (!targets.length) {
      showToast(
        mode === 'demo'
          ? 'Add a container or tracking number of at least 4 characters, then run the demo'
          : 'Add the container number on the shipment, then check tracking'
      );
      return;
    }
    setDemoRunning(true);
    try {
      const { moved, lastPlace, lastStatus, firstError } = await checkListedShipments(targets, {
        advanceMock: mode === 'demo'
      });
      await refetch({ soft: true });
      if (!moved) {
        showToast(firstError || 'The tracking service did not update these shipments');
        return;
      }
      const where = lastPlace ? ` Latest location: ${lastPlace}` : '';
      const statusBit = lastStatus ? ` (${lastStatus})` : '';
      const noun = moved === 1 ? 'shipment' : 'shipments';
      showToast(
        mode === 'demo'
          ? `Tracking demo updated ${moved} ${noun}.${where}${statusBit}`
          : `Ocean tracking checked ${moved} ${noun}.${where}${statusBit}`,
        'success'
      );
    } finally {
      setDemoRunning(false);
    }
  };

  const handleRefreshLocation = async (s) => {
    const id = s.shipmentId || s.id;
    if (!id) return;
    setRefreshingLocationId(id);
    try {
      const res = await shippingApi.refreshTracking(id, { advanceMock: false });
      const data = res.data || {};
      if (!data.ok) {
        showToast(data.error || 'Could not refresh location from carrier');
        return;
      }
      const place =
        data.currentLocation ||
        [data.currentCity, data.currentCountry].filter(Boolean).join(', ');
      showToast(
        place ? `Location updated: ${place}` : 'Tracking refreshed',
        'success'
      );
      refetch();
      if (detail && (detail.shipmentId || detail.id) === id && data.shipment) {
        setDetail(data.shipment);
      }
    } catch (e) {
      showToast(e.response?.data?.message || e.response?.data?.error || 'Location refresh failed');
    } finally {
      setRefreshingLocationId('');
    }
  };

  const handleExportSelected = () => {
    const rows = selection.selectedRows;
    if (!rows.length) {
      showToast('Select shipments to export');
      return;
    }
    const ok = exportShipmentsCsv(rows, {
      filename: `shipments-selected-${rows.length}.csv`,
      includeLandedCost: showLandedCost
    });
    if (ok) showToast(`Exported ${rows.length} selected shipment(s)`, 'success');
  };

  const handlePrintSelected = () => {
    const rows = selection.selectedRows;
    if (!rows.length) {
      showToast('Select shipments to print');
      return;
    }
    const ok = printShipmentsReport(rows, { title: 'Selected Shipments', includeLandedCost: showLandedCost });
    if (!ok) showToast('Allow pop-ups to print documents');
  };

  const handleMarkArrivedSelected = async () => {
    const rows = selection.selectedRows;
    if (!rows.length || !canOperate) return;
    const pending = rows.filter(
      (s) => s.status !== 'Arrived' && !shipmentIsCompleted(s)
    );
    if (!pending.length) {
      showToast('Selected shipments are already arrived or completed');
      return;
    }
    if (!window.confirm(`Mark ${pending.length} shipment(s) as Arrived?`)) return;
    setBulkBusy(true);
    let okCount = 0;
    try {
      for (const s of pending) {
        const id = s.shipmentId || s.id;
        try {
          await shippingApi.updateStatus(id, { status: 'Arrived', note: 'Marked arrived (bulk)' });
          okCount += 1;
        } catch {
          /* continue remaining */
        }
      }
      if (okCount) {
        showToast(
          okCount === pending.length
            ? `Marked ${okCount} shipment(s) as arrived`
            : `Marked ${okCount} of ${pending.length} shipment(s) as arrived`,
          'success'
        );
        selection.clearSelection();
        refetch();
      } else {
        showToast('Could not mark shipments as arrived');
      }
    } finally {
      setBulkBusy(false);
    }
  };

  const handleDeleteSelected = async () => {
    const rows = selection.selectedRows;
    if (!rows.length || !canManageShipments) return;
    setDecision({ mode: 'delete', shipments: rows });
  };

  const openViewSelected = () => {
    const row = selection.selectedRows[0];
    if (row) setDetail(row);
  };

  const bulkBar = (
    <div className="stock-bulk-bar visible doc-bulk-bar ship-bulk-bar">
      <div className="stock-bulk-bar-left">{selection.count} selected</div>
      <div className="stock-bulk-bar-actions">
        <button
          type="button"
          className="btn-bulk-inline"
          onClick={handleExportSelected}
          disabled={bulkBusy}
        >
          <i className="fas fa-download" /> Export Selected
        </button>
        <button
          type="button"
          className="btn-bulk-inline"
          onClick={handlePrintSelected}
          disabled={bulkBusy}
        >
          <i className="fas fa-print" /> Print Selected
        </button>
        {selection.count === 1 && (
          <button type="button" className="btn-bulk-inline" onClick={openViewSelected} disabled={bulkBusy}>
            <i className="fas fa-eye" /> View
          </button>
        )}
        {canOperate && (
          <button
            type="button"
            className="btn-bulk-inline"
            onClick={handleMarkArrivedSelected}
            disabled={bulkBusy}
          >
            <i className={`fas ${bulkBusy ? 'fa-spinner fa-spin' : 'fa-map-marker-alt'}`} /> Mark Arrived
          </button>
        )}
        {canManageShipments && (
          <button
            type="button"
            className="btn-bulk-inline btn-bulk-delete"
            onClick={handleDeleteSelected}
            disabled={bulkBusy}
          >
            <i className="fas fa-trash" /> Delete Selected
          </button>
        )}
        <button
          type="button"
          className="btn-bulk-clear-inline"
          onClick={selection.clearSelection}
          disabled={bulkBusy}
        >
          Clear
        </button>
      </div>
    </div>
  );

  return (
    <>
      <AppShell
        className="app-shell--shipping"
        searchPlaceholder={t(isPicker ? 'Search by shipment ID…' : 'Search by tracking number, shipment ID…')}
        breadcrumbs={[
          { label: 'CargoTrader', to: '/dashboard' },
          { label: 'Shipping', to: '/shipping' },
          { label: 'Shipments', current: true }
        ]}
        navbarRight={<ShippingNavbarExtras showNewShipment={canPrepare} onNewShipment={handleNewShipment} />}
      >
        <div className="content ship-page ship-list-page ship-active-page">
          <div className="page-header">
            <div className="ship-list-title-block">
              <h1>{t('Shipments')}</h1>
              <p className="page-header-sub">
                {businessName} · {t('{count} shipments', { count: pagination.total ?? filtered.length })}
              </p>
            </div>
            <div className="page-header-right">
              {canPrepare && (
                <button
                  type="button"
                  className="btn-new-shipment ship-mobile-new-shipment"
                  onClick={handleNewShipment}
                  title={t('New Shipment')}
                  aria-label={t('New Shipment')}
                >
                  <i className="fas fa-plus" aria-hidden />
                  <span className="ship-chrome-label">{t('New Shipment')}</span>
                </button>
              )}
              {!isPicker && (
              <button
                type="button"
                className="btn-ghost"
                onClick={handlePrintDocs}
                title={t('Print Docs')}
                aria-label={t('Print Docs')}
              >
                <i className="fas fa-print" />
                <span className="ship-chrome-label">{t('Print Docs')}</span>
              </button>
              )}
              {!isPicker && (
              <button
                type="button"
                className="btn-ghost"
                onClick={handleExportAll}
                title={t('Export Shipments')}
                aria-label={t('Export Shipments')}
              >
                <i className="fas fa-file-excel" />
                <span className="ship-chrome-label">{t('Export Shipments')}</span>
              </button>
              )}
            </div>
          </div>

          <AccountantReadOnlyNotice module="shipping" />

          {!isPicker && (
          <TrackingConnectBar
            canManage={canOperate}
            busy={demoRunning}
            onCheck={handleRunTrackingDemo}
          />
          )}

          <PlanLimitBanner
            feature="shipments"
            label="Shipments this year"
            limit={shipmentLimit}
            used={shipmentsUsed}
            planId={planId}
          />

          {!isPicker && delayedCount > 0 && !alertDismissed && (
            <div className="alert-banner">
              <i className="fas fa-exclamation-triangle alert-icon" />
              <span className="alert-banner-text">
                <strong>
                  {delayedCount > 1
                    ? t('{count} shipments are delayed', { count: delayedCount })
                    : t('{count} shipment is delayed', { count: delayedCount })}
                </strong>
                {' '}{t('— review ETA and customs status.')}
              </span>
              <button type="button" className="alert-banner-link" onClick={() => setStatusFilter('Delayed')}>{t('Review →')}</button>
              <button type="button" className="alert-dismiss" onClick={() => setAlertDismissed(true)}><i className="fas fa-times" /></button>
            </div>
          )}

          <ShipmentFilterBar
            variant="all"
            status={statusFilter}
            carrier={carrierFilter}
            destination={destFilter}
            sort={sort}
            carriers={carrierOptions}
            destinations={destinationOptions}
            onStatus={setStatusFilter}
            onCarrier={setCarrierFilter}
            onDestination={setDestFilter}
            onSort={setSort}
            hideCarrier={isPicker}
            onClear={() => {
              setStatusFilter('');
              setCarrierFilter('');
              setDestFilter('');
              setSort(DEFAULT_SHIPMENT_SORT);
            }}
          />

          <ShipmentsTable
            shipments={selectableShipments}
            loading={loading}
            emptyMessage={filtersActive ? 'No shipments match these filters' : 'No shipments found'}
            onView={setDetail}
            onEdit={canEditShipment ? handleEdit : undefined}
            onDelete={canManageShipments ? handleDelete : undefined}
            onStart={canOperate ? handleStart : undefined}
            onCancel={canOperate ? handleCancelShipment : undefined}
            onRefreshLocation={isPicker || isWarehouseSupervisor || isWarehouseManager || isInventoryController ? undefined : handleRefreshLocation}
            refreshingLocationId={refreshingLocationId}
            selectable={!isPicker}
            pickerMode={isPicker}
            hideLandedCost={!showLandedCost}
            selection={selection}
            bulkBar={bulkBar}
          />
          <ShipmentPagination
            page={page}
            pages={pagination.pages || 1}
            total={pagination.total ?? filtered.length}
            pageSize={pagination.limit || pageSize}
            onPage={setPage}
            onPageSize={(size) => { setPageSize(size); setPage(1); }}
            disabled={loading}
          />
        </div>

        <ShipmentDetailModal
          open={Boolean(detail)}
          shipment={detail}
          onClose={() => setDetail(null)}
          onItemsChanged={refetch}
          onShipmentUpdated={(updated) => {
            setDetail(updated);
            refetch();
          }}
          readOnly={!canManageInventory || isOperationsReadOnly}
          canMoveStock={canManageInventory || canReceiveWarehouse || canPrepareShipments}
          completed={shipmentIsCompleted(detail)}
          canViewCost={canViewCost}
          showToast={showToast}
          onMarkArrived={canOperate ? handleMarkArrived : undefined}
        />
      </AppShell>

      <ShipmentDecisionModal
        open={Boolean(decision)}
        mode={decision?.mode}
        count={decision?.shipments?.length || 1}
        shipmentLabel={decision?.shipments?.length === 1 ? (decision.shipments[0].shipmentId || decision.shipments[0].id) : ''}
        saving={decisionBusy}
        onClose={closeDecision}
        onConfirm={confirmDecision}
      />
      {canPrepare && (
        <NewShipmentModal
          open={newOpen}
          onClose={() => setNewOpen(false)}
          onCreated={() => { refetch(); reloadUsage(); }}
          showToast={showToast}
        />
      )}
      <NewShipmentModal
        open={Boolean(editShipment) && canEditShipment}
        shipment={editShipment}
        trackingOnly={canOperate && !canPrepare}
        onClose={() => setEditShipment(null)}
        onUpdated={handleUpdated}
        showToast={showToast}
      />
    </>
  );
}
