import http from 'node:http';
import request from 'supertest';
import app from '../../src/app.js';
import { bus, TRANSACTION_CHANGED } from '../../src/utils/eventBus.js';
import { createTransaction } from '../../src/services/transactionService.js';

// Supertest tears down its server after every response resolves, which
// never happens for a Server-Sent Events connection. Instead we run the
// real app on a real ephemeral port and drive it with node:http directly,
// so we can read a stream of chunks off an in-flight response and destroy
// the socket ourselves when a test is done with it.

let server;
let port;
// The count of TRANSACTION_CHANGED listeners once module-scope side effects
// (analyticsService attaches a cache-invalidation listener at import time)
// have settled, but before any test has opened a connection. Every test in
// this file should start and end at this baseline; see the afterEach below.
let baselineListenerCount;
const openRequests = new Set();

beforeAll(async () => {
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  port = server.address().port;
  baselineListenerCount = bus.listenerCount(TRANSACTION_CHANGED);
});

afterEach(async () => {
  for (const req of openRequests) {
    req.destroy();
  }
  openRequests.clear();

  // req.destroy() only tears down the client side; the server's
  // `req.on('close', cleanup)` handler in streamRoutes.js — which removes
  // the bus listener and clears the heartbeat — runs asynchronously after
  // that. Without waiting here, a still-attached listener from this test
  // can leak into the next test's "before" snapshot, which is exactly what
  // made the cleanup test flaky under full-suite load.
  await waitFor(() => bus.listenerCount(TRANSACTION_CHANGED) === baselineListenerCount);
});

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
});

async function registerUser(email) {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ name: 'Stream User', email, password: 'sup3rsecret' });
  return { id: res.body.data.user.id, token: res.body.data.token };
}

// Exchanges a JWT for a stream ticket the same way a real client would:
// a normal header-authenticated POST, via supertest against the app
// directly (no need for the raw-socket server used by the SSE tests below,
// since this is an ordinary request/response cycle that resolves).
async function getTicket(token) {
  const res = await request(app).post('/api/stream/ticket').set('Authorization', `Bearer ${token}`);
  return res.body.data.ticket;
}

function get(pathAndQuery) {
  return new Promise((resolve, reject) => {
    const req = http.get({ host: '127.0.0.1', port, path: pathAndQuery }, (res) => {
      resolve({ req, res });
    });
    req.on('error', reject);
    openRequests.add(req);
  });
}

function readJsonBody(res) {
  return new Promise((resolve, reject) => {
    let body = '';
    res.on('data', (chunk) => {
      body += chunk;
    });
    res.on('end', () => {
      try {
        resolve(JSON.parse(body));
      } catch (err) {
        reject(err);
      }
    });
    res.on('error', reject);
  });
}

// Parses raw SSE wire bytes into `{ event, data }` records as they arrive,
// pushing them onto `events` for the test to inspect.
function createSseReader(res) {
  let buffer = '';
  const events = [];
  res.on('data', (chunk) => {
    buffer += chunk.toString('utf8');
    let idx = buffer.indexOf('\n\n');
    while (idx !== -1) {
      const raw = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 2);
      const evt = {};
      for (const line of raw.split('\n')) {
        if (line.startsWith('event: ')) evt.event = line.slice('event: '.length);
        else if (line.startsWith('data: ')) evt.data = line.slice('data: '.length);
      }
      events.push(evt);
      idx = buffer.indexOf('\n\n');
    }
  });
  return events;
}

async function waitFor(predicate, { timeout = 15000, interval = 20 } = {}) {
  const start = Date.now();
  for (;;) {
    const result = predicate();
    if (result) return result;
    if (Date.now() - start > timeout) {
      throw new Error('timed out waiting for condition');
    }
    await new Promise((resolve) => setTimeout(resolve, interval));
  }
}

describe('POST /api/stream/ticket', () => {
  it('rejects a request with no Authorization header', async () => {
    const res = await request(app).post('/api/stream/ticket');

    expect(res.statusCode).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('issues a ticket for a valid Bearer header', async () => {
    const user = await registerUser('sse-ticket@example.com');
    const res = await request(app)
      .post('/api/stream/ticket')
      .set('Authorization', `Bearer ${user.token}`);

    expect(res.statusCode).toBe(201);
    expect(res.body.success).toBe(true);
    expect(typeof res.body.data.ticket).toBe('string');
    expect(res.body.data.ticket.length).toBeGreaterThan(20);
    expect(res.body.data.expiresIn).toBe(30);
  });

  it('returns a different ticket on each successive request (proves randomness)', async () => {
    const user = await registerUser('sse-ticket-random@example.com');
    const first = await request(app)
      .post('/api/stream/ticket')
      .set('Authorization', `Bearer ${user.token}`);
    const second = await request(app)
      .post('/api/stream/ticket')
      .set('Authorization', `Bearer ${user.token}`);

    expect(first.body.data.ticket).not.toBe(second.body.data.ticket);
  });
});

describe('GET /api/stream', () => {
  it('rejects a connection with no ticket via the standard 401 envelope', async () => {
    const { req, res } = await get('/api/stream');
    const body = await readJsonBody(res);
    req.destroy();

    expect(res.statusCode).toBe(401);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('UNAUTHORIZED');
  });

  it('rejects a connection with a garbage ticket', async () => {
    const { req, res } = await get('/api/stream?ticket=not-a-real-ticket');
    const body = await readJsonBody(res);
    req.destroy();

    expect(res.statusCode).toBe(401);
    expect(body.error.code).toBe('UNAUTHORIZED');
  });

  it('rejects the old query-string JWT flow — ?token=<jwt> no longer works', async () => {
    const { token } = await registerUser('sse-old-flow@example.com');
    const { req, res } = await get(`/api/stream?token=${token}`);
    const body = await readJsonBody(res);
    req.destroy();

    expect(res.statusCode).toBe(401);
    expect(body.error.code).toBe('UNAUTHORIZED');
  });

  it('accepts a connection with a valid ticket and opens an event-stream', async () => {
    const user = await registerUser('sse-valid@example.com');
    const ticket = await getTicket(user.token);
    const { req, res } = await get(`/api/stream?ticket=${ticket}`);

    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('text/event-stream');

    req.destroy();
  });

  it(
    'delivers a transaction created by the connected user',
    async () => {
      const user = await registerUser('sse-owner@example.com');
      const ticket = await getTicket(user.token);
      const { req, res } = await get(`/api/stream?ticket=${ticket}`);
      const events = createSseReader(res);

      await createTransaction(user.id, {
        type: 'expense',
        amount: 10,
        category: 'food',
        date: new Date('2026-03-10'),
      });

      const evt = await waitFor(() => events.find((e) => e.event === 'transaction'));
      const payload = JSON.parse(evt.data);
      expect(payload.action).toBe('created');
      expect(payload.userId).toBe(user.id);

      req.destroy();
    },
    20000
  );

  it(
    'does not deliver a transaction created by a different user (scoping)',
    async () => {
      const userA = await registerUser('sse-a@example.com');
      const userB = await registerUser('sse-b@example.com');

      const ticket = await getTicket(userA.token);
      const { req, res } = await get(`/api/stream?ticket=${ticket}`);
      const events = createSseReader(res);

      await createTransaction(userB.id, {
        type: 'expense',
        amount: 10,
        category: 'food',
        date: new Date('2026-03-10'),
      });

      await new Promise((resolve) => setTimeout(resolve, 500));
      expect(events.some((e) => e.event === 'transaction')).toBe(false);

      req.destroy();
    },
    20000
  );

  it(
    'removes its bus listener when the client disconnects',
    async () => {
      // The afterEach above guarantees every test starts from
      // baselineListenerCount, so we assert against that trusted file-level
      // baseline rather than re-snapshotting the count here.
      const user = await registerUser('sse-cleanup@example.com');
      const ticket = await getTicket(user.token);
      const { req, res } = await get(`/api/stream?ticket=${ticket}`);
      createSseReader(res);

      await waitFor(() => bus.listenerCount(TRANSACTION_CHANGED) > baselineListenerCount);
      expect(bus.listenerCount(TRANSACTION_CHANGED)).toBe(baselineListenerCount + 1);

      req.destroy();

      await waitFor(() => bus.listenerCount(TRANSACTION_CHANGED) === baselineListenerCount);
      expect(bus.listenerCount(TRANSACTION_CHANGED)).toBe(baselineListenerCount);
    },
    20000
  );

  it(
    'rejects reusing the same ticket a second time (single use)',
    async () => {
      const user = await registerUser('sse-single-use@example.com');
      const ticket = await getTicket(user.token);

      const first = await get(`/api/stream?ticket=${ticket}`);
      expect(first.res.statusCode).toBe(200);
      first.req.destroy();

      await waitFor(() => bus.listenerCount(TRANSACTION_CHANGED) === baselineListenerCount);

      const second = await get(`/api/stream?ticket=${ticket}`);
      const body = await readJsonBody(second.res);
      second.req.destroy();

      expect(second.res.statusCode).toBe(401);
      expect(body.error.code).toBe('UNAUTHORIZED');
    },
    20000
  );
});
