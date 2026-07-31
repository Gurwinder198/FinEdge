function round(value) {
  return Math.round(value * 100) / 100;
}

export function summarize(transactions) {
  let income = 0;
  let expense = 0;

  for (const tx of transactions) {
    if (tx.type === 'income') income += tx.amount;
    else expense += tx.amount;
  }

  return {
    income: round(income),
    expense: round(expense),
    net: round(income - expense),
    count: transactions.length,
  };
}

export function groupByCategory(transactions) {
  const buckets = new Map();

  for (const tx of transactions) {
    const bucket = buckets.get(tx.category) || {
      category: tx.category,
      income: 0,
      expense: 0,
      net: 0,
      count: 0,
    };
    if (tx.type === 'income') bucket.income += tx.amount;
    else bucket.expense += tx.amount;
    bucket.count += 1;
    buckets.set(tx.category, bucket);
  }

  return [...buckets.values()]
    .map((bucket) => ({
      ...bucket,
      income: round(bucket.income),
      expense: round(bucket.expense),
      net: round(bucket.income - bucket.expense),
    }))
    .sort((a, b) => b.expense - a.expense);
}

function delta(current, previous) {
  return {
    current,
    previous,
    change: round(current - previous),
    percentChange: previous === 0 ? null : round((current - previous) / previous),
  };
}

export function monthOverMonth(currentSummary, previousSummary) {
  return {
    income: delta(currentSummary.income, previousSummary.income),
    expense: delta(currentSummary.expense, previousSummary.expense),
    net: delta(currentSummary.net, previousSummary.net),
  };
}

export function savingsRate(summary) {
  if (summary.income === 0) return 0;
  return round(summary.net / summary.income);
}

export function detectSpikes(currentCategories, priorMonths, threshold = 1.5) {
  const spikes = [];

  for (const bucket of currentCategories) {
    const history = priorMonths
      .map((month) => month.find((entry) => entry.category === bucket.category))
      .filter(Boolean)
      .map((entry) => entry.expense);

    if (history.length === 0) continue;

    const average = history.reduce((sum, value) => sum + value, 0) / history.length;
    if (average === 0) continue;

    const ratio = bucket.expense / average;
    if (ratio > threshold) {
      spikes.push({
        category: bucket.category,
        current: bucket.expense,
        average: round(average),
        ratio: round(ratio),
      });
    }
  }

  return spikes.sort((a, b) => b.ratio - a.ratio);
}

export function suggestBudgets(currentCategories, priorMonths, options = {}) {
  const { minMonths = 1 } = options;
  const suggestions = [];

  for (const bucket of currentCategories) {
    const history = priorMonths
      .map((month) => month.find((entry) => entry.category === bucket.category))
      .filter(Boolean)
      .map((entry) => entry.expense);

    if (history.length < minMonths) continue;

    const average = history.reduce((sum, value) => sum + value, 0) / history.length;
    const suggested = round(average);
    const current = bucket.expense;

    let status = 'on-track';
    if (current > suggested) status = 'over';
    else if (current < suggested) status = 'under';

    suggestions.push({ category: bucket.category, suggested, current, status });
  }

  return suggestions.sort(
    (a, b) => b.current - b.suggested - (a.current - a.suggested)
  );
}
