import { drizzle } from 'drizzle-orm/node-postgres';
import type { Pool } from 'pg';
import type { Database, Executor } from '../db/client';
import * as schema from '../db/schema';

// A Drizzle client that talks to nobody: it writes down each statement it is asked to run and
// answers with the rows the test prepared. The statements are the real ones Drizzle generates, so
// a test can check which table, which condition and which values a function uses without a
// Postgres. What this cannot prove is that Postgres accepts and runs them: that is the job of the
// integration tests (`*.int.test.ts`), which run in CI against a real database.

export interface RecordedQuery {
  /** The statement as Drizzle sends it, with `$1`, `$2`... in place of the values. */
  readonly sql: string;
  /** The values, as the driver gets them (a `Date` is already an ISO string). */
  readonly params: readonly unknown[];
}

/**
 * Decides the answer to a statement: a list of rows, where a row is a list of column values in the
 * order of the `select` or `returning` clause (that is how Drizzle reads them). Throwing makes the
 * statement fail, as a broken database would.
 */
export type Responder = (query: RecordedQuery) => unknown[][];

/** The part of a `pg` client that Drizzle calls. */
class RecordingClient {
  readonly queries: RecordedQuery[] = [];
  private readonly respond: Responder;

  constructor(respond: Responder) {
    this.respond = respond;
  }

  async query(config: { readonly text: string }, params: readonly unknown[] = []) {
    const query: RecordedQuery = { sql: config.text, params };
    this.queries.push(query);
    const rows = this.respond(query);
    return { rows, rowCount: rows.length, command: '', oid: 0, fields: [] };
  }
}

export interface RecordingDb {
  readonly db: Executor;
  readonly queries: readonly RecordedQuery[];
}

/**
 * A database that answers the first statement with `answers[0]`, the second with `answers[1]`,
 * and so on (an empty result when they run out).
 */
export function recordingDb(...answers: unknown[][][]): RecordingDb {
  const queue = [...answers];
  const client = new RecordingClient(() => queue.shift() ?? []);
  const db: Executor = drizzle(client as unknown as Pool, { schema });
  return { db, queries: client.queries };
}

export interface ScriptedDatabase {
  readonly database: Database;
  readonly queries: readonly RecordedQuery[];
}

/**
 * A whole `Database` (what `buildApp` takes) that `respond` answers statement by statement, so a
 * test can run the routes through their real code with no Postgres. Transactions work: `begin`,
 * `commit` and `rollback` are statements like any other, and show up in `queries`.
 */
export function scriptedDatabase(respond: Responder): ScriptedDatabase {
  const client = new RecordingClient(respond);
  return {
    database: {
      pool: client as unknown as Pool,
      orm: drizzle(client as unknown as Pool, { schema }),
      close: async () => {},
    },
    queries: client.queries,
  };
}
