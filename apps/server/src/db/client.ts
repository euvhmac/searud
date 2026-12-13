import { drizzle, type NodePgDatabase, type NodePgQueryResultHKT } from 'drizzle-orm/node-postgres';
import type { PgDatabase } from 'drizzle-orm/pg-core';
import { Pool, type PoolConfig } from 'pg';
import type { DatabaseConfig } from '../config';
import type { AppLogger } from '../logger';
import * as schema from './schema';

export type Orm = NodePgDatabase<typeof schema>;

/**
 * What the Drizzle client and a transaction (`orm.transaction((tx) => ...)`) have in common.
 * Functions that run queries take this, so the caller decides whether they join a transaction.
 */
export type Executor = PgDatabase<NodePgQueryResultHKT, typeof schema>;

/** The connection pool and the Drizzle client built on top of it. */
export interface Database {
  readonly pool: Pool;
  readonly orm: Orm;
  /** Ends the pool. Call it once, when the process (or the test file) is done. */
  close(): Promise<void>;
}

// Pool settings fixed by the spec (2.6). No TLS: the database sits on a private subnet (DP-05).
const POOL_SETTINGS: PoolConfig = {
  max: 5,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
  keepAlive: true,
};

function toPoolConfig(config: DatabaseConfig): PoolConfig {
  if (config.kind === 'url') {
    return { ...POOL_SETTINGS, connectionString: config.connectionString };
  }
  // Separate parts, not a URL: the password needs no escaping.
  return {
    ...POOL_SETTINGS,
    host: config.host,
    port: config.port,
    database: config.database,
    user: config.user,
    password: config.password,
  };
}

/**
 * Builds the pool without connecting: the first query opens the first connection, so the process
 * starts (and `/healthz` answers) even while the database is down; `/readyz` is what reports it.
 */
export function createDatabase(config: DatabaseConfig, logger: AppLogger): Database {
  const pool = new Pool(toPoolConfig(config));

  // Required: without a listener, an error on an idle connection (the VM restarted, the Direct VPC
  // network was reset) is an unhandled 'error' event and crashes the process. The pool drops the
  // broken connection by itself and opens a new one on the next query.
  pool.on('error', (error) => {
    logger.error({ err: error }, 'idle database connection failed; the pool will reconnect');
  });

  return {
    pool,
    orm: drizzle(pool, { schema }),
    close: () => pool.end(),
  };
}

/** The slice of a `pg` pool that `pingDatabase` needs (a stub is enough in tests). */
export interface Queryable {
  query(text: string): Promise<unknown>;
}

/**
 * True when `select 1` answers within `timeoutMs` (connecting included). This is what `/readyz`
 * uses, so it must never throw and never hang.
 */
export async function pingDatabase(queryable: Queryable, timeoutMs: number): Promise<boolean> {
  let timer: NodeJS.Timeout | undefined;
  const timedOut = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('database ping timed out')), timeoutMs);
  });
  try {
    await Promise.race([queryable.query('select 1'), timedOut]);
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
