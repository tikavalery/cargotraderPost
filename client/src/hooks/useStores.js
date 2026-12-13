import { useCallback, useEffect, useRef, useState } from 'react';
import { storesApi } from '../services/posApi';
import { onInventoryChanged } from '../utils/inventoryEvents';
import { useAuth } from '../context/AuthContext';

export function useStores({ lite = false, enabled = true } = {}) {
  const { user, loading: authLoading } = useAuth();
  const businessId = user?.defaultBusinessId || '';
  const [stores, setStores] = useState([]);
  const [meta, setMeta] = useState({ storeCount: 0, cityCount: 0, activeCount: 0 });
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState(null);
  const requestRef = useRef(0);

  const refetch = useCallback(async () => {
    if (authLoading) return;
    const requestId = ++requestRef.current;
    setLoading(true);
    setError(null);
    try {
      const res = await storesApi.list(lite ? { lite: '1' } : undefined);
      if (requestId !== requestRef.current) return;
      setStores(res.data.stores || res.data.data || []);
      setMeta(res.data.meta || {});
    } catch (e) {
      if (requestId !== requestRef.current) return;
      setError(e.response?.data?.message || 'Failed to load stores');
      setStores([]);
    } finally {
      if (requestId === requestRef.current) setLoading(false);
    }
  }, [authLoading, businessId, lite]);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return undefined;
    }
    refetch();
  }, [refetch, enabled]);

  useEffect(() => {
    if (!enabled) return undefined;
    return onInventoryChanged(refetch);
  }, [refetch, enabled]);

  return { stores, meta, loading, error, refetch };
}

export function filterStores(list, query) {
  const q = (query || '').trim().toLowerCase();
  if (!q) return list;
  return list.filter(
    (s) =>
      s.name?.toLowerCase().includes(q) ||
      s.address?.toLowerCase().includes(q) ||
      s.city?.toLowerCase().includes(q) ||
      s.manager?.toLowerCase().includes(q) ||
      s.storeId?.toLowerCase().includes(q)
  );
}
