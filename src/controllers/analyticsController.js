import asyncHandler from '../utils/asyncHandler.js';
import { sendData } from '../utils/respond.js';
import * as analyticsService from '../services/analyticsService.js';

export const summary = asyncHandler(async (req, res) => {
  sendData(res, await analyticsService.getSummary(req.user.id));
});

export const monthly = asyncHandler(async (req, res) => {
  const { year, month } = req.validated.query;
  sendData(res, await analyticsService.getMonthly(req.user.id, year, month));
});

export const insights = asyncHandler(async (req, res) => {
  sendData(res, await analyticsService.getInsights(req.user.id));
});

export const budgets = asyncHandler(async (req, res) => {
  sendData(res, await analyticsService.getBudgets(req.user.id));
});
