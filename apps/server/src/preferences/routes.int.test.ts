import {
  ApiErrorSchema,
  DEFAULT_USER_PREFERENCES,
  type UserPreferences,
  UserPreferencesSchema,
} from '@searud/shared';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SESSION_TTL_SECONDS } from '../auth/session';
import { allowedEmails, userPreferences, users } from '../db/schema';
import { createTestApp, request, type TestApp } from '../test/app';
import { logIn, OWN_ORIGIN } from '../test/auth';
import { describeWithDatabase, useTestDatabase } from '../test/db';
import { MINUTE_MS } from '../test/fakes';

describeWithDatabase('/api/preferences with a real database', () => {
  const testDb = useTestDatabase();
  const orm = () => testDb().database.orm;
  let testApp: TestApp;

  beforeEach(async () => {
    await testDb().database.pool.query('truncate table users, allowed_emails cascade');
    testApp = await createTestApp({ database: testDb().database });
  });
  afterEach(async () => {
    await testApp.close();
  });

  async function logInAs(identity: { subject: string; email: string; name: string }) {
    await orm()
      .insert(allowedEmails)
      .values({ email: identity.email.toLowerCase() })
      .onConflictDoNothing();
    testApp.oidc.identity = { ...identity, emailVerified: true };
    const result = await logIn(testApp);
    if (result.sessionCookie === undefined) throw new Error('login failed in test setup');
    return result.sessionCookie;
  }

  describe('GET /api/preferences', () => {
    it('returns 401 when unauthenticated or when the session has expired', async () => {
      const noCookie = await request(testApp.app, { url: '/api/preferences' });
      expect(noCookie.statusCode).toBe(401);
      expect(noCookie.headers['cache-control']).toBe('no-store');
      expect(ApiErrorSchema.parse(noCookie.json())).toEqual({ error: 'unauthenticated' });

      const cookie = await logInAs({
        subject: 'sub-expired',
        email: 'expired@example.com',
        name: 'Expired',
      });
      testApp.clock.advance(SESSION_TTL_SECONDS * 1000 + 1);

      const expired = await request(testApp.app, {
        url: '/api/preferences',
        headers: { cookie },
      });
      expect(expired.statusCode).toBe(401);
      expect(ApiErrorSchema.parse(expired.json())).toEqual({ error: 'unauthenticated' });
    });

    it('returns DEFAULT_USER_PREFERENCES without inserting a row on first read', async () => {
      const cookie = await logInAs({
        subject: 'sub-defaults',
        email: 'defaults@example.com',
        name: 'Defaults',
      });

      const response = await request(testApp.app, {
        url: '/api/preferences',
        headers: { cookie },
      });

      expect(response.statusCode).toBe(200);
      expect(response.headers['cache-control']).toBe('no-store');
      expect(UserPreferencesSchema.parse(response.json())).toEqual(DEFAULT_USER_PREFERENCES);
      expect(await orm().select().from(userPreferences)).toEqual([]);
    });
  });

  describe('PUT /api/preferences', () => {
    const firstSave: UserPreferences = {
      masterVolume: 70,
      sfxVolume: 45,
      musicVolume: 30,
      muted: true,
      graphicsQuality: 'medium',
    };
    const secondSave: UserPreferences = {
      masterVolume: 100,
      sfxVolume: 0,
      musicVolume: 50,
      muted: false,
      graphicsQuality: 'low',
    };

    it('returns 403 without a valid Origin header and does not write', async () => {
      const cookie = await logInAs({
        subject: 'sub-csrf',
        email: 'csrf@example.com',
        name: 'Csrf',
      });

      const response = await request(testApp.app, {
        method: 'PUT',
        url: '/api/preferences',
        headers: { cookie },
        payload: firstSave,
      });

      expect(response.statusCode).toBe(403);
      expect(await orm().select().from(userPreferences)).toEqual([]);
    });

    it('returns 400 on an invalid payload and does not write', async () => {
      const cookie = await logInAs({
        subject: 'sub-invalid',
        email: 'invalid@example.com',
        name: 'Invalid',
      });

      const response = await request(testApp.app, {
        method: 'PUT',
        url: '/api/preferences',
        headers: { ...OWN_ORIGIN, cookie },
        payload: { ...firstSave, masterVolume: 120 },
      });

      expect(response.statusCode).toBe(400);
      expect(response.headers['cache-control']).toBe('no-store');
      expect(ApiErrorSchema.parse(response.json()).error).toBe('bad_request');
      expect(await orm().select().from(userPreferences)).toEqual([]);
    });

    it('persists preferences on insert and updates them on subsequent PUTs', async () => {
      const cookie = await logInAs({
        subject: 'sub-save',
        email: 'save@example.com',
        name: 'Save',
      });
      const firstTime = testApp.clock.now();

      const created = await request(testApp.app, {
        method: 'PUT',
        url: '/api/preferences',
        headers: { ...OWN_ORIGIN, cookie },
        payload: firstSave,
      });
      expect(created.statusCode).toBe(200);
      expect(created.headers['cache-control']).toBe('no-store');
      expect(UserPreferencesSchema.parse(created.json())).toEqual(firstSave);

      const readAfterCreate = await request(testApp.app, {
        url: '/api/preferences',
        headers: { cookie },
      });
      expect(UserPreferencesSchema.parse(readAfterCreate.json())).toEqual(firstSave);

      testApp.clock.advance(5 * MINUTE_MS);
      const secondTime = testApp.clock.now();

      const updated = await request(testApp.app, {
        method: 'PUT',
        url: '/api/preferences',
        headers: { ...OWN_ORIGIN, cookie },
        payload: secondSave,
      });
      expect(updated.statusCode).toBe(200);
      expect(UserPreferencesSchema.parse(updated.json())).toEqual(secondSave);

      const rows = await orm().select().from(userPreferences);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        ...secondSave,
        updatedAt: secondTime,
      });
      expect(rows[0]?.updatedAt.getTime()).toBeGreaterThan(firstTime.getTime());
    });

    it('isolates preferences per user and deletes them on user cascade delete', async () => {
      const aliceCookie = await logInAs({
        subject: 'sub-alice',
        email: 'alice@example.com',
        name: 'Alice',
      });
      const bobCookie = await logInAs({
        subject: 'sub-bob',
        email: 'bob@example.com',
        name: 'Bob',
      });

      await request(testApp.app, {
        method: 'PUT',
        url: '/api/preferences',
        headers: { ...OWN_ORIGIN, cookie: aliceCookie },
        payload: firstSave,
      });

      const bobPrefs = await request(testApp.app, {
        url: '/api/preferences',
        headers: { cookie: bobCookie },
      });
      expect(UserPreferencesSchema.parse(bobPrefs.json())).toEqual(DEFAULT_USER_PREFERENCES);

      const [alice] = await orm()
        .select({ id: users.id })
        .from(users)
        .where(eq(users.googleSub, 'sub-alice'));
      await orm()
        .delete(users)
        .where(eq(users.id, alice?.id ?? ''));
      expect(await orm().select().from(userPreferences)).toEqual([]);
    });
  });
});
