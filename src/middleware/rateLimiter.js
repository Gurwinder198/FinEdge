import { rateLimit } from 'express-rate-limit';
import AppError from '../utils/AppError.js';
import env from '../config/env.js';

// NOTE ON DEPLOYMENT: express-rate-limit keys requests by `req.ip`. Behind a
// reverse proxy or load balancer, every request arrives from the proxy's
// address unless Express is explicitly told to trust it, which would collapse
// the global limiter onto a single shared bucket for all users. If this app
// is ever deployed behind a proxy, configure `app.set('trust proxy', ...)`
// with a value matching that deployment's topology. We deliberately do NOT
// set it here: an incorrect value lets clients spoof `X-Forwarded-For` and
// bypass the limiter entirely, and this project has no deployment
// configuration to justify a specific value.

const API_WINDOW_MS = env.rateLimitWindowMs;
const API_LIMIT = env.rateLimitMax;

const AUTH_WINDOW_MS = env.authRateLimitWindowMs;
const AUTH_LIMIT = env.authRateLimitMax;

/**
 * Build a configured express-rate-limit middleware.
 *
 * `skip` is injectable so tests can force real limiting behaviour with
 * `skip: () => false`. By default, limiting is skipped whenever
 * NODE_ENV === 'test' — without this seam the global limiter would trip
 * during the test suite (105+ requests) and during Postman collection runs
 * (~46 requests in seconds).
 */
export function createRateLimiter({
  windowMs,
  limit,
  message,
  skip = () => process.env.NODE_ENV === 'test',
}) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip,
    handler: (req, res, next) => {
      next(AppError.tooManyRequests(message));
    },
  });
}

export const apiLimiter = createRateLimiter({
  windowMs: API_WINDOW_MS,
  limit: API_LIMIT,
  message: 'Too many requests, please try again later',
});

export const authLimiter = createRateLimiter({
  windowMs: AUTH_WINDOW_MS,
  limit: AUTH_LIMIT,
  message: 'Too many authentication attempts, please try again later',
});
