import {
  summarize,
  groupByCategory,
  monthOverMonth,
  savingsRate,
  detectSpikes,
} from '../../src/utils/analytics.js';

const txs = [
  { type: 'income', amount: 1000, category: 'salary' },
  { type: 'expense', amount: 200, category: 'food' },
  { type: 'expense', amount: 50, category: 'food' },
  { type: 'expense', amount: 300, category: 'rent' },
];

describe('summarize', () => {
  it('totals income, expense, net and count', () => {
    expect(summarize(txs)).toEqual({ income: 1000, expense: 550, net: 450, count: 4 });
  });

  it('returns zeroes for an empty array', () => {
    expect(summarize([])).toEqual({ income: 0, expense: 0, net: 0, count: 0 });
  });
});

describe('groupByCategory', () => {
  it('aggregates per category, sorted by expense descending', () => {
    const groups = groupByCategory(txs);
    expect(groups[0]).toEqual({
      category: 'rent',
      income: 0,
      expense: 300,
      net: -300,
      count: 1,
    });
    expect(groups[1].category).toBe('food');
    expect(groups[1].expense).toBe(250);
    expect(groups[1].count).toBe(2);
  });
});

describe('monthOverMonth', () => {
  it('reports change and percent change', () => {
    const result = monthOverMonth(
      { income: 1000, expense: 550, net: 450, count: 4 },
      { income: 800, expense: 500, net: 300, count: 3 }
    );
    expect(result.income.change).toBe(200);
    expect(result.income.percentChange).toBeCloseTo(0.25);
    expect(result.expense.change).toBe(50);
  });

  it('returns a null percentChange when the previous value is zero', () => {
    const result = monthOverMonth(
      { income: 100, expense: 0, net: 100, count: 1 },
      { income: 0, expense: 0, net: 0, count: 0 }
    );
    expect(result.income.percentChange).toBeNull();
  });
});

describe('savingsRate', () => {
  it('returns net over income', () => {
    expect(savingsRate({ income: 1000, expense: 550, net: 450, count: 4 })).toBeCloseTo(0.45);
  });

  it('returns 0 when there is no income', () => {
    expect(savingsRate({ income: 0, expense: 100, net: -100, count: 1 })).toBe(0);
  });
});

describe('detectSpikes', () => {
  const current = [{ category: 'food', income: 0, expense: 300, net: -300, count: 3 }];

  it('flags a category above the threshold multiple of its average', () => {
    const prior = [
      [{ category: 'food', income: 0, expense: 100, net: -100, count: 1 }],
      [{ category: 'food', income: 0, expense: 100, net: -100, count: 1 }],
    ];
    const spikes = detectSpikes(current, prior);
    expect(spikes).toHaveLength(1);
    expect(spikes[0]).toMatchObject({ category: 'food', current: 300, average: 100 });
    expect(spikes[0].ratio).toBeCloseTo(3);
  });

  it('does not flag a category within the threshold', () => {
    const prior = [
      [{ category: 'food', income: 0, expense: 250, net: -250, count: 2 }],
      [{ category: 'food', income: 0, expense: 250, net: -250, count: 2 }],
    ];
    expect(detectSpikes(current, prior)).toHaveLength(0);
  });

  it('ignores categories with no prior history', () => {
    expect(detectSpikes(current, [])).toHaveLength(0);
  });
});
