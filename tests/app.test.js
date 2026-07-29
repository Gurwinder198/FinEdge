import express from 'express';
import request from 'supertest';
import app from '../src/app.js';
import AppError from '../src/utils/AppError.js';
import asyncHandler from '../src/utils/asyncHandler.js';
import errorHandler from '../src/middleware/errorHandler.js';

// Error translation is exercised against a throwaway app so that no test-only
// route ever ships in src/app.js. Tasks 4, 6 and 7 use the same pattern.
function appThatThrows(err) {
  const local = express();
  local.get(
    '/boom',
    asyncHandler(async () => {
      throw err;
    })
  );
  local.use(errorHandler);
  return local;
}

describe('app', () => {
  it('GET /health returns the success envelope', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, data: { status: 'ok' } });
  });

  it('returns a 404 envelope for an unknown route', async () => {
    const res = await request(app).get('/nope');
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});

describe('errorHandler', () => {
  it('returns a 400 envelope with details for a thrown AppError', async () => {
    const err = AppError.badRequest('Invalid input', [{ path: 'x', message: 'nope' }]);
    const res = await request(appThatThrows(err)).get('/boom');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details).toEqual([{ path: 'x', message: 'nope' }]);
  });

  it('returns a generic 500 for an unexpected error', async () => {
    const res = await request(appThatThrows(new Error('unexpected'))).get('/boom');
    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe('INTERNAL_ERROR');
    expect(res.body.error.message).toBe('Something went wrong');
  });
});
