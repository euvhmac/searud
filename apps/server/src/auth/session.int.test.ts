import { eq } from 'drizzle-orm';
import { beforeEach, expect, it } from 'vitest';
import { sessions, users } from '../db/schema';
import { describeWithDatabase, useTestDatabase } from '../test/db';
import {
  createSession,
  deleteExpiredSessions,
  findSessionUser,
  generateSessionToken,
  hashSessionToken,
  LAST_SEEN_INTERVAL_MS,
  revokeSession,
  SESSION_TTL_SECONDS,
} from './session';
import { upsertUser } from './users';

// The sessions against a real Postgres: what `session.test.ts` can only check by reading the SQL.

const NOW = new Date('2026-12-13T12:00:00.000Z');
const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;
const TTL_MS = SESSION_TTL_SECONDS * 1000;

const after = (start: Date, milliseconds: number): Date => new Date(start.getTime() + milliseconds);

describeWithDatabase('login sessions in Postgres', () => {
  const testDb = useTestDatabase();
  const orm = () => testDb().database.orm;

  beforeEach(async () => {
    await testDb().database.pool.query('truncate table users cascade');
  });

  /** A person to hang sessions on. */
  const newUser = (googleSub = 'google-sub-1') =>
    upsertUser(orm(), { googleSub, email: `${googleSub}@example.com`, name: 'Dev One' }, NOW);

  const sessionRows = () => orm().select().from(sessions);

  it('stores the hash of the token, never the token, and the session lasts 30 days from the login', async () => {
    const user = await newUser();

    const { token, expiresAt } = await createSession(orm(), user.id, NOW);

    expect(expiresAt).toEqual(after(NOW, 30 * DAY_MS));
    expect(await sessionRows()).toEqual([
      {
        id: hashSessionToken(token),
        userId: user.id,
        createdAt: NOW,
        expiresAt: after(NOW, TTL_MS),
        lastSeenAt: NOW,
      },
    ]);
    expect(await orm().select().from(sessions).where(eq(sessions.id, token))).toEqual([]);
  });

  it('finds the person of a live session', async () => {
    const user = await newUser();
    const { token } = await createSession(orm(), user.id, NOW);

    const found = await findSessionUser(orm(), token, after(NOW, 1000));

    expect(found).toEqual({ id: user.id, email: 'google-sub-1@example.com', name: 'Dev One' });
  });

  it('finds nobody for a token that looks right but was never issued', async () => {
    const user = await newUser();
    await createSession(orm(), user.id, NOW);

    expect(await findSessionUser(orm(), generateSessionToken(), NOW)).toBeUndefined();
  });

  it('expires exactly 30 days after the login', async () => {
    const user = await newUser();
    const { token } = await createSession(orm(), user.id, NOW);

    expect(await findSessionUser(orm(), token, after(NOW, TTL_MS - 1))).toBeDefined();
    expect(await findSessionUser(orm(), token, after(NOW, TTL_MS))).toBeUndefined();
    expect(await findSessionUser(orm(), token, after(NOW, TTL_MS + 1))).toBeUndefined();
  });

  it('does not renew the expiry when the person comes back: 30 days from the login, no more', async () => {
    const user = await newUser();
    const { token, expiresAt } = await createSession(orm(), user.id, NOW);

    expect(await findSessionUser(orm(), token, after(NOW, 29 * DAY_MS))).toBeDefined();

    const [row] = await sessionRows();
    expect(row?.expiresAt).toEqual(expiresAt);
    expect(await findSessionUser(orm(), token, after(NOW, 30 * DAY_MS))).toBeUndefined();
  });

  it('writes last_seen_at at most every 10 minutes', async () => {
    const user = await newUser();
    const { token } = await createSession(orm(), user.id, NOW);
    const lastSeen = async () => (await sessionRows())[0]?.lastSeenAt;

    await findSessionUser(orm(), token, after(NOW, LAST_SEEN_INTERVAL_MS - 1));
    expect(await lastSeen()).toEqual(NOW);

    const tenMinutes = after(NOW, LAST_SEEN_INTERVAL_MS);
    await findSessionUser(orm(), token, tenMinutes);
    expect(await lastSeen()).toEqual(tenMinutes);

    await findSessionUser(orm(), token, after(tenMinutes, LAST_SEEN_INTERVAL_MS - 1));
    expect(await lastSeen()).toEqual(tenMinutes);

    const twentyMinutes = after(tenMinutes, LAST_SEEN_INTERVAL_MS);
    await findSessionUser(orm(), token, twentyMinutes);
    expect(await lastSeen()).toEqual(twentyMinutes);
  });

  it('revokes one session and leaves the others of the same person alone', async () => {
    const user = await newUser();
    const first = await createSession(orm(), user.id, NOW);
    const second = await createSession(orm(), user.id, NOW);

    const revoked = await revokeSession(orm(), first.token);

    expect(revoked).toBe(user.id);
    expect(await findSessionUser(orm(), first.token, NOW)).toBeUndefined();
    expect(await findSessionUser(orm(), second.token, NOW)).toBeDefined();
    expect(await sessionRows()).toHaveLength(1);
  });

  it('says nothing was revoked when there is no such session', async () => {
    expect(await revokeSession(orm(), generateSessionToken())).toBeUndefined();
  });

  it('deletes the sessions that expired and only those', async () => {
    const user = await newUser();
    const live = await createSession(orm(), user.id, NOW);
    await createSession(orm(), user.id, after(NOW, -31 * DAY_MS));
    await createSession(orm(), user.id, after(NOW, -45 * DAY_MS));

    const deleted = await deleteExpiredSessions(orm(), NOW);

    expect(deleted).toBe(2);
    expect(await sessionRows()).toEqual([
      expect.objectContaining({ id: hashSessionToken(live.token) }),
    ]);
  });

  it('keeps a session until the instant it expires has passed', async () => {
    const user = await newUser();
    const { expiresAt } = await createSession(orm(), user.id, NOW);

    expect(await deleteExpiredSessions(orm(), expiresAt)).toBe(0);
    expect(await deleteExpiredSessions(orm(), after(expiresAt, 1))).toBe(1);
  });

  it('goes away with its person: deleting the user deletes the sessions', async () => {
    const user = await newUser();
    const { token } = await createSession(orm(), user.id, NOW);

    await orm().delete(users).where(eq(users.id, user.id));

    expect(await sessionRows()).toEqual([]);
    expect(await findSessionUser(orm(), token, NOW)).toBeUndefined();
  });

  it('keeps nothing of a rolled back login: the user and the session are one transaction', async () => {
    const attempt = orm().transaction(async (tx) => {
      const user = await upsertUser(
        tx,
        { googleSub: 'google-sub-rolled-back', email: 'gone@example.com', name: null },
        NOW,
      );
      await createSession(tx, user.id, NOW);
      throw new Error('the login failed halfway');
    });

    await expect(attempt).rejects.toThrow('halfway');
    expect(await orm().select().from(users)).toEqual([]);
    expect(await sessionRows()).toEqual([]);
  });
});
