import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ApiErrorSchema } from '@searud/shared';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, request, TEST_PUBLIC_URL, type TestApp } from '../test/app';
import { isReservedPath } from './static';

const INDEX_HTML = '<!doctype html><title>Searud test SPA</title><div id="root"></div>';
const HTML_ACCEPT = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8';

let publicDir: string;
beforeAll(() => {
  publicDir = mkdtempSync(join(tmpdir(), 'searud-public-'));
  mkdirSync(join(publicDir, 'assets'));
  writeFileSync(join(publicDir, 'index.html'), INDEX_HTML);
  writeFileSync(join(publicDir, 'assets', 'index-abc123.js'), 'export const spa = true;');
  writeFileSync(join(publicDir, 'favicon.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
  writeFileSync(join(publicDir, '.secret'), 'must never be served');
});
afterAll(() => {
  rmSync(publicDir, { recursive: true, force: true });
});

let testApp: TestApp | undefined;
afterEach(async () => {
  await testApp?.close();
  testApp = undefined;
});

async function startApp(env: Record<string, string | undefined> = {}): Promise<TestApp> {
  testApp = await createTestApp({ env: { PUBLIC_DIR: publicDir, ...env } });
  return testApp;
}

describe('serving the SPA', () => {
  it('serves index.html at / and at /index.html, always revalidated', async () => {
    const { app } = await startApp();

    for (const url of ['/', '/index.html']) {
      const response = await request(app, { url });

      expect(response.statusCode, url).toBe(200);
      expect(response.headers['content-type'], url).toContain('text/html');
      expect(response.headers['cache-control'], url).toBe('no-cache');
      expect(response.body, url).toBe(INDEX_HTML);
    }
  });

  it('serves the hashed files under /assets forever (immutable)', async () => {
    const { app } = await startApp();

    const response = await request(app, { url: '/assets/index-abc123.js' });

    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toContain('javascript');
    expect(response.headers['cache-control']).toBe('public, max-age=31536000, immutable');
  });

  it('serves other files outside /assets revalidated', async () => {
    const { app } = await startApp();

    const response = await request(app, { url: '/favicon.svg' });

    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toBe('no-cache');
  });

  it('does not serve dotfiles', async () => {
    const { app } = await startApp();

    const response = await request(app, { url: '/.secret' });

    expect(response.statusCode).toBe(404);
    expect(response.body).not.toContain('must never be served');
  });

  it('answers HEAD / without a body', async () => {
    const { app } = await startApp();

    const response = await request(app, { method: 'HEAD', url: '/' });

    expect(response.statusCode).toBe(200);
    expect(response.body).toBe('');
  });
});

describe('SPA fallback', () => {
  it('returns index.html with 200 for an HTML navigation to an unknown path (deep links)', async () => {
    const { app } = await startApp();

    for (const url of [
      '/privacidade',
      '/campaigns/42',
      '/mesa',
      '/some/deep/route?tab=maps',
      '/apix',
    ]) {
      const response = await request(app, { url, headers: { accept: HTML_ACCEPT } });

      expect(response.statusCode, url).toBe(200);
      expect(response.headers['content-type'], url).toContain('text/html');
      expect(response.headers['cache-control'], url).toBe('no-cache');
      expect(response.body, url).toBe(INDEX_HTML);
    }
  });

  it('answers a JSON 404 to a request that does not ask for HTML', async () => {
    const { app } = await startApp();

    for (const accept of ['application/json', '*/*', 'image/avif,image/webp,*/*']) {
      const response = await request(app, { url: '/not-a-page', headers: { accept } });

      expect(response.statusCode, accept).toBe(404);
      expect(response.headers['content-type'], accept).toContain('application/json');
      expect(ApiErrorSchema.parse(response.json())).toEqual({ error: 'not_found' });
    }
  });

  it('answers a JSON 404 to a missing asset instead of an HTML page', async () => {
    const { app } = await startApp();

    const response = await request(app, {
      url: '/assets/missing-0000.js',
      headers: { accept: '*/*' },
    });

    expect(response.statusCode).toBe(404);
    expect(ApiErrorSchema.parse(response.json()).error).toBe('not_found');
  });

  it('only falls back for GET', async () => {
    const { app } = await startApp();

    for (const method of ['POST', 'PUT', 'DELETE'] as const) {
      const response = await request(app, {
        method,
        url: '/campaigns/42',
        // Sent by our own page, so that it is the 404 and not the CSRF check that answers.
        headers: { accept: HTML_ACCEPT, origin: TEST_PUBLIC_URL },
      });

      expect(response.statusCode, method).toBe(404);
      expect(ApiErrorSchema.parse(response.json()).error).toBe('not_found');
    }
  });

  it.each([
    '/api',
    '/api/nothing-here',
    '/api/anything/deeper',
    '/auth',
    '/auth/nothing-here',
    '/auth/login/extra?code=x',
    '/internal/nothing-here',
    '/ws/extra',
  ])('never falls back to the SPA for the reserved path %s (JSON 404)', async (url) => {
    const { app } = await startApp();

    const response = await request(app, { url, headers: { accept: HTML_ACCEPT } });

    expect(response.statusCode).toBe(404);
    expect(response.headers['content-type']).toContain('application/json');
    expect(ApiErrorSchema.parse(response.json())).toEqual({ error: 'not_found' });
  });

  it.each([
    ['/ws', 426],
    ['/internal/live-sessions', 503],
  ])(
    'answers with the route itself, in JSON, at %s: its own status, never the SPA',
    async (url, status) => {
      // Not 404, because the routes exist (S0-14): a plain GET to /ws is not an upgrade, and with
      // no DEPLOY_SA_EMAIL the deploy lock says it is not configured.
      const { app } = await startApp();

      const response = await request(app, { url, headers: { accept: HTML_ACCEPT } });

      expect(response.statusCode).toBe(status);
      expect(response.headers['content-type']).toContain('application/json');
      expect(response.body).not.toContain('Searud test SPA');
    },
  );

  it('keeps the hardening headers on the SPA answers', async () => {
    const { app } = await startApp();

    const response = await request(app, { url: '/campaigns/42', headers: { accept: HTML_ACCEPT } });

    expect(response.headers['content-security-policy']).toContain("default-src 'self'");
    expect(response.headers['x-content-type-options']).toBe('nosniff');
  });
});

describe('without PUBLIC_DIR (development: Vite serves the SPA)', () => {
  it('serves nothing and answers a JSON 404 even to an HTML navigation', async () => {
    testApp = await createTestApp();

    for (const url of ['/', '/campaigns/42']) {
      const response = await request(testApp.app, { url, headers: { accept: HTML_ACCEPT } });

      expect(response.statusCode, url).toBe(404);
      expect(ApiErrorSchema.parse(response.json()).error).toBe('not_found');
    }
  });

  it('still answers /healthz', async () => {
    testApp = await createTestApp();

    const response = await request(testApp.app, { url: '/healthz' });

    expect(response.statusCode).toBe(200);
  });
});

describe('a wrong PUBLIC_DIR', () => {
  it('stops the app from starting when the directory does not exist', async () => {
    const missing = join(publicDir, 'does-not-exist');

    await expect(createTestApp({ env: { PUBLIC_DIR: missing } })).rejects.toThrow(/index\.html/);
  });

  it('stops the app from starting when the directory has no index.html', async () => {
    const emptyDir = mkdtempSync(join(tmpdir(), 'searud-empty-public-'));
    try {
      await expect(createTestApp({ env: { PUBLIC_DIR: emptyDir } })).rejects.toThrow(/index\.html/);
    } finally {
      rmSync(emptyDir, { recursive: true, force: true });
    }
  });
});

describe('isReservedPath', () => {
  it('matches the prefixes and their children, not lookalikes', () => {
    for (const path of ['/api', '/api/me', '/auth/login', '/internal/x', '/ws', '/ws/y']) {
      expect(isReservedPath(path), path).toBe(true);
    }
    for (const path of ['/', '/apix', '/authors', '/internals', '/wsx', '/campaigns/api']) {
      expect(isReservedPath(path), path).toBe(false);
    }
  });
});
