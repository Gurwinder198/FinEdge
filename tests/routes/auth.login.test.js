import request from 'supertest';
import app from '../../src/app.js';

const credentials = { name: 'Ada', email: 'ada@example.com', password: 'sup3rsecret' };

async function register() {
  await request(app).post('/api/auth/register').send(credentials);
}

describe('POST /api/auth/login', () => {
  it('returns a token for correct credentials', async () => {
    await register();
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: credentials.email, password: credentials.password });
    expect(res.status).toBe(200);
    expect(typeof res.body.data.token).toBe('string');
    expect(res.body.data.user.email).toBe(credentials.email);
  });

  it('returns 401 for a wrong password', async () => {
    await register();
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: credentials.email, password: 'wrongpassword' });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('returns 401 for an unknown email, with the same message as a wrong password', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'nobody@example.com', password: 'sup3rsecret' });
    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe('Invalid email or password');
  });
});
