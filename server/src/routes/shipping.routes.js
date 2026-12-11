import { Router } from 'express';
import { protect, attachUser, businessContext, requireBusiness } from '../middleware/auth.js';
import { authorizePermission, authorizeAnyPermission } from '../middleware/rbac.js';
import { requirePlanFeature, enforceShipmentYearlyLimit } from '../middleware/planLimits.js';
import * as ctrl from '../controllers/shippingController.js';

const router = Router();
router.use(protect, attachUser, businessContext, requireBusiness);

const viewAuth = authorizePermission('viewShipments');
const officeAuth = authorizePermission('viewShipmentOffice');
const activityAuth = authorizePermission('viewShippingActivity');
const manageAuth = authorizePermission('manageShipments');
const prepareAuth = authorizeAnyPermission('manageShipments', 'prepareShipments');
const documentWriteAuth = authorizePermission('manageShipmentDocuments');
const documentUploadAuth = authorizePermission('uploadShipmentDocuments');
const operateAuth = authorizeAnyPermission('manageShipments', 'operateShipments');
const updateAuth = authorizeAnyPermission('manageShipments', 'prepareShipments', 'operateShipments');
const pickAuth = authorizeAnyPermission('pickWarehouse', 'manageShipments', 'prepareShipments');

router.get('/stats', viewAuth, ctrl.getStats);
router.get('/activity', activityAuth, ctrl.listShippingActivity);
router.get('/tracking/status', officeAuth, ctrl.trackingStatus);
router.get('/shipments/next-id', officeAuth, ctrl.nextId);
router.get('/shipments', viewAuth, ctrl.listShipments);
router.get('/shipments/:shipmentId', viewAuth, ctrl.getShipment);
router.get('/shipments/:shipmentId/items', viewAuth, ctrl.listShipmentItems);
router.post('/shipments/:shipmentId/picks', pickAuth, requirePlanFeature('shipping'), ctrl.confirmShipmentPick);
router.get('/shipments/:shipmentId/landed-cost', officeAuth, ctrl.getLandedCostSheet);
router.put('/shipments/:shipmentId/landed-cost', prepareAuth, requirePlanFeature('shipping'), ctrl.saveLandedCostSheet);
router.get('/shipments/:shipmentId/tracking', officeAuth, ctrl.getTracking);
router.post('/shipments/:shipmentId/tracking/refresh', operateAuth, requirePlanFeature('shipping'), ctrl.refreshTracking);
router.get('/documents', officeAuth, ctrl.listDocuments);
router.get('/documents/:docId/file', officeAuth, ctrl.downloadDocument);
router.get('/documents/:docId', officeAuth, ctrl.getDocument);

router.post('/shipments', prepareAuth, requirePlanFeature('shipping'), enforceShipmentYearlyLimit, ctrl.createShipment);
router.put('/shipments/:shipmentId', updateAuth, requirePlanFeature('shipping'), ctrl.updateShipment);
router.patch('/shipments/:shipmentId/status', operateAuth, requirePlanFeature('shipping'), ctrl.updateStatus);
router.post('/shipments/:shipmentId/complete', operateAuth, requirePlanFeature('shipping'), ctrl.completeShipment);
router.patch('/shipments/:shipmentId/costs', prepareAuth, requirePlanFeature('shipping'), ctrl.patchCosts);
router.delete('/shipments/:shipmentId', manageAuth, requirePlanFeature('shipping'), ctrl.deleteShipment);
router.post('/documents', documentUploadAuth, requirePlanFeature('shipping'), ctrl.createDocument);
router.put('/documents/:docId', prepareAuth, requirePlanFeature('shipping'), ctrl.updateDocument);
router.delete('/documents/:docId', documentWriteAuth, ctrl.deleteDocument);

export default router;
