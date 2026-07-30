# FinEdge API Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a RESTful personal finance API in Node.js/Express where users register, log in, record income and expense transactions, and retrieve summaries and monthly insights.

**Architecture:** Four layers in strict one-way flow — `route → controller → service → model`. Controllers never touch Mongoose; services never touch `req`/`res`. Services throw typed `AppError`s and exactly one middleware translates them into the response envelope. Tasks 1–8 build a shared foundation that must be green before feature work starts; Tasks 9–19 build features against those frozen interfaces.

**Tech Stack:** Node.js 20+, Express 5, Mongoose 8, Zod 4, jsonwebtoken, bcrypt, Jest 29, Supertest, mongodb-memory-server, ESLint + Prettier.

**Spec:** `docs/superpowers/specs/2026-07-29-finedge-api-design.md`

## Global Constraints

- **Node.js >= 20.0.0.** `package.json` sets `"type": "module"` — every file uses ESM `import`/`export`, never `require`.
- **No callbacks.** All asynchronous work uses `async`/`await` over promise APIs.
- **Response envelope, every endpoint, no exceptions:**
  - Success: `{ "success": true, "data": { ... } }`
  - Failure: `{ "success": false, "error": { "code": "...", "message": "...", "details": [...] } }`
- **Error codes:** `VALIDATION_ERROR` (400), `UNAUTHORIZED` (401), `FORBIDDEN` (403), `NOT_FOUND` (404), `CONFLICT` (409), `INTERNAL_ERROR` (500).
- **Only `errorHandler` writes a failure response.** No controller or service calls `res.status(...).json(...)` for an error.
- **Controllers never import Mongoose models.** They call services only.
- **Services never reference `req` or `res`.** They take plain arguments and return plain data.
- **Transaction queries are always scoped to the authenticated user id.** A record owned by another user returns 404, never 403 — the API must not confirm the existence of other users' record ids.
- **Validated input lands on `req.validated`,** never by reassigning `req.query` (a getter in Express 5).
- **`amount` is always a positive number;** `type` (`'income'` | `'expense'`) carries the sign.
- **The `jest` object is NOT a global under native ESM.** `describe`, `it` and `expect` are injected, but `jest` is not — verified empirically in this repo, where `typeof jest` is `undefined`. Any test file using `jest.fn()`, `jest.mock()` or `jest.spyOn()` must start with `import { jest } from '@jest/globals';`.
- Run `npm test` before every commit. Do not commit red tests.

---

## File Structure

| File | Responsibility |
|---|---|
| `src/config/env.js` | Validate and expose environment configuration; fail fast |
| `src/config/db.js` | Mongoose connection with retry |
| `src/app.js` | Express app assembly (no `listen`) |
| `src/server.js` | Entry point: connect DB, then listen |
| `src/utils/AppError.js` | Single typed error class |
| `src/utils/asyncHandler.js` | Promise-rejection forwarding wrapper |
| `src/utils/respond.js` | Success-envelope helper |
| `src/utils/token.js` | JWT sign/verify |
| `src/utils/analytics.js` | Pure aggregation functions over transaction arrays |
| `src/utils/aiHelper.js` | Rule-based insights + optional Claude write-up |
| `src/middleware/errorHandler.js` | Translate every error into the failure envelope |
| `src/middleware/notFound.js` | Unmatched route → 404 |
| `src/middleware/logger.js` | Request logging |
| `src/middleware/validator.js` | Zod schema validation middleware |
| `src/middleware/requireAuth.js` | Verify bearer token, set `req.user` |
| `src/models/userModel.js` | User schema |
| `src/models/transactionModel.js` | Transaction schema |
| `src/services/userService.js` | Registration, login, profile business rules |
| `src/services/transactionService.js` | Transaction CRUD + ownership scoping |
| `src/services/analyticsService.js` | Compose transactions into analytics payloads |
| `src/controllers/*.js` | HTTP shaping only |
| `src/routes/*.js` | Path + method + middleware chain |
| `src/schemas/*.js` | Zod schemas, one file per resource |

---

## Task 1: Project scaffold and environment configuration

**Files:**
- Create: `package.json`, `jest.config.js`, `eslint.config.js`, `.prettierrc`, `.gitignore`, `.env.example`
- Create: `src/config/env.js`
- Create: `tests/env.js`
- Test: `tests/config/env.test.js`

**Interfaces:**
- Consumes: nothing
- Produces: `loadEnv(source)` → `{ mongodbUri, jwtSecret, jwtExpiresIn, port, nodeEnv, anthropicApiKey }`, throws `Error` on a missing required variable. Also default export `env`, the result of `loadEnv(process.env)`.

- [ ] **Step 1: Initialise the project and install dependencies**

```bash
npm init -y
npm pkg set type=module
npm pkg set engines.node=">=20.0.0"
npm pkg set scripts.start="node src/server.js"
npm pkg set scripts.dev="node --watch src/server.js"
npm pkg set scripts.test="node --experimental-vm-modules node_modules/jest/bin/jest.js"
npm pkg set scripts.lint="eslint src tests"
npm install express mongoose zod jsonwebtoken bcrypt dotenv
npm install --save-dev jest supertest mongodb-memory-server eslint @eslint/js globals prettier
```

`--experimental-vm-modules` is required for Jest to run native ESM. Invoking the Jest binary through `node` (rather than a `NODE_OPTIONS` prefix) keeps the script working on Windows.

- [ ] **Step 2: Create the supporting config files**

`.gitignore`:
```
node_modules/
.env
coverage/
```

`.prettierrc`:
```json
{ "singleQuote": true, "printWidth": 90 }
```

`eslint.config.js` — ESLint 9 uses flat config and ignores `.eslintrc.json`
entirely, so the config must be in this format:
```js
import js from '@eslint/js';
import globals from 'globals';

export default [
  js.configs.recommended,
  {
    files: ['**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: { ...globals.node },
    },
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^next$' }],
    },
  },
  {
    files: ['tests/**/*.js'],
    languageOptions: { globals: { ...globals.node, ...globals.jest } },
  },
];
```

This needs two extra dev dependencies:
```bash
npm install --save-dev @eslint/js globals
```

`.env.example`:
```
MONGODB_URI=mongodb://127.0.0.1:27017/finedge
JWT_SECRET=replace-me-with-a-long-random-string
JWT_EXPIRES_IN=1d
PORT=3000
NODE_ENV=development
# Optional. Absent means aiHelper uses the rule-based path only.
ANTHROPIC_API_KEY=
```

`jest.config.js`:
```js
export default {
  testEnvironment: 'node',
  transform: {},
  setupFiles: ['<rootDir>/tests/env.js'],
  setupFilesAfterEnv: ['<rootDir>/tests/setup.js'],
  testTimeout: 30000,
  collectCoverageFrom: ['src/**/*.js', '!src/server.js'],
  coverageThreshold: {
    global: { branches: 70, functions: 70, lines: 70, statements: 70 },
  },
};
```

`transform: {}` disables Babel so Jest uses native ESM. `setupFiles` runs before the test module graph is evaluated, which is why environment variables must be set there and not in `setupFilesAfterEnv`.

`tests/env.js`:
```js
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-value';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/finedge-test';
```

`tests/setup.js` — create as an empty placeholder for now; Task 5 fills it in:
```js
// Database lifecycle hooks are added in Task 5.
```

- [ ] **Step 3: Write the failing test**

`tests/config/env.test.js`:
```js
import { loadEnv } from '../../src/config/env.js';

describe('loadEnv', () => {
  const valid = {
    MONGODB_URI: 'mongodb://127.0.0.1:27017/finedge',
    JWT_SECRET: 'secret',
  };

  it('returns config with defaults applied', () => {
    const config = loadEnv(valid);
    expect(config.mongodbUri).toBe('mongodb://127.0.0.1:27017/finedge');
    expect(config.jwtExpiresIn).toBe('1d');
    expect(config.port).toBe(3000);
    expect(config.nodeEnv).toBe('development');
    expect(config.anthropicApiKey).toBeNull();
  });

  it('throws naming every missing required variable', () => {
    expect(() => loadEnv({})).toThrow(/MONGODB_URI/);
    expect(() => loadEnv({})).toThrow(/JWT_SECRET/);
  });

  it('coerces PORT to a number', () => {
    expect(loadEnv({ ...valid, PORT: '8080' }).port).toBe(8080);
  });

  it('accepts PORT=0, meaning let the OS choose a free port', () => {
    expect(loadEnv({ ...valid, PORT: '0' }).port).toBe(0);
  });

  it('rejects a non-numeric PORT instead of silently defaulting', () => {
    expect(() => loadEnv({ ...valid, PORT: 'abc' })).toThrow(/PORT/);
  });

  it('rejects an out-of-range PORT', () => {
    expect(() => loadEnv({ ...valid, PORT: '-5' })).toThrow(/PORT/);
    expect(() => loadEnv({ ...valid, PORT: '70000' })).toThrow(/PORT/);
  });
});
```

A typo'd `PORT` must fail loudly. `Number(x) || 3000` would hide it — and would
also override an explicit `PORT=0`, which is a legitimate "pick a free port"
value — so `parsePort` below validates rather than coalescing.

- [ ] **Step 4: Run the test to verify it fails**

Run: `npm test -- tests/config/env.test.js`
Expected: FAIL — cannot resolve `src/config/env.js`.

- [ ] **Step 5: Write the implementation**

`src/config/env.js`:
```js
import 'dotenv/config';

const REQUIRED = ['MONGODB_URI', 'JWT_SECRET'];
const DEFAULT_PORT = 3000;
const MAX_PORT = 65535;

function parsePort(value) {
  if (value === undefined || value === '') return DEFAULT_PORT;

  const port = Number(value);
  if (!Number.isInteger(port) || port < 0 || port > MAX_PORT) {
    throw new Error(
      `PORT must be an integer between 0 and ${MAX_PORT}, got: ${JSON.stringify(value)}`
    );
  }
  return port;
}

export function loadEnv(source = process.env) {
  const missing = REQUIRED.filter((key) => !source[key]);
  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variable(s): ${missing.join(', ')}. ` +
        'Copy .env.example to .env and fill them in.'
    );
  }

  return {
    mongodbUri: source.MONGODB_URI,
    jwtSecret: source.JWT_SECRET,
    jwtExpiresIn: source.JWT_EXPIRES_IN || '1d',
    port: parsePort(source.PORT),
    nodeEnv: source.NODE_ENV || 'development',
    anthropicApiKey: source.ANTHROPIC_API_KEY || null,
  };
}

export const env = loadEnv();
export default env;
```

- [ ] **Step 6: Run the test to verify it passes**

Run: `npm test -- tests/config/env.test.js`
Expected: PASS, 6 tests.

- [ ] **Step 7: Commit**

```bash
git add package.json package-lock.json jest.config.js eslint.config.js .prettierrc .gitignore .env.example src/config/env.js tests/
git commit -m "chore: scaffold project and add validated env config"
```

---

## Task 2: AppError, asyncHandler, and the success helper

**Files:**
- Create: `src/utils/AppError.js`, `src/utils/asyncHandler.js`, `src/utils/respond.js`
- Test: `tests/utils/AppError.test.js`, `tests/utils/asyncHandler.test.js`

**Interfaces:**
- Consumes: nothing
- Produces:
  - `class AppError extends Error` with `statusCode`, `code`, `details`, `isOperational = true`
  - `AppError.badRequest(message, details = [])` → 400 `VALIDATION_ERROR`
  - `AppError.unauthorized(message = 'Authentication required')` → 401 `UNAUTHORIZED`
  - `AppError.forbidden(message = 'Forbidden')` → 403 `FORBIDDEN`
  - `AppError.notFound(resource = 'Resource')` → 404 `NOT_FOUND`, message `` `${resource} not found` ``
  - `AppError.conflict(message)` → 409 `CONFLICT`
  - `asyncHandler(fn)` → `(req, res, next) => void`
  - `sendData(res, data, statusCode = 200)` → writes `{ success: true, data }`

- [ ] **Step 1: Write the failing tests**

`tests/utils/AppError.test.js`:
```js
import AppError from '../../src/utils/AppError.js';

describe('AppError', () => {
  it('builds a 400 with details', () => {
    const err = AppError.badRequest('Invalid input', [{ path: 'email', message: 'required' }]);
    expect(err).toBeInstanceOf(Error);
    expect(err.statusCode).toBe(400);
    expect(err.code).toBe('VALIDATION_ERROR');
    expect(err.details).toHaveLength(1);
    expect(err.isOperational).toBe(true);
  });

  it('builds a 404 naming the resource', () => {
    const err = AppError.notFound('Transaction');
    expect(err.statusCode).toBe(404);
    expect(err.code).toBe('NOT_FOUND');
    expect(err.message).toBe('Transaction not found');
  });

  it('builds 401, 403 and 409', () => {
    expect(AppError.unauthorized().statusCode).toBe(401);
    expect(AppError.forbidden().statusCode).toBe(403);
    expect(AppError.conflict('Email already registered').statusCode).toBe(409);
    expect(AppError.conflict('Email already registered').code).toBe('CONFLICT');
  });
});
```

`tests/utils/asyncHandler.test.js`:
```js
import { jest } from '@jest/globals';
import asyncHandler from '../../src/utils/asyncHandler.js';

describe('asyncHandler', () => {
  it('forwards a rejected promise to next', async () => {
    const boom = new Error('boom');
    const next = jest.fn();
    await asyncHandler(async () => {
      throw boom;
    })({}, {}, next);
    expect(next).toHaveBeenCalledWith(boom);
  });

  it('does not call next when the handler resolves', async () => {
    const next = jest.fn();
    await asyncHandler(async () => 'ok')({}, {}, next);
    expect(next).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test -- tests/utils`
Expected: FAIL — cannot resolve `src/utils/AppError.js`.

- [ ] **Step 3: Write the implementations**

`src/utils/AppError.js`:
```js
export default class AppError extends Error {
  constructor(statusCode, code, message, details = []) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = true;
    Error.captureStackTrace(this, AppError);
  }

  static badRequest(message, details = []) {
    return new AppError(400, 'VALIDATION_ERROR', message, details);
  }

  static unauthorized(message = 'Authentication required') {
    return new AppError(401, 'UNAUTHORIZED', message);
  }

  static forbidden(message = 'Forbidden') {
    return new AppError(403, 'FORBIDDEN', message);
  }

  static notFound(resource = 'Resource') {
    return new AppError(404, 'NOT_FOUND', `${resource} not found`);
  }

  static conflict(message) {
    return new AppError(409, 'CONFLICT', message);
  }
}
```

`src/utils/asyncHandler.js`:
```js
export default function asyncHandler(fn) {
  return function wrapped(req, res, next) {
    return Promise.resolve(fn(req, res, next)).catch(next);
  };
}
```

`src/utils/respond.js`:
```js
export function sendData(res, data, statusCode = 200) {
  return res.status(statusCode).json({ success: true, data });
}

export default sendData;
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm test -- tests/utils`
Expected: PASS, 5 tests.

- [ ] **Step 5: Commit**

```bash
git add src/utils tests/utils
git commit -m "feat: add AppError, asyncHandler and success envelope helper"
```

---

## Task 3: Express app, error handler, notFound, and /health

**Files:**
- Create: `src/middleware/errorHandler.js`, `src/middleware/notFound.js`, `src/app.js`, `src/server.js`, `src/config/db.js`
- Test: `tests/app.test.js`

**Interfaces:**
- Consumes: `AppError`, `sendData`, `asyncHandler` (Task 2); `env` (Task 1)
- Produces:
  - default export `app` from `src/app.js` — an Express app with `/health` mounted, no `listen` call
  - `errorHandler(err, req, res, next)`
  - `notFound(req, res, next)`
  - `connectDb(uri, { retries = 5, delayMs = 2000 })` → `Promise<void>` from `src/config/db.js`

- [ ] **Step 1: Write the failing test**

`tests/app.test.js`:
```js
import express from 'express';
import request from 'supertest';
import app from '../src/app.js';
import AppError from '../src/utils/AppError.js';
import asyncHandler from '../src/utils/asyncHandler.js';
import errorHandler from '../src/middleware/errorHandler.js';

// Error translation is exercised against a throwaway app so that no test-only
// route ever ships in src/app.js. Tasks 4, 6 and 7 use the same pattern.
function appThatThrows(err) {
  const local = express();
  local.get(
    '/boom',
    asyncHandler(async () => {
      throw err;
    })
  );
  local.use(errorHandler);
  return local;
}

describe('app', () => {
  it('GET /health returns the success envelope', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, data: { status: 'ok' } });
  });

  it('returns a 404 envelope for an unknown route', async () => {
    const res = await request(app).get('/nope');
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});

describe('errorHandler', () => {
  it('returns a 400 envelope with details for a thrown AppError', async () => {
    const err = AppError.badRequest('Invalid input', [{ path: 'x', message: 'nope' }]);
    const res = await request(appThatThrows(err)).get('/boom');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details).toEqual([{ path: 'x', message: 'nope' }]);
  });

  it('returns a generic 500 for an unexpected error', async () => {
    const res = await request(appThatThrows(new Error('unexpected'))).get('/boom');
    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe('INTERNAL_ERROR');
    expect(res.body.error.message).toBe('Something went wrong');
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- tests/app.test.js`
Expected: FAIL — cannot resolve `src/app.js`.

- [ ] **Step 3: Write the implementations**

`src/middleware/notFound.js`:
```js
import AppError from '../utils/AppError.js';

export default function notFound(req, res, next) {
  next(AppError.notFound(`Route ${req.method} ${req.originalUrl}`));
}
```

`src/middleware/errorHandler.js`:
```js
import AppError from '../utils/AppError.js';

function normalise(err) {
  if (err instanceof AppError) return err;

  if (err.name === 'ValidationError' && err.errors) {
    const details = Object.entries(err.errors).map(([path, e]) => ({
      path,
      message: e.message,
    }));
    return AppError.badRequest('Validation failed', details);
  }

  if (err.name === 'CastError') {
    return AppError.badRequest(`Invalid value for ${err.path}`);
  }

  if (err.code === 11000) {
    const field = Object.keys(err.keyValue || {})[0] || 'field';
    return AppError.conflict(`${field} already exists`);
  }

  return null;
}

export default function errorHandler(err, req, res, next) {
  const known = normalise(err);

  if (!known) {
    console.error('[error]', err);
    return res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Something went wrong', details: [] },
    });
  }

  return res.status(known.statusCode).json({
    success: false,
    error: { code: known.code, message: known.message, details: known.details },
  });
}
```

The `next` parameter is unused but must be present — Express identifies error
middleware by its four-argument signature. No `eslint-disable` comment is needed:
`eslint.config.js` sets `argsIgnorePattern: '^next$'`, so adding one would itself
raise an "unused eslint-disable directive" warning.

`src/config/db.js`:
```js
import mongoose from 'mongoose';

export async function connectDb(uri, { retries = 5, delayMs = 2000 } = {}) {
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      await mongoose.connect(uri);
      console.log('[db] connected');
      return;
    } catch (err) {
      console.error(`[db] connection attempt ${attempt}/${retries} failed: ${err.message}`);
      if (attempt === retries) throw err;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

export default connectDb;
```

`src/app.js`:
```js
import express from 'express';
import asyncHandler from './utils/asyncHandler.js';
import { sendData } from './utils/respond.js';
import notFound from './middleware/notFound.js';
import errorHandler from './middleware/errorHandler.js';

const app = express();

app.use(express.json());

app.get(
  '/health',
  asyncHandler(async (req, res) => {
    sendData(res, { status: 'ok' });
  })
);

app.use(notFound);
app.use(errorHandler);

export default app;
```

`src/app.js` contains no test-only routes. Later tasks mount real routers between
`/health` and `notFound`.

`src/server.js`:
```js
import app from './app.js';
import env from './config/env.js';
import connectDb from './config/db.js';

async function start() {
  await connectDb(env.mongodbUri);
  app.listen(env.port, () => {
    console.log(`[server] listening on port ${env.port}`);
  });
}

start().catch((err) => {
  console.error('[server] failed to start', err);
  process.exit(1);
});
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm test -- tests/app.test.js`
Expected: PASS, 4 tests. The 500 case prints `[error] Error: unexpected` to stderr — that is the handler working, not a failure.

- [ ] **Step 5: Commit**

```bash
git add src/app.js src/server.js src/config/db.js src/middleware tests/app.test.js
git commit -m "feat: add express app, error handler and health endpoint"
```

---

## Task 4: Request logger middleware

**Files:**
- Create: `src/middleware/logger.js`
- Modify: `src/app.js` (insert `logger` as the first middleware)
- Test: `tests/middleware/logger.test.js`

**Interfaces:**
- Consumes: nothing
- Produces: `logger({ write } = {})` → middleware. It is a **factory**, not the middleware itself — call it as `logger()` when mounting. `write` defaults to `console.log` and is injectable for tests.

- [ ] **Step 1: Write the failing test**

`tests/middleware/logger.test.js`:
```js
import express from 'express';
import request from 'supertest';
import logger from '../../src/middleware/logger.js';

describe('logger', () => {
  it('logs method, path, status and duration once per request', async () => {
    const lines = [];
    const app = express();
    app.use(logger({ write: (line) => lines.push(line) }));
    app.get('/thing', (req, res) => res.status(201).json({}));

    await request(app).get('/thing');

    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/GET \/thing 201 \d+(\.\d+)?ms/);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- tests/middleware/logger.test.js`
Expected: FAIL — cannot resolve `src/middleware/logger.js`.

- [ ] **Step 3: Write the implementation**

`src/middleware/logger.js`:
```js
export default function logger({ write = (line) => console.log(line) } = {}) {
  return function requestLogger(req, res, next) {
    const startedAt = process.hrtime.bigint();

    res.on('finish', () => {
      const ms = Number(process.hrtime.bigint() - startedAt) / 1e6;
      write(`${req.method} ${req.originalUrl} ${res.statusCode} ${ms.toFixed(1)}ms`);
    });

    next();
  };
}
```

`logger` is a factory so the output sink can be injected in tests. `res.on('finish')` is the only point at which the status code is final.

- [ ] **Step 4: Wire it into the app**

In `src/app.js`, add the import and make it the first `app.use`. Use exactly this
mounting line — the ternary silences request logging under `NODE_ENV=test` so the
suite's output stays readable:
```js
import logger from './middleware/logger.js';
```
```js
const app = express();

app.use(logger(process.env.NODE_ENV === 'test' ? { write: () => {} } : undefined));
app.use(express.json());
```

- [ ] **Step 5: Run the full suite**

Run: `npm test`
Expected: PASS — all tests from Tasks 1–4.

- [ ] **Step 6: Commit**

```bash
git add src/middleware/logger.js src/app.js tests/middleware/logger.test.js
git commit -m "feat: add request logging middleware"
```

---

## Task 5: In-memory MongoDB test harness

**Files:**
- Modify: `tests/setup.js`
- Test: `tests/harness.test.js`

**Interfaces:**
- Consumes: nothing
- Produces: a Jest environment where Mongoose is connected to an in-memory MongoDB for every test file, with all collections cleared between tests

- [ ] **Step 1: Write the failing test**

`tests/harness.test.js`:
```js
import mongoose from 'mongoose';

const Widget = mongoose.model('Widget', new mongoose.Schema({ name: String }));

describe('test harness', () => {
  it('is connected to a database', () => {
    expect(mongoose.connection.readyState).toBe(1);
  });

  it('starts each test with an empty collection', async () => {
    expect(await Widget.countDocuments()).toBe(0);
    await Widget.create({ name: 'first' });
    expect(await Widget.countDocuments()).toBe(1);
  });

  it('was cleaned between tests', async () => {
    expect(await Widget.countDocuments()).toBe(0);
  });
});
```

The third test is the real assertion: it only passes if `afterEach` cleared the document the second test wrote.

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- tests/harness.test.js`
Expected: FAIL — `readyState` is `0`, no connection.

- [ ] **Step 3: Write the implementation**

Replace the contents of `tests/setup.js`:
```js
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';

let mongo;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
});

afterEach(async () => {
  const { collections } = mongoose.connection;
  await Promise.all(
    Object.values(collections).map((collection) => collection.deleteMany({}))
  );
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm test -- tests/harness.test.js`
Expected: PASS, 3 tests. The first run downloads a MongoDB binary and may take a minute; later runs use the cache.

- [ ] **Step 5: Run the full suite**

Run: `npm test`
Expected: PASS — every test so far.

- [ ] **Step 6: Commit**

```bash
git add tests/setup.js tests/harness.test.js
git commit -m "test: add in-memory mongodb harness"
```

---

## Task 6: Token utilities and requireAuth middleware

**Files:**
- Create: `src/utils/token.js`, `src/middleware/requireAuth.js`
- Test: `tests/utils/token.test.js`, `tests/middleware/requireAuth.test.js`

**Interfaces:**
- Consumes: `env` (Task 1), `AppError` (Task 2)
- Produces:
  - `signToken(userId)` → `String`
  - `verifyToken(token)` → `{ sub, iat, exp }`; throws `AppError.unauthorized('Invalid or expired token')` on any failure
  - `requireAuth(req, res, next)` — sets `req.user = { id }`; throws `AppError.unauthorized` when the header is missing or malformed

- [ ] **Step 1: Write the failing tests**

`tests/utils/token.test.js`:
```js
import { signToken, verifyToken } from '../../src/utils/token.js';
import AppError from '../../src/utils/AppError.js';

describe('token', () => {
  it('round-trips a user id', () => {
    const token = signToken('507f1f77bcf86cd799439011');
    expect(verifyToken(token).sub).toBe('507f1f77bcf86cd799439011');
  });

  it('rejects a tampered token as unauthorized', () => {
    expect(() => verifyToken('not.a.token')).toThrow(AppError);
    try {
      verifyToken('not.a.token');
    } catch (err) {
      expect(err.statusCode).toBe(401);
    }
  });
});
```

`tests/middleware/requireAuth.test.js`:
```js
import express from 'express';
import request from 'supertest';
import requireAuth from '../../src/middleware/requireAuth.js';
import errorHandler from '../../src/middleware/errorHandler.js';
import { signToken } from '../../src/utils/token.js';

function buildApp() {
  const app = express();
  app.get('/me', requireAuth, (req, res) => res.json({ success: true, data: req.user }));
  app.use(errorHandler);
  return app;
}

describe('requireAuth', () => {
  it('sets req.user from a valid bearer token', async () => {
    const token = signToken('507f1f77bcf86cd799439011');
    const res = await request(buildApp()).get('/me').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.data.id).toBe('507f1f77bcf86cd799439011');
  });

  it('rejects a request with no Authorization header', async () => {
    const res = await request(buildApp()).get('/me');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('rejects a non-Bearer scheme', async () => {
    const res = await request(buildApp()).get('/me').set('Authorization', 'Basic abc');
    expect(res.status).toBe(401);
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test -- tests/utils/token.test.js tests/middleware/requireAuth.test.js`
Expected: FAIL — cannot resolve `src/utils/token.js`.

- [ ] **Step 3: Write the implementations**

`src/utils/token.js`:
```js
import jwt from 'jsonwebtoken';
import env from '../config/env.js';
import AppError from './AppError.js';

export function signToken(userId) {
  return jwt.sign({ sub: String(userId) }, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn,
  });
}

export function verifyToken(token) {
  try {
    return jwt.verify(token, env.jwtSecret);
  } catch {
    throw AppError.unauthorized('Invalid or expired token');
  }
}
```

`src/middleware/requireAuth.js`:
```js
import { verifyToken } from '../utils/token.js';
import AppError from '../utils/AppError.js';

export default function requireAuth(req, res, next) {
  const header = req.get('authorization') || '';
  const [scheme, token] = header.split(' ');

  if (scheme !== 'Bearer' || !token) {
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
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm test -- tests/utils/token.test.js tests/middleware/requireAuth.test.js`
Expected: PASS, 5 tests.

- [ ] **Step 5: Commit**

```bash
git add src/utils/token.js src/middleware/requireAuth.js tests/utils/token.test.js tests/middleware/requireAuth.test.js
git commit -m "feat: add jwt utilities and requireAuth middleware"
```

---

## Task 7: Zod validation middleware

**Files:**
- Create: `src/middleware/validator.js`
- Test: `tests/middleware/validator.test.js`

**Interfaces:**
- Consumes: `AppError` (Task 2)
- Produces: `validate({ body, query, params })` → middleware. On success sets `req.validated = { body, query, params }` with the parsed (and coerced) values. On failure calls `next(AppError.badRequest('Validation failed', details))` where `details` is `Array<{ path: String, message: String }>`.

Writing to `req.validated` rather than reassigning `req.query` is deliberate: `req.query` is a getter in Express 5 and assigning to it throws.

- [ ] **Step 1: Write the failing test**

`tests/middleware/validator.test.js`:
```js
import express from 'express';
import request from 'supertest';
import { z } from 'zod';
import validate from '../../src/middleware/validator.js';
import errorHandler from '../../src/middleware/errorHandler.js';

function buildApp() {
  const app = express();
  app.use(express.json());
  app.post(
    '/things',
    validate({
      body: z.object({ name: z.string().min(1) }),
      query: z.object({ limit: z.coerce.number().int().default(20) }),
    }),
    (req, res) => res.json({ success: true, data: req.validated })
  );
  app.use(errorHandler);
  return app;
}

describe('validate', () => {
  it('exposes parsed values on req.validated', async () => {
    const res = await request(buildApp()).post('/things?limit=5').send({ name: 'x' });
    expect(res.status).toBe(200);
    expect(res.body.data.body).toEqual({ name: 'x' });
    expect(res.body.data.query).toEqual({ limit: 5 });
  });

  it('applies schema defaults when the value is absent', async () => {
    const res = await request(buildApp()).post('/things').send({ name: 'x' });
    expect(res.body.data.query.limit).toBe(20);
  });

  it('returns 400 with a path-and-message detail per issue', async () => {
    const res = await request(buildApp()).post('/things').send({});
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details).toEqual([
      expect.objectContaining({ path: 'name' }),
    ]);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- tests/middleware/validator.test.js`
Expected: FAIL — cannot resolve `src/middleware/validator.js`.

- [ ] **Step 3: Write the implementation**

`src/middleware/validator.js`:
```js
import AppError from '../utils/AppError.js';

const SOURCES = ['body', 'query', 'params'];

export default function validate(schemas = {}) {
  return function validateRequest(req, res, next) {
    const validated = {};
    const details = [];

    for (const source of SOURCES) {
      const schema = schemas[source];
      if (!schema) continue;

      const result = schema.safeParse(req[source]);
      if (result.success) {
        validated[source] = result.data;
      } else {
        for (const issue of result.error.issues) {
          details.push({
            path: issue.path.join('.') || source,
            message: issue.message,
          });
        }
      }
    }

    if (details.length > 0) {
      return next(AppError.badRequest('Validation failed', details));
    }

    req.validated = validated;
    return next();
  };
}
```

Every source is parsed before bailing out, so one response reports all problems rather than only the first.

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm test -- tests/middleware/validator.test.js`
Expected: PASS, 3 tests.

- [ ] **Step 5: Commit**

```bash
git add src/middleware/validator.js tests/middleware/validator.test.js
git commit -m "feat: add zod validation middleware"
```

---

## Task 8: User model

**Files:**
- Create: `src/models/userModel.js`
- Test: `tests/models/userModel.test.js`

**Interfaces:**
- Consumes: nothing
- Produces: default export `User` — a Mongoose model with fields `name`, `email`, `passwordHash` (`select: false`), `createdAt`. `toJSON` removes `passwordHash` and `__v` and exposes `id` instead of `_id`.

This ships before the user service so Task 12 (transactions) can reference `User` without waiting on Task 9.

- [ ] **Step 1: Write the failing test**

`tests/models/userModel.test.js`:
```js
import User from '../../src/models/userModel.js';

describe('User model', () => {
  it('lowercases and trims the email', async () => {
    const user = await User.create({
      name: 'Ada',
      email: '  ADA@Example.COM ',
      passwordHash: 'hash',
    });
    expect(user.email).toBe('ada@example.com');
  });

  it('rejects a duplicate email', async () => {
    await User.create({ name: 'Ada', email: 'a@b.com', passwordHash: 'h' });
    await User.init();
    await expect(
      User.create({ name: 'Bob', email: 'a@b.com', passwordHash: 'h' })
    ).rejects.toMatchObject({ code: 11000 });
  });

  it('never serialises passwordHash and exposes id', async () => {
    const user = await User.create({ name: 'Ada', email: 'a@b.com', passwordHash: 'h' });
    const json = user.toJSON();
    expect(json.passwordHash).toBeUndefined();
    expect(json._id).toBeUndefined();
    expect(json.__v).toBeUndefined();
    expect(typeof json.id).toBe('string');
  });

  it('excludes passwordHash from queries unless explicitly selected', async () => {
    await User.create({ name: 'Ada', email: 'a@b.com', passwordHash: 'secret' });
    const plain = await User.findOne({ email: 'a@b.com' });
    const withHash = await User.findOne({ email: 'a@b.com' }).select('+passwordHash');
    expect(plain.passwordHash).toBeUndefined();
    expect(withHash.passwordHash).toBe('secret');
  });
});
```

`await User.init()` forces the unique index to be built before the duplicate is attempted; without it the insert can succeed and the test flakes.

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- tests/models/userModel.test.js`
Expected: FAIL — cannot resolve `src/models/userModel.js`.

- [ ] **Step 3: Write the implementation**

`src/models/userModel.js`:
```js
import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    passwordHash: { type: String, required: true, select: false },
    createdAt: { type: Date, default: Date.now },
  },
  {
    toJSON: {
      virtuals: true,
      transform(doc, ret) {
        delete ret._id;
        delete ret.__v;
        delete ret.passwordHash;
        return ret;
      },
    },
  }
);

export default mongoose.model('User', userSchema);
```

Mongoose adds an `id` virtual by default; `virtuals: true` is what puts it in the JSON output.

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm test -- tests/models/userModel.test.js`
Expected: PASS, 4 tests.

- [ ] **Step 5: Freeze the API contract**

This document is what Members 3 and 4 build against before Members 1 and 2 have
landed any routes, which is why it ships in Phase 0 rather than at the end.

`docs/api-contract.md`:
```markdown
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
```

- [ ] **Step 6: Run the full suite — this is the Phase 0 gate**

Run: `npm test`
Expected: PASS. Everything from Tasks 1–8 is green. Tasks 9, 12, 15 and 18 may now proceed in parallel.

- [ ] **Step 7: Commit**

```bash
git add src/models/userModel.js tests/models/userModel.test.js docs/api-contract.md
git commit -m "feat: add user model and freeze the api contract"
```

---

## Task 9: Registration

**Files:**
- Create: `src/schemas/userSchemas.js`, `src/services/userService.js`, `src/controllers/authController.js`, `src/routes/authRoutes.js`
- Modify: `src/app.js` (mount `/api/auth`)
- Test: `tests/routes/auth.register.test.js`

**Interfaces:**
- Consumes: `User` (Task 8), `signToken` (Task 6), `validate` (Task 7), `AppError`, `asyncHandler`, `sendData` (Task 2)
- Produces:
  - `registerUser({ name, email, password })` → `{ user, token }`, throws `AppError.conflict` on a duplicate email
  - `registerSchema` = `z.object({ name, email, password })`
  - `POST /api/auth/register` → 201

- [ ] **Step 1: Write the failing test**

`tests/routes/auth.register.test.js`:
```js
import request from 'supertest';
import app from '../../src/app.js';
import User from '../../src/models/userModel.js';

const valid = { name: 'Ada', email: 'ada@example.com', password: 'sup3rsecret' };

describe('POST /api/auth/register', () => {
  it('creates the user and returns a token', async () => {
    const res = await request(app).post('/api/auth/register').send(valid);
    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.email).toBe('ada@example.com');
    expect(res.body.data.user.passwordHash).toBeUndefined();
    expect(typeof res.body.data.token).toBe('string');
  });

  it('stores a bcrypt hash, never the plaintext password', async () => {
    await request(app).post('/api/auth/register').send(valid);
    const user = await User.findOne({ email: valid.email }).select('+passwordHash');
    expect(user.passwordHash).not.toBe(valid.password);
    expect(user.passwordHash.startsWith('$2')).toBe(true);
  });

  it('rejects a short password with 400', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ ...valid, password: 'short' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects a duplicate email with 409', async () => {
    await request(app).post('/api/auth/register').send(valid);
    const res = await request(app).post('/api/auth/register').send(valid);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- tests/routes/auth.register.test.js`
Expected: FAIL — 404, the route is not mounted.

- [ ] **Step 3: Write the implementation**

`src/schemas/userSchemas.js`:
```js
import { z } from 'zod';

export const registerSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(80),
  email: z.string().trim().toLowerCase().email('Must be a valid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
});
```

`src/services/userService.js`:
```js
import bcrypt from 'bcrypt';
import User from '../models/userModel.js';
import { signToken } from '../utils/token.js';
import AppError from '../utils/AppError.js';

const SALT_ROUNDS = 10;

export async function registerUser({ name, email, password }) {
  const existing = await User.findOne({ email });
  if (existing) {
    throw AppError.conflict('Email already registered');
  }

  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
  const user = await User.create({ name, email, passwordHash });

  return { user: user.toJSON(), token: signToken(user.id) };
}
```

The explicit pre-check gives a clear message; the unique index plus the `11000`
branch in `errorHandler` still covers the race where two requests arrive together.

`src/controllers/authController.js`:
```js
import asyncHandler from '../utils/asyncHandler.js';
import { sendData } from '../utils/respond.js';
import * as userService from '../services/userService.js';

export const register = asyncHandler(async (req, res) => {
  const result = await userService.registerUser(req.validated.body);
  sendData(res, result, 201);
});
```

`src/routes/authRoutes.js`:
```js
import { Router } from 'express';
import validate from '../middleware/validator.js';
import { registerSchema } from '../schemas/userSchemas.js';
import { register } from '../controllers/authController.js';

const router = Router();

router.post('/register', validate({ body: registerSchema }), register);

export default router;
```

In `src/app.js`, add the import and mount it above `notFound`:
```js
import authRoutes from './routes/authRoutes.js';
```
```js
app.use('/api/auth', authRoutes);

app.use(notFound);
app.use(errorHandler);
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm test -- tests/routes/auth.register.test.js`
Expected: PASS, 4 tests.

- [ ] **Step 5: Commit**

```bash
git add src/schemas src/services/userService.js src/controllers/authController.js src/routes/authRoutes.js src/app.js tests/routes/auth.register.test.js
git commit -m "feat: add user registration endpoint"
```

---

## Task 10: Login

**Files:**
- Modify: `src/schemas/userSchemas.js`, `src/services/userService.js`, `src/controllers/authController.js`, `src/routes/authRoutes.js`
- Test: `tests/routes/auth.login.test.js`

**Interfaces:**
- Consumes: Task 9's `registerUser`, `User`, `signToken`
- Produces:
  - `loginUser({ email, password })` → `{ user, token }`, throws `AppError.unauthorized('Invalid email or password')`
  - `loginSchema` = `z.object({ email, password })`
  - `POST /api/auth/login` → 200

- [ ] **Step 1: Write the failing test**

`tests/routes/auth.login.test.js`:
```js
import request from 'supertest';
import app from '../../src/app.js';

const credentials = { name: 'Ada', email: 'ada@example.com', password: 'sup3rsecret' };

async function register() {
  await request(app).post('/api/auth/register').send(credentials);
}

describe('POST /api/auth/login', () => {
  it('returns a token for correct credentials', async () => {
    await register();
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: credentials.email, password: credentials.password });
    expect(res.status).toBe(200);
    expect(typeof res.body.data.token).toBe('string');
    expect(res.body.data.user.email).toBe(credentials.email);
  });

  it('returns 401 for a wrong password', async () => {
    await register();
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: credentials.email, password: 'wrongpassword' });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('returns 401 for an unknown email, with the same message as a wrong password', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'nobody@example.com', password: 'sup3rsecret' });
    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe('Invalid email or password');
  });
});
```

The third test pins a security property: identical responses for "no such user"
and "wrong password" prevent email enumeration.

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- tests/routes/auth.login.test.js`
Expected: FAIL — 404, `/api/auth/login` is not mounted.

- [ ] **Step 3: Write the implementation**

Append to `src/schemas/userSchemas.js`:
```js
export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Must be a valid email address'),
  password: z.string().min(1, 'Password is required'),
});
```

Append to `src/services/userService.js`:
```js
export async function loginUser({ email, password }) {
  const user = await User.findOne({ email }).select('+passwordHash');
  if (!user) {
    throw AppError.unauthorized('Invalid email or password');
  }

  const matches = await bcrypt.compare(password, user.passwordHash);
  if (!matches) {
    throw AppError.unauthorized('Invalid email or password');
  }

  return { user: user.toJSON(), token: signToken(user.id) };
}
```

`.select('+passwordHash')` is required — the schema sets `select: false`, so the
field is absent from a plain `findOne` and `bcrypt.compare` would throw.

Append to `src/controllers/authController.js`:
```js
export const login = asyncHandler(async (req, res) => {
  const result = await userService.loginUser(req.validated.body);
  sendData(res, result);
});
```

Update `src/routes/authRoutes.js`:
```js
import { registerSchema, loginSchema } from '../schemas/userSchemas.js';
import { register, login } from '../controllers/authController.js';
```
```js
router.post('/login', validate({ body: loginSchema }), login);
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm test -- tests/routes/auth.login.test.js`
Expected: PASS, 3 tests.

- [ ] **Step 5: Commit**

```bash
git add src/schemas/userSchemas.js src/services/userService.js src/controllers/authController.js src/routes/authRoutes.js tests/routes/auth.login.test.js
git commit -m "feat: add login endpoint"
```

---

## Task 11: Profile endpoints

**Files:**
- Modify: `src/schemas/userSchemas.js`, `src/services/userService.js`
- Create: `src/controllers/userController.js`, `src/routes/userRoutes.js`
- Modify: `src/app.js` (mount `/api/users`)
- Test: `tests/routes/users.test.js`

**Interfaces:**
- Consumes: `requireAuth` (Task 6), `User` (Task 8)
- Produces:
  - `getUserById(id)` → `user`, throws `AppError.notFound('User')`
  - `updateUser(id, patch)` → `user`
  - `deleteUser(id)` → `undefined`
  - `updateUserSchema` = `z.object({ name?, email? })` requiring at least one key
  - `GET /api/users/me`, `PATCH /api/users/me`, `DELETE /api/users/me`

- [ ] **Step 1: Write the failing test**

`tests/routes/users.test.js`:
```js
import request from 'supertest';
import app from '../../src/app.js';

const credentials = { name: 'Ada', email: 'ada@example.com', password: 'sup3rsecret' };

async function registerAndLogin() {
  const res = await request(app).post('/api/auth/register').send(credentials);
  return res.body.data.token;
}

describe('/api/users/me', () => {
  it('GET returns the authenticated user', async () => {
    const token = await registerAndLogin();
    const res = await request(app).get('/api/users/me').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.data.name).toBe('Ada');
    expect(res.body.data.passwordHash).toBeUndefined();
  });

  it('GET without a token returns 401', async () => {
    const res = await request(app).get('/api/users/me');
    expect(res.status).toBe(401);
  });

  it('PATCH updates the name', async () => {
    const token = await registerAndLogin();
    const res = await request(app)
      .patch('/api/users/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Ada Lovelace' });
    expect(res.status).toBe(200);
    expect(res.body.data.name).toBe('Ada Lovelace');
  });

  it('PATCH with an empty body returns 400', async () => {
    const token = await registerAndLogin();
    const res = await request(app)
      .patch('/api/users/me')
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expect(res.status).toBe(400);
  });

  it('DELETE removes the account, after which the token resolves to nothing', async () => {
    const token = await registerAndLogin();
    const del = await request(app)
      .delete('/api/users/me')
      .set('Authorization', `Bearer ${token}`);
    expect(del.status).toBe(204);

    const after = await request(app).get('/api/users/me').set('Authorization', `Bearer ${token}`);
    expect(after.status).toBe(404);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- tests/routes/users.test.js`
Expected: FAIL — 404, `/api/users` is not mounted.

- [ ] **Step 3: Write the implementation**

Append to `src/schemas/userSchemas.js`:
```js
export const updateUserSchema = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    email: z.string().trim().toLowerCase().email().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Provide at least one field to update',
  });
```

Append to `src/services/userService.js`:
```js
export async function getUserById(id) {
  const user = await User.findById(id);
  if (!user) {
    throw AppError.notFound('User');
  }
  return user.toJSON();
}

export async function updateUser(id, patch) {
  const user = await User.findByIdAndUpdate(id, patch, {
    returnDocument: 'after',
    runValidators: true,
  });
  if (!user) {
    throw AppError.notFound('User');
  }
  return user.toJSON();
}

export async function deleteUser(id) {
  const user = await User.findByIdAndDelete(id);
  if (!user) {
    throw AppError.notFound('User');
  }
}
```

`src/controllers/userController.js`:
```js
import asyncHandler from '../utils/asyncHandler.js';
import { sendData } from '../utils/respond.js';
import * as userService from '../services/userService.js';

export const getMe = asyncHandler(async (req, res) => {
  sendData(res, await userService.getUserById(req.user.id));
});

export const updateMe = asyncHandler(async (req, res) => {
  sendData(res, await userService.updateUser(req.user.id, req.validated.body));
});

export const deleteMe = asyncHandler(async (req, res) => {
  await userService.deleteUser(req.user.id);
  res.status(204).end();
});
```

204 is the one response with no envelope — there is no body to put one in.

`src/routes/userRoutes.js`:
```js
import { Router } from 'express';
import requireAuth from '../middleware/requireAuth.js';
import validate from '../middleware/validator.js';
import { updateUserSchema } from '../schemas/userSchemas.js';
import { getMe, updateMe, deleteMe } from '../controllers/userController.js';

const router = Router();

router.use(requireAuth);
router.get('/me', getMe);
router.patch('/me', validate({ body: updateUserSchema }), updateMe);
router.delete('/me', deleteMe);

export default router;
```

In `src/app.js`:
```js
import userRoutes from './routes/userRoutes.js';
```
```js
app.use('/api/users', userRoutes);
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm test -- tests/routes/users.test.js`
Expected: PASS, 5 tests.

- [ ] **Step 5: Run the full suite**

Run: `npm test`
Expected: PASS. Member 1's track is complete.

- [ ] **Step 6: Commit**

```bash
git add src/schemas/userSchemas.js src/services/userService.js src/controllers/userController.js src/routes/userRoutes.js src/app.js tests/routes/users.test.js
git commit -m "feat: add user profile endpoints"
```

---

## Task 12: Transaction model

**Files:**
- Create: `src/models/transactionModel.js`
- Test: `tests/models/transactionModel.test.js`

**Interfaces:**
- Consumes: nothing
- Produces: default export `Transaction` — fields `userId` (ObjectId ref `User`, indexed), `type` (`'income'` | `'expense'`), `amount` (Number > 0), `category`, `description`, `date`, `createdAt`. Compound index `{ userId: 1, date: -1 }`. `toJSON` exposes `id` and drops `_id`/`__v`.

- [ ] **Step 1: Write the failing test**

`tests/models/transactionModel.test.js`:
```js
import mongoose from 'mongoose';
import Transaction from '../../src/models/transactionModel.js';

const userId = new mongoose.Types.ObjectId();
const base = { userId, type: 'expense', amount: 25, category: 'food', date: new Date() };

describe('Transaction model', () => {
  it('creates a valid transaction and exposes id', async () => {
    const tx = await Transaction.create(base);
    const json = tx.toJSON();
    expect(json.amount).toBe(25);
    expect(typeof json.id).toBe('string');
    expect(json._id).toBeUndefined();
  });

  it('rejects a non-positive amount', async () => {
    await expect(Transaction.create({ ...base, amount: 0 })).rejects.toThrow();
    await expect(Transaction.create({ ...base, amount: -5 })).rejects.toThrow();
  });

  it('rejects a type outside the enum', async () => {
    await expect(Transaction.create({ ...base, type: 'refund' })).rejects.toThrow();
  });

  it('requires userId, category and date', async () => {
    await expect(Transaction.create({ type: 'income', amount: 5 })).rejects.toThrow();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- tests/models/transactionModel.test.js`
Expected: FAIL — cannot resolve `src/models/transactionModel.js`.

- [ ] **Step 3: Write the implementation**

`src/models/transactionModel.js`:
```js
import mongoose from 'mongoose';

const transactionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    type: { type: String, required: true, enum: ['income', 'expense'] },
    amount: {
      type: Number,
      required: true,
      min: [0.01, 'Amount must be greater than zero'],
    },
    category: { type: String, required: true, trim: true, lowercase: true },
    description: { type: String, trim: true, maxlength: 280 },
    date: { type: Date, required: true },
    createdAt: { type: Date, default: Date.now },
  },
  {
    toJSON: {
      virtuals: true,
      transform(doc, ret) {
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

transactionSchema.index({ userId: 1, date: -1 });

export default mongoose.model('Transaction', transactionSchema);
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm test -- tests/models/transactionModel.test.js`
Expected: PASS, 4 tests.

- [ ] **Step 5: Commit**

```bash
git add src/models/transactionModel.js tests/models/transactionModel.test.js
git commit -m "feat: add transaction model"
```

---

## Task 13: Create and list transactions

**Files:**
- Create: `src/schemas/transactionSchemas.js`, `src/services/transactionService.js`, `src/controllers/transactionController.js`, `src/routes/transactionRoutes.js`
- Modify: `src/app.js` (mount `/api/transactions`)
- Test: `tests/routes/transactions.create-list.test.js`

**Interfaces:**
- Consumes: `Transaction` (Task 12), `requireAuth` (Task 6), `validate` (Task 7)
- Produces:
  - `createTransaction(userId, data)` → `transaction`
  - `listTransactions(userId, filters)` → `{ items, page, limit, total }` where `filters` is `{ type?, category?, from?, to?, page, limit }`
  - `createTransactionSchema`, `listTransactionsQuerySchema`
  - `POST /api/transactions` → 201, `GET /api/transactions` → 200

- [ ] **Step 1: Write the failing test**

`tests/routes/transactions.create-list.test.js`:
```js
import request from 'supertest';
import app from '../../src/app.js';

async function authToken(email = 'ada@example.com') {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ name: 'Ada', email, password: 'sup3rsecret' });
  return res.body.data.token;
}

function post(token, body) {
  return request(app).post('/api/transactions').set('Authorization', `Bearer ${token}`).send(body);
}

const expense = { type: 'expense', amount: 25, category: 'food', date: '2026-03-10' };

describe('POST /api/transactions', () => {
  it('creates a transaction owned by the caller', async () => {
    const token = await authToken();
    const res = await post(token, expense);
    expect(res.status).toBe(201);
    expect(res.body.data.amount).toBe(25);
    expect(res.body.data.category).toBe('food');
    expect(res.body.data.userId).toBeDefined();
  });

  it('rejects a negative amount with 400', async () => {
    const token = await authToken();
    const res = await post(token, { ...expense, amount: -5 });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects an unknown type with 400', async () => {
    const token = await authToken();
    const res = await post(token, { ...expense, type: 'refund' });
    expect(res.status).toBe(400);
  });

  it('requires authentication', async () => {
    const res = await request(app).post('/api/transactions').send(expense);
    expect(res.status).toBe(401);
  });
});

describe('GET /api/transactions', () => {
  it('returns only the caller transactions', async () => {
    const ada = await authToken('ada@example.com');
    const bob = await authToken('bob@example.com');
    await post(ada, expense);
    await post(bob, { ...expense, category: 'rent' });

    const res = await request(app)
      .get('/api/transactions')
      .set('Authorization', `Bearer ${ada}`);

    expect(res.status).toBe(200);
    expect(res.body.data.items).toHaveLength(1);
    expect(res.body.data.items[0].category).toBe('food');
    expect(res.body.data.total).toBe(1);
  });

  it('filters by type, category and date range', async () => {
    const token = await authToken();
    await post(token, expense);
    await post(token, { type: 'income', amount: 1000, category: 'salary', date: '2026-03-01' });
    await post(token, { ...expense, category: 'food', date: '2026-01-05' });

    const byType = await request(app)
      .get('/api/transactions?type=income')
      .set('Authorization', `Bearer ${token}`);
    expect(byType.body.data.items).toHaveLength(1);

    const byRange = await request(app)
      .get('/api/transactions?from=2026-03-01&to=2026-03-31')
      .set('Authorization', `Bearer ${token}`);
    expect(byRange.body.data.items).toHaveLength(2);

    const byCategory = await request(app)
      .get('/api/transactions?category=food')
      .set('Authorization', `Bearer ${token}`);
    expect(byCategory.body.data.items).toHaveLength(2);
  });

  it('paginates', async () => {
    const token = await authToken();
    for (let i = 1; i <= 3; i += 1) {
      await post(token, { ...expense, amount: i, date: `2026-03-0${i}` });
    }

    const res = await request(app)
      .get('/api/transactions?page=2&limit=2')
      .set('Authorization', `Bearer ${token}`);

    expect(res.body.data.items).toHaveLength(1);
    expect(res.body.data.page).toBe(2);
    expect(res.body.data.total).toBe(3);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- tests/routes/transactions.create-list.test.js`
Expected: FAIL — 404, `/api/transactions` is not mounted.

- [ ] **Step 3: Write the implementation**

`src/schemas/transactionSchemas.js`:
```js
import { z } from 'zod';

export const createTransactionSchema = z.object({
  type: z.enum(['income', 'expense']),
  amount: z.coerce.number().positive('Amount must be greater than zero'),
  category: z.string().trim().toLowerCase().min(1, 'Category is required').max(40),
  description: z.string().trim().max(280).optional(),
  date: z.coerce.date(),
});

export const listTransactionsQuerySchema = z.object({
  type: z.enum(['income', 'expense']).optional(),
  category: z.string().trim().toLowerCase().optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const idParamSchema = z.object({
  id: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Must be a valid id'),
});
```

Validating the id shape here means a malformed id returns 400 from `validate`
rather than reaching Mongoose as a `CastError`.

`src/services/transactionService.js`:
```js
import Transaction from '../models/transactionModel.js';
import AppError from '../utils/AppError.js';

function buildQuery(userId, { type, category, from, to }) {
  const query = { userId };
  if (type) query.type = type;
  if (category) query.category = category;
  if (from || to) {
    query.date = {};
    if (from) query.date.$gte = from;
    if (to) query.date.$lte = to;
  }
  return query;
}

export async function createTransaction(userId, data) {
  const tx = await Transaction.create({ ...data, userId });
  return tx.toJSON();
}

export async function listTransactions(userId, filters) {
  const { page, limit } = filters;
  const query = buildQuery(userId, filters);

  const [items, total] = await Promise.all([
    Transaction.find(query)
      .sort({ date: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Transaction.countDocuments(query),
  ]);

  return { items: items.map((tx) => tx.toJSON()), page, limit, total };
}
```

`src/controllers/transactionController.js`:
```js
import asyncHandler from '../utils/asyncHandler.js';
import { sendData } from '../utils/respond.js';
import * as transactionService from '../services/transactionService.js';

export const create = asyncHandler(async (req, res) => {
  const tx = await transactionService.createTransaction(req.user.id, req.validated.body);
  sendData(res, tx, 201);
});

export const list = asyncHandler(async (req, res) => {
  const result = await transactionService.listTransactions(req.user.id, req.validated.query);
  sendData(res, result);
});
```

`src/routes/transactionRoutes.js`:
```js
import { Router } from 'express';
import requireAuth from '../middleware/requireAuth.js';
import validate from '../middleware/validator.js';
import {
  createTransactionSchema,
  listTransactionsQuerySchema,
} from '../schemas/transactionSchemas.js';
import { create, list } from '../controllers/transactionController.js';

const router = Router();

router.use(requireAuth);
router.post('/', validate({ body: createTransactionSchema }), create);
router.get('/', validate({ query: listTransactionsQuerySchema }), list);

export default router;
```

In `src/app.js`:
```js
import transactionRoutes from './routes/transactionRoutes.js';
```
```js
app.use('/api/transactions', transactionRoutes);
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm test -- tests/routes/transactions.create-list.test.js`
Expected: PASS, 7 tests.

- [ ] **Step 5: Commit**

```bash
git add src/schemas/transactionSchemas.js src/services/transactionService.js src/controllers/transactionController.js src/routes/transactionRoutes.js src/app.js tests/routes/transactions.create-list.test.js
git commit -m "feat: add transaction create and list endpoints"
```

---

## Task 14: Read, update and delete a transaction

**Files:**
- Modify: `src/schemas/transactionSchemas.js`, `src/services/transactionService.js`, `src/controllers/transactionController.js`, `src/routes/transactionRoutes.js`
- Test: `tests/routes/transactions.crud.test.js`

**Interfaces:**
- Consumes: Task 13's service and schemas
- Produces:
  - `getOwned(userId, id)` → the Mongoose **document** (callers apply `.toJSON()`), throws `AppError.notFound('Transaction')` when absent **or owned by someone else**. Every other service function returns plain JSON; this one is the exception because later code may need the document.
  - `updateTransaction(userId, id, patch)` → `transaction`
  - `deleteTransaction(userId, id)` → `undefined`
  - `findInRange(userId, from, to)` → `Array<transaction>` sorted by date ascending — used by Task 17
  - `updateTransactionSchema`
  - `GET /api/transactions/:id`, `PATCH /api/transactions/:id`, `DELETE /api/transactions/:id`

- [ ] **Step 1: Write the failing test**

`tests/routes/transactions.crud.test.js`:
```js
import request from 'supertest';
import app from '../../src/app.js';

async function authToken(email) {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ name: 'User', email, password: 'sup3rsecret' });
  return res.body.data.token;
}

async function createTx(token) {
  const res = await request(app)
    .post('/api/transactions')
    .set('Authorization', `Bearer ${token}`)
    .send({ type: 'expense', amount: 25, category: 'food', date: '2026-03-10' });
  return res.body.data.id;
}

describe('/api/transactions/:id', () => {
  it('GET returns the caller own transaction', async () => {
    const token = await authToken('ada@example.com');
    const id = await createTx(token);
    const res = await request(app)
      .get(`/api/transactions/${id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.data.id).toBe(id);
  });

  it('PATCH updates a field', async () => {
    const token = await authToken('ada@example.com');
    const id = await createTx(token);
    const res = await request(app)
      .patch(`/api/transactions/${id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ amount: 30 });
    expect(res.status).toBe(200);
    expect(res.body.data.amount).toBe(30);
  });

  it('DELETE removes it', async () => {
    const token = await authToken('ada@example.com');
    const id = await createTx(token);
    const del = await request(app)
      .delete(`/api/transactions/${id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(del.status).toBe(204);

    const after = await request(app)
      .get(`/api/transactions/${id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(after.status).toBe(404);
  });

  it('returns 404 for a well-formed id that does not exist', async () => {
    const token = await authToken('ada@example.com');
    const res = await request(app)
      .get('/api/transactions/507f1f77bcf86cd799439011')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(404);
  });

  it('returns 400 for a malformed id', async () => {
    const token = await authToken('ada@example.com');
    const res = await request(app)
      .get('/api/transactions/not-an-id')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(400);
  });

  it('denies cross-user read, update and delete with 404', async () => {
    const ada = await authToken('ada@example.com');
    const bob = await authToken('bob@example.com');
    const id = await createTx(ada);

    const read = await request(app)
      .get(`/api/transactions/${id}`)
      .set('Authorization', `Bearer ${bob}`);
    const update = await request(app)
      .patch(`/api/transactions/${id}`)
      .set('Authorization', `Bearer ${bob}`)
      .send({ amount: 1 });
    const remove = await request(app)
      .delete(`/api/transactions/${id}`)
      .set('Authorization', `Bearer ${bob}`);

    expect(read.status).toBe(404);
    expect(update.status).toBe(404);
    expect(remove.status).toBe(404);
  });
});
```

The last test is the mandatory ownership case from the spec. It asserts 404 rather
than 403 so the API never confirms that another user's id exists.

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- tests/routes/transactions.crud.test.js`
Expected: FAIL — 404 on every route, they are not mounted.

- [ ] **Step 3: Write the implementation**

Append to `src/schemas/transactionSchemas.js`:
```js
export const updateTransactionSchema = z
  .object({
    type: z.enum(['income', 'expense']).optional(),
    amount: z.coerce.number().positive().optional(),
    category: z.string().trim().toLowerCase().min(1).max(40).optional(),
    description: z.string().trim().max(280).optional(),
    date: z.coerce.date().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Provide at least one field to update',
  });
```

Append to `src/services/transactionService.js`:
```js
export async function getOwned(userId, id) {
  const tx = await Transaction.findOne({ _id: id, userId });
  if (!tx) {
    throw AppError.notFound('Transaction');
  }
  return tx;
}

export async function updateTransaction(userId, id, patch) {
  const tx = await Transaction.findOneAndUpdate({ _id: id, userId }, patch, {
    returnDocument: 'after',
    runValidators: true,
  });
  if (!tx) {
    throw AppError.notFound('Transaction');
  }
  return tx.toJSON();
}

export async function deleteTransaction(userId, id) {
  const tx = await Transaction.findOneAndDelete({ _id: id, userId });
  if (!tx) {
    throw AppError.notFound('Transaction');
  }
}

export async function findInRange(userId, from, to) {
  const items = await Transaction.find({
    userId,
    date: { $gte: from, $lte: to },
  }).sort({ date: 1 });
  return items.map((tx) => tx.toJSON());
}
```

Every query carries `userId`, so ownership is enforced by the database filter
rather than by a check a caller could forget.

Append to `src/controllers/transactionController.js`:
```js
export const getOne = asyncHandler(async (req, res) => {
  const tx = await transactionService.getOwned(req.user.id, req.validated.params.id);
  sendData(res, tx.toJSON());
});

export const update = asyncHandler(async (req, res) => {
  const tx = await transactionService.updateTransaction(
    req.user.id,
    req.validated.params.id,
    req.validated.body
  );
  sendData(res, tx);
});

export const remove = asyncHandler(async (req, res) => {
  await transactionService.deleteTransaction(req.user.id, req.validated.params.id);
  res.status(204).end();
});
```

Update `src/routes/transactionRoutes.js`:
```js
import {
  createTransactionSchema,
  listTransactionsQuerySchema,
  updateTransactionSchema,
  idParamSchema,
} from '../schemas/transactionSchemas.js';
import { create, list, getOne, update, remove } from '../controllers/transactionController.js';
```
```js
router.get('/:id', validate({ params: idParamSchema }), getOne);
router.patch(
  '/:id',
  validate({ params: idParamSchema, body: updateTransactionSchema }),
  update
);
router.delete('/:id', validate({ params: idParamSchema }), remove);
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm test -- tests/routes/transactions.crud.test.js`
Expected: PASS, 6 tests.

- [ ] **Step 5: Run the full suite**

Run: `npm test`
Expected: PASS. Member 2's track is complete.

- [ ] **Step 6: Commit**

```bash
git add src/schemas/transactionSchemas.js src/services/transactionService.js src/controllers/transactionController.js src/routes/transactionRoutes.js tests/routes/transactions.crud.test.js
git commit -m "feat: add transaction read, update and delete with ownership scoping"
```

---

## Task 15: Pure analytics functions

**Files:**
- Create: `src/utils/analytics.js`
- Test: `tests/utils/analytics.test.js`

**Interfaces:**
- Consumes: nothing — no database, no `req`, no imports from `src/`
- Produces:
  - `summarize(transactions)` → `{ income, expense, net, count }`
  - `groupByCategory(transactions)` → `Array<{ category, income, expense, net, count }>` sorted by `expense` descending
  - `monthOverMonth(currentSummary, previousSummary)` → `{ income: Delta, expense: Delta, net: Delta }` where `Delta` is `{ current, previous, change, percentChange }` and `percentChange` is `null` when `previous === 0`
  - `savingsRate(summary)` → `Number` between 0 and 1, `0` when `income === 0`
  - `detectSpikes(currentCategories, priorMonths, threshold = 1.5)` → `Array<{ category, current, average, ratio }>`; `priorMonths` is `Array<Array<CategoryTotal>>`, one entry per prior month

This file has no dependencies, so it can be written the moment Task 1 lands.

- [ ] **Step 1: Write the failing test**

`tests/utils/analytics.test.js`:
```js
import {
  summarize,
  groupByCategory,
  monthOverMonth,
  savingsRate,
  detectSpikes,
} from '../../src/utils/analytics.js';

const txs = [
  { type: 'income', amount: 1000, category: 'salary' },
  { type: 'expense', amount: 200, category: 'food' },
  { type: 'expense', amount: 50, category: 'food' },
  { type: 'expense', amount: 300, category: 'rent' },
];

describe('summarize', () => {
  it('totals income, expense, net and count', () => {
    expect(summarize(txs)).toEqual({ income: 1000, expense: 550, net: 450, count: 4 });
  });

  it('returns zeroes for an empty array', () => {
    expect(summarize([])).toEqual({ income: 0, expense: 0, net: 0, count: 0 });
  });
});

describe('groupByCategory', () => {
  it('aggregates per category, sorted by expense descending', () => {
    const groups = groupByCategory(txs);
    expect(groups[0]).toEqual({
      category: 'rent',
      income: 0,
      expense: 300,
      net: -300,
      count: 1,
    });
    expect(groups[1].category).toBe('food');
    expect(groups[1].expense).toBe(250);
    expect(groups[1].count).toBe(2);
  });
});

describe('monthOverMonth', () => {
  it('reports change and percent change', () => {
    const result = monthOverMonth(
      { income: 1000, expense: 550, net: 450, count: 4 },
      { income: 800, expense: 500, net: 300, count: 3 }
    );
    expect(result.income.change).toBe(200);
    expect(result.income.percentChange).toBeCloseTo(0.25);
    expect(result.expense.change).toBe(50);
  });

  it('returns a null percentChange when the previous value is zero', () => {
    const result = monthOverMonth(
      { income: 100, expense: 0, net: 100, count: 1 },
      { income: 0, expense: 0, net: 0, count: 0 }
    );
    expect(result.income.percentChange).toBeNull();
  });
});

describe('savingsRate', () => {
  it('returns net over income', () => {
    expect(savingsRate({ income: 1000, expense: 550, net: 450, count: 4 })).toBeCloseTo(0.45);
  });

  it('returns 0 when there is no income', () => {
    expect(savingsRate({ income: 0, expense: 100, net: -100, count: 1 })).toBe(0);
  });
});

describe('detectSpikes', () => {
  const current = [{ category: 'food', income: 0, expense: 300, net: -300, count: 3 }];

  it('flags a category above the threshold multiple of its average', () => {
    const prior = [
      [{ category: 'food', income: 0, expense: 100, net: -100, count: 1 }],
      [{ category: 'food', income: 0, expense: 100, net: -100, count: 1 }],
    ];
    const spikes = detectSpikes(current, prior);
    expect(spikes).toHaveLength(1);
    expect(spikes[0]).toMatchObject({ category: 'food', current: 300, average: 100 });
    expect(spikes[0].ratio).toBeCloseTo(3);
  });

  it('does not flag a category within the threshold', () => {
    const prior = [
      [{ category: 'food', income: 0, expense: 250, net: -250, count: 2 }],
      [{ category: 'food', income: 0, expense: 250, net: -250, count: 2 }],
    ];
    expect(detectSpikes(current, prior)).toHaveLength(0);
  });

  it('ignores categories with no prior history', () => {
    expect(detectSpikes(current, [])).toHaveLength(0);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- tests/utils/analytics.test.js`
Expected: FAIL — cannot resolve `src/utils/analytics.js`.

- [ ] **Step 3: Write the implementation**

`src/utils/analytics.js`:
```js
function round(value) {
  return Math.round(value * 100) / 100;
}

export function summarize(transactions) {
  let income = 0;
  let expense = 0;

  for (const tx of transactions) {
    if (tx.type === 'income') income += tx.amount;
    else expense += tx.amount;
  }

  return {
    income: round(income),
    expense: round(expense),
    net: round(income - expense),
    count: transactions.length,
  };
}

export function groupByCategory(transactions) {
  const buckets = new Map();

  for (const tx of transactions) {
    const bucket = buckets.get(tx.category) || {
      category: tx.category,
      income: 0,
      expense: 0,
      net: 0,
      count: 0,
    };
    if (tx.type === 'income') bucket.income += tx.amount;
    else bucket.expense += tx.amount;
    bucket.count += 1;
    buckets.set(tx.category, bucket);
  }

  return [...buckets.values()]
    .map((bucket) => ({
      ...bucket,
      income: round(bucket.income),
      expense: round(bucket.expense),
      net: round(bucket.income - bucket.expense),
    }))
    .sort((a, b) => b.expense - a.expense);
}

function delta(current, previous) {
  return {
    current,
    previous,
    change: round(current - previous),
    percentChange: previous === 0 ? null : round((current - previous) / previous),
  };
}

export function monthOverMonth(currentSummary, previousSummary) {
  return {
    income: delta(currentSummary.income, previousSummary.income),
    expense: delta(currentSummary.expense, previousSummary.expense),
    net: delta(currentSummary.net, previousSummary.net),
  };
}

export function savingsRate(summary) {
  if (summary.income === 0) return 0;
  return round(summary.net / summary.income);
}

export function detectSpikes(currentCategories, priorMonths, threshold = 1.5) {
  const spikes = [];

  for (const bucket of currentCategories) {
    const history = priorMonths
      .map((month) => month.find((entry) => entry.category === bucket.category))
      .filter(Boolean)
      .map((entry) => entry.expense);

    if (history.length === 0) continue;

    const average = history.reduce((sum, value) => sum + value, 0) / history.length;
    if (average === 0) continue;

    const ratio = bucket.expense / average;
    if (ratio > threshold) {
      spikes.push({
        category: bucket.category,
        current: bucket.expense,
        average: round(average),
        ratio: round(ratio),
      });
    }
  }

  return spikes.sort((a, b) => b.ratio - a.ratio);
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm test -- tests/utils/analytics.test.js`
Expected: PASS, 10 tests.

- [ ] **Step 5: Commit**

```bash
git add src/utils/analytics.js tests/utils/analytics.test.js
git commit -m "feat: add pure analytics functions"
```

---

## Task 16: aiHelper with rule-based core and optional Claude layer

**Files:**
- Create: `src/utils/aiHelper.js`
- Test: `tests/utils/aiHelper.test.js`
- Modify: `package.json` (add `@anthropic-ai/sdk`)

**Interfaces:**
- Consumes: `env` (Task 1)
- Produces:
  - `buildRuleInsights(stats)` → `{ headline, findings }` — pure, synchronous
  - `generateInsights(stats, { client } = {})` → `Promise<{ headline, findings, generatedBy }>` where `generatedBy` is `'llm'` or `'rules'`
  - `stats` is `{ summary, categories, savingsRate, spikes }` as produced by Task 15

The LLM path can never fail the caller. Any error from the SDK is caught, logged, and answered with the rule-based result.

- [ ] **Step 1: Install the SDK**

```bash
npm install @anthropic-ai/sdk
```

- [ ] **Step 2: Write the failing test**

`tests/utils/aiHelper.test.js`:
```js
import { jest } from '@jest/globals';
import { buildRuleInsights, generateInsights } from '../../src/utils/aiHelper.js';

const stats = {
  summary: { income: 1000, expense: 550, net: 450, count: 4 },
  categories: [
    { category: 'rent', income: 0, expense: 300, net: -300, count: 1 },
    { category: 'food', income: 0, expense: 250, net: -250, count: 2 },
  ],
  savingsRate: 0.45,
  spikes: [{ category: 'food', current: 250, average: 100, ratio: 2.5 }],
};

describe('buildRuleInsights', () => {
  it('names the top spending category and the savings rate', () => {
    const result = buildRuleInsights(stats);
    expect(result.headline).toContain('45%');
    expect(result.findings.join(' ')).toContain('rent');
  });

  it('reports each spike', () => {
    const result = buildRuleInsights(stats);
    expect(result.findings.some((f) => f.includes('food') && f.includes('2.5'))).toBe(true);
  });

  it('handles a month with no transactions', () => {
    const empty = {
      summary: { income: 0, expense: 0, net: 0, count: 0 },
      categories: [],
      savingsRate: 0,
      spikes: [],
    };
    const result = buildRuleInsights(empty);
    expect(result.findings).toEqual(['No transactions recorded for this period.']);
  });
});

describe('generateInsights', () => {
  it('falls back to rules when no client is available', async () => {
    const result = await generateInsights(stats, { client: null });
    expect(result.generatedBy).toBe('rules');
    expect(result.findings.length).toBeGreaterThan(0);
  });

  it('uses the model write-up when the client succeeds', async () => {
    const client = {
      messages: {
        create: jest.fn().mockResolvedValue({
          content: [{ type: 'text', text: 'You saved 45% of your income this month.' }],
        }),
      },
    };
    const result = await generateInsights(stats, { client });
    expect(result.generatedBy).toBe('llm');
    expect(result.headline).toBe('You saved 45% of your income this month.');
    expect(client.messages.create).toHaveBeenCalledTimes(1);
  });

  it('sends only computed statistics, never raw transactions', async () => {
    const client = {
      messages: {
        create: jest.fn().mockResolvedValue({ content: [{ type: 'text', text: 'ok' }] }),
      },
    };
    await generateInsights(stats, { client });
    const payload = client.messages.create.mock.calls[0][0];
    expect(payload.model).toBe('claude-opus-5');
    expect(JSON.parse(payload.messages[0].content)).toEqual(stats);
  });

  it('falls back to rules when the client throws', async () => {
    const client = {
      messages: { create: jest.fn().mockRejectedValue(new Error('rate limited')) },
    };
    const result = await generateInsights(stats, { client });
    expect(result.generatedBy).toBe('rules');
    expect(result.findings.length).toBeGreaterThan(0);
  });
});
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `npm test -- tests/utils/aiHelper.test.js`
Expected: FAIL — cannot resolve `src/utils/aiHelper.js`.

- [ ] **Step 4: Write the implementation**

`src/utils/aiHelper.js`:
```js
import Anthropic from '@anthropic-ai/sdk';
import env from '../config/env.js';

const SYSTEM_PROMPT =
  'You write brief, factual personal-finance summaries. ' +
  'One or two sentences. No advice, no speculation, no greetings.';

let cachedClient;

export function getClient() {
  if (!env.anthropicApiKey) return null;
  if (!cachedClient) {
    // The TypeScript/JavaScript SDK takes its timeout in milliseconds.
    cachedClient = new Anthropic({
      apiKey: env.anthropicApiKey,
      timeout: 15_000,
      maxRetries: 1,
    });
  }
  return cachedClient;
}

export function buildRuleInsights(stats) {
  const { summary, categories, savingsRate, spikes } = stats;

  if (summary.count === 0) {
    return {
      headline: 'No activity this period.',
      findings: ['No transactions recorded for this period.'],
    };
  }

  const percent = Math.round(savingsRate * 100);
  const headline =
    savingsRate >= 0
      ? `You saved ${percent}% of your income this period.`
      : `You spent ${Math.abs(percent)}% more than you earned this period.`;

  const findings = [
    `Income ${summary.income}, expenses ${summary.expense}, net ${summary.net}.`,
  ];

  const topExpense = categories.find((bucket) => bucket.expense > 0);
  if (topExpense) {
    findings.push(
      `Largest spending category was ${topExpense.category} at ${topExpense.expense}.`
    );
  }

  for (const spike of spikes) {
    findings.push(
      `Spending on ${spike.category} was ${spike.ratio}x its recent average of ${spike.average}.`
    );
  }

  return { headline, findings };
}

export async function generateInsights(stats, { client = getClient() } = {}) {
  const rules = buildRuleInsights(stats);

  if (!client) {
    return { ...rules, generatedBy: 'rules' };
  }

  try {
    const response = await client.messages.create({
      model: 'claude-opus-5',
      max_tokens: 1024,
      output_config: { effort: 'low' },
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: JSON.stringify(stats) }],
    });

    const text = response.content
      .filter((block) => block.type === 'text')
      .map((block) => block.text)
      .join('')
      .trim();

    if (!text) {
      return { ...rules, generatedBy: 'rules' };
    }

    return { headline: text, findings: rules.findings, generatedBy: 'llm' };
  } catch (err) {
    console.error('[aiHelper] falling back to rule-based insights:', err.message);
    return { ...rules, generatedBy: 'rules' };
  }
}
```

Only the computed `stats` object is sent — no transaction descriptions or ids.
The rule-based `findings` are kept even on the LLM path so the numeric facts in
the response are always the ones the code computed.

- [ ] **Step 5: Run the test to verify it passes**

Run: `npm test -- tests/utils/aiHelper.test.js`
Expected: PASS, 7 tests. The throw case prints one `[aiHelper] falling back...` line — that is the fallback working.

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json src/utils/aiHelper.js tests/utils/aiHelper.test.js
git commit -m "feat: add aiHelper with rule-based core and optional claude write-up"
```

---

## Task 17: Analytics endpoints

**Files:**
- Create: `src/schemas/analyticsSchemas.js`, `src/services/analyticsService.js`, `src/controllers/analyticsController.js`, `src/routes/analyticsRoutes.js`
- Modify: `src/app.js` (mount `/api/analytics`)
- Test: `tests/routes/analytics.test.js`

**Interfaces:**
- Consumes: `findInRange` (Task 14), all of `analytics.js` (Task 15), `generateInsights` (Task 16)
- Produces:
  - `getSummary(userId)` → `{ summary, categories }`
  - `getMonthly(userId, year, month)` → `{ period, summary, categories, monthOverMonth }`
  - `getInsights(userId)` → `{ period, headline, findings, generatedBy }`
  - `monthlyQuerySchema` = `z.object({ year, month })`
  - `GET /api/analytics/summary`, `GET /api/analytics/monthly`, `GET /api/analytics/insights`

- [ ] **Step 1: Write the failing test**

`tests/routes/analytics.test.js`:
```js
import request from 'supertest';
import app from '../../src/app.js';

async function authToken(email = 'ada@example.com') {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ name: 'Ada', email, password: 'sup3rsecret' });
  return res.body.data.token;
}

function post(token, body) {
  return request(app).post('/api/transactions').set('Authorization', `Bearer ${token}`).send(body);
}

function get(token, path) {
  return request(app).get(path).set('Authorization', `Bearer ${token}`);
}

describe('/api/analytics', () => {
  it('summary totals every transaction for the caller only', async () => {
    const ada = await authToken('ada@example.com');
    const bob = await authToken('bob@example.com');
    await post(ada, { type: 'income', amount: 1000, category: 'salary', date: '2026-03-01' });
    await post(ada, { type: 'expense', amount: 250, category: 'food', date: '2026-03-05' });
    await post(bob, { type: 'expense', amount: 999, category: 'food', date: '2026-03-05' });

    const res = await get(ada, '/api/analytics/summary');
    expect(res.status).toBe(200);
    expect(res.body.data.summary).toEqual({ income: 1000, expense: 250, net: 750, count: 2 });
    expect(res.body.data.categories[0].category).toBe('food');
  });

  it('monthly scopes to the requested month and compares with the previous one', async () => {
    const token = await authToken();
    await post(token, { type: 'expense', amount: 100, category: 'food', date: '2026-02-10' });
    await post(token, { type: 'expense', amount: 250, category: 'food', date: '2026-03-10' });

    const res = await get(token, '/api/analytics/monthly?year=2026&month=3');
    expect(res.status).toBe(200);
    expect(res.body.data.period).toEqual({ year: 2026, month: 3 });
    expect(res.body.data.summary.expense).toBe(250);
    expect(res.body.data.monthOverMonth.expense.previous).toBe(100);
    expect(res.body.data.monthOverMonth.expense.change).toBe(150);
  });

  it('monthly rejects an out-of-range month with 400', async () => {
    const token = await authToken();
    const res = await get(token, '/api/analytics/monthly?year=2026&month=13');
    expect(res.status).toBe(400);
  });

  it('insights returns the rule-based shape when no API key is configured', async () => {
    const token = await authToken();
    await post(token, { type: 'income', amount: 1000, category: 'salary', date: '2026-03-01' });

    const res = await get(token, '/api/analytics/insights');
    expect(res.status).toBe(200);
    expect(res.body.data.generatedBy).toBe('rules');
    expect(Array.isArray(res.body.data.findings)).toBe(true);
  });

  it('every analytics route requires authentication', async () => {
    for (const path of ['/summary', '/monthly?year=2026&month=3', '/insights']) {
      const res = await request(app).get(`/api/analytics${path}`);
      expect(res.status).toBe(401);
    }
  });
});
```

`tests/env.js` does not set `ANTHROPIC_API_KEY`, so `getClient()` returns `null`
and the insights test exercises the rule path without touching the network.

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- tests/routes/analytics.test.js`
Expected: FAIL — 404, `/api/analytics` is not mounted.

- [ ] **Step 3: Write the implementation**

`src/schemas/analyticsSchemas.js`:
```js
import { z } from 'zod';

export const monthlyQuerySchema = z.object({
  year: z.coerce.number().int().min(1970).max(2200),
  month: z.coerce.number().int().min(1).max(12),
});
```

`src/services/analyticsService.js`:
```js
import * as transactionService from './transactionService.js';
import {
  summarize,
  groupByCategory,
  monthOverMonth,
  savingsRate,
  detectSpikes,
} from '../utils/analytics.js';
import { generateInsights } from '../utils/aiHelper.js';

const EPOCH = new Date(0);
const FAR_FUTURE = new Date('2999-12-31');
const SPIKE_LOOKBACK_MONTHS = 3;

function monthBounds(year, month) {
  return {
    start: new Date(Date.UTC(year, month - 1, 1)),
    end: new Date(Date.UTC(year, month, 0, 23, 59, 59, 999)),
  };
}

function previousMonth(year, month) {
  return month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 };
}

export async function getSummary(userId) {
  const transactions = await transactionService.findInRange(userId, EPOCH, FAR_FUTURE);
  return { summary: summarize(transactions), categories: groupByCategory(transactions) };
}

export async function getMonthly(userId, year, month) {
  const current = monthBounds(year, month);
  const prev = previousMonth(year, month);
  const previous = monthBounds(prev.year, prev.month);

  const [currentTxs, previousTxs] = await Promise.all([
    transactionService.findInRange(userId, current.start, current.end),
    transactionService.findInRange(userId, previous.start, previous.end),
  ]);

  const currentSummary = summarize(currentTxs);

  return {
    period: { year, month },
    summary: currentSummary,
    categories: groupByCategory(currentTxs),
    monthOverMonth: monthOverMonth(currentSummary, summarize(previousTxs)),
  };
}

export async function getInsights(userId, now = new Date()) {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth() + 1;

  const current = monthBounds(year, month);
  const currentTxs = await transactionService.findInRange(userId, current.start, current.end);

  const priorMonths = [];
  let cursor = { year, month };
  for (let i = 0; i < SPIKE_LOOKBACK_MONTHS; i += 1) {
    cursor = previousMonth(cursor.year, cursor.month);
    const bounds = monthBounds(cursor.year, cursor.month);
    const txs = await transactionService.findInRange(userId, bounds.start, bounds.end);
    priorMonths.push(groupByCategory(txs));
  }

  const summary = summarize(currentTxs);
  const categories = groupByCategory(currentTxs);

  const stats = {
    summary,
    categories,
    savingsRate: savingsRate(summary),
    spikes: detectSpikes(categories, priorMonths),
  };

  const insights = await generateInsights(stats);
  return { period: { year, month }, ...insights };
}
```

The lookback loop is sequential on purpose — three small queries in order are
easier to follow than a `Promise.all` over a generated range, and the row counts
here are tiny.

`src/controllers/analyticsController.js`:
```js
import asyncHandler from '../utils/asyncHandler.js';
import { sendData } from '../utils/respond.js';
import * as analyticsService from '../services/analyticsService.js';

export const summary = asyncHandler(async (req, res) => {
  sendData(res, await analyticsService.getSummary(req.user.id));
});

export const monthly = asyncHandler(async (req, res) => {
  const { year, month } = req.validated.query;
  sendData(res, await analyticsService.getMonthly(req.user.id, year, month));
});

export const insights = asyncHandler(async (req, res) => {
  sendData(res, await analyticsService.getInsights(req.user.id));
});
```

`src/routes/analyticsRoutes.js`:
```js
import { Router } from 'express';
import requireAuth from '../middleware/requireAuth.js';
import validate from '../middleware/validator.js';
import { monthlyQuerySchema } from '../schemas/analyticsSchemas.js';
import { summary, monthly, insights } from '../controllers/analyticsController.js';

const router = Router();

router.use(requireAuth);
router.get('/summary', summary);
router.get('/monthly', validate({ query: monthlyQuerySchema }), monthly);
router.get('/insights', insights);

export default router;
```

In `src/app.js`:
```js
import analyticsRoutes from './routes/analyticsRoutes.js';
```
```js
app.use('/api/analytics', analyticsRoutes);
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm test -- tests/routes/analytics.test.js`
Expected: PASS, 5 tests.

- [ ] **Step 5: Run the full suite**

Run: `npm test`
Expected: PASS. Member 4's code track is complete.

- [ ] **Step 6: Commit**

```bash
git add src/schemas/analyticsSchemas.js src/services/analyticsService.js src/controllers/analyticsController.js src/routes/analyticsRoutes.js src/app.js tests/routes/analytics.test.js
git commit -m "feat: add analytics summary, monthly and insights endpoints"
```

---

## Task 18: Error-contract test suite and coverage gate

**Files:**
- Create: `tests/contract/errorContract.test.js`
- Modify: `src/middleware/errorHandler.js` (body-parser branch)
- Modify: `docs/api-contract.md` (verify, amend only if a route drifted)
- Modify: `package.json` (add `test:coverage` script)

**Interfaces:**
- Consumes: every route mounted in Tasks 9–17; `docs/api-contract.md` from Task 8
- Produces: `npm run test:coverage` — the 70% gate

This is Member 3's integration task. It asserts the envelope is uniform across
every route rather than testing any single feature.

- [ ] **Step 1: Add the coverage script**

```bash
npm pkg set scripts.test:coverage="node --experimental-vm-modules node_modules/jest/bin/jest.js --coverage"
```

- [ ] **Step 2: Write the failing test**

`tests/contract/errorContract.test.js`:
```js
import request from 'supertest';
import app from '../../src/app.js';

const PROTECTED = [
  ['get', '/api/users/me'],
  ['patch', '/api/users/me'],
  ['delete', '/api/users/me'],
  ['post', '/api/transactions'],
  ['get', '/api/transactions'],
  ['get', '/api/transactions/507f1f77bcf86cd799439011'],
  ['patch', '/api/transactions/507f1f77bcf86cd799439011'],
  ['delete', '/api/transactions/507f1f77bcf86cd799439011'],
  ['get', '/api/analytics/summary'],
  ['get', '/api/analytics/monthly?year=2026&month=3'],
  ['get', '/api/analytics/insights'],
];

function isFailureEnvelope(body) {
  return (
    body.success === false &&
    typeof body.error === 'object' &&
    typeof body.error.code === 'string' &&
    typeof body.error.message === 'string' &&
    Array.isArray(body.error.details)
  );
}

describe('error contract', () => {
  it.each(PROTECTED)('%s %s returns a 401 envelope without a token', async (method, path) => {
    const res = await request(app)[method](path);
    expect(res.status).toBe(401);
    expect(isFailureEnvelope(res.body)).toBe(true);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('a malformed bearer token is rejected uniformly', async () => {
    const res = await request(app)
      .get('/api/users/me')
      .set('Authorization', 'Bearer garbage.token.here');
    expect(res.status).toBe(401);
    expect(isFailureEnvelope(res.body)).toBe(true);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('an unknown route returns a 404 envelope', async () => {
    const res = await request(app).get('/api/does-not-exist');
    expect(res.status).toBe(404);
    expect(isFailureEnvelope(res.body)).toBe(true);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('malformed JSON returns a failure envelope, not a raw express error page', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .set('Content-Type', 'application/json')
      .send('{"name": ');
    expect(res.status).toBe(400);
    expect(isFailureEnvelope(res.body)).toBe(true);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('validation failures carry a details array of path and message', async () => {
    const res = await request(app).post('/api/auth/register').send({});
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.length).toBeGreaterThan(0);
    for (const detail of res.body.error.details) {
      expect(typeof detail.path).toBe('string');
      expect(typeof detail.message).toBe('string');
    }
  });
});
```

- [ ] **Step 3: Run the test to see which cases fail**

Run: `npm test -- tests/contract/errorContract.test.js`
Expected: the malformed-JSON case FAILS. `express.json()` throws a `SyntaxError` with a `status` property that `errorHandler` does not yet recognise, so it falls through to the generic 500 branch — which does return a valid envelope, but with the wrong status. Fix it in the next step.

- [ ] **Step 4: Teach errorHandler about body-parser errors**

In `src/middleware/errorHandler.js`, add this branch to `normalise`, above the
final `return null`:
```js
  if (err.type === 'entity.parse.failed') {
    return AppError.badRequest('Malformed JSON in request body');
  }
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `npm test -- tests/contract/errorContract.test.js`
Expected: PASS, 15 tests (11 parameterised plus 4).

- [ ] **Step 6: Verify the frozen contract still matches the implementation**

`docs/api-contract.md` was written in Task 8 and has not been touched since. Read it
against the routers now mounted in `src/app.js` and confirm every row is accurate:
each path, method, and success status. Amend the document if an endpoint drifted
during Tasks 9-17; do not silently change a route to match the document.

Add one row that Task 8 could not know, since the branch was added in Step 4 above:
malformed JSON now returns `VALIDATION_ERROR` rather than falling through to
`INTERNAL_ERROR`. That behaviour is already listed in the error-code table, so
confirm it reads correctly rather than adding a duplicate entry.

- [ ] **Step 7: Run the coverage gate**

Run: `npm run test:coverage`
Expected: PASS with all four global thresholds at or above 70%. If a metric is short, add tests for the uncovered branches the report names — do not lower the threshold.

- [ ] **Step 8: Commit**

```bash
git add package.json tests/contract/errorContract.test.js src/middleware/errorHandler.js docs/api-contract.md
git commit -m "test: add error contract suite and coverage gate"
```

---

## Task 19: Seed script, Postman collection and README

**Files:**
- Create: `src/data/users.json`, `src/data/transactions.json`, `scripts/seed.js`
- Create: `docs/FinEdge.postman_collection.json`
- Create: `README.md`
- Modify: `package.json` (add `seed` script)
- Test: `tests/scripts/seed.test.js`

**Interfaces:**
- Consumes: `User` (Task 8), `Transaction` (Task 12), fixture files
- Produces: `seedDatabase({ users, transactions })` → `{ users: Number, transactions: Number }`; `npm run seed`

The brief lists `data/users.json` and `data/transactions.json` in the project
structure. With MongoDB as the store, they are seed fixtures rather than the
persistence layer.

- [ ] **Step 1: Create the fixtures**

`src/data/users.json`:
```json
[
  { "name": "Ada Lovelace", "email": "ada@example.com", "password": "sup3rsecret" },
  { "name": "Grace Hopper", "email": "grace@example.com", "password": "sup3rsecret" }
]
```

`src/data/transactions.json`:
```json
[
  { "email": "ada@example.com", "type": "income",  "amount": 3200, "category": "salary",    "date": "2026-02-01" },
  { "email": "ada@example.com", "type": "expense", "amount": 1200, "category": "rent",      "date": "2026-02-03" },
  { "email": "ada@example.com", "type": "expense", "amount": 180,  "category": "food",      "date": "2026-02-11" },
  { "email": "ada@example.com", "type": "income",  "amount": 3200, "category": "salary",    "date": "2026-03-01" },
  { "email": "ada@example.com", "type": "expense", "amount": 1200, "category": "rent",      "date": "2026-03-03" },
  { "email": "ada@example.com", "type": "expense", "amount": 540,  "category": "food",      "date": "2026-03-14" },
  { "email": "grace@example.com", "type": "income",  "amount": 4100, "category": "salary",  "date": "2026-03-01" },
  { "email": "grace@example.com", "type": "expense", "amount": 260, "category": "transport","date": "2026-03-08" }
]
```

Ada's food spending triples between February and March, so `/api/analytics/insights` reports a spike against seeded data.

- [ ] **Step 2: Write the failing test**

`tests/scripts/seed.test.js`:
```js
import { seedDatabase } from '../../scripts/seed.js';
import User from '../../src/models/userModel.js';
import Transaction from '../../src/models/transactionModel.js';

const users = [{ name: 'Ada', email: 'ada@example.com', password: 'sup3rsecret' }];
const transactions = [
  { email: 'ada@example.com', type: 'expense', amount: 10, category: 'food', date: '2026-03-01' },
];

describe('seedDatabase', () => {
  it('inserts users with hashed passwords and links transactions by email', async () => {
    const counts = await seedDatabase({ users, transactions });
    expect(counts).toEqual({ users: 1, transactions: 1 });

    const user = await User.findOne({ email: 'ada@example.com' }).select('+passwordHash');
    expect(user.passwordHash.startsWith('$2')).toBe(true);

    const tx = await Transaction.findOne({});
    expect(String(tx.userId)).toBe(String(user._id));
  });

  it('is idempotent — running twice does not duplicate', async () => {
    await seedDatabase({ users, transactions });
    await seedDatabase({ users, transactions });
    expect(await User.countDocuments()).toBe(1);
    expect(await Transaction.countDocuments()).toBe(1);
  });

  it('skips a transaction whose email matches no user', async () => {
    const counts = await seedDatabase({
      users,
      transactions: [{ ...transactions[0], email: 'ghost@example.com' }],
    });
    expect(counts.transactions).toBe(0);
  });
});
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `npm test -- tests/scripts/seed.test.js`
Expected: FAIL — cannot resolve `scripts/seed.js`.

- [ ] **Step 4: Write the implementation**

`scripts/seed.js`:
```js
import { readFile } from 'node:fs/promises';
import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import User from '../src/models/userModel.js';
import Transaction from '../src/models/transactionModel.js';
import env from '../src/config/env.js';
import connectDb from '../src/config/db.js';

export async function seedDatabase({ users, transactions }) {
  const idsByEmail = new Map();
  let userCount = 0;

  for (const entry of users) {
    const email = entry.email.toLowerCase();
    let user = await User.findOne({ email });
    if (!user) {
      user = await User.create({
        name: entry.name,
        email,
        passwordHash: await bcrypt.hash(entry.password, 10),
      });
      userCount += 1;
    }
    idsByEmail.set(email, user._id);
  }

  let txCount = 0;
  for (const entry of transactions) {
    const userId = idsByEmail.get(entry.email.toLowerCase());
    if (!userId) {
      console.warn(`[seed] no user for ${entry.email}, skipping transaction`);
      continue;
    }

    const doc = {
      userId,
      type: entry.type,
      amount: entry.amount,
      category: entry.category,
      date: new Date(entry.date),
    };

    const existing = await Transaction.findOne(doc);
    if (!existing) {
      await Transaction.create(doc);
      txCount += 1;
    }
  }

  return { users: userCount, transactions: txCount };
}

async function main() {
  await connectDb(env.mongodbUri);
  const users = JSON.parse(await readFile(new URL('../src/data/users.json', import.meta.url)));
  const transactions = JSON.parse(
    await readFile(new URL('../src/data/transactions.json', import.meta.url))
  );
  const counts = await seedDatabase({ users, transactions });
  console.log(`[seed] inserted ${counts.users} users, ${counts.transactions} transactions`);
  await mongoose.disconnect();
}

// Only run when invoked directly, so importing this file in tests is side-effect free.
if (process.argv[1] && process.argv[1].endsWith('seed.js')) {
  main().catch((err) => {
    console.error('[seed] failed', err);
    process.exit(1);
  });
}
```

Add the script:
```bash
npm pkg set scripts.seed="node scripts/seed.js"
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `npm test -- tests/scripts/seed.test.js`
Expected: PASS, 3 tests.

- [ ] **Step 6: Write the Postman collection**

`docs/FinEdge.postman_collection.json`:
```json
{
  "info": {
    "name": "FinEdge API",
    "schema": "https://schema.getpostman.com/json/collection/v2.1.0/collection.json"
  },
  "variable": [
    { "key": "baseUrl", "value": "http://localhost:3000" },
    { "key": "token", "value": "" }
  ],
  "item": [
    {
      "name": "Health",
      "request": { "method": "GET", "url": "{{baseUrl}}/health" }
    },
    {
      "name": "Register",
      "event": [
        {
          "listen": "test",
          "script": {
            "exec": [
              "pm.test('201', () => pm.response.to.have.status(201));",
              "pm.collectionVariables.set('token', pm.response.json().data.token);"
            ]
          }
        }
      ],
      "request": {
        "method": "POST",
        "header": [{ "key": "Content-Type", "value": "application/json" }],
        "url": "{{baseUrl}}/api/auth/register",
        "body": {
          "mode": "raw",
          "raw": "{\"name\":\"Ada\",\"email\":\"ada@example.com\",\"password\":\"sup3rsecret\"}"
        }
      }
    },
    {
      "name": "Login",
      "event": [
        {
          "listen": "test",
          "script": {
            "exec": [
              "pm.test('200', () => pm.response.to.have.status(200));",
              "pm.collectionVariables.set('token', pm.response.json().data.token);"
            ]
          }
        }
      ],
      "request": {
        "method": "POST",
        "header": [{ "key": "Content-Type", "value": "application/json" }],
        "url": "{{baseUrl}}/api/auth/login",
        "body": {
          "mode": "raw",
          "raw": "{\"email\":\"ada@example.com\",\"password\":\"sup3rsecret\"}"
        }
      }
    },
    {
      "name": "Get me",
      "request": {
        "method": "GET",
        "header": [{ "key": "Authorization", "value": "Bearer {{token}}" }],
        "url": "{{baseUrl}}/api/users/me"
      }
    },
    {
      "name": "Create transaction",
      "request": {
        "method": "POST",
        "header": [
          { "key": "Authorization", "value": "Bearer {{token}}" },
          { "key": "Content-Type", "value": "application/json" }
        ],
        "url": "{{baseUrl}}/api/transactions",
        "body": {
          "mode": "raw",
          "raw": "{\"type\":\"expense\",\"amount\":25,\"category\":\"food\",\"date\":\"2026-03-10\"}"
        }
      }
    },
    {
      "name": "List transactions",
      "request": {
        "method": "GET",
        "header": [{ "key": "Authorization", "value": "Bearer {{token}}" }],
        "url": "{{baseUrl}}/api/transactions?limit=20&page=1"
      }
    },
    {
      "name": "Analytics summary",
      "request": {
        "method": "GET",
        "header": [{ "key": "Authorization", "value": "Bearer {{token}}" }],
        "url": "{{baseUrl}}/api/analytics/summary"
      }
    },
    {
      "name": "Analytics monthly",
      "request": {
        "method": "GET",
        "header": [{ "key": "Authorization", "value": "Bearer {{token}}" }],
        "url": "{{baseUrl}}/api/analytics/monthly?year=2026&month=3"
      }
    },
    {
      "name": "Analytics insights",
      "request": {
        "method": "GET",
        "header": [{ "key": "Authorization", "value": "Bearer {{token}}" }],
        "url": "{{baseUrl}}/api/analytics/insights"
      }
    }
  ]
}
```

Run Register or Login first — both store the token in the `token` collection variable that every other request uses.

- [ ] **Step 7: Write the README**

`README.md`:
```markdown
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
```

- [ ] **Step 8: Run the full suite and the linter**

Run: `npm test && npm run lint`
Expected: PASS on both.

- [ ] **Step 9: Commit**

```bash
git add src/data scripts README.md docs/FinEdge.postman_collection.json package.json tests/scripts/seed.test.js
git commit -m "docs: add seed script, postman collection and readme"
```

---

## Done criteria

- `npm test` passes with every task's tests green
- `npm run test:coverage` meets the 70% threshold on all four metrics
- `npm run lint` is clean
- Every protected endpoint has all four required cases: happy path, 400, 401, and cross-user denial
- `docs/api-contract.md` matches the implemented routes
