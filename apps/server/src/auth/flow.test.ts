import { MeResponseSchema } from '@searud/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { createTestApp, request, type TestApp } from '../test/app';
import { clearsCookie, DEV_COOKIES, logIn, OWN_ORIGIN, setCookieOf } from '../test/auth';
import { DAY_MS, MINUTE_MS } from '../test/fakes';
import { type RecordedQuery, type Responder, scriptedDatabase } from '../test/recording';
import { generateSessionToken, hashSessionToken, LAST_SEEN_INTERVAL_MS } from './session';

// The login from the first request to the last, through the real routes, sessions and users code,
// against a database that only a script stands in for (test/recording.ts). It proves the order of
// the statements, the values in them, the transaction and what happens when one of them fails.
// That Postgres accepts the statements is for routes.int.test.ts, which runs in CI.

const USER_ID = '11111111-1111-4111-8111-111111111111';
const PERSON_EMAIL = 'dev@example.com';
const PERSON_NAME = 'Dev One';
/** Where the clock of the test app starts. */
const NOW = new Date('2026-12-13T12:00:00.000Z');

interface Script {
  /** Is the e-mail on the whitelist? Defaults to yes. */
  readonly allowed?: boolean;
  /** Is there a live session for whatever token comes in? */
  readonly liveSession?: { readonly lastSeenAt: Date };
  /** Statements that start with this text fail, as a broken database would. */
  readonly failOn?: string;
}

function scriptFor(script: Script = {}): Responder {
  return ({ sql }) => {
    if (script.failOn !== undefined && sql.startsWith(script.failOn)) {
      throw new Error('the database failed');
    }
    if (sql.startsWith('select "email" from "allowed_emails"')) {
      return script.allowed === false ? [] : [[PERSON_EMAIL]];
    }
    if (sql.startsWith('insert into "users"')) return [[USER_ID, PERSON_EMAIL, PERSON_NAME]];
    if (sql.startsWith('select "users"."id"')) {
      const live = script.liveSession;
      return live === undefined
        ? []
        : [[USER_ID, PERSON_EMAIL, PERSON_NAME, live.lastSeenAt.toISOString()]];
    }
    if (sql.startsWith('delete from "sessions" where "sessions"."id"')) {
      return script.liveSession === undefined ? [] : [[USER_ID]];
    }
    return [];
  };
}

let testApp: TestApp | undefined;
afterEach(async () => {
  await testApp?.close();
  testApp = undefined;
});

async function startApp(script?: Script, env?: Record<string, string | undefined>) {
  const scripted = scriptedDatabase(scriptFor(script));
  testApp = await createTestApp({ database: scripted.database, env });
  return { app: testApp, queries: scripted.queries };
}

/** The statement's verb and, for writes, its table: `insert users`, `delete sessions`, `begin`. */
function summarize(query: RecordedQuery): string {
  const [verb = ''] = query.sql.split(' ');
  const table = /^(?:insert into|delete from|update) "(\w+)"/.exec(query.sql)?.[1];
  return table === undefined ? verb : `${verb} ${table}`;
}

describe('a person who is on the whitelist logs in', () => {
  it('stores the user and the session in one transaction, then clears the expired ones', async () => {
    const { app, queries } = await startApp();
    app.oidc.identity = { ...app.oidc.identity, email: 'DEV@example.com' };

    const { response, token } = await logIn(app);

    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe('/');
    expect(queries.map(summarize)).toEqual([
      'select',
      'begin',
      'insert users',
      'insert sessions',
      'commit',
      'delete sessions',
    ]);
    const now = app.clock.now().toISOString();
    const [allowed, , user, session, , cleanup] = queries;
    expect(allowed?.params).toEqual([PERSON_EMAIL, 1]);
    expect(user?.params).toEqual([
      'google-sub-1',
      PERSON_EMAIL,
      PERSON_NAME,
      now,
      PERSON_EMAIL,
      PERSON_NAME,
      now,
    ]);
    expect(session?.params).toEqual([
      hashSessionToken(token ?? ''),
      USER_ID,
      now,
      new Date(app.clock.now().getTime() + 30 * DAY_MS).toISOString(),
      now,
    ]);
    expect(cleanup?.params).toEqual([now]);
  });

  it('receives the session cookie, and it carries the token whose hash was stored', async () => {
    const { app, queries } = await startApp();

    const { response, token } = await logIn(app);

    const cookie = setCookieOf(response, DEV_COOKIES.session);
    expect(cookie?.value).toBe(token);
    expect(cookie?.value).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(cookie?.attributes.get('httponly')).toBe(true);
    expect(cookie?.attributes.get('samesite')).toBe('Lax');
    expect(cookie?.attributes.get('path')).toBe('/');
    expect(cookie?.attributes.get('max-age')).toBe('2592000');
    expect(cookie?.attributes.has('secure')).toBe(false);
    expect(cookie?.attributes.has('domain')).toBe(false);
    expect(clearsCookie(response, DEV_COOKIES.flow)).toBe(true);
    expect(JSON.stringify(queries)).not.toContain(token ?? 'no token');
  });

  it('is logged with the user id only: no token, e-mail, Google id or name in any line', async () => {
    const { app } = await startApp();

    const { token } = await logIn(app);

    const lines = app.logLines.join('\n');
    expect(app.logs().find((line) => line.message === 'auth.login')).toMatchObject({
      severity: 'INFO',
      userId: USER_ID,
    });
    for (const secret of [token ?? 'no token', PERSON_EMAIL, 'google-sub-1', PERSON_NAME]) {
      expect(lines).not.toContain(secret);
    }
  });

  it('redirects to the validated returnTo invite path after login', async () => {
    const { app } = await startApp();
    const returnTo = '/convite/AbCdEfGh01234567_-Xy';

    const { response } = await logIn(app, DEV_COOKIES, { returnTo });

    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe(returnTo);
    expect(setCookieOf(response, DEV_COOKIES.session)).toBeDefined();
  });

  it('falls back to / when returnTo on /auth/login was unsafe', async () => {
    const { app } = await startApp();

    const { response } = await logIn(app, DEV_COOKIES, {
      returnTo: 'https://evil.example.com/phish',
    });

    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe('/');
    expect(setCookieOf(response, DEV_COOKIES.session)).toBeDefined();
  });

  it('still gets in when the cleanup of expired sessions fails', async () => {
    const { app, queries } = await startApp({
      failOn: 'delete from "sessions" where "sessions"."expires_at"',
    });

    const { response } = await logIn(app);

    expect(response.headers.location).toBe('/');
    expect(setCookieOf(response, DEV_COOKIES.session)).toBeDefined();
    expect(queries.map(summarize)).toContain('commit');
    expect(app.logs().find((line) => line.message === 'auth.cleanup_failed')).toMatchObject({
      severity: 'WARNING',
    });
  });
});

describe('a login that cannot be stored', () => {
  it('rolls back and lets nobody in when the session cannot be written', async () => {
    const { app, queries } = await startApp({ failOn: 'insert into "sessions"' });

    const { response } = await logIn(app);

    expect(response.headers.location).toBe('/?auth_error=oidc_error');
    expect(setCookieOf(response, DEV_COOKIES.session)).toBeUndefined();
    const statements = queries.map(summarize);
    expect(statements).toEqual(['select', 'begin', 'insert users', 'insert sessions', 'rollback']);
    expect(statements).not.toContain('commit');
  });

  it('keeps the e-mail, the Google id, the name and the session hash out of the error log', async () => {
    const { app, queries } = await startApp({ failOn: 'insert into "users"' });

    await logIn(app);

    const failure = app.logs().find((line) => line.message === 'auth.callback_failed');
    expect(failure).toMatchObject({ severity: 'ERROR' });
    expect(queries.map(summarize)).toContain('insert users');
    const lines = app.logLines.join('\n');
    for (const value of [PERSON_EMAIL, 'google-sub-1', PERSON_NAME]) {
      expect(lines, value).not.toContain(value);
    }
  });

  it('keeps the session hash out of the log when the session insert fails', async () => {
    const { app, queries } = await startApp({ failOn: 'insert into "sessions"' });

    await logIn(app);

    const insert = queries.find((query) => summarize(query) === 'insert sessions');
    const hash = String(insert?.params[0]);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(app.logLines.join('\n')).not.toContain(hash);
  });

  it('turns away a person who is not on the whitelist after reading one row, writing none', async () => {
    const { app, queries } = await startApp({ allowed: false });

    const { response } = await logIn(app);

    expect(response.headers.location).toBe('/?auth_error=not_allowed');
    expect(queries.map(summarize)).toEqual(['select']);
  });

  it('turns away an unverified e-mail without a single statement', async () => {
    const { app, queries } = await startApp();
    app.oidc.identity = { ...app.oidc.identity, emailVerified: false };

    const { response } = await logIn(app);

    expect(response.headers.location).toBe('/?auth_error=unverified_email');
    expect(queries).toHaveLength(0);
  });
});

describe('open signup (AUTH_OPEN_SIGNUP)', () => {
  const OPEN = { AUTH_OPEN_SIGNUP: 'true' };

  it('lets in a person who is not on the whitelist, without reading the whitelist at all', async () => {
    // `allowed: false` is what would turn this person away if the whitelist were consulted.
    const { app, queries } = await startApp({ allowed: false }, OPEN);

    const { response, token } = await logIn(app);

    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe('/');
    expect(setCookieOf(response, DEV_COOKIES.session)?.value).toBe(token);
    expect(queries.map(summarize)).toEqual([
      'begin',
      'insert users',
      'insert sessions',
      'commit',
      'delete sessions',
    ]);
    expect(queries.some((query) => query.sql.includes('"allowed_emails"'))).toBe(false);
  });

  it('stores the user and the session exactly as with the whitelist, e-mail in lowercase', async () => {
    const { app, queries } = await startApp({ allowed: false }, OPEN);
    app.oidc.identity = { ...app.oidc.identity, email: 'DEV@example.com' };

    const { token } = await logIn(app);

    const now = app.clock.now().toISOString();
    const [, user, session] = queries;
    expect(user?.params).toEqual([
      'google-sub-1',
      PERSON_EMAIL,
      PERSON_NAME,
      now,
      PERSON_EMAIL,
      PERSON_NAME,
      now,
    ]);
    expect(session?.params).toEqual([
      hashSessionToken(token ?? ''),
      USER_ID,
      now,
      new Date(app.clock.now().getTime() + 30 * DAY_MS).toISOString(),
      now,
    ]);
  });

  it('still turns away an e-mail that Google did not verify, without a single statement', async () => {
    const { app, queries } = await startApp({ allowed: false }, OPEN);
    app.oidc.identity = { ...app.oidc.identity, emailVerified: false };

    const { response } = await logIn(app);

    expect(response.headers.location).toBe('/?auth_error=unverified_email');
    expect(setCookieOf(response, DEV_COOKIES.session)).toBeUndefined();
    expect(queries).toHaveLength(0);
    expect(app.logs().find((line) => line.message === 'auth.denied')).toMatchObject({
      reason: 'unverified_email',
    });
  });

  it('logs the login with the user id only, as with the whitelist', async () => {
    const { app } = await startApp({ allowed: false }, OPEN);

    const { token } = await logIn(app);

    const lines = app.logLines.join('\n');
    expect(app.logs().find((line) => line.message === 'auth.login')).toMatchObject({
      severity: 'INFO',
      userId: USER_ID,
    });
    for (const secret of [token ?? 'no token', PERSON_EMAIL, 'google-sub-1', PERSON_NAME]) {
      expect(lines).not.toContain(secret);
    }
  });

  it('is the same as the default when the variable is false: not on the whitelist, not allowed', async () => {
    const { app, queries } = await startApp({ allowed: false }, { AUTH_OPEN_SIGNUP: 'false' });

    const { response } = await logIn(app);

    expect(response.headers.location).toBe('/?auth_error=not_allowed');
    expect(setCookieOf(response, DEV_COOKIES.session)).toBeUndefined();
    expect(queries.map(summarize)).toEqual(['select']);
  });
});

describe('GET /api/me with a session', () => {
  const token = generateSessionToken();
  const cookie = `${DEV_COOKIES.session}=${token}`;

  it('answers 200 with who the person is, in the shape the web app parses', async () => {
    const { app, queries } = await startApp({ liveSession: { lastSeenAt: NOW } });

    const response = await request(app.app, { url: '/api/me', headers: { cookie } });

    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(MeResponseSchema.parse(response.json())).toEqual({
      user: { id: USER_ID, email: PERSON_EMAIL, name: PERSON_NAME },
    });
    expect(queries).toHaveLength(1); // a recent visit is not written again
    expect(queries[0]?.params).toEqual([hashSessionToken(token), NOW.toISOString(), 1]);
  });

  it('records the visit when the last one is 10 minutes old', async () => {
    const { app, queries } = await startApp({
      liveSession: { lastSeenAt: new Date('2026-12-13T11:50:00.000Z') },
    });

    const response = await request(app.app, { url: '/api/me', headers: { cookie } });

    expect(response.statusCode).toBe(200);
    expect(queries.map(summarize)).toEqual(['select', 'update sessions']);
    expect(queries[1]?.params).toEqual([app.clock.now().toISOString(), hashSessionToken(token)]);
    expect(LAST_SEEN_INTERVAL_MS).toBe(10 * MINUTE_MS);
  });

  it('answers 401 when no live session has that token', async () => {
    const { app, queries } = await startApp();

    const response = await request(app.app, { url: '/api/me', headers: { cookie } });

    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({ error: 'unauthenticated' });
    expect(queries.map(summarize)).toEqual(['select']);
  });
});

describe('POST /auth/logout with a session', () => {
  const token = generateSessionToken();

  it('deletes the row of that token, clears the cookie and logs whose session it was', async () => {
    const { app, queries } = await startApp({ liveSession: { lastSeenAt: NOW } });

    const response = await request(app.app, {
      method: 'POST',
      url: '/auth/logout',
      headers: { ...OWN_ORIGIN, cookie: `${DEV_COOKIES.session}=${token}` },
    });

    expect(response.statusCode).toBe(204);
    expect(clearsCookie(response, DEV_COOKIES.session)).toBe(true);
    expect(queries.map(summarize)).toEqual(['delete sessions']);
    expect(queries[0]?.params).toEqual([hashSessionToken(token)]);
    expect(app.logs().find((line) => line.message === 'auth.logout')).toMatchObject({
      userId: USER_ID,
    });
    expect(app.logLines.join('\n')).not.toContain(token);
  });

  it('does not touch the database when the request does not come from our own page', async () => {
    const { app, queries } = await startApp({ liveSession: { lastSeenAt: NOW } });

    const response = await request(app.app, {
      method: 'POST',
      url: '/auth/logout',
      headers: { cookie: `${DEV_COOKIES.session}=${token}` },
    });

    expect(response.statusCode).toBe(403);
    expect(queries).toHaveLength(0);
  });
});
