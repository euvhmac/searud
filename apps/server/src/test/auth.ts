import { createHmac } from 'node:crypto';
import type { LightMyRequestResponse } from 'fastify';
import { encodePending, type OidcPending } from '../auth/oidc';
import { request, TEST_COOKIE_SECRET, TEST_PUBLIC_URL, type TestApp } from './app';

// Helpers for the tests of the login. They play the part of the browser: keep the cookies the
// server sets and send them back, follow the redirects by hand. Each test then reads like the
// story of one person logging in.

/** Names of the cookies outside production (no `__Host-` prefix). */
export const DEV_COOKIES = { flow: 'searud_oidc', session: 'searud_sid' } as const;
/** Names of the cookies in production. */
export const PROD_COOKIES = { flow: '__Host-searud_oidc', session: '__Host-searud_sid' } as const;

export interface CookieNames {
  readonly flow: string;
  readonly session: string;
}

/** What a POST made by our own page carries. */
export const OWN_ORIGIN = { origin: TEST_PUBLIC_URL } as const;

/** The environment of an app that runs as in production (the database is still unreachable). */
export const PRODUCTION_ENV = {
  NODE_ENV: 'production',
  DB_HOST: '127.0.0.1',
  DB_PORT: '1',
  DB_NAME: 'searud',
  DB_USER: 'searud',
  DB_PASSWORD: 'not-used-in-tests',
} as const;

export interface SetCookie {
  readonly name: string;
  /** The value exactly as sent (percent-encoded): what the browser sends back. */
  readonly value: string;
  /** Attribute names in lowercase; `true` for the ones without a value (`httponly`, `secure`). */
  readonly attributes: ReadonlyMap<string, string | true>;
  readonly raw: string;
}

function setCookieHeaders(response: LightMyRequestResponse): string[] {
  const header = response.headers['set-cookie'];
  if (header === undefined) return [];
  return Array.isArray(header) ? header : [header];
}

function parseSetCookie(raw: string): SetCookie {
  const [pair = '', ...rest] = raw.split(';').map((part) => part.trim());
  const separator = pair.indexOf('=');
  const attributes = new Map<string, string | true>();
  for (const part of rest) {
    const equals = part.indexOf('=');
    if (equals === -1) attributes.set(part.toLowerCase(), true);
    else attributes.set(part.slice(0, equals).toLowerCase(), part.slice(equals + 1));
  }
  return { name: pair.slice(0, separator), value: pair.slice(separator + 1), attributes, raw };
}

/** Every cookie the response sets. */
export function setCookies(response: LightMyRequestResponse): SetCookie[] {
  return setCookieHeaders(response).map(parseSetCookie);
}

/** The `Set-Cookie` of the cookie called `name`; undefined when the response does not set it. */
export function setCookieOf(response: LightMyRequestResponse, name: string): SetCookie | undefined {
  return setCookies(response).find((cookie) => cookie.name === name);
}

/** `name=value`, ready to go into a `cookie` request header, or undefined. */
export function cookiePair(response: LightMyRequestResponse, name: string): string | undefined {
  const cookie = setCookieOf(response, name);
  return cookie === undefined ? undefined : `${cookie.name}=${cookie.value}`;
}

/** True when the response tells the browser to delete the cookie called `name`. */
export function clearsCookie(response: LightMyRequestResponse, name: string): boolean {
  const cookie = setCookieOf(response, name);
  if (cookie === undefined || cookie.value !== '') return false;
  const expires = cookie.attributes.get('expires');
  return (
    cookie.attributes.get('max-age') === '0' &&
    typeof expires === 'string' &&
    new Date(expires).getTime() < Date.now()
  );
}

/** What `@fastify/cookie` writes for a signed cookie: the value, a dot, its HMAC-SHA256. */
export function signCookieValue(value: string, secret: string = TEST_COOKIE_SECRET): string {
  const signature = createHmac('sha256', secret).update(value).digest('base64').replace(/=/g, '');
  return encodeURIComponent(`${value}.${signature}`);
}

/** The flow cookie of a login that Google has not answered yet, as the browser would send it. */
export function flowCookieFor(
  pending: OidcPending,
  options: { readonly name?: string; readonly secret?: string } = {},
): string {
  const { name = DEV_COOKIES.flow, secret } = options;
  return `${name}=${signCookieValue(encodePending(pending), secret)}`;
}

/** The `state` Google would send back for the redirect the app answered with. */
export function stateOf(location: string | undefined): string {
  const state = new URL(location ?? '').searchParams.get('state');
  if (state === null) throw new Error(`no state in ${location}`);
  return state;
}

export interface StartedLogin {
  readonly response: LightMyRequestResponse;
  /** The flow cookie the browser keeps, as a `cookie` header value. */
  readonly flowCookie: string;
  /** The `state` the browser was sent to Google with, which Google sends back. */
  readonly state: string;
}

/** `GET /auth/login`, the browser's first step. */
export async function startLogin(
  testApp: TestApp,
  cookieNames: CookieNames = DEV_COOKIES,
  options: { readonly returnTo?: string } = {},
): Promise<StartedLogin> {
  const url =
    options.returnTo === undefined
      ? '/auth/login'
      : `/auth/login?returnTo=${encodeURIComponent(options.returnTo)}`;
  const response = await request(testApp.app, { url });
  const flowCookie = cookiePair(response, cookieNames.flow);
  if (response.statusCode !== 302 || flowCookie === undefined) {
    throw new Error(`login did not start: ${response.statusCode} ${response.body}`);
  }
  return { response, flowCookie, state: stateOf(response.headers.location) };
}

/** `GET /auth/callback`, as Google sends the browser back (`code` and `state` in the query). */
export function callback(
  testApp: TestApp,
  login: { readonly flowCookie?: string; readonly query: string },
): Promise<LightMyRequestResponse> {
  return request(testApp.app, {
    url: `/auth/callback?${login.query}`,
    headers: login.flowCookie === undefined ? {} : { cookie: login.flowCookie },
  });
}

export interface LoggedIn {
  /** The response of the callback (a 302 to `/` when all went well). */
  readonly response: LightMyRequestResponse;
  /** The session cookie as a `cookie` header value; undefined if the login failed. */
  readonly sessionCookie: string | undefined;
  /** The token inside that cookie. */
  readonly token: string | undefined;
}

/** The whole login: `/auth/login`, then the callback with the code Google would send. */
export async function logIn(
  testApp: TestApp,
  cookieNames: CookieNames = DEV_COOKIES,
  options: { readonly returnTo?: string } = {},
): Promise<LoggedIn> {
  const login = await startLogin(testApp, cookieNames, options);
  const response = await callback(testApp, {
    flowCookie: login.flowCookie,
    query: `code=fake-code&state=${login.state}`,
  });
  return {
    response,
    sessionCookie: cookiePair(response, cookieNames.session),
    token: setCookieOf(response, cookieNames.session)?.value,
  };
}
