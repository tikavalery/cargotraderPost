import { useCallback, useEffect, useRef, useState } from 'react';
import { warehousesApi } from '../api';
import { onInventoryChanged } from '../utils/inventoryEvents';

export function useWarehouseDetail(warehouseId, {
  category = '',
  group = '',
  sort = '',
  search = '',
  page = 1,
  limit = 25,
  paginated = true
} = {}) {
  const [warehouse, setWarehouse] = useState(null);
  const [stock, setStock] = useState([]);
  const [groups, setGroups] = useState([]);
  const [logs, setLogs] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, pageSize: 25, total: 0, pages: 1 });
  const [loading, setLoading] = useState(false);
  const requestRef = useRef(0);

  const load = useCallback(async () => {
    if (!warehouseId) return;
    const requestId = ++requestRef.current;
    const requestedId = warehouseId;
    setLoading(true);
    try {
      const stockParams = {};
      if (category) stockParams.category = category;
      if (group) stockParams.group = group;
      if (sort) stockParams.sort = sort;
      if (search?.trim()) stockParams.search = search.trim();
      if (paginated) {
        stockParams.page = page;
        stockParams.limit = limit;
      }

      const [whRes, stockRes, logsRes] = await Promise.all([
        warehousesApi.get(requestedId),
        warehousesApi.stock(requestedId, stockParams),
        warehousesApi.logs(requestedId)
      ]);
      if (requestId !== requestRef.current) return;
      setWarehouse(whRes.data.data);
      setStock(stockRes.data.data || []);
      setGroups(stockRes.data.groups || []);
      setLogs(logsRes.data.data || []);
      const p = stockRes.data.pagination;
      if (p) {
        setPagination({
          page: Number(p.page) || page,
          pageSize: Number(p.pageSize || p.limit) || limit,
          total: Number(p.total) || 0,
          pages: Number(p.pages) || 1
        });
      } else {
        const list = stockRes.data.data || [];
        setPagination({ page: 1, pageSize: list.length || limit, total: list.length, pages: 1 });
      }
    } catch {
      if (requestId !== requestRef.current) return;
      setWarehouse(null);
      setStock([]);
      setGroups([]);
      setPagination({ page: 1, pageSize: limit, total: 0, pages: 1 });
    } finally {
      if (requestId === requestRef.current) setLoading(false);
    }
  }, [warehouseId, category, group, sort, search, page, limit, paginated]);

  useEffect(() => {
    setWarehouse(null);
    setStock([]);
    setGroups([]);
    setLogs([]);
  }, [warehouseId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => onInventoryChanged(load), [load]);

  return { warehouse, stock, groups, logs, pagination, loading, reload: load };
}
