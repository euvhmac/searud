import { ApiErrorSchema, HealthResponseSchema } from '@searud/shared';
import Fastify from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, request, TEST_VERSION, type TestApp } from '../test/app';
import { registerHealthRoutes } from './health';

describe('health routes with a database that is down', () => {
  let testApp: TestApp;
  beforeEach(async () => {
    testApp = await createTestApp();
  });
  afterEach(async () => {
    await testApp.close();
  });

  it('GET /healthz answers 200 with the version, without touching the database', async () => {
    const response = await request(testApp.app, { url: '/healthz' });

    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toContain('application/json');
    expect(response.headers['cache-control']).toBe('no-store');
    expect(HealthResponseSchema.parse(response.json())).toEqual({
      status: 'ok',
      version: TEST_VERSION,
    });
    expect(testApp.database.pool.totalCount).toBe(0);
  });

  it('GET /readyz answers 503 when the database refuses connections', async () => {
    const response = await request(testApp.app, { url: '/readyz' });

    expect(response.statusCode).toBe(503);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(ApiErrorSchema.parse(response.json())).toEqual({
      error: 'not_ready',
      message: 'database unavailable',
    });
  });

  it('GET /readyz does not leak the connection error to the client, but logs the failure', async () => {
    const response = await request(testApp.app, { url: '/readyz' });

    expect(response.body).not.toContain('ECONNREFUSED');
    expect(response.body).not.toContain('127.0.0.1');
    expect(testApp.logs().some((line) => line.severity === 'WARNING')).toBe(true);
  });
});

describe('GET /readyz timeout', () => {
  it('answers 503 within the time limit when the database hangs', async () => {
    const app = Fastify();
    registerHealthRoutes(app, {
      appVersion: TEST_VERSION,
      pool: { query: () => new Promise<never>(() => undefined) },
      readyTimeoutMs: 50,
    });
    try {
      const startedAt = Date.now();

      const response = await app.inject({ method: 'GET', url: '/readyz' });

      expect(response.statusCode).toBe(503);
      expect(Date.now() - startedAt).toBeLessThan(2_000);
    } finally {
      await app.close();
    }
  });

  it('answers 200 when the database answers', async () => {
    const app = Fastify();
    registerHealthRoutes(app, {
      appVersion: TEST_VERSION,
      pool: { query: async () => ({ rows: [{ '?column?': 1 }] }) },
    });
    try {
      const response = await app.inject({ method: 'GET', url: '/readyz' });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ status: 'ready' });
    } finally {
      await app.close();
    }
  });
});
