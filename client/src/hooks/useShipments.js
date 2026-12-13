import { useCallback, useEffect, useRef, useState } from 'react';
import { subscribeDocumentsChanged } from '../utils/documentEvents';
import { shippingApi } from '../services/shippingApi';
import { useAuth } from '../context/AuthContext';

export function useShipments(options = {}) {
  const { user, loading: authLoading } = useAuth();
  const businessId = user?.defaultBusinessId || '';
  const {
    enabled = true,
    mode = 'active',
    page = 1,
    limit = 50,
    search = '',
    status = '',
    carrier = '',
    dest = '',
    sort = '',
    year = ''
  } = options;
  const [shipments, setShipments] = useState([]);
  const [facets, setFacets] = useState({ carriers: [], destinations: [] });
  const [pagination, setPagination] = useState({ page: 1, limit, total: 0, pages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const requestRef = useRef(0);

  const refetch = useCallback(async ({ soft = false } = {}) => {
    if (authLoading) return;
    if (!enabled) {
      setShipments([]);
      setLoading(false);
      setError(null);
      return;
    }
    const requestId = ++requestRef.current;
    if (!soft) setLoading(true);
    setError(null);
    try {
      const params = {
        page,
        limit,
        search: search || undefined,
        status: status || undefined,
        carrier: carrier || undefined,
        dest: dest || undefined,
        sort: sort || undefined,
        year: year || undefined
      };
      if (mode) params.mode = mode;
      const res = await shippingApi.list(params);
      if (requestId !== requestRef.current) return;
      setShipments(res.data.shipments || []);
      setFacets({
        carriers: res.data.facets?.carriers || [],
        destinations: res.data.facets?.destinations || []
      });
      setPagination(res.data.pagination || { page, limit, total: 0, pages: 1 });
    } catch (e) {
      if (requestId !== requestRef.current) return;
      setError(e.response?.data?.message || 'Failed to load shipments');
      setShipments([]);
    } finally {
      if (requestId === requestRef.current) setLoading(false);
    }
  }, [authLoading, businessId, enabled, mode, page, limit, search, status, carrier, dest, sort, year]);

  useEffect(() => {
    refetch();
  }, [refetch]);

  const remove = useCallback(
    async (id) => {
      await shippingApi.remove(id);
      await refetch();
    },
    [refetch]
  );

  const create = useCallback(
    async (data) => {
      const res = await shippingApi.create(data);
      await refetch();
      return res.data.data;
    },
    [refetch]
  );

  return { shipments, facets, pagination, loading, error, refetch, remove, create };
}

export function useShipmentStats() {
  const { user, loading: authLoading } = useAuth();
  const businessId = user?.defaultBusinessId || '';
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const requestRef = useRef(0);

  const refetch = useCallback(async () => {
    if (authLoading) return;
    const requestId = ++requestRef.current;
    setLoading(true);
    try {
      const res = await shippingApi.stats();
      if (requestId !== requestRef.current) return;
      setStats(res.data);
    } catch {
      if (requestId !== requestRef.current) return;
      setStats(null);
    } finally {
      if (requestId === requestRef.current) setLoading(false);
    }
  }, [authLoading, businessId]);

  useEffect(() => {
    refetch();
  }, [refetch]);

  return { stats, loading, refetch };
}

const DOC_STATUS_CHIP_MAP = {
  Verified: 'verified',
  'Pending Review': 'pending',
  'Expiring Soon': 'expiring'
};

/**
 * @param {{
 *   page?: number,
 *   limit?: number,
 *   search?: string,
 *   statusChip?: string,
 *   type?: string,
 *   shipmentId?: string,
 *   sort?: string,
 *   paginated?: boolean
 * }} [options]
 */
export function useShipmentDocuments(options = {}) {
  const {
    page = 1,
    limit = 25,
    search = '',
    statusChip = 'All',
    type = 'all',
    shipmentId = '',
    sort = '',
    paginated = true
  } = options;
  const [documents, setDocuments] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, pageSize: 25, total: 0, pages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const { user, loading: authLoading } = useAuth();
  const businessId = user?.defaultBusinessId || '';
  const requestRef = useRef(0);

  const load = useCallback(async () => {
    if (authLoading) return;
    const requestId = ++requestRef.current;
    setLoading(true);
    setError(null);
    try {
      const params = {};
      if (search?.trim()) params.search = search.trim();
      if (statusChip && statusChip !== 'All') {
        params.status = DOC_STATUS_CHIP_MAP[statusChip] || String(statusChip).toLowerCase();
      }
      if (type && type !== 'all') params.type = type;
      if (shipmentId) params.shipmentId = shipmentId;
      if (sort) params.sort = sort;
      if (paginated) {
        params.page = page;
        params.limit = limit;
      }
      const res = await shippingApi.documents(params);
      if (requestId !== requestRef.current) return;
      const list = res.data.documents || [];
      setDocuments(list);
      const p = res.data.pagination;
      if (p) {
        setPagination({
          page: Number(p.page) || page,
          pageSize: Number(p.pageSize || p.limit) || limit,
          total: Number(p.total) || 0,
          pages: Number(p.pages) || 1
        });
      } else {
        setPagination({
          page: 1,
          pageSize: list.length || limit,
          total: Number(res.data.total) || list.length,
          pages: 1
        });
      }
    } catch (err) {
      if (requestId !== requestRef.current) return;
      setDocuments([]);
      setPagination({ page: 1, pageSize: limit, total: 0, pages: 1 });
      setError(err.response?.data?.message || 'Failed to load documents');
    } finally {
      if (requestId === requestRef.current) setLoading(false);
    }
  }, [authLoading, businessId, page, limit, search, statusChip, type, shipmentId, sort, paginated]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => subscribeDocumentsChanged(() => {
    load();
  }), [load]);

  return { documents, pagination, loading, error, reload: load };
}
