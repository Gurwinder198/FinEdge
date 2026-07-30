import asyncHandler from '../utils/asyncHandler.js';
import { sendData } from '../utils/respond.js';
import * as transactionService from '../services/transactionService.js';

export const create = asyncHandler(async (req, res) => {
  const tx = await transactionService.createTransaction(req.user.id, req.validated.body);
  sendData(res, tx, 201);
});

export const list = asyncHandler(async (req, res) => {
  const result = await transactionService.listTransactions(req.user.id, req.validated.query);
  sendData(res, result);
});
