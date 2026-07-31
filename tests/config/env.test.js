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

  describe('rate limit config', () => {
    it('defaults all four rate limit variables when unset', () => {
      const config = loadEnv(valid);
      expect(config.rateLimitWindowMs).toBe(900000);
      expect(config.rateLimitMax).toBe(100);
      expect(config.authRateLimitWindowMs).toBe(900000);
      expect(config.authRateLimitMax).toBe(10);
    });

    it('accepts valid overrides for all four rate limit variables', () => {
      const config = loadEnv({
        ...valid,
        RATE_LIMIT_WINDOW_MS: '60000',
        RATE_LIMIT_MAX: '5000',
        AUTH_RATE_LIMIT_WINDOW_MS: '30000',
        AUTH_RATE_LIMIT_MAX: '500',
      });
      expect(config.rateLimitWindowMs).toBe(60000);
      expect(config.rateLimitMax).toBe(5000);
      expect(config.authRateLimitWindowMs).toBe(30000);
      expect(config.authRateLimitMax).toBe(500);
    });

    it('rejects a non-numeric rate limit value instead of silently defaulting', () => {
      expect(() => loadEnv({ ...valid, RATE_LIMIT_MAX: 'abc' })).toThrow(/RATE_LIMIT_MAX/);
      expect(() => loadEnv({ ...valid, AUTH_RATE_LIMIT_MAX: 'abc' })).toThrow(
        /AUTH_RATE_LIMIT_MAX/
      );
    });

    it('rejects a zero or negative rate limit value', () => {
      expect(() => loadEnv({ ...valid, RATE_LIMIT_MAX: '0' })).toThrow(/RATE_LIMIT_MAX/);
      expect(() => loadEnv({ ...valid, RATE_LIMIT_WINDOW_MS: '-1' })).toThrow(
        /RATE_LIMIT_WINDOW_MS/
      );
      expect(() => loadEnv({ ...valid, AUTH_RATE_LIMIT_MAX: '0' })).toThrow(
        /AUTH_RATE_LIMIT_MAX/
      );
      expect(() => loadEnv({ ...valid, AUTH_RATE_LIMIT_WINDOW_MS: '-1' })).toThrow(
        /AUTH_RATE_LIMIT_WINDOW_MS/
      );
    });
  });
});
