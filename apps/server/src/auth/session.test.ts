import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { recordingDb } from '../test/recording';
import {
  createSession,
  deleteExpiredSessions,
  findSessionUser,
  generateSessionToken,
  hashSessionToken,
  isSessionToken,
  LAST_SEEN_INTERVAL_MS,
  revokeSession,
  SESSION_TTL_SECONDS,
} from './session';

// What can be checked without a database: the tokens, and the statements the functions send. The
// recording database (test/recording.ts) answers with the rows each test prepares. That the
// statements do what they should in Postgres is for `session.int.test.ts`.

const NOW = new Date('2026-12-13T12:00:00.000Z');
const USER_ID = '11111111-1111-4111-8111-111111111111';
const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;

const iso = (date: Date): string => date.toISOString();

describe('session tokens', () => {
  it('are 32 random bytes in base64url: 43 characters of the URL-safe alphabet', () => {
    const token = generateSessionToken();

    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(token, 'base64url')).toHaveLength(32);
  });

  it('are different every time', () => {
    const tokens = new Set(Array.from({ length: 500 }, () => generateSessionToken()));

    expect(tokens.size).toBe(500);
  });

  it('are recognized by their shape alone, so garbage never costs a query', () => {
    const token = generateSessionToken();

    expect(isSessionToken(token)).toBe(true);
    for (const garbage of [
      '',
      token.slice(1),
      `${token}a`,
      `${token}\n`,
      ` ${token.slice(1)}`,
      `${token.slice(1)}+`,
      `${token.slice(1)}/`,
      `${token.slice(1)}=`,
      `${token.slice(2)}é`,
      "' OR 1=1 --",
    ]) {
      expect(isSessionToken(garbage), JSON.stringify(garbage)).toBe(false);
    }
  });

  it('are stored as the SHA-256 in hex, which is not the token and reveals nothing of it', () => {
    const token = generateSessionToken();

    const hash = hashSessionToken(token);

    expect(hash).toBe(createHash('sha256').update(token).digest('hex'));
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain(token.slice(0, 8));
    expect(hashSessionToken(token)).toBe(hash);
    expect(hashSessionToken(generateSessionToken())).not.toBe(hash);
  });
});

describe('createSession', () => {
  it('stores the hash of the token, never the token, and the session lasts exactly 30 days', async () => {
    const { db, queries } = recordingDb();

    const { token, expiresAt } = await createSession(db, USER_ID, NOW);

    expect(SESSION_TTL_SECONDS).toBe(30 * 24 * 60 * 60);
    expect(expiresAt.getTime() - NOW.getTime()).toBe(30 * DAY_MS);
    expect(queries).toHaveLength(1);
    expect(queries[0]?.sql).toBe(
      'insert into "sessions" ("id", "user_id", "created_at", "expires_at", "last_seen_at") values ($1, $2, $3, $4, $5)',
    );
    expect(queries[0]?.params).toEqual([
      hashSessionToken(token),
      USER_ID,
      iso(NOW),
      iso(expiresAt),
      iso(NOW),
    ]);
    expect(JSON.stringify(queries)).not.toContain(token);
  });

  it('issues a new token for every login of the same person', async () => {
    const { db } = recordingDb();

    const first = await createSession(db, USER_ID, NOW);
    const second = await createSession(db, USER_ID, NOW);

    expect(first.token).not.toBe(second.token);
  });
});

describe('findSessionUser', () => {
  const token = generateSessionToken();
  const row = (lastSeenAt: Date) => [USER_ID, 'dev@example.com', 'Dev One', iso(lastSeenAt)];

  it('does not touch the database for a cookie that is not one of our tokens', async () => {
    const { db, queries } = recordingDb();

    for (const garbage of ['', 'abc', `${token}x`, "' OR 1=1 --"]) {
      expect(await findSessionUser(db, garbage, NOW), garbage).toBeUndefined();
    }

    expect(queries).toHaveLength(0);
  });

  it('looks the session up by the hash of the token, among those that have not expired', async () => {
    const { db, queries } = recordingDb([row(NOW)]);

    await findSessionUser(db, token, NOW);

    expect(queries[0]?.sql).toBe(
      'select "users"."id", "users"."email", "users"."name", "sessions"."last_seen_at" from "sessions" inner join "users" on "users"."id" = "sessions"."user_id" where ("sessions"."id" = $1 and "sessions"."expires_at" > $2) limit $3',
    );
    expect(queries[0]?.params).toEqual([hashSessionToken(token), iso(NOW), 1]);
    expect(JSON.stringify(queries)).not.toContain(token);
  });

  it('answers undefined when no live session matches (unknown, revoked and expired look alike)', async () => {
    const { db, queries } = recordingDb([]);

    expect(await findSessionUser(db, token, NOW)).toBeUndefined();
    expect(queries).toHaveLength(1);
  });

  it('answers with the user, and only with who they are', async () => {
    const { db } = recordingDb([row(NOW)]);

    const user = await findSessionUser(db, token, NOW);

    expect(user).toEqual({ id: USER_ID, email: 'dev@example.com', name: 'Dev One' });
  });

  it('writes nothing when the last visit was less than 10 minutes ago', async () => {
    const { db, queries } = recordingDb([row(new Date(NOW.getTime() - LAST_SEEN_INTERVAL_MS + 1))]);

    await findSessionUser(db, token, NOW);

    expect(queries).toHaveLength(1);
  });

  it('records the visit once the last one is 10 minutes old, and never moves the expiry', async () => {
    const { db, queries } = recordingDb([row(new Date(NOW.getTime() - LAST_SEEN_INTERVAL_MS))]);

    await findSessionUser(db, token, NOW);

    expect(LAST_SEEN_INTERVAL_MS).toBe(10 * MINUTE_MS);
    expect(queries).toHaveLength(2);
    expect(queries[1]?.sql).toBe(
      'update "sessions" set "last_seen_at" = $1 where "sessions"."id" = $2',
    );
    expect(queries[1]?.params).toEqual([iso(NOW), hashSessionToken(token)]);
    expect(queries[1]?.sql).not.toContain('expires_at');
  });
});

describe('revokeSession', () => {
  const token = generateSessionToken();

  it('does not touch the database for a cookie that is not one of our tokens', async () => {
    const { db, queries } = recordingDb();

    expect(await revokeSession(db, 'not-a-token')).toBeUndefined();

    expect(queries).toHaveLength(0);
  });

  it('deletes the row of that token and says whose session it was', async () => {
    const { db, queries } = recordingDb([[USER_ID]]);

    const userId = await revokeSession(db, token);

    expect(userId).toBe(USER_ID);
    expect(queries[0]?.sql).toBe(
      'delete from "sessions" where "sessions"."id" = $1 returning "user_id"',
    );
    expect(queries[0]?.params).toEqual([hashSessionToken(token)]);
  });

  it('answers undefined when there was no such session', async () => {
    const { db } = recordingDb([]);

    expect(await revokeSession(db, token)).toBeUndefined();
  });
});

describe('deleteExpiredSessions', () => {
  it('deletes the sessions that expired before now and counts them', async () => {
    const { db, queries } = recordingDb([['id-1'], ['id-2'], ['id-3']]);

    const deleted = await deleteExpiredSessions(db, NOW);

    expect(deleted).toBe(3);
    expect(queries[0]?.sql).toBe(
      'delete from "sessions" where "sessions"."expires_at" < $1 returning "id"',
    );
    expect(queries[0]?.params).toEqual([iso(NOW)]);
  });

  it('counts nothing when nothing expired', async () => {
    const { db } = recordingDb([]);

    expect(await deleteExpiredSessions(db, NOW)).toBe(0);
  });
});
