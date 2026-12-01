import { useCallback, useEffect, useState } from 'react';
import { posApi } from '../services/posApi';

export function usePosTransactions(params = {}) {
  const { page = 1, limit = 25, storeId, search, status, payment, cashier, category, sort, dateFrom, dateTo } = params;
  const [transactions, setTransactions] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 25, total: 0, pages: 1 });
  const [meta, setMeta] = useState({ cashiers: [] });
  const [loading, setLoading] = useState(true);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const query = { page, limit };
      if (storeId) query.storeId = storeId;
      if (search) query.search = search;
      if (status) query.status = status;
      if (payment) query.payment = payment;
      if (cashier) query.cashier = cashier;
      if (category) query.category = category;
      if (sort) query.sort = sort;
      if (dateFrom) query.dateFrom = dateFrom;
      if (dateTo) query.dateTo = dateTo;
      const res = await posApi.transactions(query);
      const data = res.data?.data || [];
      const p = res.data?.pagination || {};
      const total = Number(p.total) || data.length;
      const pageSize = Number(p.limit) || limit;
      setTransactions(data);
      setMeta({ cashiers: Array.isArray(res.data?.meta?.cashiers) ? res.data.meta.cashiers : [] });
      setPagination({
        page: Number(p.page) || page,
        limit: pageSize,
        total,
        pages: Math.max(1, Math.ceil(total / pageSize))
      });
    } catch {
      setTransactions([]);
      setMeta({ cashiers: [] });
      setPagination({ page: 1, limit, total: 0, pages: 1 });
    } finally {
      setLoading(false);
    }
  }, [page, limit, storeId, search, status, payment, cashier, category, sort, dateFrom, dateTo]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  return { transactions, pagination, meta, loading, refetch: fetchAll };
}
