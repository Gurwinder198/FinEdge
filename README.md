# FinEdge — Personal Finance & Expense Tracker API

A RESTful API for tracking personal income and expenses. Users register, log in,
record transactions, and retrieve summaries and monthly insights.

Built with Node.js and Express, demonstrating asynchronous programming, modular
architecture, middleware, and clean REST design.

---

## Contents

- [What it does](#what-it-does)
- [Tech stack](#tech-stack)
- [Quick start](#quick-start)
- [Environment variables](#environment-variables)
- [Scripts](#scripts)
- [Project structure](#project-structure)
- [Architecture](#architecture)
- [Data model](#data-model)
- [API reference](#api-reference)
- [Response envelope](#response-envelope)
- [Authentication](#authentication)
- [Analytics and insights](#analytics-and-insights)
- [Real-time updates](#real-time-updates)
- [Testing](#testing)
- [Postman collection](#postman-collection)
- [Seed data](#seed-data)
- [Team](#team)
- [Troubleshooting](#troubleshooting)

---

## What it does

- **Accounts** — register and log in; passwords are bcrypt-hashed and never returned
- **Transactions** — full CRUD for income and expenses, with filtering by type,
  category and date range, plus pagination
- **Ownership** — every transaction is scoped to the user who created it; one user
  can never read or modify another's records
- **Analytics** — all-time summaries, per-month breakdowns, and month-over-month
  comparison
- **Insights** — rule-based findings (top category, savings rate, spending spikes),
  with an optional natural-language write-up from the Claude API

## Tech stack

| Concern | Choice |
|---|---|
| Runtime | Node.js 20+, ES modules |
| Framework | Express 5 |
| Database | MongoDB 8 with Mongoose 8 |
| Validation | Zod 4 |
| Auth | jsonwebtoken + bcrypt |
| Testing | Jest 29, Supertest, mongodb-memory-server |
| Quality | ESLint (flat config), Prettier |

---

## Quick start

### 1. Install dependencies

```bash
npm install
```

### 2. Provide a database

**Option A — local MongoDB** (recommended for real use)

Install MongoDB Community Server. It runs as a service on `localhost:27017`.
Then create your config:

```bash
cp .env.example .env
```

Set at least `MONGODB_URI` and `JWT_SECRET` in `.env`:

```
MONGODB_URI=mongodb://127.0.0.1:27017/finedge
JWT_SECRET=<a long random string>
```

Generate a decent secret with:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

**Option B — no database install**

```bash
npm run dev:memory
```

This boots the API against a throwaway in-memory MongoDB on port 3000. Nothing is
persisted — all data disappears when the process exits. Useful for trying the API
or running the Postman collection without installing anything.

### 3. Load sample data (optional)

```bash
npm run seed
```

Creates the database with two users and eight transactions. The seed is
idempotent — running it twice inserts nothing the second time.

### 4. Start the server

```bash
npm run dev     # with file watching
npm start       # once
```

Confirm it is up:

```bash
curl http://localhost:3000/health
# {"success":true,"data":{"status":"ok"}}
```

---

## Environment variables

Validated at startup by `src/config/env.js`, which exits with a clear message if a
required variable is missing rather than failing later at first use.

| Variable | Required | Default | Notes |
|---|---|---|---|
| `MONGODB_URI` | yes | — | Connection string |
| `JWT_SECRET` | yes | — | Signing key; no default, even in development |
| `JWT_EXPIRES_IN` | no | `1d` | Token lifetime |
| `PORT` | no | `3000` | Rejects non-integer or out-of-range values |
| `NODE_ENV` | no | `development` | |
| `ANTHROPIC_API_KEY` | no | — | Absent means insights use the rule-based path only |
| `CORS_ORIGIN` | no | `*` | Comma-separated list of allowed origins, e.g. `http://localhost:5173,https://finedge.example.com` |
| `RATE_LIMIT_WINDOW_MS` | no | `900000` (15 min) | Global `/api` rate limit window. Rejects non-integer or non-positive values |
| `RATE_LIMIT_MAX` | no | `100` | Global `/api` request limit per window |
| `AUTH_RATE_LIMIT_WINDOW_MS` | no | `900000` (15 min) | Auth-route rate limit window (`/api/auth/register`, `/api/auth/login`) |
| `AUTH_RATE_LIMIT_MAX` | no | `10` | Auth-route request limit per window |

`.env` is gitignored and must never be committed.

---

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start with file watching |
| `npm start` | Start once |
| `npm run dev:memory` | Start against a throwaway in-memory MongoDB |
| `npm test` | Run the full suite — no database required |
| `npm run test:coverage` | Run tests with the 70% coverage gate |
| `npm run lint` | ESLint over `src` and `tests` |
| `npm run seed` | Load `src/data/*.json` into the configured database |

---

## Project structure

```
src/
  app.js                  Express app assembly (no listen)
  server.js               Entry point: connect DB, then listen
  config/
    env.js                Validated environment, fail-fast on missing
    db.js                 Mongoose connection with retry
  routes/                 Path + method + middleware chain
    authRoutes.js  userRoutes.js  transactionRoutes.js  analyticsRoutes.js
    streamRoutes.js         SSE transaction feed
  controllers/            Read req, call a service, shape the response
    authController.js  userController.js
    transactionController.js  analyticsController.js  streamController.js
  services/               Business rules, ownership checks
    userService.js  transactionService.js  analyticsService.js
    cacheService.js        Generic in-memory TTL cache
    streamTicketService.js Single-use, 30s tickets for /api/stream auth
  models/                 Mongoose schemas and indexes
    userModel.js  transactionModel.js
  schemas/                Zod request schemas
    userSchemas.js  transactionSchemas.js  analyticsSchemas.js
  middleware/
    errorHandler.js       The ONLY place a failure response is written
    logger.js             One line per completed request
    validator.js          Zod validation → req.validated
    requireAuth.js        Bearer token → req.user
    requireAuthStream.js  Query-string ticket → req.user, for /api/stream only
    notFound.js           Unmatched route → 404
    rateLimiter.js         Global + auth request throttling
  utils/
    AppError.js           Single typed error class
    asyncHandler.js       Forwards rejected promises to the error handler
    respond.js            Success-envelope helper
    token.js              JWT sign/verify
    analytics.js          Pure aggregation functions (no DB, no req)
    categorizer.js        Pure keyword-based category derivation (no DB, no req)
    aiHelper.js           Rule-based insights + optional Claude write-up
    eventBus.js           In-process EventEmitter for transaction writes
  data/                   Seed fixtures
scripts/
  seed.js                 Idempotent database seeding
  dev-memory.js           In-memory MongoDB dev server
tests/                    28 suites, 178 tests
docs/
  FinEdge.postman_collection.json
```

---

## Architecture

Four layers, strictly one direction:

```
route → controller → service → model
```

| Layer | Owns | Never does |
|---|---|---|
| `routes/` | Path, method, middleware chain | Business logic |
| `controllers/` | Read `req`, call a service, shape the response | Touch Mongoose |
| `services/` | Business rules, ownership checks | Touch `req`/`res` |
| `models/` | Schemas, indexes, queries | Know about HTTP |

This boundary is what lets four people work in parallel. The analytics service calls
the transaction service without knowing how transactions are routed, and the shared
error handler works because no service or controller ever writes a failure response
directly — services throw typed errors and exactly one middleware translates them.

### Request lifecycle

```
logger  →  express.json()  →  route
                               ├─ requireAuth   (protected routes)
                               ├─ validate()    (Zod → req.validated)
                               └─ controller → service → model
                                      ↓ throws AppError
notFound  →  errorHandler  →  failure envelope
```

All asynchronous work uses `async`/`await`; there are no callbacks. Controllers are
wrapped in `asyncHandler`, so a rejected promise reaches `errorHandler` instead of
hanging the request.

---

## Data model

```
User
  name          String, required
  email         String, required, unique, lowercased, indexed
  passwordHash  String, required, select: false — never serialized
  createdAt     Date

Transaction
  userId        ObjectId → User, required, indexed
  type          'income' | 'expense', required
  amount        Number, required, > 0
  category      String, required, lowercased
  description   String, optional, max 280
  date          Date, required
  createdAt     Date
```

`amount` is **always positive**; `type` carries the sign. An expense is
`{ type: 'expense', amount: 25 }`, never `-25`. This keeps aggregation simple and
prevents a whole class of sign bugs.

Compound index on `{ userId: 1, date: -1 }` — every analytics query filters on
exactly that pair.

---

## API reference

Base URL: `http://localhost:3000`

### Auth

#### `POST /api/auth/register` → 201

```bash
curl -X POST http://localhost:3000/api/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"name":"Ada Lovelace","email":"ada@example.com","password":"sup3rsecret"}'
```

```json
{
  "success": true,
  "data": {
    "user": { "name": "Ada Lovelace", "email": "ada@example.com", "id": "..." },
    "token": "eyJhbGciOi..."
  }
}
```

Password must be at least 8 characters. A duplicate email returns `409 CONFLICT`.

#### `POST /api/auth/login` → 200

```bash
curl -X POST http://localhost:3000/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"ada@example.com","password":"sup3rsecret"}'
```

A wrong password and an unknown email return an **identical** `401` response, so the
API cannot be used to discover which emails are registered.

### Users

All require `Authorization: Bearer <token>`.

| Method | Path | Success |
|---|---|---|
| GET | `/api/users/me` | 200 `user` |
| PATCH | `/api/users/me` | 200 `user` |
| DELETE | `/api/users/me` | 204 |

`PATCH` accepts `name` and/or `email`; an empty body returns `400`.

### Transactions

All require authentication and are scoped to the calling user.

| Method | Path | Success |
|---|---|---|
| POST | `/api/transactions` | 201 `transaction` |
| GET | `/api/transactions` | 200 `{ items, page, limit, total }` |
| GET | `/api/transactions/:id` | 200 `transaction` |
| PATCH | `/api/transactions/:id` | 200 `transaction` |
| DELETE | `/api/transactions/:id` | 204 |

```bash
curl -X POST http://localhost:3000/api/transactions \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"type":"expense","amount":25,"category":"food","date":"2026-03-10"}'
```

`category` is **optional** on create: omit it and it is derived from `description` via
keyword matching (see [Auto-categorization](#auto-categorization-and-budget-suggestions)
below), falling back to `"uncategorized"` when nothing matches. An explicit `category`
is always kept as given and is never overridden by the derived value. At least one of
`category` or `description` is required — a request with neither returns `400`, since
there would be nothing to categorize from. `PATCH` is unchanged: it never derives a
category, so a patch with neither field simply leaves `category` untouched.

**Query parameters on `GET /api/transactions`:**

| Param | Type | Default |
|---|---|---|
| `type` | `income` \| `expense` | — |
| `category` | string | — |
| `from` | date (inclusive) | — |
| `to` | date (inclusive) | — |
| `page` | integer ≥ 1 | 1 |
| `limit` | integer 1–100 | 20 |

```bash
curl "http://localhost:3000/api/transactions?type=expense&category=food&from=2026-03-01&to=2026-03-31&page=1&limit=20" \
  -H "Authorization: Bearer $TOKEN"
```

Results are sorted newest first. `total` reflects the filters, not the whole
collection.

### Analytics

| Method | Path | Success |
|---|---|---|
| GET | `/api/analytics/summary` | 200 `{ summary, categories }` |
| GET | `/api/analytics/monthly?year=&month=` | 200 `{ period, summary, categories, monthOverMonth }` |
| GET | `/api/analytics/insights` | 200 `{ period, headline, findings, generatedBy }` |
| GET | `/api/analytics/budgets` | 200 `{ period, budgets }` |

### Real-time

| Method | Path | Success |
|---|---|---|
| POST | `/api/stream/ticket` | 201 `{ ticket, expiresIn }` |
| GET | `/api/stream` | 200 `text/event-stream`, one connection per client |

```bash
curl "http://localhost:3000/api/analytics/monthly?year=2026&month=3" \
  -H "Authorization: Bearer $TOKEN"
```

```json
{
  "success": true,
  "data": {
    "period": { "year": 2026, "month": 3 },
    "summary": { "income": 3200, "expense": 1740, "net": 1460, "count": 3 },
    "categories": [
      { "category": "rent", "income": 0, "expense": 1200, "net": -1200, "count": 1 }
    ],
    "monthOverMonth": {
      "expense": { "current": 1740, "previous": 1380, "change": 360, "percentChange": 0.26 }
    }
  }
}
```

`percentChange` is a **fraction** — `0.26` means 26%. It is `null` when the previous
value was zero, since there is no meaningful percentage change from nothing.

### Health

`GET /health` → `200 {"success":true,"data":{"status":"ok"}}`. No auth required.

---

## Response envelope

Every response uses one of two shapes. `DELETE` is the sole exception: it returns
`204 No Content` with an empty body, because there is no body to put an envelope in.

```json
{ "success": true,  "data": { } }
{ "success": false, "error": { "code": "...", "message": "...", "details": [] } }
```

`details` is always an array. For validation failures each entry is
`{ "path": "field.name", "message": "why it failed" }`, and **all** failing fields
are reported in one response rather than just the first.

| Code | Status | Raised when |
|---|---|---|
| `VALIDATION_ERROR` | 400 | Zod rejection, Mongoose `ValidationError`/`CastError`, malformed JSON |
| `UNAUTHORIZED` | 401 | Missing, malformed or expired token; bad login credentials |
| `FORBIDDEN` | 403 | Reserved; not currently raised |
| `NOT_FOUND` | 404 | Unknown route, or a record absent **or owned by another user** |
| `CONFLICT` | 409 | Duplicate email |
| `RATE_LIMITED` | 429 | Too many requests to a rate-limited route within the window |
| `INTERNAL_ERROR` | 500 | Anything unrecognised; internal details are never leaked |

A record belonging to another user returns **404, not 403** — the API never confirms
that someone else's record id exists.

---

## Authentication

Register or log in to receive a JWT, then send it on every protected request:

```
Authorization: Bearer <token>
```

Tokens expire after `JWT_EXPIRES_IN` (default 1 day). Passwords are hashed with
bcrypt at 10 rounds. `passwordHash` is excluded from queries by default and stripped
from JSON output, so it cannot leak through a controller that forgets to remove it.

Out of scope for this project: refresh tokens, token revocation, password reset,
email verification, and account lockout.

### CORS

By default `CORS_ORIGIN` is unset, which allows any origin (`*`) — this keeps the
API usable out of the box for local development and the Postman collection.
Restrict it in production by setting a comma-separated list of allowed origins:

```
CORS_ORIGIN=http://localhost:5173,https://finedge.example.com
```

Credentials (cookies, the `Authorization` header) are allowed on cross-origin
requests, and preflight `OPTIONS` requests are handled before the rate limiter and
routers so they always receive the correct CORS headers.

### Rate limiting

Two layers apply to every request under `/api`:

| Limiter | Scope | Limit |
|---|---|---|
| Global | All `/api` routes | 100 requests / 15 minutes |
| Auth | `POST /api/auth/register`, `POST /api/auth/login` | 10 requests / 15 minutes |

Auth requests count against both limiters at once — that's intentional, layered
defence against password-guessing on `/login`. `/health` is never throttled.

A `429` response uses the standard failure envelope with `error.code: "RATE_LIMITED"`.
Responses also carry `RateLimit` and `RateLimit-Policy` headers (IETF draft-7) so
clients can see their remaining quota. Rate limiting is disabled whenever
`NODE_ENV=test`, so it never interferes with the test suite.

The four limits above (`RATE_LIMIT_WINDOW_MS`, `RATE_LIMIT_MAX`,
`AUTH_RATE_LIMIT_WINDOW_MS`, `AUTH_RATE_LIMIT_MAX`) are configurable via
environment variables — the defaults shown are the strict, correct-for-production
values and are unchanged by default. `npm run dev:memory` raises `RATE_LIMIT_MAX`
and `AUTH_RATE_LIMIT_MAX` generously (unless you've already set them yourself),
since that server exists specifically for exploratory and Postman testing where
tripping the auth limit would otherwise be a confusing dead end.

---

## Analytics and insights

`src/utils/analytics.js` is a set of **pure functions over arrays** — no database, no
`req`. That makes the most logic-dense code in the project testable with zero mocking:

- `summarize` — income, expense, net, count
- `groupByCategory` — per-category totals, sorted by expense descending
- `monthOverMonth` — absolute and fractional change
- `savingsRate` — net as a fraction of income
- `detectSpikes` — a category exceeding 1.5× its trailing average
- `suggestBudgets` — a proposed budget per category from its trailing average, flagged
  `over`, `under` or `on-track` against the current month

`GET /api/analytics/insights` always returns rule-based findings computed from your
own transactions:

```json
{
  "headline": "You saved 50% of your income this period.",
  "findings": [
    "Income 3500, expenses 1740, net 1760.",
    "Largest spending category was rent at 1200.",
    "Spending on food was 3x its recent average of 180."
  ],
  "generatedBy": "rules"
}
```

If `ANTHROPIC_API_KEY` is set, the computed **statistics** — never raw transaction
records — are additionally sent to the Claude API for a natural-language headline,
and `generatedBy` becomes `"llm"`. The numeric `findings` always come from the code,
never the model.

**The LLM path can never fail a request.** Any API error is caught, logged, and
answered with the rule-based result; the endpoint returns 200 either way.

### Auto-categorization and budget suggestions

`src/utils/categorizer.js` is another pure, dependency-free module: `categorize(description)`
lowercases the text and matches it against `CATEGORY_KEYWORDS` — a fixed map of category
name to lowercase keywords (`food`, `transport`, `rent`, `utilities`, `entertainment`,
`health`, `shopping`) — on **word boundaries**, so `"carpet cleaning"` is not mistaken
for `transport` via `"car"`. It returns the first matching category, or `null` if
nothing matches or the description is empty. `POST /api/transactions` calls it when
`category` is omitted, as described in [Transactions](#transactions) above.

`GET /api/analytics/budgets` reports on the current calendar month. For every category
with at least one prior month of history, it proposes the rounded trailing average as a
suggested budget and compares it against the current month:

```json
{
  "period": { "year": 2026, "month": 3 },
  "budgets": [
    { "category": "food", "suggested": 180, "current": 540, "status": "over" },
    { "category": "rent", "suggested": 1200, "current": 1200, "status": "on-track" }
  ]
}
```

Categories with no prior history are skipped — there is nothing to base a suggestion
on — and the array is sorted by the size of the overspend, largest first, so the most
actionable item leads. `GET /api/analytics/insights` reuses the same prior-months data
already fetched for spike detection to compute these budgets (no extra database
queries) and, when a category is over budget, adds a saving-tip finding naming it and
the amount by which it is over.

### Summary cache

`GET /api/analytics/summary` recomputes a user's entire transaction history on every
call, so its result is cached in-process for 60 seconds (`src/services/cacheService.js`,
a generic TTL cache, not analytics-specific). The cache is invalidated immediately —
not just left to expire — whenever that user creates, updates, or deletes a
transaction, so a write is always reflected on the very next read. Invalidation is
scoped per user: one user's write never evicts another user's cached summary.

Writes are announced through a small in-process event bus
(`src/utils/eventBus.js`, built on Node's `EventEmitter`) that `transactionService`
emits on after every successful mutation. The analytics service subscribes to it to
evict the affected user's cache entry. The same bus also backs the real-time
`GET /api/stream` endpoint described below — the cache and the SSE stream are two
independent subscribers to the same writes, which is why the bus exists as a
standalone module rather than being wired directly into either one.

The cache is per-process, in-memory state: it does not survive a restart and is not
shared across multiple instances of the API. That is a deliberate simplicity
trade-off for this project, not an oversight — a distributed cache would need a
shared store (e.g. Redis) to stay consistent across processes.

`getMonthly` and `getInsights` are not cached.

---

## Real-time updates

`GET /api/stream` is a Server-Sent Events (SSE) connection. Every time the
authenticated user creates, updates or deletes a transaction, an event arrives
on the stream immediately — no polling required. It is the second consumer of
the event bus described above; the cache is the first.

### Connecting

The browser `EventSource` API cannot set request headers, so it cannot send
`Authorization: Bearer <token>` — something has to go in the URL for this one
endpoint. Rather than put the JWT itself there, the client first exchanges it
for a single-use, 30-second **ticket** over a normal header-authenticated
request, then opens the stream with that ticket instead:

```js
const { data } = await fetch('/api/stream/ticket', {
  method: 'POST',
  headers: { Authorization: `Bearer ${token}` },
}).then((r) => r.json());

const es = new EventSource(`/api/stream?ticket=${data.ticket}`);
es.addEventListener('transaction', (e) => console.log(JSON.parse(e.data)));
```

A ticket is consumed the instant the connection is accepted — attempting to
reuse it, or any connection attempt more than 30 seconds after it was issued,
gets a `401`. This has a real consequence for client code: if the stream
drops and you want to reconnect (including `EventSource`'s own automatic
reconnect), you must request a **fresh** ticket first — the one you already
used will not work a second time.

### Event shape

```
event: transaction
data: {"action":"created","userId":"..."}

```

`action` is `"created"`, `"updated"` or `"deleted"`. Events are **scoped to the
authenticated user** — a connection only ever receives events for transactions
that user owns; another user's activity is never forwarded to it.

A `: ping` comment is sent every 30 seconds as a heartbeat, so proxies and load
balancers do not treat the connection as idle and close it. Comment lines
(starting with `:`) are part of the SSE protocol and are ignored by
`EventSource`, so no client-side handling is needed for them.

### Why a ticket instead of the JWT

Putting a long-lived JWT in a query string is **weaker than header auth** —
it can end up in server access logs, reverse-proxy logs, and browser history
in a way a header never does, and it stays valid there for the rest of its
lifetime (`JWT_EXPIRES_IN`, a day by default). A ticket closes that gap:

- It is **cryptographically random** (`crypto.randomBytes(32)`), not
  sequential or derived from anything guessable.
- It is **single-use** — redeeming it deletes it immediately, so a second
  connection attempt with the same ticket is rejected even seconds later.
- It **expires in 30 seconds** — by the time a ticket could plausibly be
  read out of a log file, it is already both expired and spent.
- `src/middleware/requireAuthStream.js` is a separate middleware from
  `requireAuth.js` and is the only place a query-string credential is
  accepted at all. Every other endpoint still requires a header, and it no
  longer accepts a JWT in any form — `?token=<jwt>` is rejected outright, not
  merely supplemented by the ticket flow.
- The app's own request logger (`src/middleware/logger.js`) redacts both
  `token` and `ticket` query parameters to `REDACTED` before writing a log
  line, so neither ever appears in FinEdge's own logs — belt and braces on
  top of the ticket's short lifetime.
- This does **not** protect against upstream infrastructure — a reverse proxy,
  CDN, or load balancer in front of this API may still record the full URL,
  including the ticket, in its own access logs. Because the ticket is
  single-use and 30 seconds old by the time any such log is read, the
  practical exposure is far smaller than it was for the JWT it replaces.

Tickets are held in an in-memory `TTLCache` instance
(`src/services/streamTicketService.js`), separate from the summary cache
described above. Like that cache, this means tickets do not survive a
process restart and are not shared across multiple instances of the API — a
ticket issued by one instance cannot be redeemed against another. That is
the same simplicity trade-off the summary cache makes, not a new one; a
multi-instance deployment would need a shared store (e.g. Redis) for both.

### Failure handling

A missing, unknown, expired or already-used ticket returns the standard
`401 UNAUTHORIZED` failure envelope, exactly like every other protected
route — that check happens before any stream headers are written. Once the
connection is established, though, the response is committed to
`text/event-stream` and can no longer be turned into a JSON error response;
a failure inside an open stream is logged and the connection is closed
instead.

---

## Testing

```bash
npm test              # 178 tests across 28 suites
npm run test:coverage # with the 70% gate
npm run lint
```

Tests run against an in-memory MongoDB, so **no database is required** and CI works
without a service container. `tests/routes/stream.test.js` drives the SSE endpoint
with Node's built-in `http` module rather than Supertest, since Supertest expects a
response to finish and an SSE connection deliberately never does; it also asserts
that the bus listener a connection registers is removed again once the client
disconnects, so a leaked listener per connection would fail the suite instead of
going unnoticed.

| Metric | Coverage | Threshold |
|---|---|---|
| Statements | 93.84% | 70% |
| Branches | 84.61% | 70% |
| Functions | 95.16% | 70% |
| Lines | 94.61% | 70% |

Every protected endpoint is covered by four cases: happy path, validation failure
(400), unauthenticated (401), and **cross-user access denied** — the last is
mandatory, because ownership scoping is the one place where a silent bug becomes a
data-disclosure bug.

`tests/contract/errorContract.test.js` asserts the response envelope is uniform
across every route, which is what catches drift between independently built modules.

---

## Postman collection

Import `docs/FinEdge.postman_collection.json`.

Start a server first (`npm run dev`, or `npm run dev:memory` if you have no
database), then hit **Run Collection**. It is a regression suite, not just a request
list: **52 requests, 116 assertions** across 10 folders covering every endpoint plus
validation failures, auth failures, the error contract, and cross-user isolation.

The stream folder covers `POST /api/stream/ticket` only — an SSE connection is a
never-ending response, which Postman's collection runner handles poorly, so
`GET /api/stream` itself is exercised by the automated test suite instead.

Run `Register` or `Login` first if running requests individually — both store the
token in a collection variable that every other request reads.

The collection is re-runnable: emails are generated per run, and transaction dates
are derived from today so the analytics endpoints always have current-month data.
Re-running it repeatedly against a server with the strict production rate limits
will, however, eventually exhaust the 10-request auth limit — the collection alone
makes 8 auth requests per run, so two runs inside one 15-minute window is enough.
`npm run dev:memory` is the intended way to run it: it relaxes the rate limits
specifically so the collection can be run as many times as you like. See
[Rate limiting](#rate-limiting) and the troubleshooting entry below.

---

## Seed data

`npm run seed` loads `src/data/users.json` and `src/data/transactions.json`.

| User | Email | Password |
|---|---|---|
| Ada Lovelace | `ada@example.com` | `sup3rsecret` |
| Grace Hopper | `grace@example.com` | `sup3rsecret` |

Ada's food spending triples between the seeded months, so
`GET /api/analytics/insights` reports a real spike against seeded data.

The seed is idempotent — running it twice inserts nothing the second time.

---

## Team

| Member | Module | Deliverables |
|---|---|---|
| 1 | User APIs | Auth and profile routes, controller, service, model |
| 2 | Transaction APIs | CRUD, filtering, pagination, ownership scoping |
| 3 | Middleware & Utils | Validation schemas, logging, error contract suite |
| 4 | Analytics & Docs | Analytics functions, insights, Postman collection, README |

---

## Troubleshooting

**`Missing required environment variable(s): MONGODB_URI, JWT_SECRET`**
Copy `.env.example` to `.env` and fill both in. The app fails fast by design rather
than erroring later at first use.

**`MongooseServerSelectionError: connect ECONNREFUSED 127.0.0.1:27017`**
MongoDB isn't running. On Windows, check the service:

```powershell
Get-Service MongoDB
Start-Service MongoDB
```

Or skip the database entirely with `npm run dev:memory`.

**First `npm test` run is slow**
`mongodb-memory-server` downloads a MongoDB binary on first use and caches it.
Later runs are fast.

**`PORT must be an integer between 0 and 65535`**
`PORT` in `.env` is not a valid port. This is deliberate — a typo'd port fails loudly
instead of silently falling back to 3000.

**401 on every protected request**
The token is missing, malformed, or expired. Log in again and send it as
`Authorization: Bearer <token>` — note the `Bearer ` prefix.

**Unexpected `429 RATE_LIMITED`**
You've hit the global limit (100 requests / 15 min on `/api`) or the stricter auth
limit (10 requests / 15 min on register/login). Wait for the window to reset, use
`npm run dev:memory` (which relaxes both limits), raise `RATE_LIMIT_MAX` /
`AUTH_RATE_LIMIT_MAX`, or confirm `NODE_ENV` isn't accidentally set to something
other than `test` while running the automated tests.

**Postman collection suddenly returns 401 everywhere on a re-run**
You have exhausted the auth rate limit. Register returns 429, so the collection
never captures a token and every later request sends an empty one. Use
`npm run dev:memory`, wait for the window to reset, or raise `AUTH_RATE_LIMIT_MAX`.
