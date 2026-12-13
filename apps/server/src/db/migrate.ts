import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { Database } from './client';

/**
 * Applies every pending migration from `migrationsFolder` (the generated `drizzle/` directory).
 * Running it again with nothing pending is a no-op.
 *
 * Drizzle runs ALL pending migrations in one transaction (all or nothing) and takes no lock, so:
 *   - never use `CREATE INDEX CONCURRENTLY` or anything else that cannot run in a transaction;
 *   - never run two migrations at once (the deploy workflow's `concurrency` prevents it);
 *   - keep every migration compatible with the previous app revision, because the deploy
 *     migrates before it switches revisions (spec 2.6 and 7.6, DP-29).
 * The bookkeeping table is `drizzle.__drizzle_migrations`.
 */
export async function runMigrations(database: Database, migrationsFolder: string): Promise<void> {
  await migrate(database.orm, { migrationsFolder });
}
