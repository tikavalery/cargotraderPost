import { useCallback, useEffect, useRef, useState } from 'react';
import { warehousesApi } from '../api';
import { onInventoryChanged } from '../utils/inventoryEvents';
import { useAuth } from '../context/AuthContext';

export function useWarehouses({ enabled = true } = {}) {
  const { user, loading: authLoading } = useAuth();
  const businessId = user?.defaultBusinessId || '';
  const [warehouses, setWarehouses] = useState([]);
  const [meta, setMeta] = useState({ locationCount: 0, countryCount: 0 });
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState(null);
  const requestRef = useRef(0);

  const refetch = useCallback(async () => {
    if (authLoading) return;
    const requestId = ++requestRef.current;
    setLoading(true);
    setError(null);
    try {
      const res = await warehousesApi.list();
      if (requestId !== requestRef.current) return;
      setWarehouses(res.data.warehouses || []);
      setMeta(res.data.meta || {});
    } catch (e) {
      if (requestId !== requestRef.current) return;
      setError(e.response?.data?.message || 'Failed to load warehouses');
      setWarehouses([]);
    } finally {
      if (requestId === requestRef.current) setLoading(false);
    }
  }, [authLoading, businessId]);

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

  return { warehouses, meta, loading, error, refetch };
}

export function filterWarehouses(list, query) {
  const q = (query || '').trim().toLowerCase();
  if (!q) return list;
  return list.filter(
    (w) =>
      w.name?.toLowerCase().includes(q) ||
      w.address?.toLowerCase().includes(q) ||
      w.manager?.toLowerCase().includes(q)
  );
}
