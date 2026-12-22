import { beforeEach, expect, it } from 'vitest';
import { createSession } from './auth/session';
import { upsertUser } from './auth/users';
import { allowedEmails, sessions, users } from './db/schema';
import { EXIT_OK, EXIT_USAGE } from './exit-codes';
import { runJob } from './job';
import {
  describeWithDatabase,
  MIGRATIONS_DIR,
  type TestDatabase,
  useTestDatabase,
  withTestDatabase,
} from './test/db';
import { listAllowedEmails } from './whitelist/repo';

const EXPECTED_TABLES = [
  'allowed_emails',
  'campaign_invite_links',
  'campaign_invites',
  'campaign_members',
  'campaigns',
  'game_session_events',
  'game_session_snapshots',
  'game_sessions',
  'sessions',
  'user_preferences',
  'users',
];

async function tableNames(testDb: TestDatabase): Promise<string[]> {
  const result = await testDb.database.pool.query<{ table_name: string }>(
    `select table_name from information_schema.tables
      where table_schema = 'public' order by table_name`,
  );
  return result.rows.map((row) => row.table_name);
}

describeWithDatabase('job migrate', () => {
  it('applies the migrations using DATABASE_URL, and running it again is harmless', async () => {
    await withTestDatabase(
      async (testDb) => {
        const env = {
          LOG_LEVEL: 'silent',
          NODE_ENV: 'development',
          MIGRATIONS_DIR,
          DATABASE_URL: testDb.url,
        };
        expect(await tableNames(testDb)).toEqual([]);

        expect(await runJob(['migrate'], env)).toBe(EXIT_OK);
        expect(await tableNames(testDb)).toEqual(EXPECTED_TABLES);

        expect(await runJob(['migrate'], env)).toBe(EXIT_OK);
        expect(await tableNames(testDb)).toEqual(EXPECTED_TABLES);
      },
      { migrate: false },
    );
  });

  it('works with the production-style DB_* variables, as the Cloud Run Job runs it', async () => {
    await withTestDatabase(
      async (testDb) => {
        const url = new URL(testDb.url);
        const env = {
          LOG_LEVEL: 'silent',
          NODE_ENV: 'production',
          MIGRATIONS_DIR,
          DB_HOST: url.hostname,
          DB_PORT: url.port || '5432',
          DB_NAME: testDb.name,
          DB_USER: decodeURIComponent(url.username),
          DB_PASSWORD: decodeURIComponent(url.password),
        };

        expect(await runJob(['migrate'], env)).toBe(EXIT_OK);
        expect(await tableNames(testDb)).toEqual(EXPECTED_TABLES);
      },
      { migrate: false },
    );
  });
});

describeWithDatabase('job whitelist', () => {
  const testDb = useTestDatabase();
  const orm = () => testDb().database.orm;

  beforeEach(async () => {
    await testDb().database.pool.query('truncate table users, allowed_emails cascade');
  });

  /** The environment of the Cloud Run Job, with the database of this test and the secret's text. */
  const jobEnv = (allowedEmails?: string) => ({
    LOG_LEVEL: 'silent',
    NODE_ENV: 'development',
    MIGRATIONS_DIR,
    DATABASE_URL: testDb().url,
    ...(allowedEmails === undefined ? {} : { ALLOWED_EMAILS: allowedEmails }),
  });
  const whitelist = () => listAllowedEmails(orm());
  const sessionCount = async () => (await orm().select().from(sessions)).length;

  it('sync fills the whitelist from ALLOWED_EMAILS, and running it again is harmless', async () => {
    const env = jobEnv('# the group\nDev@example.com\nfriend@example.com, dev@example.com\n');

    expect(await runJob(['whitelist', 'sync'], env)).toBe(EXIT_OK);
    expect(await whitelist()).toEqual(['dev@example.com', 'friend@example.com']);

    expect(await runJob(['whitelist', 'sync'], env)).toBe(EXIT_OK);
    expect(await whitelist()).toEqual(['dev@example.com', 'friend@example.com']);
  });

  it('sync --prune takes off who left the list and ends their sessions, and only theirs', async () => {
    await orm()
      .insert(allowedEmails)
      .values([{ email: 'dev@example.com' }, { email: 'gone@example.com' }]);
    const now = new Date('2026-12-13T12:00:00.000Z');
    const dev = await upsertUser(
      orm(),
      { googleSub: 'sub-dev', email: 'dev@example.com', name: null },
      now,
    );
    const gone = await upsertUser(
      orm(),
      { googleSub: 'sub-gone', email: 'gone@example.com', name: null },
      now,
    );
    await createSession(orm(), dev.id, now);
    await createSession(orm(), gone.id, now);
    await createSession(orm(), gone.id, now);

    expect(
      await runJob(['whitelist', 'sync', '--prune'], jobEnv('dev@example.com\nnew@example.com')),
    ).toBe(EXIT_OK);

    expect(await whitelist()).toEqual(['dev@example.com', 'new@example.com']);
    expect(await orm().select({ userId: sessions.userId }).from(sessions)).toEqual([
      { userId: dev.id },
    ]);
    expect(await orm().select().from(users)).toHaveLength(2);
  });

  it('sync --dry-run writes nothing', async () => {
    await orm().insert(allowedEmails).values({ email: 'gone@example.com' });

    expect(
      await runJob(['whitelist', 'sync', '--prune', '--dry-run'], jobEnv('dev@example.com')),
    ).toBe(EXIT_OK);

    expect(await whitelist()).toEqual(['gone@example.com']);
  });

  it('sync refuses an empty list, even with --prune, and the whitelist stays as it was', async () => {
    await orm().insert(allowedEmails).values({ email: 'dev@example.com' });

    expect(await runJob(['whitelist', 'sync', '--prune'], jobEnv('# nobody\n'))).toBe(EXIT_USAGE);
    expect(
      await runJob(['whitelist', 'sync', '--prune'], jobEnv('dev@example.com\nnot-an-address')),
    ).toBe(EXIT_USAGE);

    expect(await whitelist()).toEqual(['dev@example.com']);
  });

  it('list works without ALLOWED_EMAILS and changes nothing', async () => {
    await orm().insert(allowedEmails).values({ email: 'dev@example.com' });

    expect(await runJob(['whitelist', 'list'], jobEnv())).toBe(EXIT_OK);

    expect(await whitelist()).toEqual(['dev@example.com']);
    expect(await sessionCount()).toBe(0);
  });
});
