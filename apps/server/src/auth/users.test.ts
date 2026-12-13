import { describe, expect, it } from 'vitest';
import { recordingDb } from '../test/recording';
import { upsertUser } from './users';

// The statement `upsertUser` sends, checked without a database; `users.int.test.ts` runs it in
// Postgres.

const NOW = new Date('2026-12-13T12:00:00.000Z');
const USER_ID = '11111111-1111-4111-8111-111111111111';

describe('upsertUser', () => {
  it('inserts the person, or updates the row of the same Google account in the same statement', async () => {
    const { db, queries } = recordingDb([[USER_ID, 'dev@example.com', 'Dev One']]);

    const user = await upsertUser(
      db,
      { googleSub: 'google-sub-1', email: 'dev@example.com', name: 'Dev One' },
      NOW,
    );

    expect(user).toEqual({ id: USER_ID, email: 'dev@example.com', name: 'Dev One' });
    expect(queries).toHaveLength(1);
    expect(queries[0]?.sql).toBe(
      'insert into "users" ("id", "google_sub", "email", "name", "created_at", "last_login_at") values (default, $1, $2, $3, default, $4) on conflict ("google_sub") do update set "email" = $5, "name" = $6, "last_login_at" = $7 returning "id", "email", "name"',
    );
    expect(queries[0]?.params).toEqual([
      'google-sub-1',
      'dev@example.com',
      'Dev One',
      NOW.toISOString(),
      'dev@example.com',
      'Dev One',
      NOW.toISOString(),
    ]);
  });

  it('accepts a person without a name', async () => {
    const { db, queries } = recordingDb([[USER_ID, 'dev@example.com', null]]);

    const user = await upsertUser(
      db,
      { googleSub: 'google-sub-1', email: 'dev@example.com', name: null },
      NOW,
    );

    expect(user.name).toBeNull();
    expect(queries[0]?.params).toContain(null);
  });

  it('fails loudly if the database returns no row', async () => {
    const { db } = recordingDb([]);

    await expect(
      upsertUser(db, { googleSub: 'google-sub-1', email: 'dev@example.com', name: null }, NOW),
    ).rejects.toThrow('returned no row');
  });
});
