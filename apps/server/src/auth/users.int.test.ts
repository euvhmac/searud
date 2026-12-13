import { beforeEach, expect, it } from 'vitest';
import { users } from '../db/schema';
import { describeWithDatabase, useTestDatabase } from '../test/db';
import { upsertUser } from './users';

// `upsertUser` against a real Postgres: the conflict on `google_sub` is the database's job.

const NOW = new Date('2026-12-13T12:00:00.000Z');
const LATER = new Date('2026-12-14T08:30:00.000Z');

describeWithDatabase('users in Postgres', () => {
  const testDb = useTestDatabase();
  const orm = () => testDb().database.orm;

  beforeEach(async () => {
    await testDb().database.pool.query('truncate table users cascade');
  });

  it('creates the person with what Google says and the time of the login', async () => {
    const user = await upsertUser(
      orm(),
      { googleSub: 'google-sub-1', email: 'dev@example.com', name: 'Dev One' },
      NOW,
    );

    expect(user).toEqual({
      id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      email: 'dev@example.com',
      name: 'Dev One',
    });
    expect(await orm().select().from(users)).toEqual([
      expect.objectContaining({
        id: user.id,
        googleSub: 'google-sub-1',
        email: 'dev@example.com',
        name: 'Dev One',
        lastLoginAt: NOW,
      }),
    ]);
  });

  it('updates the same Google account instead of creating another, and keeps its id', async () => {
    const first = await upsertUser(
      orm(),
      { googleSub: 'google-sub-1', email: 'dev@example.com', name: 'Dev One' },
      NOW,
    );
    const [created] = await orm().select().from(users);

    const second = await upsertUser(
      orm(),
      { googleSub: 'google-sub-1', email: 'dev.new@example.com', name: 'Dev Renamed' },
      LATER,
    );

    expect(second.id).toBe(first.id);
    expect(second).toEqual({ id: first.id, email: 'dev.new@example.com', name: 'Dev Renamed' });
    const rows = await orm().select().from(users);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      email: 'dev.new@example.com',
      name: 'Dev Renamed',
      lastLoginAt: LATER,
    });
    expect(rows[0]?.createdAt).toEqual(created?.createdAt);
  });

  it('follows Google when it stops sharing the name', async () => {
    await upsertUser(
      orm(),
      { googleSub: 'google-sub-1', email: 'dev@example.com', name: 'Dev' },
      NOW,
    );

    const user = await upsertUser(
      orm(),
      { googleSub: 'google-sub-1', email: 'dev@example.com', name: null },
      LATER,
    );

    expect(user.name).toBeNull();
  });

  it('tells people apart by Google account, not by e-mail', async () => {
    const first = await upsertUser(
      orm(),
      { googleSub: 'google-sub-1', email: 'same@example.com', name: null },
      NOW,
    );
    const second = await upsertUser(
      orm(),
      { googleSub: 'google-sub-2', email: 'same@example.com', name: null },
      NOW,
    );

    expect(second.id).not.toBe(first.id);
    expect(await orm().select().from(users)).toHaveLength(2);
  });

  it('creates one row when the same new person logs in twice at the same moment', async () => {
    const identity = { googleSub: 'google-sub-1', email: 'dev@example.com', name: 'Dev One' };

    const [first, second] = await Promise.all([
      upsertUser(orm(), identity, NOW),
      upsertUser(orm(), identity, NOW),
    ]);

    expect(first.id).toBe(second.id);
    expect(await orm().select().from(users)).toHaveLength(1);
  });
});
