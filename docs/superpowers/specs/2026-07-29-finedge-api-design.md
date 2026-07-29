# FinEdge — Personal Finance & Expense Tracker API

**Date:** 2026-07-29
**Status:** Approved
**Source:** Course assignment brief (Node.js/Express RESTful API, 4-member team)

## Overview

A RESTful API backend for a personal finance tracker. Users register, log in, record
income and expense transactions, and retrieve summaries and monthly insights.

This is a teaching project. The stated learning objectives — the Node.js event loop,
Express middleware, `async/await`, error handling, REST design, and separation of
concerns — constrain the design as much as the features do. Where a simpler design
and a more instructive design diverge, this spec picks the instructive one, provided
it does not add busywork.

## Decisions

Five decisions were settled before design, each with alternatives considered:

| Decision | Chosen | Rejected alternatives |
|---|---|---|
| Persistence | MongoDB + Mongoose from day one | JSON files behind a repository seam; JSON now with Mongo as a stretch goal |
| Auth | JWT: register + login, bcrypt, `requireAuth` middleware | No auth (explicit `userId`); API-key header |
| `utils/aiHelper.js` | Rule-based core + optional Claude API layer behind a flag | Rules only; LLM only |
| Language & tests | Plain JS (ESM) + Jest + Supertest | TypeScript + Jest; plain JS + `node:test` |
| Sequencing | Phase 0 walking skeleton built first, then 4 parallel tracks | Plan-only; skeleton plus one reference module |

Consequence of choosing MongoDB: `data/users.json` and `data/transactions.json` from
the brief's prescribed structure become **seed fixtures** for `npm run seed`, not the
persistence layer. The folder structure the brief specifies is preserved; those two
files change role.

## Architecture

Four layers, strictly one direction:

```
route → controller → service → model
```

| Layer | Owns | Never does |
|---|---|---|
| `routes/` | Path, method, middleware chain | Business logic |
| `controllers/` | Read `req`, call service, shape HTTP response | Touch Mongoose |
| `services/` | Business rules, ownership checks, orchestration | Touch `req`/`res` |
| `models/` | Mongoose schemas, indexes, query helpers | Know about HTTP |

This boundary is what makes a 4-way split viable. The analytics service calls the
transaction service without knowing how transactions are routed. The shared error
handler works because no service or controller ever writes a failure response
directly — services throw typed errors and exactly one middleware translates them.

All asynchronous work uses `async/await` over promise APIs; no callbacks. Controllers
are wrapped in an `asyncHandler` so a rejected promise reaches `errorHandler` rather
than hanging the request.

### Project structure

```
src/
  app.js                  Express app assembly (no listen)
  server.js               Entry point: connect DB, then listen
  config/
    env.js                Validated env vars, fail-fast on missing
    db.js                 Mongoose connection with retry
  routes/
    authRoutes.js
    userRoutes.js
    transactionRoutes.js
    analyticsRoutes.js
  controllers/
    authController.js
    userController.js
    transactionController.js
    analyticsController.js
  services/
    userService.js
    transactionService.js
    analyticsService.js
  models/
    userModel.js
    transactionModel.js
  middleware/
    errorHandler.js
    logger.js
    validator.js
    requireAuth.js
    notFound.js
  utils/
    AppError.js
    asyncHandler.js
    analytics.js
    aiHelper.js
  data/
    users.json            Seed fixtures
    transactions.json     Seed fixtures
tests/
docs/
  api-contract.md
```

### Configuration

`config/env.js` validates on startup and exits with a clear message if a required
variable is missing, rather than failing later at first use.

| Variable | Required | Notes |
|---|---|---|
| `MONGODB_URI` | yes | Connection string |
| `JWT_SECRET` | yes | Signing key; no default, even in development |
| `JWT_EXPIRES_IN` | no | Defaults to `1d` |
| `PORT` | no | Defaults to `3000` |
| `NODE_ENV` | no | Defaults to `development` |
| `ANTHROPIC_API_KEY` | no | Absent means `aiHelper` uses the rule-based path only |

## Data model

```
User
  name          String, required
  email         String, required, unique, lowercased, indexed
  passwordHash  String, required, never serialized
  createdAt     Date

Transaction
  userId        ObjectId → User, required, indexed
  type          'income' | 'expense', required
  amount        Number, required, > 0
  category      String, required
  description   String, optional
  date          Date, required
  createdAt     Date
```

`amount` is always positive; `type` carries the sign. This keeps aggregation
straightforward and prevents the "negative income" class of bug. Compound index on
`{ userId, date }` — every analytics query filters on exactly that pair.

`passwordHash` is excluded via `select: false` and a `toJSON` transform, so it cannot
leak through a controller that forgets to strip it. The login path is the one place
that needs it, and must opt in explicitly with `.select('+passwordHash')`.

## API surface

```
POST   /api/auth/register          → { user, token }
POST   /api/auth/login             → { user, token }

GET    /api/users/me
PATCH  /api/users/me
DELETE /api/users/me

POST   /api/transactions
GET    /api/transactions           ?type=&category=&from=&to=&page=&limit=
GET    /api/transactions/:id
PATCH  /api/transactions/:id
DELETE /api/transactions/:id

GET    /api/analytics/summary
GET    /api/analytics/monthly      ?year=&month=
GET    /api/analytics/insights

GET    /health
```

All `/api/users`, `/api/transactions`, and `/api/analytics` routes sit behind
`requireAuth`. Transaction queries are always scoped to `req.user.id` inside the
service, so a user cannot read another user's record even by guessing a valid
ObjectId. The 404-vs-403 decision is made in one place — `transactionService.getOwned`
— rather than being repeated across controllers. It returns 404 for a record that
belongs to someone else, so the API does not confirm the existence of other users' IDs.

### Response envelope

Fixed for every endpoint. Four developers inventing four response shapes is the
failure mode this prevents.

```json
{ "success": true,  "data": { } }
{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "...", "details": [] } }
```

Error codes: `VALIDATION_ERROR` (400), `UNAUTHORIZED` (401), `FORBIDDEN` (403),
`NOT_FOUND` (404), `CONFLICT` (409), `INTERNAL_ERROR` (500).

## Error handling

`utils/AppError.js` defines one error class with four static constructors:

```js
AppError.badRequest(message, details)   // 400  VALIDATION_ERROR
AppError.unauthorized(message)          // 401  UNAUTHORIZED
AppError.forbidden(message)             // 403  FORBIDDEN
AppError.notFound(resource)             // 404  NOT_FOUND
AppError.conflict(message)              // 409  CONFLICT
```

Services throw. Controllers do not catch. `errorHandler` is the single place a failure
response is written, and it also translates the three Mongoose errors every member
will encounter, so that mapping is not hand-written three times:

- `ValidationError` → 400 `VALIDATION_ERROR`
- `CastError` → 400 `VALIDATION_ERROR`
- duplicate key (`code: 11000`) → 409 `CONFLICT`

Anything unrecognised logs its stack server-side and returns a generic 500 with no
internal detail in the body.

### Middleware order in `app.js`

1. `logger` — method, path, status, duration via `process.hrtime.bigint()`
2. `express.json()`
3. routes
4. `notFound` — unmatched path → 404 in the standard envelope
5. `errorHandler` — 4-arity, registered last

`validator.js` exports `validate(schema)`, returning middleware. Schemas are defined
with **Zod**, colocated with their routes: one declaration yields both the runtime
check and the shape, and Zod's error object maps directly onto `error.details`.

## Analytics and aiHelper

`utils/analytics.js` is a set of **pure functions over arrays** — no database access,
no `req`. Exports:

- `summarize(transactions)` → totals, net, count
- `groupByCategory(transactions)` → per-category totals
- `monthOverMonth(current, previous)` → absolute and percentage deltas
- `savingsRate(summary)` → income-minus-expense as a fraction of income

Purity means the most logic-dense file in the project is unit-testable with no
mocking, and it is the clearest demonstration of separation of concerns in the repo.

`utils/aiHelper.js` builds on it and always returns the same shape:

```js
{ headline: String, findings: [String], generatedBy: 'rules' | 'llm' }
```

The rule-based core always runs: top spending category, month-over-month delta, spike
detection (a category exceeding 1.5× its trailing average), and savings rate.

If `ANTHROPIC_API_KEY` is set, the computed **statistics** — never raw transaction
records — are sent to the Claude API for a natural-language write-up.

```js
// @anthropic-ai/sdk. Note: timeout is in milliseconds in this SDK.
const client = new Anthropic({ timeout: 15_000, maxRetries: 1 });

const res = await client.messages.create({
  model: 'claude-opus-5',
  max_tokens: 1024,
  output_config: { effort: 'low' },
  system: 'You write brief, factual personal-finance summaries. No advice, no speculation.',
  messages: [{ role: 'user', content: JSON.stringify(stats) }],
});
```

The LLM path can never fail a request. It is wrapped in try/catch; on
`Anthropic.RateLimitError`, `Anthropic.APIConnectionError`, or any other `APIError`,
the failure is logged and the helper falls back to the template string with
`generatedBy: 'rules'`. The endpoint returns 200 in both cases. The Anthropic client
is injected rather than constructed inline, so tests stub it and never touch the
network.

## Testing

Jest + Supertest + `mongodb-memory-server`. `npm test` requires no running database,
so CI works without a service container.

- **Unit** — `analytics.js` and the `aiHelper.js` rule path. Pure, fast, no mocks.
- **Integration** — one spec per route file, exercising the real Express app against
  in-memory MongoDB.

Every protected endpoint requires four integration cases:

1. Happy path
2. Validation failure → 400
3. Unauthenticated → 401
4. **Cross-user access denied** — user A cannot read or mutate user B's record

The fourth is mandatory in every transaction spec; ownership scoping is the one piece
of this API where a silent bug is a data-disclosure bug.

The test database is dropped between specs. Coverage threshold is 70% — a real gate,
not a burden.

## Work allocation

The brief assigns four modules. Phase 0 is built first and committed green before
anyone branches, so the four tracks start against fixed interfaces.

**Phase 0 (shared foundation):** repo scaffold, `app.js`, Mongo connection with retry,
`config/env.js` with fail-fast validation, `AppError`, `errorHandler`, `logger`,
`asyncHandler`, `requireAuth`, `notFound`, Jest + in-memory Mongo harness, a passing
`/health` test, ESLint + Prettier, `.env.example`, and `docs/api-contract.md` freezing
the response envelope and error codes. A stub `userModel` schema ships in Phase 0 so
Member 2 is not blocked on Member 1.

| Member | Module | Deliverables | Depends on |
|---|---|---|---|
| 1 | User APIs | `authRoutes`, `userRoutes`, controllers, `userService`, `userModel`, bcrypt hashing, JWT issuance | Phase 0 |
| 2 | Transaction APIs | `transactionRoutes`, controller, service, model; CRUD plus filtering and pagination | Phase 0, `userModel` stub |
| 3 | Middleware & Utils | Zod schema library across all routes, extended logging, error-path test suite | Phase 0 |
| 4 | Analytics & Docs | `analytics.js`, `aiHelper.js`, analytics routes/controller/service, Postman collection, README | `transactionService` interface |

Members 3 and 4 have real dependencies on 1 and 2, so their first work is the part
that does not: Member 3 builds the Zod schema library and error-path tests against the
frozen contract in `docs/api-contract.md`; Member 4 builds and unit-tests
`analytics.js` against fixture arrays, which needs no database at all. Neither waits.

Integration order: Member 1 → Member 2 → Member 4 → Member 3, each as a pull request
to `main` with tests passing.

## Out of scope

Deliberately excluded to keep the project sized for a course deliverable:

- Refresh tokens and token revocation (access token only, with an expiry)
- Password reset and email verification
- Rate limiting and account lockout
- Budgets, recurring transactions, multi-currency, attachments
- Deployment, containerisation, and CI pipeline configuration
