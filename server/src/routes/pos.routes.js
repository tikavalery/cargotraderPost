import { Router } from 'express';
import { protect, attachUser, businessContext, requireBusiness } from '../middleware/auth.js';
import { authorizePermission, authorizeAnyPermission } from '../middleware/rbac.js';
import { requirePlanFeature } from '../middleware/planLimits.js';
import * as ctrl from '../controllers/posController.js';
import * as momoCtrl from '../controllers/posMobileMoneyController.js';

const router = Router();
router.use(protect, attachUser, businessContext, requireBusiness);

const viewAuth = authorizeAnyPermission('manageSales', 'viewStores');
const salesViewAuth = authorizeAnyPermission('manageSales', 'viewStoreTransactions');
const manageAuth = authorizePermission('manageSales');

router.get('/customers', salesViewAuth, ctrl.listCustomers);
router.get('/transactions', salesViewAuth, ctrl.listTransactions);
router.get('/transactions/:transactionId/returnable', salesViewAuth, ctrl.getReturnableTransaction);
router.get('/transactions/:transactionId/receipt', salesViewAuth, ctrl.getTransactionReceipt);
router.get('/transactions/:transactionId', salesViewAuth, ctrl.getTransaction);
router.get('/sales-returns', salesViewAuth, ctrl.listSalesReturns);
router.get('/sales-returns/:returnId', salesViewAuth, ctrl.getSalesReturn);
router.delete('/sales-returns/:returnId', manageAuth, ctrl.deleteSalesReturn);
router.get('/held', viewAuth, ctrl.listHeld);
router.get('/held/:heldId/resume', viewAuth, ctrl.resumeHeld);
router.get('/register', viewAuth, ctrl.getRegister);
router.get('/stats/today', salesViewAuth, ctrl.todayStats);

router.get('/mobile-money/status/:txRef', manageAuth, momoCtrl.getMobileMoneyPaymentStatus);
router.post('/promo/validate', manageAuth, ctrl.validatePromo);
router.post('/transactions', manageAuth, requirePlanFeature('pos'), ctrl.createTransaction);
router.post('/mobile-money/initiate', manageAuth, requirePlanFeature('pos'), momoCtrl.initiateMobileMoneyPayment);
router.post('/held', manageAuth, ctrl.createHeld);
router.delete('/held/:heldId', manageAuth, ctrl.deleteHeld);
router.post('/returns', manageAuth, ctrl.processReturn);
router.patch('/register/close', manageAuth, ctrl.closeRegister);

export default router;
