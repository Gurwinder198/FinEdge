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
