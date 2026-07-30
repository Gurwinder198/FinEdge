import { Router } from 'express';
import requireAuth from '../middleware/requireAuth.js';
import validate from '../middleware/validator.js';
import {
  createTransactionSchema,
  listTransactionsQuerySchema,
} from '../schemas/transactionSchemas.js';
import { create, list } from '../controllers/transactionController.js';

const router = Router();

router.use(requireAuth);
router.post('/', validate({ body: createTransactionSchema }), create);
router.get('/', validate({ query: listTransactionsQuerySchema }), list);

export default router;
