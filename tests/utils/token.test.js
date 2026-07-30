import { signToken, verifyToken } from '../../src/utils/token.js';
import AppError from '../../src/utils/AppError.js';

describe('token', () => {
  it('round-trips a user id', () => {
    const token = signToken('507f1f77bcf86cd799439011');
    expect(verifyToken(token).sub).toBe('507f1f77bcf86cd799439011');
  });

  it('rejects a tampered token as unauthorized', () => {
    expect(() => verifyToken('not.a.token')).toThrow(AppError);
    try {
      verifyToken('not.a.token');
    } catch (err) {
      expect(err.statusCode).toBe(401);
    }
  });
});
