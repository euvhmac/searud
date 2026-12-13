import { randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { Client } from 'pg';
import { afterAll, beforeAll, describe } from 'vitest';
import { createDatabase, type Database } from '../db/client';
import { runMigrations } from '../db/migrate';
import { createLogger } from '../logger';

// Helpers for the integration tests (spec 1.6, DP-21). They run against a real Postgres 17
// reached through `DATABASE_URL`: a service container in CI, `pnpm db:up` plus the root `.env`
// locally (apps/server/vitest.config.ts reads DATABASE_URL from it).
//
// Every test FILE gets its own database (`searud_test_<uuid>`), migrated with the real
// migrations and dropped at the end, so files can run in parallel without touching each other or
// the development data. If a run is killed halfway, leftover databases can be dropped by hand:
//   select datname from pg_database where datname like 'searud_test_%'

/** The generated migrations (`apps/server/drizzle`). */
export const MIGRATIONS_DIR = fileURLToPath(new URL('../../drizzle', import.meta.url));

/** True when `DATABASE_URL` is set. */
export const hasDatabase = Boolean(process.env.DATABASE_URL);

/**
 * `describe` for tests that need Postgres. Locally they are skipped when `DATABASE_URL` is
 * missing. In CI they are never skipped: they run and fail ("DATABASE_URL is not set"), so a
 * missing Postgres can't turn into a green build (spec 1.6). `database-guard.test.ts` states the
 * same rule with a single clear message.
 */
export const describeWithDatabase = describe.skipIf(!hasDatabase && !process.env.CI);

export interface TestDatabase {
  readonly database: Database;
  /** Name of the throw-away database. */
  readonly name: string;
  /** Connection URL of the throw-away database. */
  readonly url: string;
  /** Closes the pool and drops the database. */
  drop(): Promise<void>;
}

function adminUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error('DATABASE_URL is not set: integration tests need a Postgres database');
  }
  return url;
}

function urlForDatabase(url: string, databaseName: string): string {
  const parsed = new URL(url);
  parsed.pathname = `/${databaseName}`;
  return parsed.toString();
}

async function withAdminClient<T>(run: (client: Client) => Promise<T>): Promise<T> {
  const client = new Client({ connectionString: adminUrl() });
  await client.connect();
  try {
    return await run(client);
  } finally {
    await client.end();
  }
}

/** Creates a new database and, unless `migrate` is false, applies the real migrations to it. */
export async function createTestDatabase(
  options: { migrate?: boolean } = {},
): Promise<TestDatabase> {
  const name = `searud_test_${randomUUID().replaceAll('-', '')}`;
  await withAdminClient((client) => client.query(`CREATE DATABASE "${name}"`));

  const url = urlForDatabase(adminUrl(), name);
  const database = createDatabase({ kind: 'url', connectionString: url }, createLogger('silent'));
  const drop = async (): Promise<void> => {
    await database.close();
    // FORCE disconnects anyone still connected (Postgres 13 and later).
    await withAdminClient((client) =>
      client.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`),
    );
  };

  try {
    if (options.migrate !== false) await runMigrations(database, MIGRATIONS_DIR);
  } catch (error) {
    await drop();
    throw error;
  }
  return { database, name, url, drop };
}

/** Runs `run` against a throw-away database that is dropped afterwards, whatever happens. */
export async function withTestDatabase<T>(
  run: (testDb: TestDatabase) => Promise<T>,
  options: { migrate?: boolean } = {},
): Promise<T> {
  const testDb = await createTestDatabase(options);
  try {
    return await run(testDb);
  } finally {
    await testDb.drop();
  }
}

/**
 * Gives the current test file its own database: created before its tests, dropped after them.
 * Returns an accessor, because the database only exists once `beforeAll` has run.
 */
export function useTestDatabase(options: { migrate?: boolean } = {}): () => TestDatabase {
  let current: TestDatabase | undefined;
  beforeAll(async () => {
    current = await createTestDatabase(options);
  });
  afterAll(async () => {
    await current?.drop();
  });
  return () => {
    if (current === undefined) throw new Error('the test database is only available inside tests');
    return current;
  };
}

/** A TCP port nothing listens on, to simulate a database that is down. */
export async function closedPort(): Promise<number> {
  return await new Promise<number>((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address !== null ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}
