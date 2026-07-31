import express from 'express';
import request from 'supertest';
import requireAuth from '../../src/middleware/requireAuth.js';
import errorHandler from '../../src/middleware/errorHandler.js';
import { signToken } from '../../src/utils/token.js';

function buildApp() {
  const app = express();
  app.get('/me', requireAuth, (req, res) => res.json({ success: true, data: req.user }));
  app.use(errorHandler);
  return app;
}

describe('requireAuth', () => {
  it('sets req.user from a valid bearer token', async () => {
    const token = signToken('507f1f77bcf86cd799439011');
    const res = await request(buildApp()).get('/me').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.data.id).toBe('507f1f77bcf86cd799439011');
  });

  it('rejects a request with no Authorization header', async () => {
    const res = await request(buildApp()).get('/me');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('rejects a non-Bearer scheme', async () => {
    const res = await request(buildApp()).get('/me').set('Authorization', 'Basic abc');
    expect(res.status).toBe(401);
  });

  it('rejects a Bearer scheme with no token after it', async () => {
    const res = await request(buildApp()).get('/me').set('Authorization', 'Bearer');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });
});
