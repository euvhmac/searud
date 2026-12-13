import { createHash, randomBytes } from 'node:crypto';
import { and, eq, gt, lt } from 'drizzle-orm';
import type { Executor } from '../db/client';
import { sessions, users } from '../db/schema';

// Login sessions (spec 2.4, DP-22). The cookie holds an opaque token of 32 random bytes; the
// database holds only its SHA-256, so a leaked database (or backup) yields no usable session.
// A session lives for exactly 30 days from the login: no sliding renewal, so a stolen cookie
// cannot be kept alive forever. Revoking a session is deleting its row.
//
// Every function takes the current time instead of reading the clock, so the tests can move it.

/** The session cookie and the row live for this long, counted from the login. */
export const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;

/** `last_seen_at` is written at most this often: a request does not turn into a write. */
export const LAST_SEEN_INTERVAL_MS = 10 * 60 * 1000;

const TOKEN_BYTES = 32;
// 32 bytes in base64url, unpadded: 43 characters. Anything else is not one of our tokens.
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/** A new token for the cookie. Only its hash is ever stored. */
export function generateSessionToken(): string {
  return randomBytes(TOKEN_BYTES).toString('base64url');
}

/** The value stored as `sessions.id`: lowercase hex SHA-256 of the token. */
export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** True when `value` has the shape of a token we issue (so garbage never costs a query). */
export function isSessionToken(value: string): boolean {
  return TOKEN_PATTERN.test(value);
}

/** The person a session belongs to, as `/api/me` shows it. */
export interface SessionUser {
  readonly id: string;
  readonly email: string;
  readonly name: string | null;
}

export interface CreatedSession {
  /** What goes into the cookie. */
  readonly token: string;
  readonly expiresAt: Date;
}

export async function createSession(
  db: Executor,
  userId: string,
  now: Date,
): Promise<CreatedSession> {
  const token = generateSessionToken();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_SECONDS * 1000);
  await db
    .insert(sessions)
    .values({ id: hashSessionToken(token), userId, createdAt: now, expiresAt, lastSeenAt: now });
  return { token, expiresAt };
}

/**
 * The user of a live session, or undefined when the token is malformed, unknown, revoked or
 * expired. It also records the visit in `last_seen_at`, at most once per LAST_SEEN_INTERVAL_MS.
 */
export async function findSessionUser(
  db: Executor,
  token: string,
  now: Date,
): Promise<SessionUser | undefined> {
  if (!isSessionToken(token)) return undefined;

  const id = hashSessionToken(token);
  const [row] = await db
    .select({
      userId: users.id,
      email: users.email,
      name: users.name,
      lastSeenAt: sessions.lastSeenAt,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.id, id), gt(sessions.expiresAt, now)))
    .limit(1);
  if (row === undefined) return undefined;

  if (now.getTime() - row.lastSeenAt.getTime() >= LAST_SEEN_INTERVAL_MS) {
    await db.update(sessions).set({ lastSeenAt: now }).where(eq(sessions.id, id));
  }
  return { id: row.userId, email: row.email, name: row.name };
}

/** Deletes the session. Returns the id of its user, or undefined if there was no such session. */
export async function revokeSession(db: Executor, token: string): Promise<string | undefined> {
  if (!isSessionToken(token)) return undefined;

  const [row] = await db
    .delete(sessions)
    .where(eq(sessions.id, hashSessionToken(token)))
    .returning({ userId: sessions.userId });
  return row?.userId;
}

/**
 * Deletes every expired session and says how many. Cloud Run gives the app no CPU between
 * requests, so there is no background job: the login does this as it goes.
 */
export async function deleteExpiredSessions(db: Executor, now: Date): Promise<number> {
  const deleted = await db
    .delete(sessions)
    .where(lt(sessions.expiresAt, now))
    .returning({ id: sessions.id });
  return deleted.length;
}
