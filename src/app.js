import express from 'express';
import cors from 'cors';
import asyncHandler from './utils/asyncHandler.js';
import { sendData } from './utils/respond.js';
import logger from './middleware/logger.js';
import notFound from './middleware/notFound.js';
import errorHandler from './middleware/errorHandler.js';
import { apiLimiter } from './middleware/rateLimiter.js';
import authRoutes from './routes/authRoutes.js';
import userRoutes from './routes/userRoutes.js';
import transactionRoutes from './routes/transactionRoutes.js';
import analyticsRoutes from './routes/analyticsRoutes.js';
import streamRoutes from './routes/streamRoutes.js';
import env from './config/env.js';

const app = express();

app.use(logger(process.env.NODE_ENV === 'test' ? { write: () => {} } : undefined));
app.use(
  cors({
    origin: env.corsOrigin,
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);
app.use(express.json());

app.get(
  '/health',
  asyncHandler(async (req, res) => {
    sendData(res, { status: 'ok' });
  })
);

app.use('/api', apiLimiter);

app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/transactions', transactionRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/stream', streamRoutes);

app.use(notFound);
app.use(errorHandler);

export default app;
