import { describe, expect, it } from 'vitest';
import { EXIT_FAILED, EXIT_OK, EXIT_USAGE } from '../exit-codes';
import { createLogger } from '../logger';
import { type Responder, scriptedDatabase } from '../test/recording';
import { parseWhitelistArgs, runWhitelist, type WhitelistRequest } from './cli';

// The whitelist commands, from their arguments to what they print, against a database that only a
// script stands in for. What matters most here is the OUTPUT: counts and masked addresses, never an
// address or a line of ALLOWED_EMAILS in clear, whatever happens.

describe('parseWhitelistArgs', () => {
  it('reads sync with its flags in any order', () => {
    expect(parseWhitelistArgs(['sync'])).toEqual({ command: 'sync', prune: false, dryRun: false });
    expect(parseWhitelistArgs(['sync', '--prune'])).toEqual({
      command: 'sync',
      prune: true,
      dryRun: false,
    });
    expect(parseWhitelistArgs(['sync', '--dry-run'])).toEqual({
      command: 'sync',
      prune: false,
      dryRun: true,
    });
    expect(parseWhitelistArgs(['sync', '--dry-run', '--prune'])).toEqual({
      command: 'sync',
      prune: true,
      dryRun: true,
    });
  });

  it('reads list, which takes no flags', () => {
    expect(parseWhitelistArgs(['list'])).toEqual({ command: 'list' });
  });

  it.each([
    [[]],
    [['nope']],
    [['SYNC']],
    [['--prune']],
    [['sync', '--prunee']],
    [['sync', '--prune=false']],
    [['sync', '-p']],
    [['sync', 'extra']],
    [['sync', '--prune', '--force']],
    [['list', '--prune']],
    [['list', 'extra']],
    [['constructor']],
    [['__proto__']],
  ])('is a usage error: %j', (args) => {
    expect(parseWhitelistArgs(args)).toBeUndefined();
  });
});

describe('runWhitelist', () => {
  interface Script {
    /** What `allowed_emails` holds when the command starts. */
    readonly current?: readonly string[];
    /** How many sessions a prune deletes. */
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
        return (script.current ?? []).map((email) => [email]);
      }
      if (sql.startsWith('insert into "allowed_emails"')) return params.map((email) => [email]);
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

  /** Runs a command and keeps what it logged (one JSON string per line) and what it asked the database. */
  async function run(
    request: WhitelistRequest,
    allowedEmails: string | undefined,
    script: Script = {},
  ) {
    const lines: string[] = [];
    const logger = createLogger('info', { write: (line) => void lines.push(line) });
    const { database, queries } = scriptedDatabase(scriptFor(script));
    const exitCode = await runWhitelist(request, { database, logger, allowedEmails });
    const logs = lines.map((line) => JSON.parse(line) as Record<string, unknown>);
    return {
      exitCode,
      logs,
      output: lines.join('\n'),
      statements: queries.map((query) => query.sql),
    };
  }

  const sync = (options: { prune?: boolean; dryRun?: boolean } = {}): WhitelistRequest => ({
    command: 'sync',
    prune: false,
    dryRun: false,
    ...options,
  });

  const LIST = ['dev@example.com', 'friend@example.com'].join('\n');

  describe('sync', () => {
    it('inserts the list and prints only counts: no address, masked or not', async () => {
      const { exitCode, logs, output } = await run(sync(), LIST, { current: ['dev@example.com'] });

      expect(exitCode).toBe(EXIT_OK);
      expect(logs).toEqual([
        expect.objectContaining({
          severity: 'INFO',
          message: 'whitelist synced',
          added: 1,
          existing: 1,
          total: 2,
          removed: 0,
          revokedSessions: 0,
          prune: false,
          dryRun: false,
        }),
      ]);
      expect(output).not.toContain('@');
    });

    it('normalizes and deduplicates before it syncs: capitals, spaces, comments, commas', async () => {
      const text = [
        '# the whole group',
        '  DEV@Example.com  ',
        'dev@example.com',
        'a@example.com, b@example.com',
        '',
      ].join('\r\n');

      const { logs, statements } = await run(sync(), text);

      expect(logs[0]).toMatchObject({ added: 3, existing: 0, total: 3 });
      expect(statements.some((sql) => sql.startsWith('insert into "allowed_emails"'))).toBe(true);
    });

    it('with prune, reports who was taken off and how many sessions ended, as counts', async () => {
      const { exitCode, logs, output } = await run(sync({ prune: true }), LIST, {
        current: ['dev@example.com', 'gone@example.com'],
        sessionsOfRemoved: 2,
      });

      expect(exitCode).toBe(EXIT_OK);
      expect(logs[0]).toMatchObject({
        message: 'whitelist synced',
        added: 1,
        existing: 1,
        total: 2,
        removed: 1,
        revokedSessions: 2,
        prune: true,
      });
      expect(output).not.toContain('@');
    });

    it('with --dry-run, says so, reports the same counts and runs no write', async () => {
      const { exitCode, logs, statements } = await run(sync({ prune: true, dryRun: true }), LIST, {
        current: ['dev@example.com', 'gone@example.com'],
        sessionsOfRemoved: 2,
      });

      expect(exitCode).toBe(EXIT_OK);
      expect(logs[0]).toMatchObject({
        message: 'whitelist sync (dry run: nothing was written)',
        added: 1,
        removed: 1,
        revokedSessions: 2,
        dryRun: true,
      });
      expect(statements.every((sql) => sql.startsWith('select'))).toBe(true);
    });

    it('refuses an invalid entry by its line number and never prints its text', async () => {
      const text = [
        'dev@example.com',
        'not-an-address-at-all',
        'friend@example.com',
        'two@@example.com',
      ].join('\n');

      const { exitCode, logs, output, statements } = await run(sync({ prune: true }), text);

      expect(exitCode).toBe(EXIT_USAGE);
      expect(logs).toEqual([expect.objectContaining({ severity: 'ERROR', lines: [2, 4] })]);
      expect(output).not.toContain('not-an-address');
      expect(output).not.toContain('two@@');
      expect(output).not.toContain('dev@example.com');
      expect(statements).toEqual([]);
    });

    it.each([
      ['an empty text', ''],
      ['only blank lines', '\n\n  \n'],
      ['only comments', '# nobody yet\n# still nobody'],
    ])('refuses %s, with or without prune, and touches nothing', async (_name, text) => {
      for (const prune of [true, false]) {
        const { exitCode, logs, statements } = await run(sync({ prune }), text, {
          current: ['dev@example.com'],
        });

        expect(exitCode).toBe(EXIT_USAGE);
        expect(logs).toEqual([expect.objectContaining({ severity: 'ERROR' })]);
        expect(statements).toEqual([]);
      }
    });

    it('refuses when ALLOWED_EMAILS is not set at all', async () => {
      const { exitCode, statements } = await run(sync(), undefined);

      expect(exitCode).toBe(EXIT_USAGE);
      expect(statements).toEqual([]);
    });

    it('fails with the failure code when the database does, and leaks no address', async () => {
      const { exitCode, logs, output } = await run(sync(), LIST, {
        current: [],
        failOn: 'insert into "allowed_emails"',
      });

      expect(exitCode).toBe(EXIT_FAILED);
      expect(logs).toEqual([
        expect.objectContaining({ severity: 'ERROR', message: 'whitelist sync failed' }),
      ]);
      // Drizzle puts the values of a failed query in its message: the logger must cut them out.
      expect(output).not.toContain('dev@example.com');
      expect(output).not.toContain('friend@example.com');
    });
  });

  describe('list', () => {
    it('prints the count and the addresses masked, never in clear', async () => {
      const { exitCode, logs, output } = await run({ command: 'list' }, undefined, {
        current: ['friend@example.com', 'dev@example.com'],
      });

      expect(exitCode).toBe(EXIT_OK);
      expect(logs).toEqual([
        expect.objectContaining({
          severity: 'INFO',
          message: 'whitelist listed',
          count: 2,
          emails: ['fr***@ex***.com', 'de***@ex***.com'],
        }),
      ]);
      expect(output).not.toContain('friend@example.com');
      expect(output).not.toContain('dev@example.com');
    });

    it('does not need ALLOWED_EMAILS', async () => {
      const { exitCode, logs } = await run({ command: 'list' }, undefined);

      expect(exitCode).toBe(EXIT_OK);
      expect(logs[0]).toMatchObject({ count: 0, emails: [] });
    });

    it('fails with the failure code when the database does', async () => {
      const { exitCode, logs } = await run({ command: 'list' }, undefined, {
        failOn: 'select "email" from "allowed_emails"',
      });

      expect(exitCode).toBe(EXIT_FAILED);
      expect(logs).toEqual([
        expect.objectContaining({ severity: 'ERROR', message: 'whitelist list failed' }),
      ]);
    });
  });
});
