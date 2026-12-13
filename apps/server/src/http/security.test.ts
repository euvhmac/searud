import { afterEach, describe, expect, it } from 'vitest';
import { createTestApp, request, TEST_HOST, type TestApp } from '../test/app';
import { buildContentSecurityPolicy, isHostExempt, pathOf, trustFrontEnd } from './security';

let testApp: TestApp | undefined;
afterEach(async () => {
  await testApp?.close();
  testApp = undefined;
});

async function startApp(env: Record<string, string | undefined> = {}): Promise<TestApp> {
  testApp = await createTestApp({ env });
  return testApp;
}

describe('security headers', () => {
  it('sends the CSP of the spec, and no upgrade-insecure-requests', async () => {
    const { app } = await startApp();

    const response = await request(app, { url: '/healthz' });

    const csp = String(response.headers['content-security-policy']);
    expect(csp.split(';').map((directive) => directive.trim())).toEqual([
      "default-src 'self'",
      "img-src 'self' data: blob:",
      "style-src 'self'",
      "script-src 'self'",
      "connect-src 'self' wss://searud.example.com",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ]);
  });

  it('allows the ws:// form of the origin when PUBLIC_URL is plain http (development)', () => {
    expect(buildContentSecurityPolicy('http://localhost:5173')['connect-src']).toEqual([
      "'self'",
      'ws://localhost:5173',
    ]);
  });

  it('sends the other hardening headers', async () => {
    const { app } = await startApp();

    const { headers } = await request(app, { url: '/healthz' });

    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['x-frame-options']).toBe('DENY');
    expect(headers['referrer-policy']).toBe('no-referrer');
    expect(headers['cross-origin-opener-policy']).toBe('same-origin');
    expect(headers['x-powered-by']).toBeUndefined();
  });

  it('sends HSTS in production without includeSubDomains and without preload', async () => {
    const { app } = await startApp({
      NODE_ENV: 'production',
      DATABASE_URL: undefined,
      DB_HOST: '10.20.0.10',
      DB_PORT: '5432',
      DB_NAME: 'searud',
      DB_USER: 'searud',
      DB_PASSWORD: 'unused-in-this-test',
    });

    const response = await request(app, { url: '/healthz' });

    // vhmac.com hosts other subdomains: HSTS must stay on this host only.
    expect(response.headers['strict-transport-security']).toBe('max-age=31536000');
  });

  it('leaves HSTS out in development and tests', async () => {
    const { app } = await startApp();

    const response = await request(app, { url: '/healthz' });

    expect(response.headers['strict-transport-security']).toBeUndefined();
  });

  it('also sends the headers on error and 404 answers', async () => {
    const { app } = await startApp();

    const response = await request(app, { url: '/api/nothing-here' });

    expect(response.statusCode).toBe(404);
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['content-security-policy']).toBeDefined();
  });
});

describe('canonical host', () => {
  it('redirects another host to the canonical URL with 308, keeping path and query', async () => {
    const { app } = await startApp();

    const response = await app.inject({
      method: 'GET',
      url: '/campaigns/42?tab=maps&x=1',
      headers: { host: 'searud-abc123-uc.a.run.app' },
    });

    expect(response.statusCode).toBe(308);
    expect(response.headers.location).toBe('https://searud.example.com/campaigns/42?tab=maps&x=1');
  });

  it('keeps the method of a redirected POST (308, not 301)', async () => {
    const { app } = await startApp();

    const response = await app.inject({
      method: 'POST',
      url: '/auth/logout',
      headers: { host: 'searud-abc123-uc.a.run.app' },
    });

    expect(response.statusCode).toBe(308);
    expect(response.headers.location).toBe('https://searud.example.com/auth/logout');
  });

  it('redirects a lookalike host and a host with a port', async () => {
    const { app } = await startApp();

    for (const host of ['searud.example.com.evil.example.net', 'searud.example.com:8443']) {
      const response = await app.inject({ method: 'GET', url: '/', headers: { host } });

      expect(response.statusCode).toBe(308);
      expect(response.headers.location).toBe('https://searud.example.com/');
    }
  });

  it('does not redirect the canonical host, whatever the letter case', async () => {
    const { app } = await startApp();

    for (const host of [TEST_HOST, TEST_HOST.toUpperCase()]) {
      const response = await app.inject({
        method: 'GET',
        url: '/api/nothing-here',
        headers: { host },
      });

      expect(response.statusCode).toBe(404); // no such route, but not a redirect
    }
  });

  it.each(['/healthz', '/readyz', '/internal/live-sessions', '/internal/anything/else?x=1'])(
    'does not redirect %s on any host',
    async (url) => {
      const { app } = await startApp();

      const response = await app.inject({
        method: 'GET',
        url,
        headers: { host: 'searud-abc123-uc.a.run.app' },
      });

      expect(response.statusCode).not.toBe(308);
      expect(response.headers.location).toBeUndefined();
    },
  );

  it('serves /healthz on another host with the usual answer (the deploy smoke test)', async () => {
    const { app } = await startApp();

    const response = await app.inject({
      method: 'GET',
      url: '/healthz',
      headers: { host: 'searud-abc123-uc.a.run.app' },
    });

    expect(response.statusCode).toBe(200);
  });

  it('does not loop in development: Vite proxies with the original Host (localhost:5173)', async () => {
    // spec 1.9 and 2.7: the proxy keeps `Host: localhost:5173` (changeOrigin: false), which is
    // exactly the host of PUBLIC_URL, so nothing is redirected, whatever the route.
    const { app } = await startApp({ PUBLIC_URL: 'http://localhost:5173' });

    for (const url of ['/', '/api/me', '/auth/login', '/auth/callback?code=x&state=y', '/ws']) {
      const response = await app.inject({
        method: 'GET',
        url,
        headers: { host: 'localhost:5173' },
      });

      expect(response.statusCode, url).not.toBe(308);
    }
  });

  it('still redirects 127.0.0.1:5173 to localhost:5173 in development (cookies are per host)', async () => {
    const { app } = await startApp({ PUBLIC_URL: 'http://localhost:5173' });

    const response = await app.inject({
      method: 'GET',
      url: '/api/me',
      headers: { host: '127.0.0.1:5173' },
    });

    expect(response.statusCode).toBe(308);
    expect(response.headers.location).toBe('http://localhost:5173/api/me');
  });
});

describe('isHostExempt and pathOf', () => {
  it('exempts only the health checks and /internal', () => {
    for (const path of ['/healthz', '/readyz', '/internal', '/internal/live-sessions']) {
      expect(isHostExempt(path), path).toBe(true);
    }
    for (const path of ['/', '/api/me', '/internalx', '/healthz/x', '/auth/login', '/ws']) {
      expect(isHostExempt(path), path).toBe(false);
    }
  });

  it('splits the query off', () => {
    expect(pathOf('/a/b?c=d')).toBe('/a/b');
    expect(pathOf('/a/b')).toBe('/a/b');
    expect(pathOf('/?x')).toBe('/');
  });
});

describe('the client address (one trusted proxy)', () => {
  /** What `request.ip` is for a request that arrives with these `X-Forwarded-For` values. */
  async function clientIp(
    forwarded: string | undefined,
    socketAddress = '10.1.2.3',
  ): Promise<string> {
    const { app } = await startApp();
    app.get('/whoami', async (req) => ({ ip: req.ip }));
    const response = await request(app, {
      url: '/whoami',
      remoteAddress: socketAddress,
      headers: forwarded === undefined ? {} : { 'x-forwarded-for': forwarded },
    });
    return (response.json() as { ip: string }).ip;
  }

  it('trusts exactly one hop: the front end that appends the client address', () => {
    expect(trustFrontEnd('10.1.2.3', 0)).toBe(true);
    expect(trustFrontEnd('203.0.113.7', 1)).toBe(false);
    expect(trustFrontEnd('203.0.113.7', 2)).toBe(false);
  });

  it('is the address of the connection when there is no X-Forwarded-For', async () => {
    expect(await clientIp(undefined)).toBe('10.1.2.3');
  });

  it('is the address the front end appended to X-Forwarded-For', async () => {
    expect(await clientIp('203.0.113.7')).toBe('203.0.113.7');
    expect(await clientIp('2001:db8::7')).toBe('2001:db8::7');
  });

  it('ignores the entries the client wrote itself, which sit to the left', async () => {
    expect(await clientIp('1.1.1.1, 2.2.2.2, 203.0.113.7')).toBe('203.0.113.7');
  });
});
