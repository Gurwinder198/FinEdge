import AppError from '../../src/utils/AppError.js';

describe('AppError', () => {
  it('builds a 400 with details', () => {
    const err = AppError.badRequest('Invalid input', [{ path: 'email', message: 'required' }]);
    expect(err).toBeInstanceOf(Error);
    expect(err.statusCode).toBe(400);
    expect(err.code).toBe('VALIDATION_ERROR');
    expect(err.details).toHaveLength(1);
    expect(err.isOperational).toBe(true);
  });

  it('builds a 404 naming the resource', () => {
    const err = AppError.notFound('Transaction');
    expect(err.statusCode).toBe(404);
    expect(err.code).toBe('NOT_FOUND');
    expect(err.message).toBe('Transaction not found');
  });

  it('builds 401, 403 and 409', () => {
    expect(AppError.unauthorized().statusCode).toBe(401);
    expect(AppError.forbidden().statusCode).toBe(403);
    expect(AppError.conflict('Email already registered').statusCode).toBe(409);
    expect(AppError.conflict('Email already registered').code).toBe('CONFLICT');
  });

  it('builds a 429 for rate limiting with a default message', () => {
    const err = AppError.tooManyRequests();
    expect(err.statusCode).toBe(429);
    expect(err.code).toBe('RATE_LIMITED');
    expect(err.message).toBe('Too many requests, please try again later');
  });

  it('builds a 429 with a custom message', () => {
    const err = AppError.tooManyRequests('Too many authentication attempts, please try again later');
    expect(err.statusCode).toBe(429);
    expect(err.code).toBe('RATE_LIMITED');
    expect(err.message).toBe('Too many authentication attempts, please try again later');
  });
});
