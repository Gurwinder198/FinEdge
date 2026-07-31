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

  it('redacts a token query parameter while keeping other params intact', async () => {
    const lines = [];
    const app = express();
    app.use(logger({ write: (line) => lines.push(line) }));
    app.get('/stream', (req, res) => res.status(200).json({}));

    await request(app).get('/stream?token=secret&foo=bar');

    expect(lines).toHaveLength(1);
    expect(lines[0]).not.toContain('secret');
    expect(lines[0]).toContain('token=REDACTED');
    expect(lines[0]).toContain('foo=bar');
  });

  it('redacts a ticket query parameter while keeping other params intact', async () => {
    const lines = [];
    const app = express();
    app.use(logger({ write: (line) => lines.push(line) }));
    app.get('/stream', (req, res) => res.status(200).json({}));

    await request(app).get('/stream?ticket=abc123&foo=bar');

    expect(lines).toHaveLength(1);
    expect(lines[0]).not.toContain('abc123');
    expect(lines[0]).toContain('ticket=REDACTED');
    expect(lines[0]).toContain('foo=bar');
  });
});
