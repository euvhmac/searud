import { expect, it } from 'vitest';
import { EXIT_OK, runJob } from './job';
import {
  describeWithDatabase,
  MIGRATIONS_DIR,
  type TestDatabase,
  withTestDatabase,
} from './test/db';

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
        expect(await tableNames(testDb)).toEqual(['allowed_emails', 'sessions', 'users']);

        expect(await runJob(['migrate'], env)).toBe(EXIT_OK);
        expect(await tableNames(testDb)).toEqual(['allowed_emails', 'sessions', 'users']);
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
        expect(await tableNames(testDb)).toEqual(['allowed_emails', 'sessions', 'users']);
      },
      { migrate: false },
    );
  });
});
