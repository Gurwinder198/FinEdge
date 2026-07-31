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

  it('defaults CORS_ORIGIN to "*" when unset', () => {
    expect(loadEnv(valid).corsOrigin).toBe('*');
  });

  it('parses a single CORS_ORIGIN into a one-element array', () => {
    expect(loadEnv({ ...valid, CORS_ORIGIN: 'http://localhost:5173' }).corsOrigin).toEqual([
      'http://localhost:5173',
    ]);
  });

  it('parses a comma-separated CORS_ORIGIN list, trimming whitespace', () => {
    expect(
      loadEnv({
        ...valid,
        CORS_ORIGIN: ' http://localhost:5173 , https://finedge.example.com ',
      }).corsOrigin
    ).toEqual(['http://localhost:5173', 'https://finedge.example.com']);
  });

  it('falls back to "*" when CORS_ORIGIN is an empty string', () => {
    expect(loadEnv({ ...valid, CORS_ORIGIN: '' }).corsOrigin).toBe('*');
  });
});
