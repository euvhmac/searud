// The two cookies of the login (spec 2.4):
//   - the session cookie: the opaque session token, valid for 30 days;
//   - the flow cookie: state, nonce and PKCE verifier of ONE login attempt, signed, 10 minutes.
//
// In production both carry the `__Host-` prefix, which makes the browser insist on `Secure`,
// `Path=/` and no `Domain`. In development and in tests the prefix and `Secure` are off (Safari
// rejects `Secure` over http://localhost). `secure` follows NODE_ENV and is never `'auto'`:
// behind the Cloud Run front end the request reaches the app as plain http.
//
// `SameSite=Lax` is required, not a preference: Google sends the browser back to
// /auth/callback with a top-level GET from another site, and a Strict cookie would not travel.

export interface CookieAttributes {
  readonly httpOnly: true;
  readonly secure: boolean;
  readonly sameSite: 'lax';
  readonly path: '/';
}

export interface AuthCookies {
  readonly sessionName: string;
  readonly flowName: string;
  /** Attributes of every cookie here. Clearing a cookie needs the same ones to be accepted. */
  readonly attributes: CookieAttributes;
}

/** How long a login attempt may take, from /auth/login to /auth/callback. */
export const FLOW_COOKIE_MAX_AGE_SECONDS = 600;

export function authCookies(isProduction: boolean): AuthCookies {
  const prefix = isProduction ? '__Host-' : '';
  return {
    sessionName: `${prefix}searud_sid`,
    flowName: `${prefix}searud_oidc`,
    attributes: { httpOnly: true, secure: isProduction, sameSite: 'lax', path: '/' },
  };
}
