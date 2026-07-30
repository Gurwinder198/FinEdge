import { Router } from 'express';
import validate from '../middleware/validator.js';
import { registerSchema } from '../schemas/userSchemas.js';
import { register } from '../controllers/authController.js';

const router = Router();

router.post('/register', validate({ body: registerSchema }), register);

export default router;
