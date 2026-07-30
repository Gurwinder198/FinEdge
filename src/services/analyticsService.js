import * as transactionService from './transactionService.js';
import {
  summarize,
  groupByCategory,
  monthOverMonth,
  savingsRate,
  detectSpikes,
} from '../utils/analytics.js';
import { generateInsights } from '../utils/aiHelper.js';

const EPOCH = new Date(0);
const FAR_FUTURE = new Date('2999-12-31');
const SPIKE_LOOKBACK_MONTHS = 3;

function monthBounds(year, month) {
  return {
    start: new Date(Date.UTC(year, month - 1, 1)),
    end: new Date(Date.UTC(year, month, 0, 23, 59, 59, 999)),
  };
}

function previousMonth(year, month) {
  return month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 };
}

export async function getSummary(userId) {
  const transactions = await transactionService.findInRange(userId, EPOCH, FAR_FUTURE);
  return { summary: summarize(transactions), categories: groupByCategory(transactions) };
}

export async function getMonthly(userId, year, month) {
  const current = monthBounds(year, month);
  const prev = previousMonth(year, month);
  const previous = monthBounds(prev.year, prev.month);

  const [currentTxs, previousTxs] = await Promise.all([
    transactionService.findInRange(userId, current.start, current.end),
    transactionService.findInRange(userId, previous.start, previous.end),
  ]);

  const currentSummary = summarize(currentTxs);

  return {
    period: { year, month },
    summary: currentSummary,
    categories: groupByCategory(currentTxs),
    monthOverMonth: monthOverMonth(currentSummary, summarize(previousTxs)),
  };
}

export async function getInsights(userId, now = new Date()) {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth() + 1;

  const current = monthBounds(year, month);
  const currentTxs = await transactionService.findInRange(userId, current.start, current.end);

  const priorMonths = [];
  let cursor = { year, month };
  for (let i = 0; i < SPIKE_LOOKBACK_MONTHS; i += 1) {
    cursor = previousMonth(cursor.year, cursor.month);
    const bounds = monthBounds(cursor.year, cursor.month);
    const txs = await transactionService.findInRange(userId, bounds.start, bounds.end);
    priorMonths.push(groupByCategory(txs));
  }

  const summary = summarize(currentTxs);
  const categories = groupByCategory(currentTxs);

  const stats = {
    summary,
    categories,
    savingsRate: savingsRate(summary),
    spikes: detectSpikes(categories, priorMonths),
  };

  const insights = await generateInsights(stats);
  return { period: { year, month }, ...insights };
}
