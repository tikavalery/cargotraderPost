import { Router } from 'express';
import { protect, attachUser, businessContext, requireBusiness } from '../middleware/auth.js';
import { authorizePermission, authorizeAnyPermission } from '../middleware/rbac.js';
import { requirePlanFeature, enforceWarehouseLimit, enforceInventoryLimit } from '../middleware/planLimits.js';
import * as ctrl from '../controllers/warehouseController.js';

const router = Router();
router.use(protect, attachUser, businessContext, requireBusiness);

const viewAuth = authorizeAnyPermission('manageInventory', 'viewWarehouses');
const manageAuth = authorizePermission('manageInventory');
const adjustAuth = authorizeAnyPermission('manageInventory', 'adjustInventory');

router.get('/kpis', viewAuth, ctrl.getKpis);
router.get('/', viewAuth, ctrl.listWarehouses);
router.get('/:warehouseId', viewAuth, ctrl.getWarehouse);
router.get('/:warehouseId/stock', viewAuth, ctrl.getStock);
router.get('/:warehouseId/logs', viewAuth, ctrl.getLogs);

router.post(
  '/transfer',
  authorizeAnyPermission('manageInventory', 'adjustInventory', 'manageSales', 'manageStoreStock', 'receiveWarehouse', 'pickWarehouse', 'prepareShipments'),
  ctrl.transferStock
);
router.post('/', authorizePermission('manageWarehouses'), enforceWarehouseLimit, ctrl.createWarehouse);
router.put('/:warehouseId', authorizePermission('manageWarehouses'), ctrl.updateWarehouse);
router.delete('/:warehouseId', authorizePermission('manageWarehouses'), ctrl.deleteWarehouse);
router.post(
  '/:warehouseId/stock',
  authorizeAnyPermission('manageInventory', 'receiveWarehouse'),
  enforceInventoryLimit,
  ctrl.addStock
);
router.put('/:warehouseId/stock/:itemId', adjustAuth, ctrl.updateStock);
router.delete('/:warehouseId/stock/:itemId', manageAuth, ctrl.deleteStock);
router.post('/:warehouseId/write-offs', adjustAuth, ctrl.writeOffStock);

export default router;
