import { Router } from 'express';
import { protect, attachUser, businessContext, requireBusiness } from '../middleware/auth.js';
import { authorizePermission, authorizeAnyPermission } from '../middleware/rbac.js';
import { requirePlanFeature, enforceShipmentYearlyLimit } from '../middleware/planLimits.js';
import * as ctrl from '../controllers/shippingController.js';

const router = Router();
router.use(protect, attachUser, businessContext, requireBusiness);

const viewAuth = authorizePermission('viewShipments');
const manageAuth = authorizePermission('manageShipments');
const prepareAuth = authorizeAnyPermission('manageShipments', 'prepareShipments');
const operateAuth = authorizeAnyPermission('manageShipments', 'operateShipments');
const updateAuth = authorizeAnyPermission('manageShipments', 'prepareShipments', 'operateShipments');

router.get('/stats', viewAuth, ctrl.getStats);
router.get('/activity', viewAuth, ctrl.listShippingActivity);
router.get('/tracking/status', viewAuth, ctrl.trackingStatus);
router.get('/shipments/next-id', viewAuth, ctrl.nextId);
router.get('/shipments', viewAuth, ctrl.listShipments);
router.get('/shipments/:shipmentId', viewAuth, ctrl.getShipment);
router.get('/shipments/:shipmentId/items', viewAuth, ctrl.listShipmentItems);
router.get('/shipments/:shipmentId/landed-cost', viewAuth, ctrl.getLandedCostSheet);
router.put('/shipments/:shipmentId/landed-cost', manageAuth, requirePlanFeature('shipping'), ctrl.saveLandedCostSheet);
router.get('/shipments/:shipmentId/tracking', viewAuth, ctrl.getTracking);
router.post('/shipments/:shipmentId/tracking/refresh', operateAuth, requirePlanFeature('shipping'), ctrl.refreshTracking);
router.get('/documents', viewAuth, ctrl.listDocuments);
router.get('/documents/:docId/file', viewAuth, ctrl.downloadDocument);
router.get('/documents/:docId', viewAuth, ctrl.getDocument);

router.post('/shipments', prepareAuth, requirePlanFeature('shipping'), enforceShipmentYearlyLimit, ctrl.createShipment);
router.put('/shipments/:shipmentId', updateAuth, requirePlanFeature('shipping'), ctrl.updateShipment);
router.patch('/shipments/:shipmentId/status', operateAuth, requirePlanFeature('shipping'), ctrl.updateStatus);
router.post('/shipments/:shipmentId/complete', operateAuth, requirePlanFeature('shipping'), ctrl.completeShipment);
router.patch('/shipments/:shipmentId/costs', manageAuth, requirePlanFeature('shipping'), ctrl.patchCosts);
router.delete('/shipments/:shipmentId', manageAuth, requirePlanFeature('shipping'), ctrl.deleteShipment);
router.post('/documents', prepareAuth, requirePlanFeature('shipping'), ctrl.createDocument);
router.put('/documents/:docId', prepareAuth, requirePlanFeature('shipping'), ctrl.updateDocument);
router.delete('/documents/:docId', prepareAuth, ctrl.deleteDocument);

export default router;
