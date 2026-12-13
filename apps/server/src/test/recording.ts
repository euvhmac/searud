import { drizzle } from 'drizzle-orm/node-postgres';
import type { Pool } from 'pg';
import type { Executor } from '../db/client';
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

/** The part of a `pg` client that Drizzle calls. */
class RecordingClient {
  readonly queries: RecordedQuery[] = [];
  private readonly answers: unknown[][];

  constructor(answers: readonly unknown[][]) {
    this.answers = [...answers];
  }

  async query(config: { readonly text: string }, params: readonly unknown[] = []) {
    this.queries.push({ sql: config.text, params });
    const rows = this.answers.shift() ?? [];
    return { rows, rowCount: rows.length, command: '', oid: 0, fields: [] };
  }
}

export interface RecordingDb {
  readonly db: Executor;
  readonly queries: readonly RecordedQuery[];
}

/**
 * A database that answers the first statement with `answers[0]`, the second with `answers[1]`,
 * and so on (an empty result when they run out). Each answer is a list of rows, and a row is a
 * list of column values in the order of the `select` or `returning` clause: that is how Drizzle
 * reads them.
 */
export function recordingDb(...answers: unknown[][]): RecordingDb {
  const client = new RecordingClient(answers);
  const db: Executor = drizzle(client as unknown as Pool, { schema });
  return { db, queries: client.queries };
}
