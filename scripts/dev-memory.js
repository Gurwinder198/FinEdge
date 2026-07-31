// Starts the API against a throwaway in-memory MongoDB, so the Postman
// collection can be run without installing or configuring a database.
// Data lives only as long as the process. Never use this in production.
import { MongoMemoryServer } from 'mongodb-memory-server';

const mongo = await MongoMemoryServer.create();

// These must be set before importing anything that pulls in src/config/env.js,
// which validates and freezes configuration at module-evaluation time.
process.env.MONGODB_URI = mongo.getUri();
process.env.JWT_SECRET ||= 'in-memory-dev-secret-not-for-production';
process.env.PORT ||= '3000';
process.env.NODE_ENV ||= 'development';

// This server is throwaway — for exercising the API and running the Postman
// collection repeatedly without tripping the production rate limits. Raise
// the limits generously here so re-running the collection within the same
// window never fails with a confusing 401 caused by an exhausted auth limit.
// An explicit env var from the user still wins, per the `||=` guard.
process.env.RATE_LIMIT_MAX ||= '10000';
process.env.AUTH_RATE_LIMIT_MAX ||= '1000';

const { default: connectDb } = await import('../src/config/db.js');
const { default: app } = await import('../src/app.js');
const { default: env } = await import('../src/config/env.js');

await connectDb(env.mongodbUri);

app.listen(env.port, () => {
  console.log(`[dev:memory] listening on http://localhost:${env.port}`);
  console.log('[dev:memory] in-memory database — all data is discarded on exit');
  console.log(
    '[dev:memory] rate limits relaxed for this disposable testing server ' +
      `(API ${env.rateLimitMax}/window, auth ${env.authRateLimitMax}/window) — production uses stricter defaults`
  );
});

async function shutdown() {
  await mongo.stop();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
