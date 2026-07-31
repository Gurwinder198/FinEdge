import { jest } from '@jest/globals';
import { buildRuleInsights, generateInsights } from '../../src/utils/aiHelper.js';

const stats = {
  summary: { income: 1000, expense: 550, net: 450, count: 4 },
  categories: [
    { category: 'rent', income: 0, expense: 300, net: -300, count: 1 },
    { category: 'food', income: 0, expense: 250, net: -250, count: 2 },
  ],
  savingsRate: 0.45,
  spikes: [{ category: 'food', current: 250, average: 100, ratio: 2.5 }],
};

describe('buildRuleInsights', () => {
  it('names the top spending category and the savings rate', () => {
    const result = buildRuleInsights(stats);
    expect(result.headline).toContain('45%');
    expect(result.findings.join(' ')).toContain('rent');
  });

  it('reports each spike', () => {
    const result = buildRuleInsights(stats);
    expect(result.findings.some((f) => f.includes('food') && f.includes('2.5'))).toBe(true);
  });

  it('handles a month with no transactions', () => {
    const empty = {
      summary: { income: 0, expense: 0, net: 0, count: 0 },
      categories: [],
      savingsRate: 0,
      spikes: [],
    };
    const result = buildRuleInsights(empty);
    expect(result.findings).toEqual(['No transactions recorded for this period.']);
  });

  it('adds a saving-tip finding naming the category most over its suggested budget', () => {
    const withBudgets = {
      ...stats,
      budgets: [
        { category: 'rent', suggested: 200, current: 300, status: 'over' },
        { category: 'food', suggested: 300, current: 250, status: 'under' },
      ],
    };
    const result = buildRuleInsights(withBudgets);
    expect(
      result.findings.some((f) => f.includes('rent') && f.includes('100') && f.includes('200'))
    ).toBe(true);
  });

  it('adds no saving-tip finding when budgets is absent or empty', () => {
    const withoutOverspend = { ...stats, budgets: [] };
    const result = buildRuleInsights(withoutOverspend);
    expect(result.findings.length).toBe(buildRuleInsights(stats).findings.length);
  });
});

describe('generateInsights', () => {
  it('falls back to rules when no client is available', async () => {
    const result = await generateInsights(stats, { client: null });
    expect(result.generatedBy).toBe('rules');
    expect(result.findings.length).toBeGreaterThan(0);
  });

  it('uses the model write-up when the client succeeds', async () => {
    const client = {
      messages: {
        create: jest.fn().mockResolvedValue({
          content: [{ type: 'text', text: 'You saved 45% of your income this month.' }],
        }),
      },
    };
    const result = await generateInsights(stats, { client });
    expect(result.generatedBy).toBe('llm');
    expect(result.headline).toBe('You saved 45% of your income this month.');
    expect(client.messages.create).toHaveBeenCalledTimes(1);
  });

  it('sends only computed statistics, never raw transactions', async () => {
    const client = {
      messages: {
        create: jest.fn().mockResolvedValue({ content: [{ type: 'text', text: 'ok' }] }),
      },
    };
    await generateInsights(stats, { client });
    const payload = client.messages.create.mock.calls[0][0];
    expect(payload.model).toBe('claude-opus-5');
    expect(JSON.parse(payload.messages[0].content)).toEqual(stats);
  });

  it('falls back to rules when the client throws', async () => {
    const client = {
      messages: { create: jest.fn().mockRejectedValue(new Error('rate limited')) },
    };
    const result = await generateInsights(stats, { client });
    expect(result.generatedBy).toBe('rules');
    expect(result.findings.length).toBeGreaterThan(0);
  });
});
