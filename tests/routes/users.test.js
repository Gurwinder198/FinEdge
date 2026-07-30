import request from 'supertest';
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
});
