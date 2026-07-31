import request from 'supertest';
import mongoose from 'mongoose';
import app from '../../src/app.js';

const credentials = { name: 'Ada', email: 'ada@example.com', password: 'sup3rsecret' };

async function registerAndLogin() {
  const res = await request(app).post('/api/auth/register').send(credentials);
  return res.body.data.token;
}

describe('/api/users/me', () => {
  it('GET returns the authenticated user', async () => {
    const token = await registerAndLogin();
    const res = await request(app).get('/api/users/me').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.data.name).toBe('Ada');
    expect(res.body.data.passwordHash).toBeUndefined();
  });

  it('GET without a token returns 401', async () => {
    const res = await request(app).get('/api/users/me');
    expect(res.status).toBe(401);
  });

  it('PATCH updates the name', async () => {
    const token = await registerAndLogin();
    const res = await request(app)
      .patch('/api/users/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Ada Lovelace' });
    expect(res.status).toBe(200);
    expect(res.body.data.name).toBe('Ada Lovelace');
  });

  it('PATCH with an empty body returns 400', async () => {
    const token = await registerAndLogin();
    const res = await request(app)
      .patch('/api/users/me')
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expect(res.status).toBe(400);
  });

  it('DELETE removes the account, after which the token resolves to nothing', async () => {
    const token = await registerAndLogin();
    const del = await request(app)
      .delete('/api/users/me')
      .set('Authorization', `Bearer ${token}`);
    expect(del.status).toBe(204);

    const after = await request(app).get('/api/users/me').set('Authorization', `Bearer ${token}`);
    expect(after.status).toBe(404);
  });

  it('DELETE also removes the transactions the account created', async () => {
    const token = await registerAndLogin();
    const created = await request(app)
      .post('/api/transactions')
      .set('Authorization', `Bearer ${token}`)
      .send({ type: 'expense', amount: 25, category: 'food', date: '2026-03-10' });
    expect(created.status).toBe(201);
    const txId = created.body.data.id;

    const del = await request(app)
      .delete('/api/users/me')
      .set('Authorization', `Bearer ${token}`);
    expect(del.status).toBe(204);

    const survived = await mongoose.connection
      .collection('transactions')
      .findOne({ _id: new mongoose.Types.ObjectId(txId) });
    expect(survived).toBeNull();
  });

  it('PATCH with an email already taken by another user returns 409', async () => {
    await registerAndLogin();
    const otherToken = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Grace', email: 'grace@example.com', password: 'sup3rsecret' })
      .then((res) => res.body.data.token);

    const res = await request(app)
      .patch('/api/users/me')
      .set('Authorization', `Bearer ${otherToken}`)
      .send({ email: credentials.email });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');
  });
});
