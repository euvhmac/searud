import { ApiErrorSchema } from '@searud/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { createTestApp, request, TEST_PUBLIC_URL, type TestApp } from '../test/app';
import {
  callback,
  clearsCookie,
  DEV_COOKIES,
  flowCookieFor,
  OWN_ORIGIN,
  PROD_COOKIES,
  PRODUCTION_ENV,
  setCookieOf,
  signCookieValue,
  startLogin,
} from '../test/auth';
import { maskEmail } from '../whitelist/parse';
import { decodePending, type OidcPending } from './oidc';
import { AUTH_RATE_LIMIT_MAX } from './routes';

// The login routes without a database: the app's Postgres refuses connections, so a test that
// gets an answer other than a database failure has proved that the route never asked it anything.
// The parts that need rows (a person who is allowed, sessions, logout of a real session) are in
// routes.int.test.ts.

let testApp: TestApp | undefined;
afterEach(async () => {
  await testApp?.close();
  testApp = undefined;
});

async function startApp(env: Record<string, string | undefined> = {}): Promise<TestApp> {
  testApp = await createTestApp({ env });
  return testApp;
}

const loginErrorLocation = (code: string): string => `/?auth_error=${code}`;
const VALID_STATE = 'a-state-that-the-browser-was-given';
const pendingLogin = (state: string = VALID_STATE): OidcPending => ({
  state,
  nonce: 'a-nonce',
  codeVerifier: 'a-code-verifier-of-forty-three-characters-xxxx',
});

/** The message of the log lines whose `message` is `message`. */
const logged = (app: TestApp, message: string) =>
  app.logs().filter((line) => line.message === message);

describe('GET /auth/login', () => {
  it('sends the browser to Google and does not let anyone cache that', async () => {
    const { app, oidc } = await startApp();

    const response = await request(app, { url: '/auth/login' });

    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe(oidc.logins[0]?.url.href);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body).toBe('');
  });

  it('keeps state, nonce and PKCE verifier in a signed cookie, so the server keeps no state', async () => {
    const { app, oidc } = await startApp();

    const response = await request(app, { url: '/auth/login' });

    const flow = setCookieOf(response, DEV_COOKIES.flow);
    const signed = decodeURIComponent(flow?.value ?? '');
    const dot = signed.lastIndexOf('.');
    expect(decodePending(signed.slice(0, dot))).toEqual(oidc.logins[0]?.pending);
    expect(signed.slice(dot + 1)).toMatch(/^[A-Za-z0-9+/]{43}$/); // an HMAC-SHA256, no padding
  });

  it('sets the flow cookie outside production: HttpOnly, SameSite=Lax, Path=/, 10 minutes', async () => {
    const { app } = await startApp();

    const response = await request(app, { url: '/auth/login' });

    const flow = setCookieOf(response, DEV_COOKIES.flow);
    expect(flow?.attributes.get('httponly')).toBe(true);
    expect(flow?.attributes.get('samesite')).toBe('Lax');
    expect(flow?.attributes.get('path')).toBe('/');
    expect(flow?.attributes.get('max-age')).toBe('600');
    // Safari refuses Secure cookies on http://localhost, and the prefix needs Secure.
    expect(flow?.attributes.has('secure')).toBe(false);
    expect(flow?.attributes.has('domain')).toBe(false);
  });

  it('sets the __Host- flow cookie in production: Secure, Path=/, no Domain', async () => {
    const { app } = await startApp(PRODUCTION_ENV);

    const response = await request(app, { url: '/auth/login' });

    expect(setCookieOf(response, DEV_COOKIES.flow)).toBeUndefined();
    const flow = setCookieOf(response, PROD_COOKIES.flow);
    expect(flow?.attributes.get('httponly')).toBe(true);
    expect(flow?.attributes.get('secure')).toBe(true);
    expect(flow?.attributes.get('samesite')).toBe('Lax');
    expect(flow?.attributes.get('path')).toBe('/');
    expect(flow?.attributes.get('max-age')).toBe('600');
    expect(flow?.attributes.has('domain')).toBe(false);
  });

  it('starts a new login every time, with its own state', async () => {
    const testApp = await startApp();

    const first = await startLogin(testApp);
    const second = await startLogin(testApp);

    expect(first.state).not.toBe(second.state);
    expect(first.flowCookie).not.toBe(second.flowCookie);
  });

  it('stores a valid /convite/<code> returnTo in the signed flow cookie', async () => {
    const { app, oidc } = await startApp();
    const returnTo = '/convite/AbCdEfGh01234567_-Xy';

    const response = await request(app, {
      url: `/auth/login?returnTo=${encodeURIComponent(returnTo)}`,
    });

    const flow = setCookieOf(response, DEV_COOKIES.flow);
    const signed = decodeURIComponent(flow?.value ?? '');
    const dot = signed.lastIndexOf('.');
    expect(decodePending(signed.slice(0, dot))).toEqual({
      ...oidc.logins[0]?.pending,
      returnTo,
    });
  });

  it.each([
    'https://evil.example.com',
    '//evil.example.com',
    '/campanhas',
    '/convite/../../x',
    '/convite/short',
  ])('discards an unsafe returnTo (%s) before writing the flow cookie', async (unsafe) => {
    const { app, oidc } = await startApp();

    const response = await request(app, {
      url: `/auth/login?returnTo=${encodeURIComponent(unsafe)}`,
    });

    expect(response.statusCode).toBe(302);
    const flow = setCookieOf(response, DEV_COOKIES.flow);
    const signed = decodeURIComponent(flow?.value ?? '');
    const dot = signed.lastIndexOf('.');
    expect(decodePending(signed.slice(0, dot))).toEqual(oidc.logins[0]?.pending);
  });

  it('discards repeated returnTo query parameters', async () => {
    const { app, oidc } = await startApp();
    const valid = '/convite/AbCdEfGh01234567_-Xy';

    const response = await request(app, {
      url: `/auth/login?returnTo=${encodeURIComponent(valid)}&returnTo=${encodeURIComponent(valid)}`,
    });

    const flow = setCookieOf(response, DEV_COOKIES.flow);
    const signed = decodeURIComponent(flow?.value ?? '');
    const dot = signed.lastIndexOf('.');
    expect(decodePending(signed.slice(0, dot))).toEqual(oidc.logins[0]?.pending);
  });

  it('shows the login screen with oidc_error when Google cannot be reached, and sets no cookie', async () => {
    const { app, oidc, logs } = await startApp();
    oidc.loginError = new Error('getaddrinfo ENOTFOUND accounts.google.com');

    const response = await request(app, { url: '/auth/login' });

    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe(loginErrorLocation('oidc_error'));
    expect(response.headers['set-cookie']).toBeUndefined();
    expect(logs().find((line) => line.message === 'auth.login_failed')).toMatchObject({
      severity: 'ERROR',
    });
  });
});

describe('GET /auth/callback, the answers that need no database', () => {
  it('turns "I do not want to" into cancelled, and asks Google for nothing', async () => {
    const testApp = await startApp();
    const login = await startLogin(testApp);

    const response = await callback(testApp, {
      flowCookie: login.flowCookie,
      query: `error=access_denied&state=${login.state}`,
    });

    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe(loginErrorLocation('cancelled'));
    expect(response.headers['cache-control']).toBe('no-store');
    expect(testApp.oidc.exchanges).toHaveLength(0);
    expect(clearsCookie(response, DEV_COOKIES.flow)).toBe(true);
  });

  it('answers invalid_state to a callback with no flow cookie, and asks Google for nothing', async () => {
    const testApp = await startApp();

    const response = await callback(testApp, { query: `code=c&state=${VALID_STATE}` });

    expect(response.headers.location).toBe(loginErrorLocation('invalid_state'));
    expect(testApp.oidc.exchanges).toHaveLength(0);
  });

  it('accepts a flow cookie signed with the key of the server (the control of the refusals below)', async () => {
    const testApp = await startApp();
    testApp.oidc.identity = { ...testApp.oidc.identity, emailVerified: false };

    const response = await callback(testApp, {
      flowCookie: flowCookieFor(pendingLogin()),
      query: `code=c&state=${VALID_STATE}`,
    });

    // It got past the state check: it is the e-mail that Google did not verify.
    expect(response.headers.location).toBe(loginErrorLocation('unverified_email'));
    expect(testApp.oidc.exchanges).toHaveLength(1);
  });

  /** The signed value of a flow cookie the app really issued, split into payload and signature. */
  const splitIssued = (flowCookie: string) => {
    const signed = decodeURIComponent(flowCookie.slice(flowCookie.indexOf('=') + 1));
    const dot = signed.lastIndexOf('.');
    return { payload: signed.slice(0, dot), signature: signed.slice(dot + 1) };
  };
  const attackerPayload = Buffer.from(JSON.stringify(pendingLogin('chosen-by-attacker'))).toString(
    'base64url',
  );
  const forgeries: [string, (issued: string) => string][] = [
    ['garbage', () => `${DEV_COOKIES.flow}=garbage`],
    ['just a dot', () => `${DEV_COOKIES.flow}=.`],
    [
      'a real payload with no signature',
      (issued) => `${DEV_COOKIES.flow}=${encodeURIComponent(splitIssued(issued).payload)}`,
    ],
    [
      'signed with another key',
      () => flowCookieFor(pendingLogin('chosen-by-attacker'), { secret: 'another-key-'.repeat(4) }),
    ],
    [
      'a payload of the attacker under the signature of a real one',
      (issued) =>
        `${DEV_COOKIES.flow}=${encodeURIComponent(`${attackerPayload}.${splitIssued(issued).signature}`)}`,
    ],
    ['signed text that is not a login', () => `${DEV_COOKIES.flow}=${signCookieValue('not json')}`],
    [
      'signed JSON of the wrong shape',
      () =>
        `${DEV_COOKIES.flow}=${signCookieValue(Buffer.from('{"state":"chosen-by-attacker"}').toString('base64url'))}`,
    ],
  ];
  it.each(forgeries)('refuses a flow cookie that is %s', async (_description, forge) => {
    const testApp = await startApp();
    const issued = await startLogin(testApp);

    const response = await callback(testApp, {
      flowCookie: forge(issued.flowCookie),
      query: 'code=c&state=chosen-by-attacker',
    });

    expect(response.headers.location).toBe(loginErrorLocation('invalid_state'));
    expect(testApp.oidc.exchanges).toHaveLength(0);
  });

  it('answers invalid_state when the state that came back is not the one of this browser', async () => {
    const testApp = await startApp();
    const login = await startLogin(testApp);

    const response = await callback(testApp, {
      flowCookie: login.flowCookie,
      query: 'code=c&state=the-state-of-someone-elses-login',
    });

    expect(response.headers.location).toBe(loginErrorLocation('invalid_state'));
    expect(testApp.oidc.exchanges).toHaveLength(0);
    expect(clearsCookie(response, DEV_COOKIES.flow)).toBe(true);
  });

  it('answers invalid_state when the callback brings no state at all', async () => {
    const testApp = await startApp();
    const login = await startLogin(testApp);

    const response = await callback(testApp, { flowCookie: login.flowCookie, query: 'code=c' });

    expect(response.headers.location).toBe(loginErrorLocation('invalid_state'));
    expect(testApp.oidc.exchanges).toHaveLength(0);
  });

  it('answers oidc_error when Google refuses the code or the ID token, and logs why', async () => {
    const testApp = await startApp();
    testApp.oidc.exchangeError = new Error('invalid_grant');
    const login = await startLogin(testApp);

    const response = await callback(testApp, {
      flowCookie: login.flowCookie,
      query: `code=used-before&state=${login.state}`,
    });

    expect(response.headers.location).toBe(loginErrorLocation('oidc_error'));
    expect(setCookieOf(response, DEV_COOKIES.session)).toBeUndefined();
    expect(clearsCookie(response, DEV_COOKIES.flow)).toBe(true);
    expect(logged(testApp, 'auth.exchange_failed')[0]).toMatchObject({ severity: 'WARNING' });
  });

  it.each([
    ['no e-mail', { email: undefined }],
    ['no subject', { subject: '' }],
  ])(
    'answers oidc_error when the ID token has %s, and logs that it was incomplete',
    async (_description, missing) => {
      const testApp = await startApp();
      testApp.oidc.identity = { ...testApp.oidc.identity, ...missing };
      const login = await startLogin(testApp);

      const response = await callback(testApp, {
        flowCookie: login.flowCookie,
        query: `code=c&state=${login.state}`,
      });

      expect(response.headers.location).toBe(loginErrorLocation('oidc_error'));
      expect(logged(testApp, 'auth.identity_incomplete')).toHaveLength(1);
      expect(setCookieOf(response, DEV_COOKIES.session)).toBeUndefined();
    },
  );

  it('answers unverified_email, without reading or writing the database, and logs the denial masked', async () => {
    const testApp = await startApp();
    const address = 'Not.Verified@example.com';
    testApp.oidc.identity = { ...testApp.oidc.identity, email: address, emailVerified: false };
    const login = await startLogin(testApp);

    const response = await callback(testApp, {
      flowCookie: login.flowCookie,
      query: `code=c&state=${login.state}`,
    });

    expect(response.headers.location).toBe(loginErrorLocation('unverified_email'));
    expect(setCookieOf(response, DEV_COOKIES.session)).toBeUndefined();
    expect(clearsCookie(response, DEV_COOKIES.flow)).toBe(true);
    // The database is down: had the route touched it, the answer would be oidc_error.
    expect(logged(testApp, 'auth.denied')).toEqual([
      expect.objectContaining({
        severity: 'WARNING',
        reason: 'unverified_email',
        email: maskEmail(address.toLowerCase()),
      }),
    ]);
    expect(testApp.logLines.join('').toLowerCase()).not.toContain('not.verified@example.com');
  });

  it('lets nobody in when the whitelist cannot be read (the database is down)', async () => {
    const testApp = await startApp();
    const login = await startLogin(testApp);

    const response = await callback(testApp, {
      flowCookie: login.flowCookie,
      query: `code=c&state=${login.state}`,
    });

    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe(loginErrorLocation('oidc_error'));
    expect(setCookieOf(response, DEV_COOKIES.session)).toBeUndefined();
    expect(clearsCookie(response, DEV_COOKIES.flow)).toBe(true);
    expect(logged(testApp, 'auth.callback_failed')[0]).toMatchObject({ severity: 'ERROR' });
  });

  it('builds the callback URL from PUBLIC_URL and keeps the query exactly as Google sent it', async () => {
    const testApp = await startApp();
    testApp.oidc.identity = { ...testApp.oidc.identity, emailVerified: false };
    const login = await startLogin(testApp);

    await callback(testApp, {
      flowCookie: login.flowCookie,
      query: `code=4%2F0A%2Bcode&state=${login.state}&scope=openid+email&authuser=0&prompt=consent`,
    });

    expect(testApp.oidc.exchanges).toHaveLength(1);
    const { callbackUrl, pending } = testApp.oidc.exchanges[0] ?? {};
    expect(`${callbackUrl?.origin}${callbackUrl?.pathname}`).toBe(
      `${TEST_PUBLIC_URL}/auth/callback`,
    );
    expect(callbackUrl?.searchParams.get('code')).toBe('4/0A+code');
    expect(callbackUrl?.searchParams.get('state')).toBe(login.state);
    expect(callbackUrl?.searchParams.get('scope')).toBe('openid email');
    expect(callbackUrl?.searchParams.get('authuser')).toBe('0');
    expect(pending?.state).toBe(login.state);
  });

  it('clears the flow cookie it was given in production too, with the same attributes', async () => {
    const testApp = await startApp(PRODUCTION_ENV);

    const response = await callback(testApp, {
      flowCookie: `${PROD_COOKIES.flow}=anything`,
      query: 'error=access_denied',
    });

    const flow = setCookieOf(response, PROD_COOKIES.flow);
    expect(clearsCookie(response, PROD_COOKIES.flow)).toBe(true);
    // A `__Host-` cookie is only replaced by one with Secure and Path=/ (and no Domain).
    expect(flow?.attributes.get('secure')).toBe(true);
    expect(flow?.attributes.get('path')).toBe('/');
    expect(flow?.attributes.has('domain')).toBe(false);
  });
});

describe('open signup (AUTH_OPEN_SIGNUP), the parts that need no database', () => {
  it('warns once at startup that the whitelist is not in force, with severity WARNING and no e-mail', async () => {
    const testApp = await startApp({ AUTH_OPEN_SIGNUP: 'true' });
    // Requests do not repeat it: it is about the process, not about a login.
    await request(testApp.app, { url: '/auth/login' });
    await request(testApp.app, { url: '/auth/login' });

    const warnings = logged(testApp, 'auth.open_signup_enabled');

    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatchObject({ severity: 'WARNING' });
    expect(Object.keys(warnings[0] ?? {})).not.toContain('email');
  });

  it.each([
    ['not set', {}],
    ['false', { AUTH_OPEN_SIGNUP: 'false' }],
  ])('does not warn when it is %s', async (_description, env) => {
    const testApp = await startApp(env);

    expect(logged(testApp, 'auth.open_signup_enabled')).toHaveLength(0);
  });

  it('still answers unverified_email with the login open, before and without any database', async () => {
    const testApp = await startApp({ AUTH_OPEN_SIGNUP: 'true' });
    testApp.oidc.identity = {
      ...testApp.oidc.identity,
      email: 'Not.Verified@example.com',
      emailVerified: false,
    };
    const login = await startLogin(testApp);

    const response = await callback(testApp, {
      flowCookie: login.flowCookie,
      query: `code=c&state=${login.state}`,
    });

    // The database is down: had the route touched it, the answer would be oidc_error.
    expect(response.headers.location).toBe(loginErrorLocation('unverified_email'));
    expect(setCookieOf(response, DEV_COOKIES.session)).toBeUndefined();
    expect(logged(testApp, 'auth.denied')).toEqual([
      expect.objectContaining({ severity: 'WARNING', reason: 'unverified_email' }),
    ]);
    expect(testApp.logLines.join('').toLowerCase()).not.toContain('not.verified@example.com');
  });
});

describe('GET /api/me', () => {
  it('answers 401 unauthenticated to a visitor with no cookie, and does not let anyone cache it', async () => {
    const { app } = await startApp();

    const response = await request(app, { url: '/api/me' });

    expect(response.statusCode).toBe(401);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(ApiErrorSchema.parse(response.json())).toEqual({ error: 'unauthenticated' });
  });

  it('answers 401 to a cookie that is not one of our tokens, without asking the database', async () => {
    const { app } = await startApp();

    for (const value of [
      'x',
      'not-a-token',
      'a'.repeat(42),
      'a'.repeat(44),
      `${'a'.repeat(42)}!`,
    ]) {
      const response = await request(app, {
        url: '/api/me',
        headers: { cookie: `${DEV_COOKIES.session}=${encodeURIComponent(value)}` },
      });

      expect(response.statusCode, value).toBe(401);
    }
  });

  it('does not take the session cookie of production in development, or the other way round', async () => {
    const { app } = await startApp(PRODUCTION_ENV);

    const response = await request(app, {
      url: '/api/me',
      headers: { cookie: `${DEV_COOKIES.session}=${'a'.repeat(43)}` },
    });

    // The cookie of development is not even looked at: no token, so no database, so no 500.
    expect(response.statusCode).toBe(401);
  });

  it('fails closed when the database is down: a 500, never a 200', async () => {
    const { app } = await startApp();

    const response = await request(app, {
      url: '/api/me',
      headers: { cookie: `${DEV_COOKIES.session}=${'a'.repeat(43)}` },
    });

    expect(response.statusCode).toBe(500);
    expect(ApiErrorSchema.parse(response.json())).toEqual({ error: 'internal_server_error' });
  });
});

describe('POST /auth/logout', () => {
  it('needs the Origin of our own page', async () => {
    const { app } = await startApp();

    const response = await request(app, {
      method: 'POST',
      url: '/auth/logout',
      headers: { cookie: `${DEV_COOKIES.session}=${'a'.repeat(43)}` },
    });

    expect(response.statusCode).toBe(403);
    expect(ApiErrorSchema.parse(response.json()).error).toBe('forbidden');
  });

  it('answers 204 and clears the cookie even if there was no session', async () => {
    const { app } = await startApp();

    const response = await request(app, {
      method: 'POST',
      url: '/auth/logout',
      headers: OWN_ORIGIN,
    });

    expect(response.statusCode).toBe(204);
    expect(response.body).toBe('');
    expect(response.headers['cache-control']).toBe('no-store');
    expect(clearsCookie(response, DEV_COOKIES.session)).toBe(true);
  });

  it('answers 204 and clears the cookie for a value that is not a token, without the database', async () => {
    const { app } = await startApp();

    const response = await request(app, {
      method: 'POST',
      url: '/auth/logout',
      headers: { ...OWN_ORIGIN, cookie: `${DEV_COOKIES.session}=garbage` },
    });

    expect(response.statusCode).toBe(204);
    expect(clearsCookie(response, DEV_COOKIES.session)).toBe(true);
  });

  it('clears the __Host- cookie of production with the attributes the browser requires', async () => {
    const { app } = await startApp(PRODUCTION_ENV);

    const response = await request(app, {
      method: 'POST',
      url: '/auth/logout',
      headers: OWN_ORIGIN,
    });

    const session = setCookieOf(response, PROD_COOKIES.session);
    expect(clearsCookie(response, PROD_COOKIES.session)).toBe(true);
    expect(session?.attributes.get('secure')).toBe(true);
    expect(session?.attributes.get('path')).toBe('/');
    expect(session?.attributes.has('domain')).toBe(false);
  });

  it('has no GET: following a link cannot log anyone out', async () => {
    const { app } = await startApp();

    const response = await request(app, { url: '/auth/logout' });

    expect(response.statusCode).toBe(404);
  });
});

describe('the limit of /auth/*, per IP', () => {
  /** `forwarded` is the X-Forwarded-For header: the Google front end appends the client IP to it. */
  async function loginsFrom(app: TestApp, forwarded: string, times: number): Promise<number[]> {
    const statuses: number[] = [];
    for (let i = 0; i < times; i += 1) {
      const response = await request(app.app, {
        url: '/auth/login',
        headers: { 'x-forwarded-for': forwarded },
      });
      statuses.push(response.statusCode);
    }
    return statuses;
  }

  it('lets 20 requests a minute through and answers the 21st with 429 and Retry-After', async () => {
    const app = await startApp();

    const statuses = await loginsFrom(app, '203.0.113.10', AUTH_RATE_LIMIT_MAX + 1);

    expect(AUTH_RATE_LIMIT_MAX).toBe(20);
    expect(statuses.slice(0, AUTH_RATE_LIMIT_MAX)).toEqual(Array(AUTH_RATE_LIMIT_MAX).fill(302));
    expect(statuses.at(-1)).toBe(429);
    const blocked = await request(app.app, {
      url: '/auth/login',
      headers: { 'x-forwarded-for': '203.0.113.10' },
    });
    expect(blocked.statusCode).toBe(429);
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
    expect(ApiErrorSchema.parse(blocked.json()).error).toBe('too_many_requests');
  });

  it('counts each IP on its own', async () => {
    const app = await startApp();
    await loginsFrom(app, '203.0.113.10', AUTH_RATE_LIMIT_MAX + 1);

    const other = await loginsFrom(app, '203.0.113.11', 1);

    expect(other).toEqual([302]);
  });

  it('takes the client IP from the last X-Forwarded-For entry, the one the front end added', async () => {
    const app = await startApp();
    await loginsFrom(app, '203.0.113.10', AUTH_RATE_LIMIT_MAX); // that IP has spent its 20

    // Entries to the left are whatever the client chose to send: they cannot hide its IP...
    const dodging = await loginsFrom(app, '198.51.100.99, 203.0.113.10', 1);
    // ...and the IP the client claims to be does not matter: the front end saw another one.
    const claiming = await loginsFrom(app, '203.0.113.10, 203.0.113.12', 1);

    expect(dodging).toEqual([429]);
    expect(claiming).toEqual([302]);
  });

  it('is one bucket for all of /auth/*: login, callback and logout count together', async () => {
    const app = await startApp();
    const ip = { 'x-forwarded-for': '203.0.113.20' };
    for (let i = 0; i < 7; i += 1) await request(app.app, { url: '/auth/login', headers: ip });
    for (let i = 0; i < 7; i += 1) {
      await request(app.app, { url: '/auth/callback?error=access_denied', headers: ip });
    }
    for (let i = 0; i < 6; i += 1) {
      await request(app.app, {
        method: 'POST',
        url: '/auth/logout',
        headers: { ...ip, ...OWN_ORIGIN },
      });
    }

    const response = await request(app.app, { url: '/auth/login', headers: ip });

    expect(response.statusCode).toBe(429);
  });

  it('does not limit the rest of the app', async () => {
    const app = await startApp();
    const ip = { 'x-forwarded-for': '203.0.113.30' };
    await loginsFrom(app, '203.0.113.30', AUTH_RATE_LIMIT_MAX + 1);

    for (const url of ['/api/me', '/health']) {
      for (let i = 0; i < AUTH_RATE_LIMIT_MAX + 5; i += 1) {
        const response = await request(app.app, { url, headers: ip });
        expect(response.statusCode, `${url} #${i}`).not.toBe(429);
      }
    }
  });

  it('is not spent by a request that the CSRF check turns away', async () => {
    const app = await startApp();
    const ip = { 'x-forwarded-for': '203.0.113.40' };
    for (let i = 0; i < AUTH_RATE_LIMIT_MAX + 5; i += 1) {
      const response = await request(app.app, { method: 'POST', url: '/auth/logout', headers: ip });
      expect(response.statusCode).toBe(403);
    }

    const response = await request(app.app, { url: '/auth/login', headers: ip });

    expect(response.statusCode).toBe(302);
  });
});

describe('what the logs never contain', () => {
  it('leaves the code, the state and the flow cookie out of every line of a login', async () => {
    const testApp = await startApp();
    testApp.oidc.identity = { ...testApp.oidc.identity, emailVerified: false };
    const login = await startLogin(testApp);
    const [, flowValue = ''] = login.flowCookie.split('=');

    await callback(testApp, {
      flowCookie: login.flowCookie,
      query: `code=a-secret-authorization-code&state=${login.state}`,
    });

    const lines = testApp.logLines.join('\n');
    expect(lines).not.toContain('a-secret-authorization-code');
    expect(lines).not.toContain(login.state);
    expect(lines).not.toContain(flowValue);
  });
});
