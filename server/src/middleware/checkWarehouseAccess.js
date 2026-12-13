import {
  getAssignedWarehouseIds,
  isWarehouseWorkerRole,
  warehouseScopeLabels
} from '../utils/warehouseScope.js';

/**
 * Attaches warehouse scope when the signed-in role is limited to assigned warehouses.
 * Business Owner, Manager, and Admin stay unrestricted (warehouseIds = null).
 */
export async function checkWarehouseAccess(req, res, next) {
  const restricted = isWarehouseWorkerRole(req.businessRole);
  const warehouseIds = getAssignedWarehouseIds(req.userDoc, req.businessId, req.businessRole);

  req.warehouseScope = {
    restricted,
    warehouseIds: warehouseIds || [],
    labels: []
  };

  if (restricted && warehouseIds?.length) {
    req.warehouseScope.labels = await warehouseScopeLabels(req.businessId, warehouseIds);
  }

  next();
}
