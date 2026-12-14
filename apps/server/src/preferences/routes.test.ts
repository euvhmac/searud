import {
  ApiErrorSchema,
  DEFAULT_USER_PREFERENCES,
  type UserPreferences,
  UserPreferencesSchema,
} from '@searud/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { API_RATE_LIMIT_MAX } from '../app';
import { generateSessionToken } from '../auth/session';
import { createTestApp, request, type TestApp } from '../test/app';
import { DEV_COOKIES, OWN_ORIGIN } from '../test/auth';
import { type Responder, scriptedDatabase } from '../test/recording';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const USER_EMAIL = 'dev@example.com';
const USER_NAME = 'Dev One';
const NOW = new Date('2026-12-13T12:00:00.000Z');
const TOKEN = generateSessionToken();
const SESSION_COOKIE = `${DEV_COOKIES.session}=${TOKEN}`;

const CUSTOM_PREFERENCES: UserPreferences = {
  masterVolume: 55,
  sfxVolume: 40,
  musicVolume: 25,
  muted: true,
  graphicsQuality: 'low',
};

interface Script {
  readonly authenticated?: boolean;
  readonly saved?: UserPreferences;
}

function scriptFor(script: Script = {}): Responder {
  return ({ sql, params }) => {
    if (sql.startsWith('select "users"."id"')) {
      return script.authenticated === false
        ? []
        : [[USER_ID, USER_EMAIL, USER_NAME, NOW.toISOString()]];
    }
    if (sql.startsWith('select "master_volume"')) {
      if (script.saved === undefined) return [];
      const s = script.saved;
      return [[s.masterVolume, s.sfxVolume, s.musicVolume, s.muted, s.graphicsQuality]];
    }
    if (sql.startsWith('insert into "user_preferences"')) {
      // Params: [userId, masterVolume, sfxVolume, musicVolume, muted, graphicsQuality, updatedAt, ...]
      return [[params[1], params[2], params[3], params[4], params[5]]];
    }
    return [];
  };
}

let testApp: TestApp | undefined;
afterEach(async () => {
  await testApp?.close();
  testApp = undefined;
});

async function startApp(script?: Script) {
  const scripted = scriptedDatabase(scriptFor(script));
  testApp = await createTestApp({ database: scripted.database });
  return { app: testApp, queries: scripted.queries };
}

describe('GET /api/preferences', () => {
  it('returns 401 unauthenticated with Cache-Control: no-store when no session cookie is sent', async () => {
    const { app, queries } = await startApp();

    const response = await request(app.app, { url: '/api/preferences' });

    expect(response.statusCode).toBe(401);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(ApiErrorSchema.parse(response.json())).toEqual({ error: 'unauthenticated' });
    expect(queries).toHaveLength(0);
  });

  it('returns 401 when the session is unknown or expired', async () => {
    const { app, queries } = await startApp({ authenticated: false });

    const response = await request(app.app, {
      url: '/api/preferences',
      headers: { cookie: SESSION_COOKIE },
    });

    expect(response.statusCode).toBe(401);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(ApiErrorSchema.parse(response.json())).toEqual({ error: 'unauthenticated' });
    expect(queries).toHaveLength(1);
  });

  it('returns DEFAULT_USER_PREFERENCES without inserting a row when no row exists', async () => {
    const { app, queries } = await startApp();

    const response = await request(app.app, {
      url: '/api/preferences',
      headers: { cookie: SESSION_COOKIE },
    });

    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(UserPreferencesSchema.parse(response.json())).toEqual(DEFAULT_USER_PREFERENCES);
    expect(queries).toHaveLength(2);
    expect(queries.some((query) => query.sql.startsWith('insert'))).toBe(false);
  });

  it('returns the stored preferences when a row exists', async () => {
    const { app } = await startApp({ saved: CUSTOM_PREFERENCES });

    const response = await request(app.app, {
      url: '/api/preferences',
      headers: { cookie: SESSION_COOKIE },
    });

    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(UserPreferencesSchema.parse(response.json())).toEqual(CUSTOM_PREFERENCES);
  });
});

describe('PUT /api/preferences', () => {
  it('returns 403 when Origin is missing or from another site (CSRF check)', async () => {
    const { app, queries } = await startApp();

    const missingOrigin = await request(app.app, {
      method: 'PUT',
      url: '/api/preferences',
      headers: { cookie: SESSION_COOKIE },
      payload: CUSTOM_PREFERENCES,
    });
    const wrongOrigin = await request(app.app, {
      method: 'PUT',
      url: '/api/preferences',
      headers: { origin: 'https://evil.example.com', cookie: SESSION_COOKIE },
      payload: CUSTOM_PREFERENCES,
    });

    expect(missingOrigin.statusCode).toBe(403);
    expect(ApiErrorSchema.parse(missingOrigin.json()).error).toBe('forbidden');
    expect(wrongOrigin.statusCode).toBe(403);
    expect(queries).toHaveLength(0);
  });

  it('returns 401 when unauthenticated even with a valid Origin', async () => {
    const { app, queries } = await startApp({ authenticated: false });

    const response = await request(app.app, {
      method: 'PUT',
      url: '/api/preferences',
      headers: OWN_ORIGIN,
      payload: CUSTOM_PREFERENCES,
    });

    expect(response.statusCode).toBe(401);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(ApiErrorSchema.parse(response.json())).toEqual({ error: 'unauthenticated' });
    expect(queries).toHaveLength(0);
  });

  it.each([
    ['empty object', {}],
    ['volume above 100', { ...CUSTOM_PREFERENCES, masterVolume: 101 }],
    ['negative volume', { ...CUSTOM_PREFERENCES, sfxVolume: -1 }],
    ['fractional volume', { ...CUSTOM_PREFERENCES, musicVolume: 50.5 }],
    ['non-boolean muted', { ...CUSTOM_PREFERENCES, muted: 'yes' }],
    ['invalid graphicsQuality', { ...CUSTOM_PREFERENCES, graphicsQuality: 'ultra' }],
  ])(
    'returns 400 on invalid payload (%s) without writing to the database',
    async (_label, body) => {
      const { app, queries } = await startApp();

      const response = await request(app.app, {
        method: 'PUT',
        url: '/api/preferences',
        headers: { ...OWN_ORIGIN, cookie: SESSION_COOKIE },
        payload: body,
      });

      expect(response.statusCode).toBe(400);
      expect(response.headers['cache-control']).toBe('no-store');
      expect(ApiErrorSchema.parse(response.json())).toMatchObject({ error: 'bad_request' });
      expect(queries.some((query) => query.sql.startsWith('insert'))).toBe(false);
    },
  );

  it('upserts valid preferences and returns 200 with Cache-Control: no-store', async () => {
    const { app, queries } = await startApp();

    const response = await request(app.app, {
      method: 'PUT',
      url: '/api/preferences',
      headers: { ...OWN_ORIGIN, cookie: SESSION_COOKIE },
      payload: CUSTOM_PREFERENCES,
    });

    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(UserPreferencesSchema.parse(response.json())).toEqual(CUSTOM_PREFERENCES);
    const upsert = queries.find((query) => query.sql.startsWith('insert into "user_preferences"'));
    expect(upsert).toBeDefined();
    expect(upsert?.sql).toContain('on conflict ("user_id") do update');
    expect(upsert?.params).toEqual([
      USER_ID,
      CUSTOM_PREFERENCES.masterVolume,
      CUSTOM_PREFERENCES.sfxVolume,
      CUSTOM_PREFERENCES.musicVolume,
      CUSTOM_PREFERENCES.muted,
      CUSTOM_PREFERENCES.graphicsQuality,
      app.clock.now().toISOString(),
      CUSTOM_PREFERENCES.masterVolume,
      CUSTOM_PREFERENCES.sfxVolume,
      CUSTOM_PREFERENCES.musicVolume,
      CUSTOM_PREFERENCES.muted,
      CUSTOM_PREFERENCES.graphicsQuality,
      app.clock.now().toISOString(),
    ]);
  });
});

describe('/api rate limit', () => {
  it('allows API_RATE_LIMIT_MAX requests per minute across /api/* and answers the next with 429', async () => {
    const { app } = await startApp();
    const ip = { 'x-forwarded-for': '203.0.113.50' };

    expect(API_RATE_LIMIT_MAX).toBe(120);
    for (let i = 0; i < API_RATE_LIMIT_MAX; i += 1) {
      const url = i % 2 === 0 ? '/api/me' : '/api/preferences';
      const response = await request(app.app, { url, headers: ip });
      expect(response.statusCode, `${url} #${i}`).toBe(401);
    }

    const blocked = await request(app.app, { url: '/api/preferences', headers: ip });
    expect(blocked.statusCode).toBe(429);
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
    expect(ApiErrorSchema.parse(blocked.json()).error).toBe('too_many_requests');

    const otherIp = await request(app.app, {
      url: '/api/preferences',
      headers: { 'x-forwarded-for': '203.0.113.51' },
    });
    expect(otherIp.statusCode).toBe(401);
  });
});
