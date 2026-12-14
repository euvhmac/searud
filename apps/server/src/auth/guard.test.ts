import fastifyCookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import { ApiErrorSchema } from '@searud/shared';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { API_RATE_LIMIT_MAX } from '../app';
import { DEV_COOKIES, PROD_COOKIES } from '../test/auth';
import { type Responder, scriptedDatabase } from '../test/recording';
import { requireSessionUser } from './guard';
import { generateSessionToken, hashSessionToken } from './session';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const USER_EMAIL = 'dev@example.com';
const USER_NAME = 'Dev One';
const NOW = new Date('2026-12-14T12:00:00.000Z');

let app: FastifyInstance | undefined;
afterEach(async () => {
  await app?.close();
  app = undefined;
});

async function buildGuardedApp(options: {
  readonly isProduction?: boolean;
  readonly respond?: Responder;
}) {
  const scripted = scriptedDatabase(options.respond ?? (() => []));
  const instance = Fastify();
  await instance.register(fastifyCookie, { secret: 'test-secret-0123456789-0123456789' });
  await instance.register(rateLimit, { max: API_RATE_LIMIT_MAX, timeWindow: '1 minute' });

  let handlerRuns = 0;
  instance.get('/api/protected', async (request, reply) => {
    const user = await requireSessionUser(request, reply, {
      isProduction: options.isProduction ?? false,
      database: scripted.database,
      now: () => NOW,
    });
    if (user === undefined) return;
    handlerRuns += 1;
    return { user };
  });

  app = instance;
  return {
    app: instance,
    queries: scripted.queries,
    getHandlerRuns: () => handlerRuns,
  };
}

describe('requireSessionUser', () => {
  it('returns 401 unauthenticated with Cache-Control: no-store when no cookie is sent', async () => {
    const { app, queries, getHandlerRuns } = await buildGuardedApp({});

    const response = await app.inject({ method: 'GET', url: '/api/protected' });

    expect(response.statusCode).toBe(401);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(ApiErrorSchema.parse(response.json())).toEqual({ error: 'unauthenticated' });
    expect(queries).toHaveLength(0);
    expect(getHandlerRuns()).toBe(0);
  });

  it('returns 401 without querying the database when the cookie value is not a valid token', async () => {
    const { app, queries, getHandlerRuns } = await buildGuardedApp({});

    const response = await app.inject({
      method: 'GET',
      url: '/api/protected',
      headers: { cookie: `${DEV_COOKIES.session}=not-a-valid-token` },
    });

    expect(response.statusCode).toBe(401);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(queries).toHaveLength(0);
    expect(getHandlerRuns()).toBe(0);
  });

  it('returns 401 when the session token is missing or expired in the database', async () => {
    const token = generateSessionToken();
    const { app, queries, getHandlerRuns } = await buildGuardedApp({ respond: () => [] });

    const response = await app.inject({
      method: 'GET',
      url: '/api/protected',
      headers: { cookie: `${DEV_COOKIES.session}=${token}` },
    });

    expect(response.statusCode).toBe(401);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(ApiErrorSchema.parse(response.json())).toEqual({ error: 'unauthenticated' });
    expect(queries).toHaveLength(1);
    expect(queries[0]?.params).toEqual([hashSessionToken(token), NOW.toISOString(), 1]);
    expect(getHandlerRuns()).toBe(0);
  });

  it('returns the authenticated user and sets Cache-Control: no-store when the session is live', async () => {
    const token = generateSessionToken();
    const { app, queries, getHandlerRuns } = await buildGuardedApp({
      respond: ({ sql }) =>
        sql.startsWith('select "users"."id"')
          ? [[USER_ID, USER_EMAIL, USER_NAME, NOW.toISOString()]]
          : [],
    });

    const response = await app.inject({
      method: 'GET',
      url: '/api/protected',
      headers: { cookie: `${DEV_COOKIES.session}=${token}` },
    });

    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.json()).toEqual({
      user: { id: USER_ID, email: USER_EMAIL, name: USER_NAME },
    });
    expect(queries).toHaveLength(1);
    expect(getHandlerRuns()).toBe(1);
  });

  it('reads the __Host- cookie in production and ignores the development cookie', async () => {
    const token = generateSessionToken();
    const { app, queries } = await buildGuardedApp({
      isProduction: true,
      respond: ({ sql }) =>
        sql.startsWith('select "users"."id"')
          ? [[USER_ID, USER_EMAIL, USER_NAME, NOW.toISOString()]]
          : [],
    });

    const withDevCookie = await app.inject({
      method: 'GET',
      url: '/api/protected',
      headers: { cookie: `${DEV_COOKIES.session}=${token}` },
    });
    expect(withDevCookie.statusCode).toBe(401);
    expect(queries).toHaveLength(0);

    const withProdCookie = await app.inject({
      method: 'GET',
      url: '/api/protected',
      headers: { cookie: `${PROD_COOKIES.session}=${token}` },
    });
    expect(withProdCookie.statusCode).toBe(200);
    expect(withProdCookie.headers['cache-control']).toBe('no-store');
    expect(queries).toHaveLength(1);
  });
});
