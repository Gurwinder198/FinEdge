import * as transactionService from './transactionService.js';
import {
  summarize,
  groupByCategory,
  monthOverMonth,
  savingsRate,
  detectSpikes,
  suggestBudgets,
} from '../utils/analytics.js';
import { generateInsights } from '../utils/aiHelper.js';
import { TTLCache, DEFAULT_TTL_MS } from './cacheService.js';
import { bus, TRANSACTION_CHANGED } from '../utils/eventBus.js';

const EPOCH = new Date(0);
const FAR_FUTURE = new Date('2999-12-31');
const SPIKE_LOOKBACK_MONTHS = 3;

// Cache for GET /api/analytics/summary only — getMonthly and getInsights are
// left uncached to keep the change surface small. Exported so tests can
// assert on it directly (e.g. that a key was populated, or evicted).
export const summaryCache = new TTLCache();

function summaryKey(userId) {
  return `summary:${userId}`;
}

// Invalidate immediately on any write by the affected user, rather than
// waiting out the TTL — a stale summary after a write is the one outcome
// this cache must never produce. Scoped to the event's userId so a write by
// one user never evicts another user's cached summary.
bus.on(TRANSACTION_CHANGED, ({ userId }) => {
  summaryCache.delete(summaryKey(userId));
});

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
  const key = summaryKey(userId);
  const cached = summaryCache.get(key);
  if (cached) {
    return cached;
  }

  const transactions = await transactionService.findInRange(userId, EPOCH, FAR_FUTURE);
  const result = { summary: summarize(transactions), categories: groupByCategory(transactions) };
  summaryCache.set(key, result, DEFAULT_TTL_MS);
  return result;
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

async function currentAndPriorMonthCategories(userId, now) {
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

  return { year, month, currentTxs, priorMonths };
}

export async function getInsights(userId, now = new Date()) {
  const { year, month, currentTxs, priorMonths } = await currentAndPriorMonthCategories(
    userId,
    now
  );

  const summary = summarize(currentTxs);
  const categories = groupByCategory(currentTxs);

  const stats = {
    summary,
    categories,
    savingsRate: savingsRate(summary),
    spikes: detectSpikes(categories, priorMonths),
    budgets: suggestBudgets(categories, priorMonths),
  };

  const insights = await generateInsights(stats);
  return { period: { year, month }, ...insights };
}

export async function getBudgets(userId, now = new Date()) {
  const { year, month, currentTxs, priorMonths } = await currentAndPriorMonthCategories(
    userId,
    now
  );

  const categories = groupByCategory(currentTxs);

  return {
    period: { year, month },
    budgets: suggestBudgets(categories, priorMonths),
  };
}
