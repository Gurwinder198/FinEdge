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

export const getOne = asyncHandler(async (req, res) => {
  const tx = await transactionService.getOwned(req.user.id, req.validated.params.id);
  sendData(res, tx.toJSON());
});

export const update = asyncHandler(async (req, res) => {
  const tx = await transactionService.updateTransaction(
    req.user.id,
    req.validated.params.id,
    req.validated.body
  );
  sendData(res, tx);
});

export const remove = asyncHandler(async (req, res) => {
  await transactionService.deleteTransaction(req.user.id, req.validated.params.id);
  res.status(204).end();
});
