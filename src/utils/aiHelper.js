import Anthropic from '@anthropic-ai/sdk';
import env from '../config/env.js';

const SYSTEM_PROMPT =
  'You write brief, factual personal-finance summaries. ' +
  'One or two sentences. No advice, no speculation, no greetings.';

let cachedClient;

export function getClient() {
  if (!env.anthropicApiKey) return null;
  if (!cachedClient) {
    // The TypeScript/JavaScript SDK takes its timeout in milliseconds.
    cachedClient = new Anthropic({
      apiKey: env.anthropicApiKey,
      timeout: 15_000,
      maxRetries: 1,
    });
  }
  return cachedClient;
}

export function buildRuleInsights(stats) {
  const { summary, categories, savingsRate, spikes, budgets } = stats;

  if (summary.count === 0) {
    return {
      headline: 'No activity this period.',
      findings: ['No transactions recorded for this period.'],
    };
  }

  const percent = Math.round(savingsRate * 100);
  const headline =
    savingsRate >= 0
      ? `You saved ${percent}% of your income this period.`
      : `You spent ${Math.abs(percent)}% more than you earned this period.`;

  const findings = [
    `Income ${summary.income}, expenses ${summary.expense}, net ${summary.net}.`,
  ];

  const topExpense = categories.find((bucket) => bucket.expense > 0);
  if (topExpense) {
    findings.push(
      `Largest spending category was ${topExpense.category} at ${topExpense.expense}.`
    );
  }

  for (const spike of spikes) {
    findings.push(
      `Spending on ${spike.category} was ${spike.ratio}x its recent average of ${spike.average}.`
    );
  }

  if (budgets && budgets.length > 0) {
    const worst = budgets.find((budget) => budget.status === 'over');
    if (worst) {
      const over = Math.round((worst.current - worst.suggested) * 100) / 100;
      findings.push(
        `${worst.category} is ${over} over its suggested monthly budget of ${worst.suggested}.`
      );
    }
  }

  return { headline, findings };
}

export async function generateInsights(stats, { client = getClient() } = {}) {
  const rules = buildRuleInsights(stats);

  if (!client) {
    return { ...rules, generatedBy: 'rules' };
  }

  try {
    const response = await client.messages.create({
      model: 'claude-opus-5',
      max_tokens: 1024,
      output_config: { effort: 'low' },
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: JSON.stringify(stats) }],
    });

    const text = response.content
      .filter((block) => block.type === 'text')
      .map((block) => block.text)
      .join('')
      .trim();

    if (!text) {
      return { ...rules, generatedBy: 'rules' };
    }

    return { headline: text, findings: rules.findings, generatedBy: 'llm' };
  } catch (err) {
    console.error('[aiHelper] falling back to rule-based insights:', err.message);
    return { ...rules, generatedBy: 'rules' };
  }
}
