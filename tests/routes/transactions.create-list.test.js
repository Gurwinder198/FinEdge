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

const expense = { type: 'expense', amount: 25, category: 'food', date: '2026-03-10' };

describe('POST /api/transactions', () => {
  it('creates a transaction owned by the caller', async () => {
    const token = await authToken();
    const res = await post(token, expense);
    expect(res.status).toBe(201);
    expect(res.body.data.amount).toBe(25);
    expect(res.body.data.category).toBe('food');
    expect(res.body.data.userId).toBeDefined();
  });

  it('rejects a negative amount with 400', async () => {
    const token = await authToken();
    const res = await post(token, { ...expense, amount: -5 });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects an unknown type with 400', async () => {
    const token = await authToken();
    const res = await post(token, { ...expense, type: 'refund' });
    expect(res.status).toBe(400);
  });

  it('requires authentication', async () => {
    const res = await request(app).post('/api/transactions').send(expense);
    expect(res.status).toBe(401);
  });
});

describe('POST /api/transactions — auto-categorization', () => {
  it('derives the category from description when category is omitted and a keyword matches', async () => {
    const token = await authToken();
    const res = await post(token, {
      type: 'expense',
      amount: 12,
      description: 'Coffee at the corner cafe',
      date: '2026-03-10',
    });
    expect(res.status).toBe(201);
    expect(res.body.data.category).toBe('food');
  });

  it('falls back to "uncategorized" when category is omitted and nothing matches', async () => {
    const token = await authToken();
    const res = await post(token, {
      type: 'expense',
      amount: 12,
      description: 'quantum flux capacitor maintenance',
      date: '2026-03-10',
    });
    expect(res.status).toBe(201);
    expect(res.body.data.category).toBe('uncategorized');
  });

  it('never overrides an explicitly supplied category, even when description suggests another', async () => {
    const token = await authToken();
    const res = await post(token, {
      type: 'expense',
      amount: 12,
      category: 'entertainment',
      description: 'Coffee at the corner cafe',
      date: '2026-03-10',
    });
    expect(res.status).toBe(201);
    expect(res.body.data.category).toBe('entertainment');
  });

  it('returns 400 when both category and description are omitted', async () => {
    const token = await authToken();
    const res = await post(token, {
      type: 'expense',
      amount: 12,
      date: '2026-03-10',
    });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('GET /api/transactions', () => {
  it('returns only the caller transactions', async () => {
    const ada = await authToken('ada@example.com');
    const bob = await authToken('bob@example.com');
    await post(ada, expense);
    await post(bob, { ...expense, category: 'rent' });

    const res = await request(app)
      .get('/api/transactions')
      .set('Authorization', `Bearer ${ada}`);

    expect(res.status).toBe(200);
    expect(res.body.data.items).toHaveLength(1);
    expect(res.body.data.items[0].category).toBe('food');
    expect(res.body.data.total).toBe(1);
  });

  it('filters by type, category and date range', async () => {
    const token = await authToken();
    await post(token, expense);
    await post(token, { type: 'income', amount: 1000, category: 'salary', date: '2026-03-01' });
    await post(token, { ...expense, category: 'food', date: '2026-01-05' });

    const byType = await request(app)
      .get('/api/transactions?type=income')
      .set('Authorization', `Bearer ${token}`);
    expect(byType.body.data.items).toHaveLength(1);

    const byRange = await request(app)
      .get('/api/transactions?from=2026-03-01&to=2026-03-31')
      .set('Authorization', `Bearer ${token}`);
    expect(byRange.body.data.items).toHaveLength(2);

    const byCategory = await request(app)
      .get('/api/transactions?category=food')
      .set('Authorization', `Bearer ${token}`);
    expect(byCategory.body.data.items).toHaveLength(2);
  });

  it('paginates', async () => {
    const token = await authToken();
    for (let i = 1; i <= 3; i += 1) {
      await post(token, { ...expense, amount: i, date: `2026-03-0${i}` });
    }

    const res = await request(app)
      .get('/api/transactions?page=2&limit=2')
      .set('Authorization', `Bearer ${token}`);

    expect(res.body.data.items).toHaveLength(1);
    expect(res.body.data.page).toBe(2);
    expect(res.body.data.total).toBe(3);
  });
});
