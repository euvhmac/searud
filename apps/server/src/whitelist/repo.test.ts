import { describe, expect, it } from 'vitest';
import {
  type RecordedQuery,
  type Responder,
  recordingDb,
  scriptedDatabase,
} from '../test/recording';
import { isAllowed, listAllowedEmails, planSync, syncAllowedEmails } from './repo';

// The statements the whitelist functions send, checked without a database; `repo.int.test.ts` runs
// them in Postgres.

describe('isAllowed', () => {
  it('looks for the normalized address in allowed_emails', async () => {
    const { db, queries } = recordingDb([['dev@example.com']]);

    const allowed = await isAllowed(db, `  ${'dev@example.com'.toUpperCase()} \n`);

    expect(allowed).toBe(true);
    expect(queries).toHaveLength(1);
    expect(queries[0]?.sql).toBe(
      'select "email" from "allowed_emails" where "allowed_emails"."email" = $1 limit $2',
    );
    expect(queries[0]?.params).toEqual(['dev@example.com', 1]);
  });

  it('is false when the table has no such address', async () => {
    const { db } = recordingDb([]);

    expect(await isAllowed(db, 'stranger@example.com')).toBe(false);
  });
});

describe('listAllowedEmails', () => {
  it('reads every address in alphabetical order', async () => {
    const { db, queries } = recordingDb([['dev@example.com'], ['friend@example.com']]);

    const emails = await listAllowedEmails(db);

    expect(emails).toEqual(['dev@example.com', 'friend@example.com']);
    expect(queries.map((query) => query.sql)).toEqual([
      'select "email" from "allowed_emails" order by "allowed_emails"."email"',
    ]);
  });

  it('is empty when nobody is on the whitelist', async () => {
    const { db } = recordingDb([]);

    expect(await listAllowedEmails(db)).toEqual([]);
  });
});

describe('planSync', () => {
  it('adds what is not on the whitelist yet, in the order of the list, and counts the rest', () => {
    const plan = planSync(
      ['dev@example.com', 'friend@example.com'],
      ['new.b@example.com', 'dev@example.com', 'new.a@example.com'],
      false,
    );

    expect(plan).toEqual({
      add: ['new.b@example.com', 'new.a@example.com'],
      existing: 1,
      remove: [],
    });
  });

  it('removes nothing without prune, even what the list no longer has', () => {
    const plan = planSync(['gone@example.com', 'dev@example.com'], ['dev@example.com'], false);

    expect(plan.remove).toEqual([]);
  });

  it('removes what left the list with prune, sorted', () => {
    const plan = planSync(
      ['z.gone@example.com', 'dev@example.com', 'a.gone@example.com'],
      ['dev@example.com'],
      true,
    );

    expect(plan).toEqual({
      add: [],
      existing: 1,
      remove: ['a.gone@example.com', 'z.gone@example.com'],
    });
  });

  it('has nothing to do when the whitelist is already the list', () => {
    const plan = planSync(
      ['b@example.com', 'a@example.com'],
      ['a@example.com', 'b@example.com'],
      true,
    );

    expect(plan).toEqual({ add: [], existing: 2, remove: [] });
  });

  it('adds everything to an empty whitelist', () => {
    const plan = planSync([], ['a@example.com', 'b@example.com'], true);

    expect(plan).toEqual({ add: ['a@example.com', 'b@example.com'], existing: 0, remove: [] });
  });
});

describe('syncAllowedEmails', () => {
  interface Script {
    /** What `allowed_emails` holds when the sync starts. */
    readonly current: readonly string[];
    /** Rows the INSERT answers with; defaults to every address it was given. */
    readonly inserted?: readonly string[];
    /** How many sessions the DELETE finds. */
    readonly sessionsOfRemoved?: number;
    /** Statements that start with this text fail, as a broken database would. */
    readonly failOn?: string;
  }

  function scriptFor(script: Script): Responder {
    return ({ sql, params }) => {
      if (script.failOn !== undefined && sql.startsWith(script.failOn)) {
        throw new Error('the database failed');
      }
      if (sql.startsWith('select "email" from "allowed_emails"')) {
        return script.current.map((email) => [email]);
      }
      if (sql.startsWith('insert into "allowed_emails"')) {
        return (script.inserted ?? (params as string[])).map((email) => [email]);
      }
      if (sql.startsWith('select count(*) from "sessions"'))
        return [[script.sessionsOfRemoved ?? 0]];
      if (sql.startsWith('delete from "sessions"')) {
        return Array.from({ length: script.sessionsOfRemoved ?? 0 }, (_, index) => [
          `session-${index}`,
        ]);
      }
      if (sql.startsWith('delete from "allowed_emails"')) return params.map((email) => [email]);
      return [];
    };
  }

  /** The verb of a statement and, for writes, its table: `insert allowed_emails`, `begin`... */
  function summarize(query: RecordedQuery): string {
    const [verb = ''] = query.sql.split(' ');
    const table = /^(?:insert into|delete from|update) "(\w+)"/.exec(query.sql)?.[1];
    return table === undefined ? verb : `${verb} ${table}`;
  }

  const WANTED = ['dev@example.com', 'new@example.com'];

  async function sync(script: Script, wanted: readonly string[], prune: boolean, dryRun = false) {
    const { database, queries } = scriptedDatabase(scriptFor(script));
    const report = await syncAllowedEmails(database.orm, wanted, { prune, dryRun });
    return { report, queries, statements: queries.map(summarize) };
  }

  it('inserts only the new addresses, in one transaction, and counts them', async () => {
    const { report, queries, statements } = await sync(
      { current: ['dev@example.com', 'old@example.com'] },
      WANTED,
      false,
    );

    expect(statements).toEqual(['begin', 'select', 'insert allowed_emails', 'commit']);
    const insert = queries[2];
    expect(insert?.sql).toBe(
      'insert into "allowed_emails" ("email", "added_at") values ($1, default) on conflict do nothing returning "email"',
    );
    expect(insert?.params).toEqual(['new@example.com']);
    // `old` is not in the list but stays: only --prune takes anyone off.
    expect(report).toEqual({
      added: 1,
      existing: 1,
      total: 3,
      removed: 0,
      revokedSessions: 0,
    });
  });

  it('writes nothing, not even an empty INSERT, when the whitelist already has the list', async () => {
    const { report, statements } = await sync({ current: WANTED }, WANTED, false);

    expect(statements).toEqual(['begin', 'select', 'commit']);
    expect(report).toEqual({ added: 0, existing: 2, total: 2, removed: 0, revokedSessions: 0 });
  });

  it('counts the rows the database really inserted, not the ones it was asked to', async () => {
    // Someone else added the address between the read and the insert: ON CONFLICT DO NOTHING.
    const { report } = await sync({ current: ['dev@example.com'], inserted: [] }, WANTED, false);

    expect(report).toMatchObject({ added: 0, existing: 1, total: 1 });
  });

  it('with prune, deletes the sessions of the removed people and then the addresses', async () => {
    const { report, queries, statements } = await sync(
      {
        current: ['dev@example.com', 'gone@example.com', 'also.gone@example.com'],
        sessionsOfRemoved: 3,
      },
      WANTED,
      true,
    );

    expect(statements).toEqual([
      'begin',
      'select',
      'insert allowed_emails',
      'delete sessions',
      'delete allowed_emails',
      'commit',
    ]);
    const [, , , revokeSessions, removeEmails] = queries;
    expect(revokeSessions?.sql).toBe(
      'delete from "sessions" where "sessions"."user_id" in (select "id" from "users" where "users"."email" in ($1, $2)) returning "id"',
    );
    expect(revokeSessions?.params).toEqual(['also.gone@example.com', 'gone@example.com']);
    expect(removeEmails?.params).toEqual(['also.gone@example.com', 'gone@example.com']);
    expect(report).toEqual({
      added: 1,
      existing: 1,
      total: 2,
      removed: 2,
      revokedSessions: 3,
    });
  });

  it('with prune but nothing to remove, does not touch sessions or the addresses', async () => {
    const { statements } = await sync({ current: ['dev@example.com'] }, WANTED, true);

    expect(statements).toEqual(['begin', 'select', 'insert allowed_emails', 'commit']);
  });

  it('keeps the whitelist as it was when a statement fails: the transaction rolls back', async () => {
    const { database, queries } = scriptedDatabase(
      scriptFor({
        current: ['dev@example.com', 'gone@example.com'],
        failOn: 'delete from "allowed_emails"',
      }),
    );

    const run = syncAllowedEmails(database.orm, WANTED, { prune: true, dryRun: false });

    await expect(run).rejects.toThrow(/Failed query: delete from "allowed_emails"/);
    const statements = queries.map(summarize);
    expect(statements.at(-1)).toBe('rollback');
    expect(statements).not.toContain('commit');
  });

  describe('as a dry run', () => {
    it('only reads: no transaction, no INSERT, no DELETE', async () => {
      const { statements } = await sync(
        { current: ['dev@example.com', 'gone@example.com'], sessionsOfRemoved: 2 },
        WANTED,
        true,
        true,
      );

      expect(statements).toEqual(['select', 'select']);
    });

    it('reports what the real run would do, sessions included', async () => {
      const { report } = await sync(
        { current: ['dev@example.com', 'gone@example.com'], sessionsOfRemoved: 2 },
        WANTED,
        true,
        true,
      );

      expect(report).toEqual({ added: 1, existing: 1, total: 2, removed: 1, revokedSessions: 2 });
    });

    it('does not even look at sessions without prune', async () => {
      const { report, statements } = await sync(
        { current: ['gone@example.com'] },
        WANTED,
        false,
        true,
      );

      expect(statements).toEqual(['select']);
      expect(report).toEqual({ added: 2, existing: 0, total: 3, removed: 0, revokedSessions: 0 });
    });
  });
});
