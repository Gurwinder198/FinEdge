# FinEdge — Personal Finance & Expense Tracker API

RESTful API for tracking income and expenses, built with Node.js, Express and MongoDB.

## Requirements

- Node.js 20 or newer
- A MongoDB instance (local or Atlas)

## Setup

    npm install
    cp .env.example .env     # then fill in MONGODB_URI and JWT_SECRET
    npm run seed             # optional: load sample users and transactions
    npm run dev

The server listens on `PORT` (default 3000). `GET /health` confirms it is up.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start with file watching |
| `npm start` | Start once |
| `npm test` | Run the suite against an in-memory MongoDB — no database required |
| `npm run test:coverage` | Run tests with the 70% coverage gate |
| `npm run lint` | ESLint over `src` and `tests` |
| `npm run seed` | Load `src/data/*.json` into the configured database |

## Architecture

    route → controller → service → model

- **routes** — path, method, middleware chain
- **controllers** — read `req`, call a service, shape the response; never touch Mongoose
- **services** — business rules and ownership checks; never touch `req`/`res`
- **models** — Mongoose schemas and indexes

Services throw typed `AppError`s. One middleware (`errorHandler`) turns every
error into the response envelope, so no controller writes a failure response.

## API

`docs/FinEdge.postman_collection.json` is a runnable collection — import it and
run Register or Login first, which stores the token every other request uses.

All `/api/users`, `/api/transactions` and `/api/analytics` routes require
`Authorization: Bearer <token>`.

| Method | Path | Success |
|---|---|---|
| POST | `/api/auth/register` | 201 `{ user, token }` |
| POST | `/api/auth/login` | 200 `{ user, token }` |
| GET | `/api/users/me` | 200 `user` |
| PATCH | `/api/users/me` | 200 `user` |
| DELETE | `/api/users/me` | 204 |
| POST | `/api/transactions` | 201 `transaction` |
| GET | `/api/transactions` | 200 `{ items, page, limit, total }` |
| GET | `/api/transactions/:id` | 200 `transaction` |
| PATCH | `/api/transactions/:id` | 200 `transaction` |
| DELETE | `/api/transactions/:id` | 204 |
| GET | `/api/analytics/summary` | 200 `{ summary, categories }` |
| GET | `/api/analytics/monthly?year=&month=` | 200 `{ period, summary, categories, monthOverMonth }` |
| GET | `/api/analytics/insights` | 200 `{ period, headline, findings, generatedBy }` |
| GET | `/health` | 200 `{ status: "ok" }` |

`GET /api/transactions` accepts `type`, `category`, `from`, `to`, `page`
(default 1) and `limit` (default 20, max 100).

### Response envelope

Every response uses one of two shapes. `DELETE` is the sole exception — it
returns `204 No Content` with an empty body.

```json
{ "success": true,  "data": { } }
{ "success": false, "error": { "code": "...", "message": "...", "details": [] } }
```

`details` is always an array. For validation failures each entry is
`{ "path": "field.name", "message": "why it failed" }`.

| Code | Status | Raised when |
|---|---|---|
| `VALIDATION_ERROR` | 400 | Zod rejection, Mongoose `ValidationError`/`CastError`, malformed JSON |
| `UNAUTHORIZED` | 401 | Missing, malformed or expired token; bad login credentials |
| `FORBIDDEN` | 403 | Reserved; not currently raised |
| `NOT_FOUND` | 404 | Unknown route, or a record absent **or owned by another user** |
| `CONFLICT` | 409 | Duplicate email |
| `INTERNAL_ERROR` | 500 | Anything unrecognised; details are never leaked |

A record belonging to another user returns 404, not 403, so the API never
confirms that someone else's record id exists.

## Insights

`GET /api/analytics/insights` always returns rule-based findings computed from
your transactions. If `ANTHROPIC_API_KEY` is set, those statistics — never raw
transaction records — are additionally sent to the Claude API for a
natural-language headline. The response field `generatedBy` reports which path
produced it (`"rules"` or `"llm"`). If the API call fails for any reason the
endpoint still returns 200 with the rule-based result.

## Team

| Member | Module |
|---|---|
| 1 | User APIs — auth, profile |
| 2 | Transaction APIs — CRUD, filtering, pagination |
| 3 | Middleware & utils — validation, logging, error contract |
| 4 | Analytics & documentation — summaries, insights, Postman collection |
