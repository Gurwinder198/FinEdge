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

See `docs/api-contract.md` for the full contract and
`docs/FinEdge.postman_collection.json` for a runnable collection.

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
