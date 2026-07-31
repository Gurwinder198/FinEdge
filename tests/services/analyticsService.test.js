import { jest } from '@jest/globals';
import mongoose from 'mongoose';
import * as transactionService from '../../src/services/transactionService.js';
import * as analyticsService from '../../src/services/analyticsService.js';
import { summaryCache } from '../../src/services/analyticsService.js';
import { bus, TRANSACTION_CHANGED } from '../../src/utils/eventBus.js';

const userId = new mongoose.Types.ObjectId();

async function seedExpense(amount, category, utcMonthIndex) {
  await transactionService.createTransaction(userId, {
    type: 'expense',
    amount,
    category,
    date: new Date(Date.UTC(2026, utcMonthIndex, 15)),
  });
}

describe('analyticsService.getInsights', () => {
  it('flags a category with a genuine spike against its recent average', async () => {
    // Target month: June 2026 (UTC month index 5). Prior months: May (4), April (3), March (2).
    await seedExpense(100, 'entertainment', 4); // May
    await seedExpense(100, 'entertainment', 3); // April
    await seedExpense(100, 'entertainment', 2); // March
    await seedExpense(300, 'entertainment', 5); // June - ~3x the prior average

    const now = new Date(Date.UTC(2026, 5, 15));
    const result = await analyticsService.getInsights(userId, now);

    expect(result.generatedBy).toBe('rules');
    expect(result.findings).toContain(
      'Spending on entertainment was 3x its recent average of 100.'
    );
  });

  it('adds a saving-tip finding when a category is over its suggested budget', async () => {
    await seedExpense(100, 'entertainment', 4); // May
    await seedExpense(100, 'entertainment', 3); // April
    await seedExpense(100, 'entertainment', 2); // March
    await seedExpense(300, 'entertainment', 5); // June - over the suggested 100 budget

    const now = new Date(Date.UTC(2026, 5, 15));
    const result = await analyticsService.getInsights(userId, now);

    expect(
      result.findings.some(
        (f) => f.includes('entertainment') && f.includes('suggested monthly budget')
      )
    ).toBe(true);
  });
});

describe('analyticsService.getBudgets', () => {
  it('proposes a budget from prior months for the current calendar month, scoped to the caller', async () => {
    const someUser = new mongoose.Types.ObjectId();
    await transactionService.createTransaction(someUser, {
      type: 'expense',
      amount: 100,
      category: 'food',
      date: new Date(Date.UTC(2026, 4, 15)), // May
    });
    await transactionService.createTransaction(someUser, {
      type: 'expense',
      amount: 300,
      category: 'food',
      date: new Date(Date.UTC(2026, 5, 15)), // June - this month
    });

    const now = new Date(Date.UTC(2026, 5, 20));
    const result = await analyticsService.getBudgets(someUser, now);

    expect(result.period).toEqual({ year: 2026, month: 6 });
    expect(result.budgets).toContainEqual({
      category: 'food',
      suggested: 100,
      current: 300,
      status: 'over',
    });
  });
});

describe('analyticsService.getSummary caching', () => {
  // The cache is a shared, module-scoped instance. The database is cleared
  // between tests by tests/setup.js, but nothing clears the cache — without
  // this, a value cached by one test can leak into the next and mask bugs.
  beforeEach(() => {
    summaryCache.clear();
  });

  it('serves the second call for the same user from the cache', async () => {
    const userA = new mongoose.Types.ObjectId();
    await transactionService.createTransaction(userA, {
      type: 'income',
      amount: 500,
      category: 'salary',
      date: new Date(Date.UTC(2026, 0, 1)),
    });

    const first = await analyticsService.getSummary(userA);
    expect(summaryCache.get(`summary:${userA}`)).toBeDefined();

    const second = await analyticsService.getSummary(userA);
    expect(second).toEqual(first);
  });

  it('reflects a new total after a transaction is created (anti-staleness)', async () => {
    const userA = new mongoose.Types.ObjectId();
    await transactionService.createTransaction(userA, {
      type: 'income',
      amount: 500,
      category: 'salary',
      date: new Date(Date.UTC(2026, 0, 1)),
    });

    const before = await analyticsService.getSummary(userA);
    expect(before.summary.income).toBe(500);

    await transactionService.createTransaction(userA, {
      type: 'expense',
      amount: 200,
      category: 'food',
      date: new Date(Date.UTC(2026, 0, 2)),
    });

    const after = await analyticsService.getSummary(userA);
    expect(after.summary.expense).toBe(200);
    expect(after.summary.net).toBe(300);
  });

  it('reflects the removal after a transaction is deleted', async () => {
    const userA = new mongoose.Types.ObjectId();
    const tx = await transactionService.createTransaction(userA, {
      type: 'expense',
      amount: 150,
      category: 'food',
      date: new Date(Date.UTC(2026, 0, 1)),
    });

    const before = await analyticsService.getSummary(userA);
    expect(before.summary.expense).toBe(150);

    await transactionService.deleteTransaction(userA, tx.id);

    const after = await analyticsService.getSummary(userA);
    expect(after.summary.expense).toBe(0);
    expect(after.summary.count).toBe(0);
  });

  it('does not let a write by user A evict user B cached summary', async () => {
    const userA = new mongoose.Types.ObjectId();
    const userB = new mongoose.Types.ObjectId();

    await transactionService.createTransaction(userB, {
      type: 'income',
      amount: 700,
      category: 'salary',
      date: new Date(Date.UTC(2026, 0, 1)),
    });

    // Populate both users' cache entries.
    await analyticsService.getSummary(userA);
    await analyticsService.getSummary(userB);
    expect(summaryCache.get(`summary:${userA}`)).toBeDefined();
    expect(summaryCache.get(`summary:${userB}`)).toBeDefined();

    // A write by A must only evict A's entry.
    await transactionService.createTransaction(userA, {
      type: 'expense',
      amount: 50,
      category: 'food',
      date: new Date(Date.UTC(2026, 0, 3)),
    });

    expect(summaryCache.get(`summary:${userA}`)).toBeUndefined();
    expect(summaryCache.get(`summary:${userB}`)).toBeDefined();
  });
});

describe('transaction event bus', () => {
  it('createTransaction emits TRANSACTION_CHANGED with a string userId and action "created"', async () => {
    const listener = jest.fn();
    bus.once(TRANSACTION_CHANGED, listener);

    const someUser = new mongoose.Types.ObjectId();
    await transactionService.createTransaction(someUser, {
      type: 'income',
      amount: 10,
      category: 'misc',
      date: new Date(Date.UTC(2026, 0, 1)),
    });

    expect(listener).toHaveBeenCalledTimes(1);
    const payload = listener.mock.calls[0][0];
    expect(payload.action).toBe('created');
    expect(typeof payload.userId).toBe('string');
    expect(payload.userId).toBe(String(someUser));
  });
});
