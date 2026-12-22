import { type ApiError, LiveSessionsResponseSchema } from '@searud/shared';
import { asc, eq } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { errors, type JWTPayload, type JWTVerifyGetKey, jwtVerify } from 'jose';
import { GOOGLE_ISSUER } from '../auth/oidc';
import type { Executor } from '../db/client';
import { gameSessions } from '../db/schema';
import { normalizeEmail } from '../whitelist/parse';

// The live-session lock of the deploy (spec 2.8 and 7.5, DP-25, ADR 0006).
//
// THE CONTRACT, fixed here and relied on by .github/scripts/live-gate.sh (S0-17):
//
//   GET /internal/live-sessions
//   Authorization: Bearer <Google ID token of the deploy service account>
//   200 {"live": []}                     nothing is live: the deploy may go on
//   200 {"live": [{"id": "..."}, ...]}   a game session is in progress: the deploy must wait
//   401 / 403 / 503 / 5xx                anything else: the deploy is blocked (it fails closed)
//
// In the S0 there are no game sessions, so the answer is always `{"live": []}`. The S2 replaces
// the PROVIDER (`LiveSessionProvider`) with a query on the database; the contract, the checks of
// the token and the workflow do not change.
//
// The route is public to the network (Cloud Run lets everyone in, spec 4.5), so the check of the
// token is the whole protection. It is not the login: no cookie, no whitelist, only the ID token
// that Google issued to ONE identity, the deploy service account, for ONE audience, this service.

/** Where Google publishes the keys that sign its ID tokens. `main.ts` builds the JWKS from it. */
export const GOOGLE_JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';

export interface LiveSession {
  readonly id: string;
}

/** Tells which game sessions are live right now. */
export interface LiveSessionProvider {
  listLive(): Promise<readonly LiveSession[]>;
}

/** The S0 stub provider: reports no live sessions (kept for DB-free unit tests). */
export const noLiveSessions: LiveSessionProvider = {
  listLive: async () => [],
};

/**
 * Real S2 provider for the deploy lock (S2 spec 5.2, ADR 0006, S2 DP-11).
 * Queries only `status = 'live'` ordered by `started_at ASC, id ASC`; `prepared`, `paused` and
 * `completed` sessions never block deploys.
 */
export function createDbLiveSessionProvider(orm: Executor): LiveSessionProvider {
  return {
    async listLive(): Promise<readonly LiveSession[]> {
      return orm
        .select({ id: gameSessions.id })
        .from(gameSessions)
        .where(eq(gameSessions.status, 'live'))
        .orderBy(asc(gameSessions.startedAt), asc(gameSessions.id));
    },
  };
}

export interface LiveSessionsDeps {
  /** The one audience the token may be minted for: `PUBLIC_URL`, without a trailing slash. */
  readonly publicUrl: string;
  /** The only identity that may ask. Undefined (the variable is not set) makes the route answer 503. */
  readonly deploySaEmail: string | undefined;
  /** Google's signing keys: the remote set in production, a local one built from a key in tests. */
  readonly jwks: JWTVerifyGetKey;
  readonly liveSessions: LiveSessionProvider;
}

// What jose throws when the TOKEN is the problem: malformed, wrongly signed, signed by another
// key or algorithm, expired, wrong issuer or audience. Anything else that can come out of
// `jwtVerify` is not the caller's fault (Google's keys could not be fetched, a timeout...), so it
// is not answered as a 401: it goes up as a 500, which the gate script retries and which blocks
// the deploy all the same if it persists.
const TOKEN_REJECTED_CODES: ReadonlySet<string> = new Set([
  'ERR_JWT_INVALID',
  'ERR_JWS_INVALID',
  'ERR_JWT_EXPIRED',
  'ERR_JWT_CLAIM_VALIDATION_FAILED',
  'ERR_JWS_SIGNATURE_VERIFICATION_FAILED',
  'ERR_JOSE_ALG_NOT_ALLOWED',
  'ERR_JOSE_NOT_SUPPORTED',
  'ERR_JWKS_NO_MATCHING_KEY',
  'ERR_JWKS_MULTIPLE_MATCHING_KEYS',
]);

/** `Bearer <token>`, with the scheme in any letter case (RFC 7235); undefined for anything else. */
function bearerToken(header: string | undefined): string | undefined {
  return /^Bearer\s+(\S+)\s*$/i.exec(header ?? '')?.[1];
}

/** Why jose rejected a token, for the logs: its code, and the claim when a claim was the problem. */
function describeRejection(error: errors.JOSEError): string {
  return error instanceof errors.JWTClaimValidationFailed
    ? `${error.code} (${error.claim})`
    : error.code;
}

type TokenCheck =
  | { readonly ok: true }
  | { readonly ok: false; readonly status: 401 | 403; readonly reason: string };

/**
 * Checks the ID token: a good signature from Google's keys (RS256 only), `iss` = Google, `aud` =
 * this service, not expired; then, because anyone with a Google account can ask Google for a token
 * addressed to this audience, THE IDENTITY: `email_verified` is true and `email` is exactly the
 * deploy service account. A bad token is a 401; a good token of somebody else is a 403.
 */
async function checkDeployToken(
  token: string,
  deploySaEmail: string,
  deps: LiveSessionsDeps,
): Promise<TokenCheck> {
  let claims: JWTPayload;
  try {
    const verified = await jwtVerify(token, deps.jwks, {
      issuer: GOOGLE_ISSUER,
      audience: deps.publicUrl,
      algorithms: ['RS256'],
      // jose only checks `exp` when it is there; a token that never expires is not Google's.
      requiredClaims: ['exp'],
    });
    claims = verified.payload;
  } catch (error) {
    if (error instanceof errors.JOSEError && TOKEN_REJECTED_CODES.has(error.code)) {
      return { ok: false, status: 401, reason: describeRejection(error) };
    }
    throw error;
  }

  const { email, email_verified: emailVerified } = claims;
  if (emailVerified !== true) return { ok: false, status: 403, reason: 'email_not_verified' };
  if (typeof email !== 'string' || normalizeEmail(email) !== normalizeEmail(deploySaEmail)) {
    return { ok: false, status: 403, reason: 'wrong_identity' };
  }
  return { ok: true };
}

function reject(reply: FastifyReply, status: 401 | 403 | 503, message: string): FastifyReply {
  const error = { 401: 'unauthenticated', 403: 'forbidden', 503: 'service_unavailable' }[status];
  const body: ApiError = { error, message };
  if (status === 401) reply.header('www-authenticate', 'Bearer');
  return reply.code(status).send(body);
}

export function registerLiveSessionsRoute(app: FastifyInstance, deps: LiveSessionsDeps): void {
  app.get('/internal/live-sessions', async (request, reply) => {
    reply.header('cache-control', 'no-store');

    const { deploySaEmail } = deps;
    if (deploySaEmail === undefined) {
      request.log.warn('internal.not_configured');
      return reject(reply, 503, 'The deploy identity is not configured');
    }

    const token = bearerToken(request.headers.authorization);
    if (token === undefined) {
      request.log.warn({ reason: 'no_bearer_token' }, 'internal.denied');
      return reject(reply, 401, 'A bearer token is required');
    }

    const check = await checkDeployToken(token, deploySaEmail, deps);
    if (!check.ok) {
      // The reason is a code, never the token or what is in it.
      request.log.warn({ reason: check.reason }, 'internal.denied');
      return check.status === 401
        ? reject(reply, 401, 'The token is not valid')
        : reject(reply, 403, 'This identity may not ask');
    }

    // Parsed on the way out: the gate depends on this exact shape, and a provider that returns
    // more (the S2's, say) cannot change it. An entry that breaks it is a 500: the gate blocks.
    const body = LiveSessionsResponseSchema.parse({ live: await deps.liveSessions.listLive() });
    request.log.info({ live: body.live.length }, 'internal.live_sessions');
    return body;
  });
}
