import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  describeWithDatabase,
  MIGRATIONS_DIR,
  useTestDatabase,
  withTestDatabase,
} from '../test/db';
import type { Database } from './client';
import { runMigrations } from './migrate';

/** Writes a throw-away migrations folder (journal and SQL files) in the format drizzle-kit uses. */
function writeMigrationsFolder(migrations: readonly { tag: string; sql: string }[]): string {
  const folder = mkdtempSync(join(tmpdir(), 'searud-migrations-'));
  mkdirSync(join(folder, 'meta'));
  const entries = migrations.map((migration, idx) => ({
    idx,
    version: '7',
    when: 1_700_000_000_000 + idx * 1_000,
    tag: migration.tag,
    breakpoints: true,
  }));
  writeFileSync(
    join(folder, 'meta', '_journal.json'),
    JSON.stringify({ version: '7', dialect: 'postgresql', entries }),
  );
  for (const migration of migrations) {
    writeFileSync(join(folder, `${migration.tag}.sql`), migration.sql);
  }
  return folder;
}

async function appliedMigrations(database: Database): Promise<number> {
  const result = await database.pool.query<{ total: string }>(
    'select count(*) as total from drizzle.__drizzle_migrations',
  );
  return Number(result.rows[0]?.total);
}

describeWithDatabase('migrations', () => {
  it('creates the schema in a new database', async () => {
    await withTestDatabase(
      async ({ database }) => {
        await runMigrations(database, MIGRATIONS_DIR);

        const tables = await database.pool.query<{ table_name: string }>(
          `select table_name from information_schema.tables
            where table_schema = 'public' order by table_name`,
        );
        expect(tables.rows.map((row) => row.table_name)).toEqual([
          'allowed_emails',
          'sessions',
          'users',
        ]);
        const indexes = await database.pool.query<{ indexname: string }>(
          `select indexname from pg_indexes where schemaname = 'public'`,
        );
        expect(indexes.rows.map((row) => row.indexname)).toEqual(
          expect.arrayContaining(['sessions_user_id_idx', 'sessions_expires_at_idx']),
        );
      },
      { migrate: false },
    );
  });

  it('is a no-op when run again with nothing pending', async () => {
    await withTestDatabase(
      async ({ database }) => {
        await runMigrations(database, MIGRATIONS_DIR);
        expect(await appliedMigrations(database)).toBe(1);

        await runMigrations(database, MIGRATIONS_DIR);
        await runMigrations(database, MIGRATIONS_DIR);

        expect(await appliedMigrations(database)).toBe(1);
      },
      { migrate: false },
    );
  });

  it('rolls everything back when one of the pending migrations fails', async () => {
    // Drizzle applies all pending migrations in ONE transaction. The deploy relies on it: a
    // failed migration must leave the schema untouched (spec 2.6 and 7.6).
    const folder = writeMigrationsFolder([
      { tag: '0000_first', sql: 'CREATE TABLE first_table (id integer);' },
      { tag: '0001_second', sql: 'CREATE TABLE second_table (id integer);' },
      { tag: '0002_broken', sql: 'SELECT 1 / 0;' },
    ]);
    try {
      await withTestDatabase(
        async ({ database }) => {
          await expect(runMigrations(database, folder)).rejects.toThrow();

          const created = await database.pool.query<{
            first: string | null;
            second: string | null;
          }>(
            `select to_regclass('public.first_table')::text as first,
                    to_regclass('public.second_table')::text as second`,
          );
          expect(created.rows[0]).toEqual({ first: null, second: null });
          expect(await appliedMigrations(database)).toBe(0);
        },
        { migrate: false },
      );
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });

  describe('the resulting schema', () => {
    const testDb = useTestDatabase();

    it('fills in ids and timestamps by itself, and keeps google_sub unique', async () => {
      const { pool } = testDb().database;

      const user = await pool.query<{ id: string; created_at: Date; last_login_at: Date | null }>(
        `insert into users (google_sub, email) values ('sub-defaults', 'one@example.com')
         returning id, created_at, last_login_at`,
      );
      expect(user.rows[0]?.id).toMatch(/^[0-9a-f-]{36}$/);
      expect(user.rows[0]?.created_at).toBeInstanceOf(Date);
      expect(user.rows[0]?.last_login_at).toBeNull();

      await expect(
        pool.query(
          `insert into users (google_sub, email) values ('sub-defaults', 'other@example.com')`,
        ),
      ).rejects.toMatchObject({ code: '23505' }); // unique_violation
    });

    it('only accepts lowercase e-mails in allowed_emails', async () => {
      const { pool } = testDb().database;

      await pool.query(`insert into allowed_emails (email) values ('friend@example.com')`);

      await expect(
        pool.query(`insert into allowed_emails (email) values ('Friend2@example.com')`),
      ).rejects.toMatchObject({ code: '23514' }); // check_violation
      await expect(
        pool.query(`insert into allowed_emails (email) values ('friend@example.com')`),
      ).rejects.toMatchObject({ code: '23505' }); // primary key
    });

    it('ties a session to an existing user and removes it together with the user', async () => {
      const { pool } = testDb().database;
      const user = await pool.query<{ id: string }>(
        `insert into users (google_sub, email) values ('sub-sessions', 'two@example.com') returning id`,
      );
      const userId = user.rows[0]?.id;

      await expect(
        pool.query(
          `insert into sessions (id, user_id, expires_at)
           values ('hash-orphan', '00000000-0000-0000-0000-000000000000', now() + interval '1 day')`,
        ),
      ).rejects.toMatchObject({ code: '23503' }); // foreign_key_violation

      await pool.query(
        `insert into sessions (id, user_id, expires_at)
         values ('hash-1', $1, now() + interval '1 day')`,
        [userId],
      );
      await pool.query('delete from users where id = $1', [userId]);
      const remaining = await pool.query(`select id from sessions where id = 'hash-1'`);
      expect(remaining.rowCount).toBe(0);
    });
  });
});
