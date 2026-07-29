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
