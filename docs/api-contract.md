# FinEdge API Contract

Frozen. Changing anything here requires updating every route and its tests.

## Success envelope

    HTTP 200 / 201
    { "success": true, "data": <payload> }

`DELETE` endpoints return `204 No Content` with an empty body — the one response
with no envelope, because there is no body to put one in.

## Failure envelope

    { "success": false,
      "error": { "code": "<CODE>", "message": "<human readable>", "details": [] } }

`details` is always an array. For validation failures each entry is
`{ "path": "field.name", "message": "why it failed" }`.

## Error codes

| Code | Status | Raised when |
|---|---|---|
| `VALIDATION_ERROR` | 400 | Zod rejection, Mongoose `ValidationError`/`CastError`, malformed JSON |
| `UNAUTHORIZED` | 401 | Missing, malformed or expired bearer token; bad login credentials |
| `FORBIDDEN` | 403 | Reserved; not currently raised |
| `NOT_FOUND` | 404 | Unknown route, or a record absent **or owned by another user** |
| `CONFLICT` | 409 | Duplicate email |
| `INTERNAL_ERROR` | 500 | Anything unrecognised; details are never leaked |

## Authentication

`Authorization: Bearer <token>` on every `/api/users`, `/api/transactions`, and
`/api/analytics` route. Tokens come from `/api/auth/register` and `/api/auth/login`.

## Endpoints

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

`GET /api/transactions` query parameters: `type`, `category`, `from`, `to`,
`page` (default 1), `limit` (default 20, max 100).
