import { useMemo, useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import AppShell from '../../layout/AppShell';
import { usePosStore } from '../../context/PosStoreContext';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import { useLocale, useT } from '../../i18n/LanguageContext';
import { usePermissions } from '../../hooks/usePermissions';
import { usePosTransactions } from '../../hooks/usePosTransactions';
import { usePurchaseSelection } from '../../hooks/usePurchaseSelection';
import { CategoryFilterOptions } from '../../components/inventory/CategorySelectOptions';
import TransactionTable from '../../components/stores/TransactionTable';
import TransactionDetailModal from '../../components/stores/TransactionDetailModal';
import ProcessSaleReturnModal from '../../components/stores/ProcessSaleReturnModal';
import TablePagination from '../../components/common/TablePagination';
import {
  exportTransactionsCsv,
  isRefundableTransaction,
  printSelectedTransactions,
  printTransactionsReport
} from '../../utils/transactionExport';
import { printSaleReceipt } from '../../utils/saleReceipt';
import { posApi, storesApi } from '../../services/posApi';
import {
  DEFAULT_TXN_SORT,
  TXN_DATE_FILTERS,
  TXN_PAYMENT_FILTERS,
  TXN_SORT_OPTIONS,
  TXN_STATUS_FILTERS,
  txnDateRange,
  txnListQuery
} from '../../constants/transactionFilters';

function TransactionFilters({
  t,
  searchInput,
  onSearch,
  status,
  onStatus,
  payment,
  onPayment,
  category,
  onCategory,
  datePreset,
  onDate,
  customFrom,
  customTo,
  onCustomFrom,
  onCustomTo,
  sort,
  onSort,
  storeFilter,
  onStore,
  stores,
  showStore,
  cashier,
  onCashier,
  cashiers
}) {
  const cashierOptions = cashier && !cashiers.includes(cashier) ? [cashier, ...cashiers] : cashiers;
  const showCashier = cashierOptions.length > 1 || Boolean(cashier);
  const sortValue = TXN_SORT_OPTIONS.some((opt) => opt.value === sort) ? sort : DEFAULT_TXN_SORT;

  return (
    <div className="toolbar inv-action-bar txn-filters">
      <div className="toolbar-search">
        <i className="fas fa-search search-icon" />
        <input
          type="search"
          placeholder={t('Search transactions, customers, items…')}
          value={searchInput}
          onChange={(e) => onSearch(e.target.value)}
          aria-label={t('Search transactions, customers, items…')}
        />
      </div>
      {showStore && (
        <select
          className="filter-select"
          value={storeFilter || 'all'}
          aria-label={t('All stores')}
          onChange={(e) => onStore(e.target.value)}
        >
          <option value="all">{t('All stores')}</option>
          {stores.map((store) => (
            <option key={store.storeId} value={store.storeId}>
              {store.name}
            </option>
          ))}
        </select>
      )}
      <select
        className="filter-select"
        value={status}
        aria-label={t('All statuses')}
        onChange={(e) => onStatus(e.target.value)}
      >
        {TXN_STATUS_FILTERS.map((opt) => (
          <option key={opt.value || 'all-status'} value={opt.value}>
            {t(opt.label)}
          </option>
        ))}
      </select>
      <select
        className="filter-select"
        value={payment}
        aria-label={t('All payments')}
        onChange={(e) => onPayment(e.target.value)}
      >
        {TXN_PAYMENT_FILTERS.map((opt) => (
          <option key={opt.value || 'all-payment'} value={opt.value}>
            {t(opt.label)}
          </option>
        ))}
      </select>
      <select
        className="filter-select"
        value={category}
        aria-label={t('All categories')}
        onChange={(e) => onCategory(e.target.value)}
      >
        <CategoryFilterOptions allLabel="All categories" />
      </select>
      <select
        className="filter-select"
        value={datePreset}
        aria-label={t('Date range')}
        onChange={(e) => onDate(e.target.value)}
      >
        {TXN_DATE_FILTERS.map((opt) => (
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
            onChange={(e) => onCustomFrom(e.target.value)}
            aria-label={t('Start date')}
          />
          <input
            type="date"
            className="filter-select txn-date-input"
            value={customTo}
            min={customFrom || undefined}
            onChange={(e) => onCustomTo(e.target.value)}
            aria-label={t('End date')}
          />
        </>
      )}
      {showCashier && (
        <select
          className="filter-select"
          value={cashier}
          aria-label={t('All cashiers')}
          onChange={(e) => onCashier(e.target.value)}
        >
          <option value="">{t('All cashiers')}</option>
          {cashierOptions.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      )}
      <label className="inv-sort-control">
        <span className="inv-sort-label">{t('Sort by')}</span>
        <select
          className="filter-select inv-sort-select"
          value={sortValue}
          aria-label={t('Sort by')}
          onChange={(e) => onSort(e.target.value)}
        >
          {TXN_SORT_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {t(opt.label)}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

export default function TransactionsPage() {
  const t = useT();
  const locale = useLocale();
  const { user } = useAuth();
  const { stores, storeId, storeLocked } = usePosStore();
  const { showToast } = useToast();
  const { canManageSales } = usePermissions();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [payment, setPayment] = useState('');
  const [category, setCategory] = useState('');
  const [cashier, setCashier] = useState('');
  const [datePreset, setDatePreset] = useState('all');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [sort, setSort] = useState(DEFAULT_TXN_SORT);
  const [storeFilter, setStoreFilter] = useState(storeId || '');

  useEffect(() => {
    const id = setTimeout(() => setSearch(searchInput.trim()), 300);
    return () => clearTimeout(id);
  }, [searchInput]);

  useEffect(() => {
    setStoreFilter(storeId || '');
    setCashier('');
  }, [storeId]);

  useEffect(() => {
    setPage(1);
  }, [search, status, payment, category, cashier, datePreset, customFrom, customTo, sort, storeFilter]);

  const scopedStoreId = storeLocked ? storeId : storeFilter === 'all' ? '' : storeFilter;
  const range = useMemo(
    () => txnDateRange(datePreset, new Date(), { from: customFrom, to: customTo }),
    [datePreset, customFrom, customTo]
  );
  const { transactions, pagination, meta, loading, refetch } = usePosTransactions({
    storeId: scopedStoreId,
    search,
    status,
    payment,
    category,
    cashier,
    sort,
    dateFrom: range.dateFrom,
    dateTo: range.dateTo,
    page,
    limit: pageSize
  });
  const [detail, setDetail] = useState(null);
  const [returnTxnId, setReturnTxnId] = useState(null);
  const [receiptBusyId, setReceiptBusyId] = useState('');

  const rows = useMemo(
    () => transactions.map((txn) => ({ ...txn, selectId: txn.transactionId })),
    [transactions]
  );
  const selection = usePurchaseSelection(rows);

  const handleDownloadReceipt = async (txn) => {
    const id = txn?.transactionId;
    if (!id || receiptBusyId) return;
    setReceiptBusyId(id);
    try {
      let copy = txn.receipt;
      if (!copy?.lines) {
        try {
          const res = await posApi.receipt(id);
          copy = res.data?.data;
        } catch {
          copy = null;
        }
      }
      if (!copy?.lines) {
        let storeAddress = '';
        let storePhone = '';
        try {
          const res = await storesApi.list();
          const stores = res.data?.stores || res.data?.data || [];
          const store = stores.find((row) => row.storeId === txn.storeId || row.name === txn.storeName);
          if (store) {
            storeAddress = store.address && store.address !== '—' ? store.address : '';
            storePhone = store.phone || '';
          }
        } catch {
          storeAddress = '';
        }
        copy = {
          ...txn,
          businessName: user?.businessName || 'CargoTrader',
          storeAddress,
          storePhone
        };
      }
      const opened = printSaleReceipt(copy, { t, locale });
      if (!opened) showToast(t('Allow pop-ups to print the receipt'));
    } catch {
      showToast(t('Could not open this receipt'));
    } finally {
      setReceiptBusyId('');
    }
  };

  const openReturn = (txn) => {
    setDetail(null);
    setReturnTxnId(txn.transactionId);
  };

  const handleReturnSuccess = () => {
    refetch();
    selection.clearSelection();
    setReturnTxnId(null);
  };

  const loadFilteredTransactions = async () => {
    const res = await posApi.transactions(
      txnListQuery({
        storeId: scopedStoreId,
        search,
        status,
        payment,
        category,
        cashier,
        sort,
        datePreset,
        customFrom,
        customTo,
        page: 1,
        limit: 500
      })
    );
    const data = res.data?.data || [];
    const total = Number(res.data?.pagination?.total) || data.length;
    return { data, total };
  };

  const handleExportAll = async () => {
    try {
      const { data, total } = await loadFilteredTransactions();
      if (!data.length) {
        showToast('No transactions to export');
        return;
      }
      const ok = exportTransactionsCsv(data, {
        filename: `transactions-${data.length}.csv`
      });
      if (!ok) return;
      if (total > data.length) {
        showToast(t('Exported the first {count} of {total} transactions', { count: data.length, total }), 'success');
      } else {
        showToast(`Exported ${data.length} transaction(s)`, 'success');
      }
    } catch {
      showToast('No transactions to export');
    }
  };

  const handlePrintReport = async () => {
    try {
      const { data, total } = await loadFilteredTransactions();
      if (!data.length) {
        showToast('No transactions to print');
        return;
      }
      const ok = printTransactionsReport(data, { title: 'Transactions Report' });
      if (!ok) {
        showToast('Allow pop-ups to print the transactions report');
        return;
      }
      if (total > data.length) {
        showToast(t('Printed the first {count} of {total} transactions', { count: data.length, total }));
      }
    } catch {
      showToast('No transactions to print');
    }
  };

  const handleExportSelected = () => {
    if (!selection.count) {
      showToast('Select transactions to export');
      return;
    }
    const ok = exportTransactionsCsv(selection.selectedRows, {
      filename: `transactions-selected-${selection.count}.csv`
    });
    if (ok) showToast(`Exported ${selection.count} selected transaction(s)`, 'success');
  };

  const handlePrintSelected = () => {
    if (!selection.count) {
      showToast('Select transactions to print');
      return;
    }
    const ok = printSelectedTransactions(selection.selectedRows);
    if (!ok) showToast('Allow pop-ups to print selected transactions');
  };

  const handleRefundSelected = () => {
    const eligible = selection.selectedRows.filter(isRefundableTransaction);
    if (!eligible.length) {
      showToast('Select a completed or partially returned transaction to refund');
      return;
    }
    if (eligible.length !== 1 || selection.count !== 1) {
      showToast('Select exactly one eligible transaction to refund');
      return;
    }
    openReturn(eligible[0]);
  };

  return (
    <>
      <AppShell
        className="app-shell--transactions"
        hideSearch
        breadcrumbs={[
          { label: 'Stores', to: '/stores' },
          { label: 'POS', to: '/stores/pos' },
          { label: 'Transactions', current: true }
        ]}
        userMenuProps={{ avatarVariant: 'primary' }}
        navbarRight={
          <div className="header-actions">
            <Link
              to="/stores/pos"
              className="pos-back-link"
              title={t('Back to Terminal')}
              aria-label={t('Back to Terminal')}
            >
              <i className="fas fa-arrow-left" />
              <span className="txn-chrome-label">{t('Back to Terminal')}</span>
            </Link>
          </div>
        }
      >
        <div className="content txn-page">
          <div className="pos-page-header pur-all-header">
            <div>
              <h1>
                <i className="fas fa-receipt" /> {t('All Transactions')}
              </h1>
              <p className="page-sub">
                {t('View sales, process returns, and refund directly from each transaction')}
              </p>
            </div>
            <div className="header-btns">
              <button
                type="button"
                className="btn-secondary"
                onClick={handleExportAll}
                title={t('Export All Transactions')}
                aria-label={t('Export All Transactions')}
              >
                <i className="fas fa-file-excel" />
                <span className="txn-chrome-label">{t('Export All Transactions')}</span>
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={handlePrintReport}
                title={t('Print Transactions Report')}
                aria-label={t('Print Transactions Report')}
              >
                <i className="fas fa-print" />
                <span className="txn-chrome-label">{t('Print Transactions Report')}</span>
              </button>
            </div>
          </div>

          <TransactionFilters
            t={t}
            searchInput={searchInput}
            onSearch={setSearchInput}
            status={status}
            onStatus={setStatus}
            payment={payment}
            onPayment={setPayment}
            category={category}
            onCategory={setCategory}
            datePreset={datePreset}
            onDate={setDatePreset}
            customFrom={customFrom}
            customTo={customTo}
            onCustomFrom={setCustomFrom}
            onCustomTo={setCustomTo}
            sort={sort}
            onSort={setSort}
            storeFilter={storeFilter}
            onStore={(value) => {
              setStoreFilter(value);
              setCashier('');
            }}
            stores={stores}
            showStore={!storeLocked && stores.length > 1}
            cashier={cashier}
            onCashier={setCashier}
            cashiers={meta?.cashiers || []}
          />

          <TransactionTable
            transactions={rows}
            loading={loading}
            selection={selection}
            onView={setDetail}
            onReturn={canManageSales ? openReturn : undefined}
            onExportSelected={handleExportSelected}
            onPrintSelected={handlePrintSelected}
            onRefundSelected={canManageSales ? handleRefundSelected : undefined}
            onDownloadReceipt={handleDownloadReceipt}
            receiptBusyId={receiptBusyId}
            emptyLabel={
              search || status || payment || cashier || datePreset !== 'all' || customFrom || customTo || storeFilter === 'all'
                ? t('No transactions match these filters')
                : ''
            }
            canManage={canManageSales}
          />
          <TablePagination
            page={pagination.page || page}
            pages={pagination.pages || 1}
            total={pagination.total ?? rows.length}
            pageSize={pagination.limit || pageSize}
            onPage={setPage}
            onPageSize={(size) => { setPageSize(size); setPage(1); }}
            noun="transactions"
            disabled={loading}
          />
        </div>
      </AppShell>

      <TransactionDetailModal
        transaction={detail}
        open={!!detail}
        onClose={() => setDetail(null)}
        onReturn={canManageSales ? openReturn : undefined}
        canReturn={canManageSales}
      />

      <ProcessSaleReturnModal
        open={Boolean(returnTxnId)}
        transactionId={returnTxnId}
        onClose={() => setReturnTxnId(null)}
        onSuccess={handleReturnSuccess}
        showToast={showToast}
      />
    </>
  );
}
