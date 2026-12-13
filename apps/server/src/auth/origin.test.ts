import { ApiErrorSchema } from '@searud/shared';
import Fastify, { type FastifyBaseLogger, type FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { createLogger } from '../logger';
import { registerOriginCheck } from './origin';

// The CSRF check on its own, on a bare Fastify app: every method, a long list of origins that are
// not ours, and a route that does not exist. How the login routes use it is in routes.test.ts.

const PUBLIC_URL = 'https://searud.example.com';

let app: FastifyInstance | undefined;
let handled = 0;
let logLines: string[] = [];

afterEach(async () => {
  await app?.close();
  app = undefined;
});

async function startApp(publicUrl: string = PUBLIC_URL): Promise<FastifyInstance> {
  handled = 0;
  logLines = [];
  const loggerInstance: FastifyBaseLogger = createLogger('info', {
    write: (line) => void logLines.push(line),
  });
  const instance = Fastify({ loggerInstance });
  registerOriginCheck(instance, publicUrl);
  const handler = async () => {
    handled += 1;
    return { done: true };
  };
  instance.get('/thing', handler);
  instance.post('/thing', handler);
  instance.put('/thing', handler);
  instance.patch('/thing', handler);
  instance.delete('/thing', handler);
  await instance.ready();
  app = instance;
  return instance;
}

const CHANGING_METHODS = ['POST', 'PUT', 'PATCH', 'DELETE'] as const;

describe('requests that only read', () => {
  it('need no Origin: GET and HEAD go through, and so does OPTIONS (to the 404 of no route)', async () => {
    const instance = await startApp();

    const get = await instance.inject({ method: 'GET', url: '/thing' });
    const head = await instance.inject({ method: 'HEAD', url: '/thing' });
    const options = await instance.inject({ method: 'OPTIONS', url: '/thing' });

    expect(get.statusCode).toBe(200);
    expect(head.statusCode).toBe(200);
    expect(options.statusCode).not.toBe(403);
  });

  it('are let through whatever Origin they carry', async () => {
    const instance = await startApp();

    const response = await instance.inject({
      method: 'GET',
      url: '/thing',
      headers: { origin: 'https://evil.example.net' },
    });

    expect(response.statusCode).toBe(200);
  });
});

describe('requests that change something', () => {
  it.each(CHANGING_METHODS)(
    'answers 403 to a %s without Origin, and runs nothing',
    async (method) => {
      const instance = await startApp();

      const response = await instance.inject({ method, url: '/thing' });

      expect(response.statusCode).toBe(403);
      expect(response.headers['content-type']).toContain('application/json');
      expect(ApiErrorSchema.parse(response.json())).toEqual({
        error: 'forbidden',
        message: 'Origin header missing or not allowed',
      });
      expect(handled).toBe(0);
    },
  );

  it.each(CHANGING_METHODS)('lets a %s from our own page through', async (method) => {
    const instance = await startApp();

    const response = await instance.inject({
      method,
      url: '/thing',
      headers: { origin: PUBLIC_URL },
    });

    expect(response.statusCode).toBe(200);
    expect(handled).toBe(1);
  });

  it.each([
    ['another site', 'https://evil.example.net'],
    ['the literal null (sandboxed iframes, redirects across sites)', 'null'],
    ['the same host over http', 'http://searud.example.com'],
    ['the same host with a port', 'https://searud.example.com:8443'],
    ['a host that starts like ours', 'https://searud.example.com.evil.example.net'],
    ['a subdomain of ours', 'https://evil.searud.example.com'],
    ['a host that ends like ours', 'https://evilsearud.example.com'],
    ['ours with a trailing slash', 'https://searud.example.com/'],
    ['ours with a path', 'https://searud.example.com/auth'],
    ['ours in capitals', 'HTTPS://SEARUD.EXAMPLE.COM'],
    ['ours with user info', ['https://evil', 'searud.example.com'].join('@')],
    ['an empty value', ''],
  ])('answers 403 when the Origin is %s', async (_description, origin) => {
    const instance = await startApp();

    const response = await instance.inject({ method: 'POST', url: '/thing', headers: { origin } });

    expect(response.statusCode).toBe(403);
    expect(handled).toBe(0);
  });

  it('does not take the place of Origin by Referer or Sec-Fetch-Site', async () => {
    const instance = await startApp();

    const response = await instance.inject({
      method: 'POST',
      url: '/thing',
      headers: { referer: `${PUBLIC_URL}/page`, 'sec-fetch-site': 'same-origin' },
    });

    expect(response.statusCode).toBe(403);
  });

  it('covers a route that does not exist, so one added later is covered too', async () => {
    const instance = await startApp();

    const rejected = await instance.inject({ method: 'POST', url: '/not-written-yet' });
    const accepted = await instance.inject({
      method: 'POST',
      url: '/not-written-yet',
      headers: { origin: PUBLIC_URL },
    });

    expect(rejected.statusCode).toBe(403);
    expect(accepted.statusCode).toBe(404);
  });

  it('is decided before the body is read, so a broken body from another site is still a 403', async () => {
    const instance = await startApp();

    const response = await instance.inject({
      method: 'POST',
      url: '/thing',
      headers: { 'content-type': 'application/json' },
      payload: '{"broken":',
    });

    expect(response.statusCode).toBe(403);
  });
});

describe('the allowed origin', () => {
  it('is the origin of PUBLIC_URL, so a development URL with a port and a path works', async () => {
    const instance = await startApp('http://localhost:5173/');

    const own = await instance.inject({
      method: 'POST',
      url: '/thing',
      headers: { origin: 'http://localhost:5173' },
    });
    const other = await instance.inject({
      method: 'POST',
      url: '/thing',
      headers: { origin: 'http://localhost:8080' },
    });

    expect(own.statusCode).toBe(200);
    expect(other.statusCode).toBe(403);
  });
});

describe('the log of a rejection', () => {
  it('says the method and the origin that was sent, cut short, and nothing else of the request', async () => {
    const instance = await startApp();

    await instance.inject({
      method: 'POST',
      url: '/thing',
      headers: {
        origin: `https://${'a'.repeat(300)}.example.net`,
        cookie: 'searud_sid=a-session-token',
      },
    });

    const rejection = logLines
      .map((line) => JSON.parse(line) as Record<string, unknown>)
      .find((line) => line.message === 'csrf.origin_rejected');
    expect(rejection).toMatchObject({ severity: 'WARNING', method: 'POST' });
    expect(String(rejection?.origin)).toHaveLength(100);
    expect(logLines.join('')).not.toContain('a-session-token');
  });
});
