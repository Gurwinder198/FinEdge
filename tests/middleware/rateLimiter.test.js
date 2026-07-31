import express from 'express';
import request from 'supertest';
import { createRateLimiter } from '../../src/middleware/rateLimiter.js';
import errorHandler from '../../src/middleware/errorHandler.js';

function buildApp(limiterOptions) {
  const app = express();
  app.use(createRateLimiter(limiterOptions));
  app.get('/thing', (req, res) => res.json({ success: true, data: {} }));
  app.use(errorHandler);
  return app;
}

describe('rateLimiter', () => {
  it('allows requests under the limit through', async () => {
    const app = buildApp({ windowMs: 60_000, limit: 3, message: 'Too many', skip: () => false });

    const first = await request(app).get('/thing');
    const second = await request(app).get('/thing');

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
  });

  it('returns 429 once the limit is exceeded', async () => {
    const app = buildApp({ windowMs: 60_000, limit: 2, message: 'Too many', skip: () => false });

    await request(app).get('/thing');
    await request(app).get('/thing');
    const third = await request(app).get('/thing');

    expect(third.status).toBe(429);
  });

  it('returns the standard failure envelope with RATE_LIMITED and an array of details', async () => {
    const app = buildApp({
      windowMs: 60_000,
      limit: 1,
      message: 'Too many authentication attempts, please try again later',
      skip: () => false,
    });

    await request(app).get('/thing');
    const res = await request(app).get('/thing');

    expect(res.status).toBe(429);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('RATE_LIMITED');
    expect(res.body.error.message).toBe('Too many authentication attempts, please try again later');
    expect(Array.isArray(res.body.error.details)).toBe(true);
  });

  it('sets RateLimit standard headers on a successful response', async () => {
    const app = buildApp({ windowMs: 60_000, limit: 5, message: 'Too many', skip: () => false });

    const res = await request(app).get('/thing');

    expect(res.status).toBe(200);
    expect(res.headers['ratelimit']).toBeDefined();
    expect(res.headers['ratelimit-policy']).toBeDefined();
  });

  it('the default skip suppresses limiting under NODE_ENV=test', async () => {
    expect(process.env.NODE_ENV).toBe('test');
    const app = buildApp({ windowMs: 60_000, limit: 1, message: 'Too many' });

    const first = await request(app).get('/thing');
    const second = await request(app).get('/thing');
    const third = await request(app).get('/thing');

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(third.status).toBe(200);
  });
});
