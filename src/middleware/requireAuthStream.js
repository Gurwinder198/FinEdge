import { verifyToken } from '../utils/token.js';
import AppError from '../utils/AppError.js';

// The browser EventSource API cannot set request headers, so it cannot send
// `Authorization: Bearer <token>`. The token therefore has to travel in the
// query string for this one endpoint. That is a genuine weakening (URL
// tokens land in access logs, proxy logs and browser history), so it is
// deliberately isolated here rather than added as a fallback to
// requireAuth — every other route still requires a header, and only the
// stream endpoint accepts a query-string token.
export default function requireAuthStream(req, res, next) {
  const token = req.query.token;

  if (!token) {
    return next(AppError.unauthorized());
  }

  try {
    const payload = verifyToken(token);
    req.user = { id: payload.sub };
    return next();
  } catch (err) {
    return next(err);
  }
}
