import request from 'supertest';
import app from '../../src/app.js';

async function authToken(email = 'ada@example.com') {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ name: 'Ada', email, password: 'sup3rsecret' });
  return res.body.data.token;
}

function post(token, body) {
  return request(app).post('/api/transactions').set('Authorization', `Bearer ${token}`).send(body);
}

function get(token, path) {
  return request(app).get(path).set('Authorization', `Bearer ${token}`);
}

describe('/api/analytics', () => {
  it('summary totals every transaction for the caller only', async () => {
    const ada = await authToken('ada@example.com');
    const bob = await authToken('bob@example.com');
    await post(ada, { type: 'income', amount: 1000, category: 'salary', date: '2026-03-01' });
    await post(ada, { type: 'expense', amount: 250, category: 'food', date: '2026-03-05' });
    await post(bob, { type: 'expense', amount: 999, category: 'food', date: '2026-03-05' });

    const res = await get(ada, '/api/analytics/summary');
    expect(res.status).toBe(200);
    expect(res.body.data.summary).toEqual({ income: 1000, expense: 250, net: 750, count: 2 });
    expect(res.body.data.categories[0].category).toBe('food');
  });

  it('monthly scopes to the requested month and compares with the previous one', async () => {
    const token = await authToken();
    await post(token, { type: 'expense', amount: 100, category: 'food', date: '2026-02-10' });
    await post(token, { type: 'expense', amount: 250, category: 'food', date: '2026-03-10' });

    const res = await get(token, '/api/analytics/monthly?year=2026&month=3');
    expect(res.status).toBe(200);
    expect(res.body.data.period).toEqual({ year: 2026, month: 3 });
    expect(res.body.data.summary.expense).toBe(250);
    expect(res.body.data.monthOverMonth.expense.previous).toBe(100);
    expect(res.body.data.monthOverMonth.expense.change).toBe(150);
  });

  it('monthly rejects an out-of-range month with 400', async () => {
    const token = await authToken();
    const res = await get(token, '/api/analytics/monthly?year=2026&month=13');
    expect(res.status).toBe(400);
  });

  it('insights returns the rule-based shape when no API key is configured', async () => {
    const token = await authToken();
    await post(token, { type: 'income', amount: 1000, category: 'salary', date: '2026-03-01' });

    const res = await get(token, '/api/analytics/insights');
    expect(res.status).toBe(200);
    expect(res.body.data.generatedBy).toBe('rules');
    expect(Array.isArray(res.body.data.findings)).toBe(true);
  });

  it('every analytics route requires authentication', async () => {
    for (const path of ['/summary', '/monthly?year=2026&month=3', '/insights', '/budgets']) {
      const res = await request(app).get(`/api/analytics${path}`);
      expect(res.status).toBe(401);
    }
  });

  it('budgets returns 200 with a period and a budgets array', async () => {
    const now = new Date();
    const thisMonth = now.toISOString().slice(0, 10);
    const token = await authToken();
    await post(token, { type: 'expense', amount: 100, category: 'food', date: thisMonth });

    const res = await get(token, '/api/analytics/budgets');
    expect(res.status).toBe(200);
    expect(res.body.data.period).toEqual({
      year: now.getUTCFullYear(),
      month: now.getUTCMonth() + 1,
    });
    expect(Array.isArray(res.body.data.budgets)).toBe(true);
  });

  it('budgets is scoped to the caller — another user spending never appears', async () => {
    const now = new Date();
    const thisMonth = now.toISOString().slice(0, 10);
    const ada = await authToken('ada@example.com');
    const bob = await authToken('bob@example.com');
    await post(bob, { type: 'expense', amount: 999, category: 'rent', date: thisMonth });

    const res = await get(ada, '/api/analytics/budgets');
    expect(res.status).toBe(200);
    expect(res.body.data.budgets.every((b) => b.category !== 'rent')).toBe(true);
  });
});
