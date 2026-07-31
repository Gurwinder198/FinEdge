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

const { default: connectDb } = await import('../src/config/db.js');
const { default: app } = await import('../src/app.js');
const { default: env } = await import('../src/config/env.js');

await connectDb(env.mongodbUri);

app.listen(env.port, () => {
  console.log(`[dev:memory] listening on http://localhost:${env.port}`);
  console.log('[dev:memory] in-memory database — all data is discarded on exit');
});

async function shutdown() {
  await mongo.stop();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
