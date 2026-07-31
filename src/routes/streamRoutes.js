import { Router } from 'express';
import requireAuth from '../middleware/requireAuth.js';
import requireAuthStream from '../middleware/requireAuthStream.js';
import { createTicket } from '../controllers/streamController.js';
import { bus, TRANSACTION_CHANGED } from '../utils/eventBus.js';

const HEARTBEAT_MS = 30000;

const router = Router();

// Header-authenticated: exchanges a JWT for a single-use, 30-second ticket
// that the SSE connection below accepts in its query string instead of the
// JWT itself. See src/services/streamTicketService.js for the rationale.
router.post('/ticket', requireAuth, createTicket);

// SSE caveat on the "only errorHandler writes a failure response" rule:
// once res.flushHeaders() below has run, the response is committed as a
// text/event-stream — headers are already sent, so errorHandler cannot turn
// a later failure into a JSON envelope on this response. Auth failures from
// requireAuthStream happen *before* any of that (no headers written yet),
// so they still flow through next(err) -> errorHandler and get the normal
// failure envelope, same as every other route. Anything that goes wrong
// *inside* this handler after flushHeaders() must NOT call next(err); it is
// logged and the connection is ended directly instead. This is also why the
// handler is not wrapped in asyncHandler: it is a long-lived connection, not
// a request/response cycle that resolves once.
router.get('/', requireAuthStream, function stream(req, res) {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  res.write(': connected\n\n');

  const userId = String(req.user.id);

  function cleanup() {
    bus.off(TRANSACTION_CHANGED, onTransactionChanged);
    clearInterval(heartbeat);
  }

  function onTransactionChanged(event) {
    if (String(event.userId) !== userId) return;

    try {
      res.write(`event: transaction\ndata: ${JSON.stringify(event)}\n\n`);
    } catch (err) {
      console.error('[stream] failed to write event', err);
      cleanup();
      res.end();
    }
  }

  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch (err) {
      console.error('[stream] heartbeat write failed', err);
      cleanup();
      res.end();
    }
  }, HEARTBEAT_MS);

  bus.on(TRANSACTION_CHANGED, onTransactionChanged);

  req.on('close', cleanup);
});

export default router;
