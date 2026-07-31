import { Router } from 'express';
import requireAuth from '../middleware/requireAuth.js';
import validate from '../middleware/validator.js';
import { updateUserSchema } from '../schemas/userSchemas.js';
import { getMe, updateMe, deleteMe } from '../controllers/userController.js';

const router = Router();

router.use(requireAuth);
router.get('/me', getMe);
router.patch('/me', validate({ body: updateUserSchema }), updateMe);
router.delete('/me', deleteMe);

export default router;
