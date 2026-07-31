import mongoose from 'mongoose';
import * as transactionService from '../../src/services/transactionService.js';
import * as analyticsService from '../../src/services/analyticsService.js';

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
});
