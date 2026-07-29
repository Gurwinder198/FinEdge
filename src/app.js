import express from 'express';
import asyncHandler from './utils/asyncHandler.js';
import { sendData } from './utils/respond.js';
import notFound from './middleware/notFound.js';
import errorHandler from './middleware/errorHandler.js';

const app = express();

app.use(express.json());

app.get(
  '/health',
  asyncHandler(async (req, res) => {
    sendData(res, { status: 'ok' });
  })
);

app.use(notFound);
app.use(errorHandler);

export default app;
