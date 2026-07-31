import request from 'supertest';
import app from '../../src/app.js';

const PROTECTED = [
  ['get', '/api/users/me'],
  ['patch', '/api/users/me'],
  ['delete', '/api/users/me'],
  ['post', '/api/transactions'],
  ['get', '/api/transactions'],
  ['get', '/api/transactions/507f1f77bcf86cd799439011'],
  ['patch', '/api/transactions/507f1f77bcf86cd799439011'],
  ['delete', '/api/transactions/507f1f77bcf86cd799439011'],
  ['get', '/api/analytics/summary'],
  ['get', '/api/analytics/monthly?year=2026&month=3'],
  ['get', '/api/analytics/insights'],
  ['get', '/api/analytics/budgets'],
];

function isFailureEnvelope(body) {
  return (
    body.success === false &&
    typeof body.error === 'object' &&
    typeof body.error.code === 'string' &&
    typeof body.error.message === 'string' &&
    Array.isArray(body.error.details)
  );
}

describe('error contract', () => {
  it.each(PROTECTED)('%s %s returns a 401 envelope without a token', async (method, path) => {
    const res = await request(app)[method](path);
    expect(res.status).toBe(401);
    expect(isFailureEnvelope(res.body)).toBe(true);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('a malformed bearer token is rejected uniformly', async () => {
    const res = await request(app)
      .get('/api/users/me')
      .set('Authorization', 'Bearer garbage.token.here');
    expect(res.status).toBe(401);
    expect(isFailureEnvelope(res.body)).toBe(true);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('an unknown route returns a 404 envelope', async () => {
    const res = await request(app).get('/api/does-not-exist');
    expect(res.status).toBe(404);
    expect(isFailureEnvelope(res.body)).toBe(true);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('malformed JSON returns a failure envelope, not a raw express error page', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .set('Content-Type', 'application/json')
      .send('{"name": ');
    expect(res.status).toBe(400);
    expect(isFailureEnvelope(res.body)).toBe(true);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('validation failures carry a details array of path and message', async () => {
    const res = await request(app).post('/api/auth/register').send({});
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.length).toBeGreaterThan(0);
    for (const detail of res.body.error.details) {
      expect(typeof detail.path).toBe('string');
      expect(typeof detail.message).toBe('string');
    }
  });
});
