import * as client from 'openid-client';
import { z } from 'zod';

// Login with Google by OpenID Connect, authorization code flow with PKCE (spec 2.4).
// `openid-client` v6 (functional API) does the protocol: it builds the authorization URL, trades
// the code for tokens, and checks `state`, `nonce`, the PKCE verifier and the claims of the ID
// token (issuer, audience, expiry). It does not check the signature of the ID token, and it need
// not: the token comes straight from Google's token endpoint over TLS, which OpenID Connect Core
// 3.1.3.7 accepts in place of the signature. Everything else sits behind the `OidcClient`
// interface, so the routes and their tests never touch the network: tests inject a fake,
// `main.ts` the real one.

/** Google's issuer. Discovery reads the endpoints from `<issuer>/.well-known/openid-configuration`. */
export const GOOGLE_ISSUER = 'https://accounts.google.com';

/** `openid` gives the ID token; `email` the address and `email_verified`; `profile` the name. */
export const OIDC_SCOPE = 'openid email profile';

/** Allowed post-login redirect paths (S1 DP-02, R06): shareable invite links only. */
export const SAFE_RETURN_TO_PATTERN = /^\/convite\/[A-Za-z0-9_-]{16,64}$/;

/**
 * Validates a post-login `returnTo` path. Accepts only `/convite/<code>` with a 16..64-character
 * URL-safe code; anything else becomes `undefined` so the callback falls back to `/`.
 */
export function sanitizeReturnTo(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  return SAFE_RETURN_TO_PATTERN.test(value) ? value : undefined;
}

/**
 * The secrets of ONE login attempt. They travel in the signed flow cookie from /auth/login to
 * /auth/callback, so the server keeps no state between the two requests.
 */
export interface OidcPending {
  /** Ties the callback to the browser that started the login (CSRF). */
  readonly state: string;
  /** Ties the ID token to this login (replay). */
  readonly nonce: string;
  /** The PKCE secret; Google only saw its SHA-256 until the token request. */
  readonly codeVerifier: string;
  /** Optional validated path to redirect to after login (only `/convite/<code>`). */
  readonly returnTo?: string;
}

export interface OidcLoginRedirect {
  /** Where to send the browser: Google's consent screen. */
  readonly url: URL;
  readonly pending: OidcPending;
}

/** What the ID token says about the person: only the claims the login uses. */
export interface OidcIdentity {
  /** `sub`: the stable Google account id. */
  readonly subject: string;
  readonly email: string | undefined;
  /** True only when Google sent `email_verified` as the boolean `true`. */
  readonly emailVerified: boolean;
  readonly name: string | null;
}

export interface OidcClient {
  /** Starts a login: fresh `state`, `nonce` and PKCE verifier, and the URL of the consent screen. */
  buildLoginRedirect(): Promise<OidcLoginRedirect>;
  /**
   * Finishes a login: checks the callback against `pending`, trades the code for tokens and
   * returns the identity in the ID token. `callbackUrl` is the redirect URI with the query
   * string Google appended. Rejects when anything is wrong (the message goes to the logs only).
   */
  exchange(callbackUrl: URL, pending: OidcPending): Promise<OidcIdentity>;
}

const pendingSchema = z.object({
  state: z.string().min(1),
  nonce: z.string().min(1),
  codeVerifier: z.string().min(1),
  returnTo: z.string().regex(SAFE_RETURN_TO_PATTERN).optional(),
});

/** The text that goes (signed) into the flow cookie. */
export function encodePending(pending: OidcPending): string {
  return Buffer.from(JSON.stringify(pending)).toString('base64url');
}

/** The inverse of `encodePending`; undefined for anything that is not exactly what it writes. */
export function decodePending(value: string): OidcPending | undefined {
  try {
    const parsed = pendingSchema.safeParse(JSON.parse(Buffer.from(value, 'base64url').toString()));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

export interface GoogleOidcOptions {
  readonly clientId: string;
  readonly clientSecret: string;
  /** `PUBLIC_URL` + `/auth/callback`: the URI registered at Google and sent in both requests. */
  readonly redirectUri: string;
  /** For tests: where the provider configuration comes from. Defaults to Google's discovery. */
  readonly loadConfiguration?: () => Promise<client.Configuration>;
}

function textClaim(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value : undefined;
}

export function createGoogleOidcClient(options: GoogleOidcOptions): OidcClient {
  const { clientId, clientSecret, redirectUri } = options;
  const load =
    options.loadConfiguration ??
    (() => client.discovery(new URL(GOOGLE_ISSUER), clientId, clientSecret));

  // Discovery is an HTTP call, so it waits for the first login instead of slowing the start, and
  // it is done once per process. A failure is forgotten: the next request tries again (spec 2.4).
  let loading: Promise<client.Configuration> | undefined;
  const configuration = (): Promise<client.Configuration> => {
    loading ??= load().catch((error: unknown) => {
      loading = undefined;
      throw error;
    });
    return loading;
  };

  return {
    async buildLoginRedirect() {
      const config = await configuration();
      const pending: OidcPending = {
        state: client.randomState(),
        nonce: client.randomNonce(),
        codeVerifier: client.randomPKCECodeVerifier(),
      };
      const url = client.buildAuthorizationUrl(config, {
        redirect_uri: redirectUri,
        scope: OIDC_SCOPE,
        state: pending.state,
        nonce: pending.nonce,
        code_challenge: await client.calculatePKCECodeChallenge(pending.codeVerifier),
        code_challenge_method: 'S256',
        // Always show the account chooser: friends have several Google accounts.
        prompt: 'select_account',
      });
      return { url, pending };
    },

    async exchange(callbackUrl, pending) {
      const config = await configuration();
      const tokens = await client.authorizationCodeGrant(config, callbackUrl, {
        pkceCodeVerifier: pending.codeVerifier,
        expectedState: pending.state,
        expectedNonce: pending.nonce,
      });
      const claims = tokens.claims();
      if (claims === undefined) throw new Error('the token response has no ID token');

      return {
        subject: claims.sub,
        email: textClaim(claims.email),
        // Strictly the boolean: a string "true" is not what Google sends, so it is not trusted.
        emailVerified: claims.email_verified === true,
        name: textClaim(claims.name) ?? null,
      };
    },
  };
}
