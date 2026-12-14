import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { purchasesApi } from '../api';
import { normalizePurchase } from '../utils/normalizePurchase';
import { purchaseListQuery } from '../constants/purchaseFilters';
import { emitInventoryChanged } from '../utils/inventoryEvents';

export function usePurchases(options = {}) {
  const { user, loading: authLoading } = useAuth();
  const businessId = user?.defaultBusinessId || '';
  const {
    supplierId,
    page = 1,
    limit = 25,
    search,
    category,
    location,
    status,
    sort,
    datePreset,
    customFrom,
    customTo
  } = options;
  const [purchases, setPurchases] = useState([]);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const requestRef = useRef(0);

  const refetch = useCallback(async () => {
    if (authLoading) return;
    const requestId = ++requestRef.current;
    setLoading(true);
    setError(null);
    try {
      const params = purchaseListQuery({
        supplierId,
        page,
        limit,
        search,
        category,
        location,
        status,
        sort,
        datePreset,
        customFrom,
        customTo
      });
      const res = await purchasesApi.list(params);
      if (requestId !== requestRef.current) return;
      const list = (res.data.purchases || res.data.data || []).map(normalizePurchase);
      const pagination = res.data.pagination || {};
      setPurchases(list);
      setTotal(pagination.total ?? res.data.total ?? list.length);
      setPages(pagination.pages || Math.max(1, Math.ceil((pagination.total ?? list.length) / limit)));
    } catch (e) {
      if (requestId !== requestRef.current) return;
      setError(e.response?.data?.message || 'Failed to load purchases');
      setPurchases([]);
      setTotal(0);
      setPages(1);
    } finally {
      if (requestId === requestRef.current) setLoading(false);
    }
  }, [authLoading, businessId, supplierId, page, limit, search, category, location, status, sort, datePreset, customFrom, customTo]);

  useEffect(() => {
    refetch();
  }, [refetch]);

  useEffect(() => {
    const onFocus = () => refetch();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [refetch]);

  const bulkDelete = useCallback(
    async (ids, { reason, note } = {}) => {
      const res = await purchasesApi.bulkDelete(ids, { reason, note });
      emitInventoryChanged();
      await refetch();
      return res.data.deleted ?? ids.length;
    },
    [refetch]
  );

  const bulkUpdate = useCallback(
    async (ids, updates) => {
      const res = await purchasesApi.bulkUpdate(ids, updates);
      emitInventoryChanged();
      await refetch();
      return res.data;
    },
    [refetch]
  );

  const removeOne = useCallback(
    async (id) => {
      await purchasesApi.remove(id);
      emitInventoryChanged();
      await refetch();
    },
    [refetch]
  );

  return {
    purchases,
    total,
    pages,
    page,
    limit,
    loading,
    error,
    refetch,
    bulkDelete,
    bulkUpdate,
    removeOne,
    pagination: { page, pageSize: limit, total, pages }
  };
}
