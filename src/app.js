import express from 'express';
import asyncHandler from './utils/asyncHandler.js';
import { sendData } from './utils/respond.js';
import logger from './middleware/logger.js';
import notFound from './middleware/notFound.js';
import errorHandler from './middleware/errorHandler.js';
import authRoutes from './routes/authRoutes.js';

const app = express();

app.use(logger(process.env.NODE_ENV === 'test' ? { write: () => {} } : undefined));
app.use(express.json());

app.get(
  '/health',
  asyncHandler(async (req, res) => {
    sendData(res, { status: 'ok' });
  })
);

app.use('/api/auth', authRoutes);

app.use(notFound);
app.use(errorHandler);

export default app;
