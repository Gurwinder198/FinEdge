import { Router } from 'express';
import validate from '../middleware/validator.js';
import { authLimiter } from '../middleware/rateLimiter.js';
import { registerSchema, loginSchema } from '../schemas/userSchemas.js';
import { register, login } from '../controllers/authController.js';

const router = Router();

router.post('/register', authLimiter, validate({ body: registerSchema }), register);
router.post('/login', authLimiter, validate({ body: loginSchema }), login);

export default router;
