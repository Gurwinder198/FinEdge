import { Router } from 'express';
import requireAuth from '../middleware/requireAuth.js';
import validate from '../middleware/validator.js';
import {
  createTransactionSchema,
  listTransactionsQuerySchema,
  updateTransactionSchema,
  idParamSchema,
} from '../schemas/transactionSchemas.js';
import { create, list, getOne, update, remove } from '../controllers/transactionController.js';

const router = Router();

router.use(requireAuth);
router.post('/', validate({ body: createTransactionSchema }), create);
router.get('/', validate({ query: listTransactionsQuerySchema }), list);
router.get('/:id', validate({ params: idParamSchema }), getOne);
router.patch(
  '/:id',
  validate({ params: idParamSchema, body: updateTransactionSchema }),
  update
);
router.delete('/:id', validate({ params: idParamSchema }), remove);

export default router;
