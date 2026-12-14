import { createHash } from 'node:crypto';
import { generateKeyPair, SignJWT } from 'jose';
import * as client from 'openid-client';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  createGoogleOidcClient,
  decodePending,
  encodePending,
  type OidcPending,
  sanitizeReturnTo,
} from './oidc';

// The real OIDC client, against a Google that lives in this file: the provider configuration is
// built by hand and its token endpoint is a function (`customFetch`), so nothing leaves the
// process. What is verified here is what `openid-client` is asked to do and what comes back out.

const ISSUER = 'https://idp.example.com';
const CLIENT_ID = 'test-client-id';
const CLIENT_SECRET = 'test-client-secret';
const REDIRECT_URI = 'https://searud.example.com/auth/callback';

type Claims = Record<string, unknown>;

interface TokenRequest {
  readonly url: string;
  readonly form: URLSearchParams;
}

let signingKey: CryptoKey;
beforeAll(async () => {
  ({ privateKey: signingKey } = await generateKeyPair('RS256'));
});

/** An ID token as the provider would sign it; `claims` may override or add anything. */
async function signIdToken(claims: Claims): Promise<string> {
  const { iss = ISSUER, aud = CLIENT_ID, sub = 'sub-1', ...rest } = claims;
  return await new SignJWT(rest)
    .setProtectedHeader({ alg: 'RS256' })
    .setIssuer(String(iss))
    .setAudience(String(aud))
    .setSubject(String(sub))
    .setIssuedAt()
    .setExpirationTime('10m')
    .sign(signingKey);
}

interface Provider {
  readonly configuration: client.Configuration;
  /** What the app sent to the token endpoint. */
  readonly tokenRequests: TokenRequest[];
}

/** A provider whose token endpoint answers with `respond()` (a token response, or an error). */
function provider(respond: () => Promise<Response>): Provider {
  const tokenRequests: TokenRequest[] = [];
  const configuration = new client.Configuration(
    {
      issuer: ISSUER,
      authorization_endpoint: `${ISSUER}/authorize`,
      token_endpoint: `${ISSUER}/token`,
      jwks_uri: `${ISSUER}/jwks`,
    },
    CLIENT_ID,
    CLIENT_SECRET,
  );
  configuration[client.customFetch] = async (url, options) => {
    tokenRequests.push({ url, form: new URLSearchParams(String(options.body)) });
    return await respond();
  };
  return { configuration, tokenRequests };
}

function tokenResponse(idToken: string): Response {
  return Response.json({ access_token: 'access-token', token_type: 'Bearer', id_token: idToken });
}

function oidcFor(configuration: client.Configuration) {
  return createGoogleOidcClient({
    clientId: CLIENT_ID,
    clientSecret: CLIENT_SECRET,
    redirectUri: REDIRECT_URI,
    loadConfiguration: async () => configuration,
  });
}

/** The callback URL Google would send the browser to. */
function callbackUrl(query: Record<string, string>): URL {
  const url = new URL(REDIRECT_URI);
  url.search = new URLSearchParams(query).toString();
  return url;
}

/**
 * Why `openid-client` turned an exchange down: its `code` names the check that failed and the
 * `cause` says which claim or parameter. A bare "it threw" would also pass for a typo in a test.
 */
async function rejectionOf(
  exchange: Promise<unknown>,
): Promise<{ readonly code: string | undefined; readonly cause: string }> {
  try {
    await exchange;
  } catch (error) {
    // Both `ClientError` and the errors of the HTTP layer below it carry a string `code`.
    const code = error instanceof Error && 'code' in error ? error.code : undefined;
    return {
      code: typeof code === 'string' ? code : undefined,
      cause: error instanceof Error && error.cause instanceof Error ? error.cause.message : '',
    };
  }
  throw new Error('the exchange was accepted');
}

describe('buildLoginRedirect', () => {
  it('builds the authorization URL with PKCE S256, state, nonce and the account chooser', async () => {
    const oidc = oidcFor(provider(async () => Response.error()).configuration);

    const { url, pending } = await oidc.buildLoginRedirect();

    expect(`${url.origin}${url.pathname}`).toBe(`${ISSUER}/authorize`);
    const query = url.searchParams;
    expect(query.get('client_id')).toBe(CLIENT_ID);
    expect(query.get('response_type')).toBe('code');
    expect(query.get('redirect_uri')).toBe(REDIRECT_URI);
    expect(query.get('scope')).toBe('openid email profile');
    expect(query.get('state')).toBe(pending.state);
    expect(query.get('nonce')).toBe(pending.nonce);
    expect(query.get('prompt')).toBe('select_account');
    expect(query.get('code_challenge_method')).toBe('S256');
    expect(query.get('code_challenge')).toBe(
      createHash('sha256').update(pending.codeVerifier).digest('base64url'),
    );
  });

  it('never sends the verifier or the client secret to the browser', async () => {
    const oidc = oidcFor(provider(async () => Response.error()).configuration);

    const { url, pending } = await oidc.buildLoginRedirect();

    expect(url.href).not.toContain(pending.codeVerifier);
    expect(url.href).not.toContain(CLIENT_SECRET);
  });

  it('uses fresh, long, different secrets for every login', async () => {
    const oidc = oidcFor(provider(async () => Response.error()).configuration);

    const first = (await oidc.buildLoginRedirect()).pending;
    const second = (await oidc.buildLoginRedirect()).pending;

    for (const secret of [first.state, first.nonce, first.codeVerifier]) {
      expect(secret.length).toBeGreaterThanOrEqual(43);
    }
    expect(first.state).not.toBe(second.state);
    expect(first.nonce).not.toBe(second.nonce);
    expect(first.codeVerifier).not.toBe(second.codeVerifier);
    expect(new Set([first.state, first.nonce, first.codeVerifier]).size).toBe(3);
  });
});

describe('discovery', () => {
  it('happens once, at the first use, not when the client is created', async () => {
    let loads = 0;
    const { configuration } = provider(async () => Response.error());
    const oidc = createGoogleOidcClient({
      clientId: CLIENT_ID,
      clientSecret: CLIENT_SECRET,
      redirectUri: REDIRECT_URI,
      loadConfiguration: async () => {
        loads += 1;
        return configuration;
      },
    });
    expect(loads).toBe(0);

    await oidc.buildLoginRedirect();
    await oidc.buildLoginRedirect();

    expect(loads).toBe(1);
  });

  it('is retried on the next request after a failure', async () => {
    let loads = 0;
    const { configuration } = provider(async () => Response.error());
    const oidc = createGoogleOidcClient({
      clientId: CLIENT_ID,
      clientSecret: CLIENT_SECRET,
      redirectUri: REDIRECT_URI,
      loadConfiguration: async () => {
        loads += 1;
        if (loads === 1) throw new Error('google is unreachable');
        return configuration;
      },
    });

    await expect(oidc.buildLoginRedirect()).rejects.toThrow('google is unreachable');
    const retried = await oidc.buildLoginRedirect();

    expect(retried.url.searchParams.get('client_id')).toBe(CLIENT_ID);
    expect(loads).toBe(2);
  });
});

describe('exchange', () => {
  /** A login that already started: the pending secrets and a provider that issues `claims`. */
  async function startedLogin(claims: (pending: OidcPending) => Promise<Claims> | Claims) {
    let issued: Promise<string> | undefined;
    const { configuration, tokenRequests } = provider(async () => {
      if (issued === undefined) throw new Error('no token was prepared');
      return tokenResponse(await issued);
    });
    const oidc = oidcFor(configuration);
    const { pending } = await oidc.buildLoginRedirect();
    issued = Promise.resolve(claims(pending)).then(signIdToken);
    return { oidc, pending, tokenRequests };
  }

  const goodClaims = (pending: OidcPending): Claims => ({
    nonce: pending.nonce,
    email: 'dev@example.com',
    email_verified: true,
    name: 'Dev One',
  });

  it('trades the code, proving the PKCE verifier and the client secret, and returns the identity', async () => {
    const { oidc, pending, tokenRequests } = await startedLogin(goodClaims);

    const identity = await oidc.exchange(
      callbackUrl({ code: 'code-from-google', state: pending.state }),
      pending,
    );

    expect(identity).toEqual({
      subject: 'sub-1',
      email: 'dev@example.com',
      emailVerified: true,
      name: 'Dev One',
    });
    expect(tokenRequests).toHaveLength(1);
    const [request] = tokenRequests;
    expect(request?.url).toBe(`${ISSUER}/token`);
    expect(Object.fromEntries(request?.form ?? [])).toMatchObject({
      grant_type: 'authorization_code',
      code: 'code-from-google',
      // The token request carries the very URI of the authorization request, without the query.
      redirect_uri: REDIRECT_URI,
      code_verifier: pending.codeVerifier,
      client_id: CLIENT_ID,
      client_secret: CLIENT_SECRET,
    });
  });

  it('reports an e-mail that Google did not verify as not verified', async () => {
    const { oidc, pending } = await startedLogin((p) => ({
      ...goodClaims(p),
      email_verified: false,
    }));

    const identity = await oidc.exchange(callbackUrl({ code: 'c', state: pending.state }), pending);

    expect(identity.emailVerified).toBe(false);
  });

  it('trusts only the boolean true for email_verified, not the string "true"', async () => {
    const { oidc, pending } = await startedLogin((p) => ({
      ...goodClaims(p),
      email_verified: 'true',
    }));

    const identity = await oidc.exchange(callbackUrl({ code: 'c', state: pending.state }), pending);

    expect(identity.emailVerified).toBe(false);
  });

  it('leaves out what the token does not say: no e-mail, no verification, no name', async () => {
    const { oidc, pending } = await startedLogin((p) => ({ nonce: p.nonce, name: '   ' }));

    const identity = await oidc.exchange(callbackUrl({ code: 'c', state: pending.state }), pending);

    expect(identity).toEqual({
      subject: 'sub-1',
      email: undefined,
      emailVerified: false,
      name: null,
    });
  });

  it('rejects a callback whose state is not the one of this login, before any request', async () => {
    const { oidc, pending, tokenRequests } = await startedLogin(goodClaims);

    const rejection = await rejectionOf(
      oidc.exchange(callbackUrl({ code: 'c', state: 'someone-elses-state' }), pending),
    );

    expect(rejection).toEqual({
      code: 'OAUTH_INVALID_RESPONSE',
      cause: expect.stringContaining('"state"'),
    });
    expect(tokenRequests).toHaveLength(0);
  });

  it('rejects an ID token whose nonce is not the one of this login', async () => {
    const { oidc, pending } = await startedLogin((p) => ({ ...goodClaims(p), nonce: 'replayed' }));

    const rejection = await rejectionOf(
      oidc.exchange(callbackUrl({ code: 'c', state: pending.state }), pending),
    );

    expect(rejection).toEqual({
      code: 'OAUTH_JWT_CLAIM_COMPARISON_FAILED',
      cause: expect.stringContaining('"nonce"'),
    });
  });

  it('rejects an ID token that was issued for another client', async () => {
    const { oidc, pending } = await startedLogin((p) => ({
      ...goodClaims(p),
      aud: 'another-client',
    }));

    const rejection = await rejectionOf(
      oidc.exchange(callbackUrl({ code: 'c', state: pending.state }), pending),
    );

    expect(rejection).toEqual({
      code: 'OAUTH_JWT_CLAIM_COMPARISON_FAILED',
      cause: expect.stringContaining('"aud"'),
    });
  });

  it('rejects an ID token from another issuer', async () => {
    const { oidc, pending } = await startedLogin((p) => ({
      ...goodClaims(p),
      iss: 'https://evil.example.net',
    }));

    const rejection = await rejectionOf(
      oidc.exchange(callbackUrl({ code: 'c', state: pending.state }), pending),
    );

    expect(rejection).toEqual({
      code: 'OAUTH_JWT_CLAIM_COMPARISON_FAILED',
      cause: expect.stringContaining('"iss"'),
    });
  });

  it('rejects an authorization error answer, without calling the token endpoint', async () => {
    const { oidc, pending, tokenRequests } = await startedLogin(goodClaims);

    const rejection = await rejectionOf(
      oidc.exchange(callbackUrl({ error: 'server_error', state: pending.state }), pending),
    );

    expect(rejection.code).toBe('OAUTH_AUTHORIZATION_RESPONSE_ERROR');
    expect(tokenRequests).toHaveLength(0);
  });

  it('rejects when the token endpoint refuses the code', async () => {
    const { configuration } = provider(async () =>
      Response.json({ error: 'invalid_grant', error_description: 'Bad Request' }, { status: 400 }),
    );
    const oidc = oidcFor(configuration);
    const { pending } = await oidc.buildLoginRedirect();

    const rejection = await rejectionOf(
      oidc.exchange(callbackUrl({ code: 'used-twice', state: pending.state }), pending),
    );

    expect(rejection.code).toBe('OAUTH_RESPONSE_BODY_ERROR');
  });

  it('rejects when the token response has no ID token', async () => {
    const { configuration } = provider(async () =>
      Response.json({ access_token: 'access-token', token_type: 'Bearer' }),
    );
    const oidc = oidcFor(configuration);
    const { pending } = await oidc.buildLoginRedirect();

    const rejection = await rejectionOf(
      oidc.exchange(callbackUrl({ code: 'c', state: pending.state }), pending),
    );

    expect(rejection).toEqual({
      code: 'OAUTH_INVALID_RESPONSE',
      cause: expect.stringContaining('id_token'),
    });
  });
});

describe('the pending login in the flow cookie', () => {
  const pending: OidcPending = { state: 'state-1', nonce: 'nonce-1', codeVerifier: 'verifier-1' };

  it('round-trips', () => {
    expect(decodePending(encodePending(pending))).toEqual(pending);
  });

  it('is safe to put in a cookie value', () => {
    expect(encodePending(pending)).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it('is undefined for anything the app did not write', () => {
    const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
    for (const value of [
      '',
      'not base64 json!',
      Buffer.from('plain text').toString('base64url'),
      encode(null),
      encode('a string'),
      encode({}),
      encode({ state: 's', nonce: 'n' }),
      encode({ state: 's', nonce: 'n', codeVerifier: '' }),
      encode({ state: 's', nonce: 'n', codeVerifier: 7 }),
    ]) {
      expect(decodePending(value), value).toBeUndefined();
    }
  });

  it('round-trips with a valid returnTo', () => {
    const withReturnTo: OidcPending = {
      ...pending,
      returnTo: '/convite/AbCdEfGh01234567_-',
    };

    expect(decodePending(encodePending(withReturnTo))).toEqual(withReturnTo);
  });

  it('rejects a pending payload carrying an unsafe returnTo', () => {
    const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
    for (const returnTo of [
      '',
      '/',
      '/campanhas',
      '/convite/too-short',
      '/convite/../../secret-path-12345',
      'https://evil.example.com/convite/AbCdEfGh01234567',
      '//evil.example.com/convite/AbCdEfGh01234567',
      '/convite/AbCdEfGh01234567?next=https://evil.example.com',
      '/convite/AbCdEfGh01234567#frag',
      123,
    ]) {
      expect(decodePending(encode({ ...pending, returnTo })), String(returnTo)).toBeUndefined();
    }
  });

  it('ignores extra fields', () => {
    const value = Buffer.from(JSON.stringify({ ...pending, extra: 'ignored' })).toString(
      'base64url',
    );

    expect(decodePending(value)).toEqual(pending);
  });
});

describe('sanitizeReturnTo', () => {
  it('accepts valid /convite/<code> paths of length 16..64', () => {
    const min = `/convite/${'a'.repeat(16)}`;
    const typical = '/convite/AbCdEf0123456789_-xY';
    const max = `/convite/${'Z'.repeat(64)}`;

    expect(sanitizeReturnTo(min)).toBe(min);
    expect(sanitizeReturnTo(typical)).toBe(typical);
    expect(sanitizeReturnTo(max)).toBe(max);
  });

  it('rejects anything outside /convite/<16..64 url-safe chars>', () => {
    for (const value of [
      undefined,
      null,
      123,
      ['/convite/AbCdEf0123456789'],
      '',
      '/',
      '/campanhas',
      '/opcoes',
      `/convite/${'a'.repeat(15)}`,
      `/convite/${'a'.repeat(65)}`,
      '/convite/AbCdEf0123456789/extra',
      '/convite/../../etc/passwd123456',
      '/convite/AbCdEf0123456789?foo=bar',
      '/convite/AbCdEf0123456789#hash',
      '/convite/AbCdEf01234567 89',
      'https://evil.example.com',
      'https://evil.example.com/convite/AbCdEf0123456789',
      '//evil.example.com/convite/AbCdEf0123456789',
      '///convite/AbCdEf0123456789',
      '\\convite\\AbCdEf0123456789',
    ]) {
      expect(sanitizeReturnTo(value), String(value)).toBeUndefined();
    }
  });
});
