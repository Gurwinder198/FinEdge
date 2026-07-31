import request from 'supertest';
import app from '../../src/app.js';

async function authToken(email) {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ name: 'User', email, password: 'sup3rsecret' });
  return res.body.data.token;
}

async function createTx(token) {
  const res = await request(app)
    .post('/api/transactions')
    .set('Authorization', `Bearer ${token}`)
    .send({ type: 'expense', amount: 25, category: 'food', date: '2026-03-10' });
  return res.body.data.id;
}

describe('/api/transactions/:id', () => {
  it('GET returns the caller own transaction', async () => {
    const token = await authToken('ada@example.com');
    const id = await createTx(token);
    const res = await request(app)
      .get(`/api/transactions/${id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.data.id).toBe(id);
  });

  it('PATCH updates a field', async () => {
    const token = await authToken('ada@example.com');
    const id = await createTx(token);
    const res = await request(app)
      .patch(`/api/transactions/${id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ amount: 30 });
    expect(res.status).toBe(200);
    expect(res.body.data.amount).toBe(30);
  });

  it('DELETE removes it', async () => {
    const token = await authToken('ada@example.com');
    const id = await createTx(token);
    const del = await request(app)
      .delete(`/api/transactions/${id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(del.status).toBe(204);

    const after = await request(app)
      .get(`/api/transactions/${id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(after.status).toBe(404);
  });

  it('returns 404 for a well-formed id that does not exist', async () => {
    const token = await authToken('ada@example.com');
    const res = await request(app)
      .get('/api/transactions/507f1f77bcf86cd799439011')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(404);
  });

  it('returns 400 for a malformed id', async () => {
    const token = await authToken('ada@example.com');
    const res = await request(app)
      .get('/api/transactions/not-an-id')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(400);
  });

  it('denies cross-user read, update and delete with 404', async () => {
    const ada = await authToken('ada@example.com');
    const bob = await authToken('bob@example.com');
    const id = await createTx(ada);

    const read = await request(app)
      .get(`/api/transactions/${id}`)
      .set('Authorization', `Bearer ${bob}`);
    const update = await request(app)
      .patch(`/api/transactions/${id}`)
      .set('Authorization', `Bearer ${bob}`)
      .send({ amount: 1 });
    const remove = await request(app)
      .delete(`/api/transactions/${id}`)
      .set('Authorization', `Bearer ${bob}`);

    expect(read.status).toBe(404);
    expect(update.status).toBe(404);
    expect(remove.status).toBe(404);
  });
});
