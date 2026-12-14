import { MeResponseSchema } from '@searud/shared';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { allowedEmails, sessions, users } from '../db/schema';
import { createTestApp, request, type TestApp } from '../test/app';
import {
  clearsCookie,
  DEV_COOKIES,
  logIn,
  OWN_ORIGIN,
  PROD_COOKIES,
  PRODUCTION_ENV,
  setCookieOf,
} from '../test/auth';
import { describeWithDatabase, useTestDatabase } from '../test/db';
import { DAY_MS, MINUTE_MS } from '../test/fakes';
import { maskEmail } from '../whitelist/parse';
import { hashSessionToken, LAST_SEEN_INTERVAL_MS, SESSION_TTL_SECONDS } from './session';

// The whole login against a real Postgres, with a fake Google (see test/fakes.ts). The person is
// whoever `testApp.oidc.identity` says; the browser is played by test/auth.ts.

const TTL_MS = SESSION_TTL_SECONDS * 1000;

describeWithDatabase('the login with a real database', () => {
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

  const allow = async (email: string) => {
    await orm().insert(allowedEmails).values({ email });
  };
  const userRows = () => orm().select().from(users);
  const sessionRows = () => orm().select().from(sessions);
  const me = (cookie: string | undefined) =>
    request(testApp.app, { url: '/api/me', headers: cookie === undefined ? {} : { cookie } });

  describe('a person who is not on the whitelist', () => {
    it('is turned away with not_allowed, and nothing is written', async () => {
      testApp.oidc.identity = { ...testApp.oidc.identity, email: 'Stranger@example.com' };
      await allow('dev@example.com');

      const { response } = await logIn(testApp);

      expect(response.statusCode).toBe(302);
      expect(response.headers.location).toBe('/?auth_error=not_allowed');
      expect(setCookieOf(response, DEV_COOKIES.session)).toBeUndefined();
      expect(clearsCookie(response, DEV_COOKIES.flow)).toBe(true);
      expect(await userRows()).toEqual([]);
      expect(await sessionRows()).toEqual([]);
    });

    it('is logged with the e-mail masked, and the real address appears nowhere', async () => {
      testApp.oidc.identity = { ...testApp.oidc.identity, email: 'Stranger@example.com' };

      await logIn(testApp);

      const denied = testApp.logs().filter((line) => line.message === 'auth.denied');
      expect(denied).toEqual([
        expect.objectContaining({
          severity: 'WARNING',
          reason: 'not_allowed',
          email: maskEmail('stranger@example.com'),
        }),
      ]);
      expect(testApp.logLines.join('\n').toLowerCase()).not.toContain('stranger@example.com');
    });

    it('is turned away before the whitelist when Google did not verify the e-mail', async () => {
      await allow('dev@example.com');
      testApp.oidc.identity = { ...testApp.oidc.identity, emailVerified: false };

      const { response } = await logIn(testApp);

      expect(response.headers.location).toBe('/?auth_error=unverified_email');
      expect(await userRows()).toEqual([]);
      expect(await sessionRows()).toEqual([]);
    });

    it('does not get in with the address of someone who is on the list at another domain', async () => {
      await allow('dev@example.com');
      testApp.oidc.identity = { ...testApp.oidc.identity, email: 'dev@example.org' };

      const { response } = await logIn(testApp);

      expect(response.headers.location).toBe('/?auth_error=not_allowed');
    });
  });

  describe('a person who is on the whitelist', () => {
    beforeEach(async () => {
      await allow('dev@example.com');
    });

    it('gets in: a user, a session and a cookie, then the page', async () => {
      // Google's capitals and the stored lowercase must meet.
      testApp.oidc.identity = { ...testApp.oidc.identity, email: 'Dev@example.com'.toUpperCase() };

      const { response, token } = await logIn(testApp);

      expect(response.statusCode).toBe(302);
      expect(response.headers.location).toBe('/');
      expect(response.headers['cache-control']).toBe('no-store');
      expect(clearsCookie(response, DEV_COOKIES.flow)).toBe(true);
      const [user] = await userRows();
      expect(user).toMatchObject({
        googleSub: 'google-sub-1',
        email: 'dev@example.com',
        name: 'Dev One',
        lastLoginAt: testApp.clock.now(),
      });
      expect(await sessionRows()).toEqual([
        {
          id: hashSessionToken(token ?? ''),
          userId: user?.id,
          createdAt: testApp.clock.now(),
          expiresAt: new Date(testApp.clock.now().getTime() + TTL_MS),
          lastSeenAt: testApp.clock.now(),
        },
      ]);
    });

    it('receives a session cookie that is HttpOnly, SameSite=Lax and lasts 30 days', async () => {
      const { response } = await logIn(testApp);

      const cookie = setCookieOf(response, DEV_COOKIES.session);
      expect(cookie?.value).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(cookie?.attributes.get('httponly')).toBe(true);
      expect(cookie?.attributes.get('samesite')).toBe('Lax');
      expect(cookie?.attributes.get('path')).toBe('/');
      expect(cookie?.attributes.get('max-age')).toBe('2592000');
      expect(cookie?.attributes.has('secure')).toBe(false);
      expect(cookie?.attributes.has('domain')).toBe(false);
    });

    it('never puts the token, the e-mail or the Google id in the logs', async () => {
      const { token, sessionCookie } = await logIn(testApp);
      await me(sessionCookie);
      await request(testApp.app, {
        method: 'POST',
        url: '/auth/logout',
        headers: { ...OWN_ORIGIN, cookie: sessionCookie ?? '' },
      });

      const lines = testApp.logLines.join('\n');
      expect(lines).not.toContain(token ?? 'no token');
      expect(lines.toLowerCase()).not.toContain('dev@example.com');
      expect(lines).not.toContain('google-sub-1');
      expect(lines).toContain('auth.login');
    });

    it('is told who they are by /api/me', async () => {
      const { sessionCookie } = await logIn(testApp);

      const response = await me(sessionCookie);

      expect(response.statusCode).toBe(200);
      expect(response.headers['cache-control']).toBe('no-store');
      const [user] = await userRows();
      expect(MeResponseSchema.parse(response.json())).toEqual({
        user: { id: user?.id, email: 'dev@example.com', name: 'Dev One' },
      });
    });

    it('logs in again as the same person, with a new session beside the old one', async () => {
      const first = await logIn(testApp);
      const [created] = await userRows();
      testApp.clock.advance(DAY_MS);
      await allow('dev.new@example.com');
      testApp.oidc.identity = {
        ...testApp.oidc.identity,
        email: 'dev.new@example.com',
        name: 'Dev Renamed',
      };

      const second = await logIn(testApp);

      const rows = await userRows();
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        id: created?.id,
        email: 'dev.new@example.com',
        name: 'Dev Renamed',
        lastLoginAt: testApp.clock.now(),
      });
      expect(rows[0]?.createdAt).toEqual(created?.createdAt);
      expect(await sessionRows()).toHaveLength(2);
      expect(first.token).not.toBe(second.token);
      expect((await me(first.sessionCookie)).statusCode).toBe(200);
      expect((await me(second.sessionCookie)).statusCode).toBe(200);
    });

    it('asks for a new login 30 days after the first, however often they came back', async () => {
      const { sessionCookie } = await logIn(testApp);
      const [session] = await sessionRows();
      const expiresAt = session?.expiresAt;

      testApp.clock.advance(29 * DAY_MS);
      expect((await me(sessionCookie)).statusCode).toBe(200);
      testApp.clock.advance(DAY_MS - 1);
      expect((await me(sessionCookie)).statusCode).toBe(200);
      expect((await sessionRows())[0]?.expiresAt).toEqual(expiresAt);

      testApp.clock.advance(1);
      const expired = await me(sessionCookie);

      expect(expired.statusCode).toBe(401);
      expect(expired.json()).toEqual({ error: 'unauthenticated' });
    });

    it('records the last visit at most every 10 minutes', async () => {
      const { sessionCookie } = await logIn(testApp);
      const start = testApp.clock.now();
      const lastSeen = async () => (await sessionRows())[0]?.lastSeenAt;

      testApp.clock.advance(LAST_SEEN_INTERVAL_MS - 1);
      await me(sessionCookie);
      expect(await lastSeen()).toEqual(start);

      testApp.clock.advance(1);
      await me(sessionCookie);
      expect(await lastSeen()).toEqual(new Date(start.getTime() + LAST_SEEN_INTERVAL_MS));
    });

    it('is a stranger again as soon as the session row is deleted', async () => {
      const { sessionCookie } = await logIn(testApp);
      expect((await me(sessionCookie)).statusCode).toBe(200);

      await orm().delete(sessions);

      expect((await me(sessionCookie)).statusCode).toBe(401);
    });

    it('is a stranger again when the user is deleted (the sessions go with it)', async () => {
      const { sessionCookie } = await logIn(testApp);
      const [user] = await userRows();

      await orm()
        .delete(users)
        .where(eq(users.id, user?.id ?? ''));

      expect((await me(sessionCookie)).statusCode).toBe(401);
    });

    it('does not accept a token that is not the one in the cookie, nor its hash', async () => {
      const { token } = await logIn(testApp);

      const byHash = await me(`${DEV_COOKIES.session}=${hashSessionToken(token ?? '')}`);
      const altered = `${token?.startsWith('A') ? 'B' : 'A'}${(token ?? '').slice(1)}`;
      const byAlteredToken = await me(`${DEV_COOKIES.session}=${altered}`);

      expect(byHash.statusCode).toBe(401);
      expect(byAlteredToken.statusCode).toBe(401);
    });

    it('clears the sessions that expired when someone logs in, and only those', async () => {
      const first = await logIn(testApp);
      testApp.clock.advance(MINUTE_MS);
      const second = await logIn(testApp);
      expect(await sessionRows()).toHaveLength(2);

      // The first session expired 1 ms ago; the second expires a minute from now.
      testApp.clock.advance(TTL_MS - MINUTE_MS + 1);
      const third = await logIn(testApp);

      const remaining = (await sessionRows()).map((row) => row.id).sort();
      expect(remaining).toEqual(
        [hashSessionToken(second.token ?? ''), hashSessionToken(third.token ?? '')].sort(),
      );
      expect((await me(first.sessionCookie)).statusCode).toBe(401);
      expect((await me(second.sessionCookie)).statusCode).toBe(200);
      expect((await me(third.sessionCookie)).statusCode).toBe(200);
    });

    it('redirects back to a valid /convite/<code> returnTo after logging in', async () => {
      const returnTo = '/convite/AbCdEfGh01234567_-Xy';

      const { response } = await logIn(testApp, DEV_COOKIES, { returnTo });

      expect(response.statusCode).toBe(302);
      expect(response.headers.location).toBe(returnTo);
      expect(setCookieOf(response, DEV_COOKIES.session)).toBeDefined();
    });

    it('ignores an unsafe returnTo and redirects to /', async () => {
      const { response } = await logIn(testApp, DEV_COOKIES, {
        returnTo: 'https://evil.example.com/convite/AbCdEfGh01234567_-Xy',
      });

      expect(response.statusCode).toBe(302);
      expect(response.headers.location).toBe('/');
      expect(setCookieOf(response, DEV_COOKIES.session)).toBeDefined();
    });

    it('keeps the other sessions when a new one starts', async () => {
      await logIn(testApp);
      testApp.clock.advance(DAY_MS);

      await logIn(testApp);

      expect(await sessionRows()).toHaveLength(2);
    });
  });

  describe('with open signup (AUTH_OPEN_SIGNUP=true)', () => {
    let open: TestApp;

    beforeEach(async () => {
      open = await createTestApp({
        database: testDb().database,
        env: { AUTH_OPEN_SIGNUP: 'true' },
      });
    });
    afterEach(async () => {
      await open.close();
    });

    it('lets in a person who is not on the whitelist: a user, a session and a cookie', async () => {
      open.oidc.identity = { ...open.oidc.identity, email: 'Stranger@example.com' };
      await allow('dev@example.com');

      const { response, token, sessionCookie } = await logIn(open);

      expect(response.statusCode).toBe(302);
      expect(response.headers.location).toBe('/');
      expect(setCookieOf(response, DEV_COOKIES.session)?.value).toBe(token);
      expect(await userRows()).toEqual([
        expect.objectContaining({ email: 'stranger@example.com', googleSub: 'google-sub-1' }),
      ]);
      expect(await sessionRows()).toHaveLength(1);
      const answer = await request(open.app, {
        url: '/api/me',
        headers: { cookie: sessionCookie ?? '' },
      });
      expect(answer.statusCode).toBe(200);
    });

    it('lets in a person when the whitelist is empty, and does not change the whitelist', async () => {
      const { response } = await logIn(open);

      expect(response.headers.location).toBe('/');
      expect(await orm().select().from(allowedEmails)).toEqual([]);
    });

    it('still turns away an e-mail that Google did not verify, and writes nothing', async () => {
      open.oidc.identity = { ...open.oidc.identity, emailVerified: false };

      const { response } = await logIn(open);

      expect(response.headers.location).toBe('/?auth_error=unverified_email');
      expect(setCookieOf(response, DEV_COOKIES.session)).toBeUndefined();
      expect(await userRows()).toEqual([]);
      expect(await sessionRows()).toEqual([]);
    });

    it('applies the whitelist again as soon as the app runs with the variable off', async () => {
      await allow('dev@example.com');
      testApp.oidc.identity = { ...testApp.oidc.identity, email: 'Stranger@example.com' };
      open.oidc.identity = { ...open.oidc.identity, email: 'Stranger@example.com' };

      const whileOpen = await logIn(open);
      const afterClosing = await logIn(testApp);

      expect(whileOpen.response.headers.location).toBe('/');
      expect(afterClosing.response.headers.location).toBe('/?auth_error=not_allowed');
      // The person who got in while it was open keeps the account: only new logins are checked.
      expect(await userRows()).toHaveLength(1);
    });
  });

  describe('logging out', () => {
    beforeEach(async () => {
      await allow('dev@example.com');
    });

    const logout = (headers: Record<string, string>) =>
      request(testApp.app, { method: 'POST', url: '/auth/logout', headers });

    it('deletes the session, clears the cookie and keeps the person', async () => {
      const { sessionCookie } = await logIn(testApp);

      const response = await logout({ ...OWN_ORIGIN, cookie: sessionCookie ?? '' });

      expect(response.statusCode).toBe(204);
      expect(clearsCookie(response, DEV_COOKIES.session)).toBe(true);
      expect(await sessionRows()).toEqual([]);
      expect(await userRows()).toHaveLength(1);
      expect((await me(sessionCookie)).statusCode).toBe(401);
    });

    it('ends only the session of that browser', async () => {
      const laptop = await logIn(testApp);
      const phone = await logIn(testApp);

      await logout({ ...OWN_ORIGIN, cookie: laptop.sessionCookie ?? '' });

      expect((await me(laptop.sessionCookie)).statusCode).toBe(401);
      expect((await me(phone.sessionCookie)).statusCode).toBe(200);
    });

    it('does nothing for a request from another site (no Origin): the session stays', async () => {
      const { sessionCookie } = await logIn(testApp);

      const response = await logout({ cookie: sessionCookie ?? '' });
      const foreign = await logout({
        origin: 'https://evil.example.net',
        cookie: sessionCookie ?? '',
      });

      expect(response.statusCode).toBe(403);
      expect(foreign.statusCode).toBe(403);
      expect(await sessionRows()).toHaveLength(1);
      expect((await me(sessionCookie)).statusCode).toBe(200);
    });

    it('answers 204 for a session that no longer exists, and still clears the cookie', async () => {
      const { sessionCookie } = await logIn(testApp);
      await orm().delete(sessions);

      const response = await logout({ ...OWN_ORIGIN, cookie: sessionCookie ?? '' });

      expect(response.statusCode).toBe(204);
      expect(clearsCookie(response, DEV_COOKIES.session)).toBe(true);
    });
  });

  describe('in production', () => {
    it('uses __Host- cookies that are Secure, HttpOnly, SameSite=Lax, Path=/ and have no Domain', async () => {
      await allow('dev@example.com');
      const production = await createTestApp({
        database: testDb().database,
        env: PRODUCTION_ENV,
      });
      try {
        const { response, sessionCookie } = await logIn(production, PROD_COOKIES);

        expect(response.headers.location).toBe('/');
        const cookie = setCookieOf(response, PROD_COOKIES.session);
        expect(cookie?.attributes.get('secure')).toBe(true);
        expect(cookie?.attributes.get('httponly')).toBe(true);
        expect(cookie?.attributes.get('samesite')).toBe('Lax');
        expect(cookie?.attributes.get('path')).toBe('/');
        expect(cookie?.attributes.get('max-age')).toBe('2592000');
        expect(cookie?.attributes.has('domain')).toBe(false);
        expect(clearsCookie(response, PROD_COOKIES.flow)).toBe(true);
        const answer = await request(production.app, {
          url: '/api/me',
          headers: { cookie: sessionCookie ?? '' },
        });
        expect(answer.statusCode).toBe(200);
      } finally {
        await production.close();
      }
    });
  });
});
