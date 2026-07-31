import request from 'supertest';
import app from '../../src/app.js';
import User from '../../src/models/userModel.js';

const valid = { name: 'Ada', email: 'ada@example.com', password: 'sup3rsecret' };

describe('POST /api/auth/register', () => {
  it('creates the user and returns a token', async () => {
    const res = await request(app).post('/api/auth/register').send(valid);
    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.email).toBe('ada@example.com');
    expect(res.body.data.user.passwordHash).toBeUndefined();
    expect(typeof res.body.data.token).toBe('string');
  });

  it('stores a bcrypt hash, never the plaintext password', async () => {
    await request(app).post('/api/auth/register').send(valid);
    const user = await User.findOne({ email: valid.email }).select('+passwordHash');
    expect(user.passwordHash).not.toBe(valid.password);
    expect(user.passwordHash.startsWith('$2')).toBe(true);
  });

  it('rejects a short password with 400', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ ...valid, password: 'short' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects a duplicate email with 409', async () => {
    await request(app).post('/api/auth/register').send(valid);
    const res = await request(app).post('/api/auth/register').send(valid);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');
  });
});
