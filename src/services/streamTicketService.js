import { randomBytes } from 'node:crypto';
import { TTLCache } from './cacheService.js';

// Single-use, short-lived credential for GET /api/stream. EventSource cannot
// set an Authorization header, so the JWT can never travel with the stream
// request itself. Rather than accept the JWT in the query string (a
// long-lived secret sitting in access logs, proxy logs and browser history),
// a client exchanges its JWT for one of these tickets over a normal header-
// authenticated POST, then uses the ticket — and only the ticket — to open
// the stream. A ticket is cryptographically random, expires in 30 seconds,
// and is deleted the instant it is redeemed, so by the time it could show up
// in any log it is already worthless.
export const TICKET_TTL_MS = 30_000;

// Kept separate from the shared summary cache in cacheService.js: that cache
// memoizes analytics results, this one holds one-time auth credentials. They
// have different lifetimes and different consequences if mixed up, so they
// get their own instance rather than sharing keyspace.
export const ticketCache = new TTLCache();

export function issueTicket(userId) {
  const ticket = randomBytes(32).toString('base64url');
  ticketCache.set(ticket, userId, TICKET_TTL_MS);
  return { ticket, expiresIn: TICKET_TTL_MS / 1000 };
}

export function redeemTicket(ticket) {
  const userId = ticketCache.get(ticket);
  ticketCache.delete(ticket);
  if (userId === undefined) {
    return null;
  }
  return userId;
}
