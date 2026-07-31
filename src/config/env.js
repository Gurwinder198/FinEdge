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

function parseCorsOrigin(value) {
  if (value === undefined || value === '') return '*';

  const origins = value
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);

  return origins.length > 0 ? origins : '*';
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
    corsOrigin: parseCorsOrigin(source.CORS_ORIGIN),
    anthropicApiKey: source.ANTHROPIC_API_KEY || null,
  };
}

export const env = loadEnv();
export default env;
