import { Router } from 'express';
import requireAuth from '../middleware/requireAuth.js';
import validate from '../middleware/validator.js';
import { monthlyQuerySchema } from '../schemas/analyticsSchemas.js';
import { summary, monthly, insights } from '../controllers/analyticsController.js';

const router = Router();

router.use(requireAuth);
router.get('/summary', summary);
router.get('/monthly', validate({ query: monthlyQuerySchema }), monthly);
router.get('/insights', insights);

export default router;
