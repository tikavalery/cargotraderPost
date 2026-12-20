import { Router } from 'express';
import { protect, attachUser, businessContext } from '../middleware/auth.js';
import * as ctrl from '../controllers/reviewController.js';

const router = Router();
router.use(protect, attachUser, businessContext);

router.get('/', ctrl.list);
router.put('/me', ctrl.save);
router.delete('/me', ctrl.remove);

export default router;
