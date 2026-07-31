import { redeemTicket } from '../services/streamTicketService.js';
import AppError from '../utils/AppError.js';

// The browser EventSource API cannot set request headers, so it cannot send
// `Authorization: Bearer <token>`. Something therefore has to travel in the
// query string for this one endpoint — but it no longer has to be the JWT
// itself. Clients first exchange their JWT for a single-use ticket via
// `POST /api/stream/ticket` (header-authenticated, like every other route),
// then open the stream with `?ticket=<ticket>`. A ticket is
// cryptographically random, lives for 30 seconds, and is deleted the moment
// it is redeemed (see src/services/streamTicketService.js), so even if it
// ends up in an access log, a proxy log, or browser history, it is already
// expired and spent by the time anyone could read it there — unlike a JWT,
// which stays valid for the rest of its (much longer) lifetime. This
// middleware is deliberately isolated from requireAuth.js: every other route
// still requires a header, and only the stream endpoint accepts a
// query-string credential at all.
export default function requireAuthStream(req, res, next) {
  const ticket = req.query.ticket;

  if (!ticket) {
    return next(AppError.unauthorized());
  }

  const userId = redeemTicket(ticket);

  if (!userId) {
    return next(AppError.unauthorized('Invalid or expired stream ticket'));
  }

  req.user = { id: userId };
  return next();
}
