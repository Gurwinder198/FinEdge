import express from 'express';
import request from 'supertest';
import cors from 'cors';

function buildApp(origin) {
  const app = express();
  app.use(
    cors({
      origin,
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    })
  );
  app.get('/thing', (req, res) => res.json({ success: true, data: {} }));
  return app;
}

describe('cors', () => {
  it('returns Access-Control-Allow-Origin matching the request origin for an allowed origin', async () => {
    const res = await request(buildApp(['http://localhost:5173']))
      .get('/thing')
      .set('Origin', 'http://localhost:5173');

    expect(res.status).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173');
  });

  it('answers a preflight OPTIONS request with 204 and advertises methods and headers', async () => {
    const res = await request(buildApp('*'))
      .options('/thing')
      .set('Origin', 'http://localhost:5173')
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'Content-Type, Authorization');

    expect(res.status).toBe(204);
    expect(res.headers['access-control-allow-methods']).toEqual(
      expect.stringContaining('POST')
    );
    expect(res.headers['access-control-allow-methods']).toEqual(
      expect.stringContaining('DELETE')
    );
    expect(res.headers['access-control-allow-headers']).toEqual(
      expect.stringContaining('Authorization')
    );
  });

  it('omits Access-Control-Allow-Origin for a disallowed origin under a restricted allow-list', async () => {
    const res = await request(buildApp(['https://finedge.example.com']))
      .get('/thing')
      .set('Origin', 'http://evil.example.com');

    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('includes Authorization in Access-Control-Allow-Headers', async () => {
    const res = await request(buildApp('*'))
      .options('/thing')
      .set('Origin', 'http://localhost:5173')
      .set('Access-Control-Request-Method', 'GET')
      .set('Access-Control-Request-Headers', 'Authorization');

    expect(res.headers['access-control-allow-headers']).toEqual(
      expect.stringContaining('Authorization')
    );
  });
});
