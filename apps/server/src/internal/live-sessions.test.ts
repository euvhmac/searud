import { ApiErrorSchema, LiveSessionsResponseSchema } from '@searud/shared';
import type { LightMyRequestResponse } from 'fastify';
import { createLocalJWKSet, errors, type JWTVerifyGetKey, SignJWT } from 'jose';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, request, TEST_PUBLIC_URL, type TestApp } from '../test/app';
import {
  createFakeGoogleKeys,
  type FakeGoogleKeys,
  sharedFakeGoogleKeys,
  TEST_DEPLOY_SA_EMAIL,
} from '../test/google';
import { scriptedDatabase } from '../test/recording';
import {
  createDbLiveSessionProvider,
  type LiveSessionProvider,
  noLiveSessions,
} from './live-sessions';

// The live-session lock of the deploy (spec 2.8): the contract the workflow depends on, and above
// all WHO may ask. Signatures and claims are real (see `test/google.ts`); only the network is not.

const URL_PATH = '/internal/live-sessions';
const SOMEONE_ELSE = 'someone.else@example.com';

let google: FakeGoogleKeys;
beforeAll(async () => {
  google = await sharedFakeGoogleKeys();
});

let testApp: TestApp | undefined;
afterEach(async () => {
  await testApp?.close();
  testApp = undefined;
});

interface StartOptions {
  readonly env?: Record<string, string | undefined>;
  readonly jwks?: JWTVerifyGetKey;
  readonly liveSessions?: LiveSessionProvider;
}

async function startApp(options: StartOptions = {}): Promise<TestApp> {
  testApp = await createTestApp({
    env: { DEPLOY_SA_EMAIL: TEST_DEPLOY_SA_EMAIL, ...options.env },
    jwks: options.jwks ?? google.jwks,
    liveSessions: options.liveSessions,
  });
  return testApp;
}

/** What the deploy workflow sends: the ID token as a bearer token. */
async function ask(
  app: TestApp['app'],
  authorization?: string,
  headers: Record<string, string> = {},
): Promise<LightMyRequestResponse> {
  return await request(app, {
    url: URL_PATH,
    headers: { ...(authorization === undefined ? {} : { authorization }), ...headers },
  });
}

const bearer = (token: string) => `Bearer ${token}`;

function expectError(response: LightMyRequestResponse, status: number, error: string) {
  expect(response.statusCode).toBe(status);
  expect(ApiErrorSchema.parse(response.json()).error).toBe(error);
  // Whoever asks, and whatever the answer, nothing is cached on the way.
  expect(response.headers['cache-control']).toBe('no-store');
}

describe('the contract', () => {
  it('answers {"live": []} to the deploy service account, uncached', async () => {
    const { app } = await startApp();

    const response = await ask(app, bearer(await google.sign()));

    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toContain('application/json');
    expect(response.headers['cache-control']).toBe('no-store');
    expect(LiveSessionsResponseSchema.parse(response.json())).toEqual({ live: [] });
    expect(response.body).toBe('{"live":[]}');
  });

  it('is what the S0 provider says: no game sessions exist yet', async () => {
    await expect(noLiveSessions.listLive()).resolves.toEqual([]);
  });

  it('lists what the provider says is live, and only the ids (the S2 swaps the provider)', async () => {
    const rich = { id: 'session-1', title: 'a table name', players: ['somebody'] };
    const { app } = await startApp({
      liveSessions: { listLive: async () => [rich, { id: 'two' }] },
    });

    const response = await ask(app, bearer(await google.sign()));

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ live: [{ id: 'session-1' }, { id: 'two' }] });
  });

  it('asks the provider on every call: a session that starts is seen at once', async () => {
    let live: { id: string }[] = [];
    const { app } = await startApp({ liveSessions: { listLive: async () => live } });
    const authorization = bearer(await google.sign());

    expect((await ask(app, authorization)).json()).toEqual({ live: [] });
    live = [{ id: 'now-live' }];
    expect((await ask(app, authorization)).json()).toEqual({ live: [{ id: 'now-live' }] });
  });

  it('fails with a bare 500, and the gate blocks, when the provider fails', async () => {
    const { app, logLines } = await startApp({
      liveSessions: {
        listLive: async () => {
          throw new Error('connection to server at "10.0.0.5" refused');
        },
      },
    });

    const response = await ask(app, bearer(await google.sign()));

    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({ error: 'internal_server_error' });
    expect(response.body).not.toContain('10.0.0.5');
    expect(logLines.join('\n')).toContain('request failed');
  });

  it('fails with a bare 500 when the provider returns something that breaks the contract', async () => {
    const { app } = await startApp({
      liveSessions: { listLive: async () => [{ id: '' }] },
    });

    const response = await ask(app, bearer(await google.sign()));

    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({ error: 'internal_server_error' });
  });

  it('is reachable on the run.app host, where the deploy asks, without a redirect', async () => {
    const { app } = await startApp();

    const response = await app.inject({
      method: 'GET',
      url: URL_PATH,
      headers: {
        host: 'searud-abc123-uc.a.run.app',
        authorization: bearer(await google.sign()),
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.headers.location).toBeUndefined();
  });

  it('accepts the scheme in any letter case', async () => {
    const { app } = await startApp();
    const token = await google.sign();

    for (const scheme of ['Bearer', 'bearer', 'BEARER']) {
      expect((await ask(app, `${scheme} ${token}`)).statusCode, scheme).toBe(200);
    }
  });

  it('answers HEAD like GET, without a body', async () => {
    const { app } = await startApp();

    const response = await app.inject({
      method: 'HEAD',
      url: URL_PATH,
      headers: { host: 'searud.example.com', authorization: bearer(await google.sign()) },
    });

    expect(response.statusCode).toBe(200);
    expect(response.body).toBe('');
  });

  it('has no other methods: a POST is not an alternative way in', async () => {
    const { app } = await startApp();
    const authorization = bearer(await google.sign());

    // Without an Origin the CSRF check of the app already says 403; with the right one, the route
    // is simply not there.
    const withoutOrigin = await app.inject({
      method: 'POST',
      url: URL_PATH,
      headers: { host: 'searud.example.com', authorization },
    });
    const withOrigin = await app.inject({
      method: 'POST',
      url: URL_PATH,
      headers: { host: 'searud.example.com', authorization, origin: TEST_PUBLIC_URL },
    });

    expect(withoutOrigin.statusCode).toBe(403);
    expect(withOrigin.statusCode).toBe(404);
  });
});

describe('without a token that Google signed for the deploy', () => {
  it('answers 401 when there is no Authorization header, saying how to ask', async () => {
    const { app } = await startApp();

    const response = await ask(app);

    expectError(response, 401, 'unauthenticated');
    expect(response.headers['www-authenticate']).toBe('Bearer');
  });

  it.each([
    ['another scheme', 'Basic dXNlcjpwYXNz'],
    ['the token with no scheme', 'abc.def.ghi'],
    ['an empty bearer token', 'Bearer '],
    ['only the scheme', 'Bearer'],
    ['a token with a space inside', 'Bearer abc def'],
    ['a different word', 'Token abc.def.ghi'],
  ])('answers 401 for %s', async (_label, authorization) => {
    const { app } = await startApp();

    expectError(await ask(app, authorization), 401, 'unauthenticated');
  });

  it.each([
    ['not a JWT at all', 'not-a-token'],
    ['three empty parts', '..'],
    ['a JWT with garbage parts', 'aaaa.bbbb.cccc'],
    ['a truncated token', 'eyJhbGciOiJSUzI1NiJ9.eyJpc3MiOiJ4In0'],
  ])('answers 401 for a bearer token that is %s', async (_label, token) => {
    const { app } = await startApp();

    expectError(await ask(app, bearer(token)), 401, 'unauthenticated');
  });

  it('answers 401 to a logged-in browser: a session cookie is not the deploy', async () => {
    const { app } = await startApp();

    const response = await ask(app, undefined, { cookie: 'searud_sid=0123456789abcdef' });

    expectError(response, 401, 'unauthenticated');
  });

  it('does not take the token from the query string', async () => {
    const { app } = await startApp();
    const token = await google.sign();

    const response = await request(app, { url: `${URL_PATH}?access_token=${token}` });

    expectError(response, 401, 'unauthenticated');
  });

  it('answers 401 for a token signed by a key that is not Google’s (same key id, forged)', async () => {
    const { app } = await startApp();
    const forger = await createFakeGoogleKeys();

    expectError(await ask(app, bearer(await forger.sign())), 401, 'unauthenticated');
  });

  it('answers 401 for a token whose key id Google does not publish', async () => {
    const { app } = await startApp({ jwks: createLocalJWKSet({ keys: [] }) });

    expectError(await ask(app, bearer(await google.sign())), 401, 'unauthenticated');
  });

  it('answers 401 for an expired token', async () => {
    const { app } = await startApp();
    const past = Math.floor(Date.now() / 1000) - 3600;

    const token = await google.sign({ iat: past - 3600, exp: past });

    expectError(await ask(app, bearer(token)), 401, 'unauthenticated');
  });

  it('answers 401 for a token that never expires (Google always sets exp)', async () => {
    const { app } = await startApp();

    const token = await google.sign({ exp: undefined });

    expectError(await ask(app, bearer(token)), 401, 'unauthenticated');
  });

  it('answers 401 for a token minted for another audience', async () => {
    const { app } = await startApp();

    for (const aud of [
      'https://other.example.com',
      'https://searud-abc123-uc.a.run.app',
      `${TEST_PUBLIC_URL}/`,
      '32555940559.apps.googleusercontent.com',
    ]) {
      expectError(await ask(app, bearer(await google.sign({ aud }))), 401, 'unauthenticated');
    }
  });

  it('answers 401 for a token with no audience, and for one with the right audience among others', async () => {
    const { app } = await startApp();

    expectError(
      await ask(app, bearer(await google.sign({ aud: undefined }))),
      401,
      'unauthenticated',
    );
    // The audience is a list: the right one in it is enough, as the standard says.
    expect(
      (await ask(app, bearer(await google.sign({ aud: [TEST_PUBLIC_URL, 'x'] })))).statusCode,
    ).toBe(200);
  });

  it('answers 401 for a token issued by anyone but Google', async () => {
    const { app } = await startApp();

    for (const iss of [
      'https://evil.example.com',
      'accounts.google.com',
      'https://accounts.google.com/',
    ]) {
      expectError(await ask(app, bearer(await google.sign({ iss }))), 401, 'unauthenticated');
    }
    expectError(
      await ask(app, bearer(await google.sign({ iss: undefined }))),
      401,
      'unauthenticated',
    );
  });

  it('answers 401 for a token with another algorithm (HS256 with a made-up secret, and none)', async () => {
    const { app } = await startApp();
    const claims = {
      iss: 'https://accounts.google.com',
      aud: TEST_PUBLIC_URL,
      email: TEST_DEPLOY_SA_EMAIL,
      email_verified: true,
    };

    const hs256 = await new SignJWT(claims)
      .setProtectedHeader({ alg: 'HS256', kid: 'test-google-key' })
      .setExpirationTime('10m')
      .sign(new TextEncoder().encode('0123456789abcdef0123456789abcdef'));
    const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const unsigned = `${encode({ alg: 'none', typ: 'JWT' })}.${encode({ ...claims, exp: 4_000_000_000 })}.`;

    expectError(await ask(app, bearer(hs256)), 401, 'unauthenticated');
    expectError(await ask(app, bearer(unsigned)), 401, 'unauthenticated');
  });

  it('never says why in the body: the reason goes to the logs, as a code', async () => {
    const { app, logs } = await startApp();

    const response = await ask(
      app,
      bearer(await google.sign({ aud: 'https://other.example.com' })),
    );

    expect(response.json()).toEqual({
      error: 'unauthenticated',
      message: 'The token is not valid',
    });
    expect(logs()).toContainEqual(
      expect.objectContaining({
        severity: 'WARNING',
        message: 'internal.denied',
        reason: 'ERR_JWT_CLAIM_VALIDATION_FAILED (aud)',
      }),
    );
  });
});

describe('with a good token that is not the deploy service account', () => {
  it('answers 403 to anybody else with a Google account (they can mint a token for this audience too)', async () => {
    const { app } = await startApp();

    const response = await ask(app, bearer(await google.sign({ email: SOMEONE_ELSE })));

    expectError(response, 403, 'forbidden');
    expect(response.headers['www-authenticate']).toBeUndefined();
  });

  it('answers 403 to a look-alike of the deploy service account', async () => {
    const { app } = await startApp();
    const [local, domain] = TEST_DEPLOY_SA_EMAIL.split('@');

    for (const email of [
      `${local}2@${domain}`,
      `x${local}@${domain}`,
      `${local}@other-project.iam.gserviceaccount.com`,
      `${local}@${domain}.evil.example.com`,
      `${local}+x@${domain}`,
      `${local} @${domain}`,
    ]) {
      expectError(await ask(app, bearer(await google.sign({ email }))), 403, 'forbidden');
    }
  });

  it('answers 403 when the e-mail is not verified, even if it is the right one', async () => {
    const { app } = await startApp();

    for (const verified of [false, 'true', 1, null, undefined]) {
      const token = await google.sign({ email_verified: verified });

      expectError(await ask(app, bearer(token)), 403, 'forbidden');
    }
  });

  it('answers 403 when the token carries no e-mail, or one that is not text', async () => {
    const { app } = await startApp();

    for (const email of [
      undefined,
      null,
      42,
      [TEST_DEPLOY_SA_EMAIL],
      { email: TEST_DEPLOY_SA_EMAIL },
    ]) {
      expectError(await ask(app, bearer(await google.sign({ email }))), 403, 'forbidden');
    }
  });

  it('compares the e-mail ignoring case and surrounding spaces, as the login does', async () => {
    const { app } = await startApp({
      env: { DEPLOY_SA_EMAIL: TEST_DEPLOY_SA_EMAIL.toUpperCase() },
    });

    expect((await ask(app, bearer(await google.sign()))).statusCode).toBe(200);
    expect(
      (
        await ask(
          app,
          bearer(await google.sign({ email: ` ${TEST_DEPLOY_SA_EMAIL.toUpperCase()} ` })),
        )
      ).statusCode,
    ).toBe(200);
  });

  it('logs the reason as a code, never the token or an e-mail', async () => {
    const { app, logLines, logs } = await startApp();
    const token = await google.sign({ email: SOMEONE_ELSE });

    await ask(app, bearer(token));

    expect(logs()).toContainEqual(
      expect.objectContaining({
        severity: 'WARNING',
        message: 'internal.denied',
        reason: 'wrong_identity',
      }),
    );
    const everything = logLines.join('\n');
    expect(everything).not.toContain(token);
    expect(everything).not.toContain(SOMEONE_ELSE);
    expect(everything).not.toContain('someone.else');
    expect(everything).not.toContain(TEST_DEPLOY_SA_EMAIL);
  });
});

describe('when Google cannot be asked', () => {
  it('answers a bare 500, not a 401, so the gate retries: the keys could not be fetched', async () => {
    const unreachable: JWTVerifyGetKey = async () => {
      throw new errors.JWKSTimeout();
    };
    const { app } = await startApp({ jwks: unreachable });

    const response = await ask(app, bearer(await google.sign()));

    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({ error: 'internal_server_error' });
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('answers a bare 500 for any other failure of the key lookup', async () => {
    const broken: JWTVerifyGetKey = async () => {
      throw new TypeError('fetch failed');
    };
    const { app } = await startApp({ jwks: broken });

    const response = await ask(app, bearer(await google.sign()));

    expect(response.statusCode).toBe(500);
  });
});

describe('without DEPLOY_SA_EMAIL', () => {
  it('answers 503 to everybody, even to a token that would otherwise be good', async () => {
    const { app } = await startApp({ env: { DEPLOY_SA_EMAIL: undefined } });

    for (const authorization of [undefined, 'Bearer nonsense', bearer(await google.sign())]) {
      expectError(await ask(app, authorization), 503, 'service_unavailable');
    }
  });

  it('lets the app start: only this route is affected', async () => {
    const { app } = await startApp({ env: { DEPLOY_SA_EMAIL: undefined } });

    expect((await request(app, { url: '/health' })).statusCode).toBe(200);
  });
});

describe('createDbLiveSessionProvider (S2 default in buildApp)', () => {
  it('queries game_sessions where status = live ordered by started_at ASC, id ASC when database is provided', async () => {
    const firstId = '11111111-1111-4111-8111-111111111111';
    const secondId = '22222222-2222-4222-8222-222222222222';
    const scripted = scriptedDatabase(() => [[firstId], [secondId]]);
    testApp = await createTestApp({
      database: scripted.database,
      env: { DEPLOY_SA_EMAIL: TEST_DEPLOY_SA_EMAIL },
      jwks: google.jwks,
    });

    const response = await ask(testApp.app, bearer(await google.sign()));

    expect(response.statusCode).toBe(200);
    expect(LiveSessionsResponseSchema.parse(response.json())).toEqual({
      live: [{ id: firstId }, { id: secondId }],
    });
    expect(scripted.queries).toHaveLength(1);
    expect(scripted.queries[0]?.sql).toBe(
      'select "id" from "game_sessions" where "game_sessions"."status" = $1 order by "game_sessions"."started_at" asc, "game_sessions"."id" asc',
    );
    expect(scripted.queries[0]?.params).toEqual(['live']);
  });

  it('can also be called directly against an Executor', async () => {
    const scripted = scriptedDatabase(() => []);
    const provider = createDbLiveSessionProvider(scripted.database.orm);

    await expect(provider.listLive()).resolves.toEqual([]);
    expect(scripted.queries[0]?.params).toEqual(['live']);
  });
});
