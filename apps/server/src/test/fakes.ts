import type { OidcClient, OidcIdentity, OidcLoginRedirect, OidcPending } from '../auth/oidc';

// Fakes for the things the app reaches over the network, so no test ever calls Google.

/**
 * An `OidcClient` that behaves like a Google that always says what the test told it to say.
 * Set `identity` (or `exchangeError`) before the callback; `logins` and `exchanges` record what the
 * app asked, so a test can also prove that something was NOT asked.
 */
export class FakeOidc implements OidcClient {
  /** What the next successful `exchange` returns. */
  identity: OidcIdentity = {
    subject: 'google-sub-1',
    email: 'dev@example.com',
    emailVerified: true,
    name: 'Dev One',
  };
  /** Makes `buildLoginRedirect` reject, as if Google's discovery document could not be read. */
  loginError: Error | undefined;
  /** Makes `exchange` reject, as if Google refused the code or the ID token did not check out. */
  exchangeError: Error | undefined;
  readonly logins: OidcLoginRedirect[] = [];
  readonly exchanges: { readonly callbackUrl: URL; readonly pending: OidcPending }[] = [];

  private readonly redirectUri: string;

  constructor(redirectUri: string) {
    this.redirectUri = redirectUri;
  }

  async buildLoginRedirect(): Promise<OidcLoginRedirect> {
    if (this.loginError !== undefined) throw this.loginError;

    const n = this.logins.length + 1;
    const pending: OidcPending = {
      state: `state-${n}`,
      nonce: `nonce-${n}`,
      codeVerifier: `verifier-${n}-${'v'.repeat(30)}`,
    };
    const url = new URL('https://accounts.example.com/o/oauth2/v2/auth');
    url.search = new URLSearchParams({
      client_id: 'test-client-id',
      redirect_uri: this.redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state: pending.state,
      nonce: pending.nonce,
      code_challenge: `challenge-of-${pending.codeVerifier}`,
      code_challenge_method: 'S256',
      prompt: 'select_account',
    }).toString();

    const login = { url, pending };
    this.logins.push(login);
    return login;
  }

  async exchange(callbackUrl: URL, pending: OidcPending): Promise<OidcIdentity> {
    this.exchanges.push({ callbackUrl, pending });
    if (this.exchangeError !== undefined) throw this.exchangeError;
    // What the real client gets from openid-client: it rejects a callback that is not the answer
    // to this very login.
    if (callbackUrl.searchParams.get('state') !== pending.state) {
      throw new Error('unexpected "state" authorization response parameter value');
    }
    if (!callbackUrl.searchParams.has('code')) throw new Error('no authorization code');
    return this.identity;
  }
}

/** A clock that only moves when the test says so. */
export class TestClock {
  private current: Date;

  constructor(start: Date = new Date('2026-12-13T12:00:00.000Z')) {
    this.current = start;
  }

  /** Pass it as the app's `now`. */
  readonly now = (): Date => new Date(this.current);

  advance(milliseconds: number): void {
    this.current = new Date(this.current.getTime() + milliseconds);
  }
}

export const MINUTE_MS = 60 * 1000;
export const DAY_MS = 24 * 60 * MINUTE_MS;
