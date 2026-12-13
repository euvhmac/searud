import { describe, expect, it } from 'vitest';
import { EXIT_FAILED, EXIT_USAGE } from './exit-codes';
import { runJob } from './job';
import { closedPort } from './test/db';

describe('runJob', () => {
  it('exits with the usage code when no command is given', async () => {
    expect(await runJob([], { LOG_LEVEL: 'silent' })).toBe(EXIT_USAGE);
  });

  it.each(['nope', 'constructor', '__proto__', 'toString'])(
    'exits with the usage code for the unknown command "%s"',
    async (command) => {
      expect(await runJob([command], { LOG_LEVEL: 'silent' })).toBe(EXIT_USAGE);
    },
  );

  it('exits with the usage code when the configuration is incomplete (names only, no values)', async () => {
    const env = { LOG_LEVEL: 'silent', NODE_ENV: 'production', DB_PASSWORD: 'never-printed' };

    expect(await runJob(['migrate'], env)).toBe(EXIT_USAGE);
  });

  it('exits with the failure code when the database cannot be reached', async () => {
    const port = await closedPort();
    const env = {
      LOG_LEVEL: 'silent',
      NODE_ENV: 'test',
      MIGRATIONS_DIR: './drizzle',
      DATABASE_URL: `postgres://searud:searud@127.0.0.1:${port}/searud`,
    };

    expect(await runJob(['migrate'], env)).toBe(EXIT_FAILED);
  });
});

describe('runJob whitelist', () => {
  /** The environment of a job whose database is (here) unreachable: a port nothing listens on. */
  async function jobEnv(extra: Record<string, string> = {}): Promise<Record<string, string>> {
    const port = await closedPort();
    return {
      LOG_LEVEL: 'silent',
      NODE_ENV: 'test',
      MIGRATIONS_DIR: './drizzle',
      DATABASE_URL: `postgres://searud:searud@127.0.0.1:${port}/searud`,
      ...extra,
    };
  }

  it.each([[[]], [['nope']], [['sync', '--prunee']], [['sync', 'extra']], [['list', '--prune']]])(
    'exits with the usage code for the arguments %j, before reading any variable',
    async (args) => {
      // No environment at all: the arguments are checked first, so there is nothing to complain about.
      expect(await runJob(['whitelist', ...args], { LOG_LEVEL: 'silent' })).toBe(EXIT_USAGE);
    },
  );

  it('sync needs ALLOWED_EMAILS: without it the exit code is the usage one', async () => {
    expect(await runJob(['whitelist', 'sync'], await jobEnv())).toBe(EXIT_USAGE);
    expect(await runJob(['whitelist', 'sync'], await jobEnv({ ALLOWED_EMAILS: '' }))).toBe(
      EXIT_USAGE,
    );
  });

  it('sync stops at an invalid or empty list without ever connecting to the database', async () => {
    // The database port is closed: reaching it would fail with the failure code, not the usage one.
    const invalid = await jobEnv({ ALLOWED_EMAILS: 'dev@example.com\nnot-an-address' });
    const comments = await jobEnv({ ALLOWED_EMAILS: '# nobody yet' });

    expect(await runJob(['whitelist', 'sync', '--prune'], invalid)).toBe(EXIT_USAGE);
    expect(await runJob(['whitelist', 'sync', '--prune'], comments)).toBe(EXIT_USAGE);
  });

  it('sync with a valid list fails with the failure code when the database cannot be reached', async () => {
    const env = await jobEnv({ ALLOWED_EMAILS: 'dev@example.com' });

    expect(await runJob(['whitelist', 'sync'], env)).toBe(EXIT_FAILED);
    expect(await runJob(['whitelist', 'sync', '--dry-run'], env)).toBe(EXIT_FAILED);
  });

  it('list does not need ALLOWED_EMAILS, and fails with the failure code when the database is down', async () => {
    expect(await runJob(['whitelist', 'list'], await jobEnv())).toBe(EXIT_FAILED);
  });

  it('exits with the usage code when the database variables are missing, whatever the command', async () => {
    const env = { LOG_LEVEL: 'silent', NODE_ENV: 'production', ALLOWED_EMAILS: 'dev@example.com' };

    expect(await runJob(['whitelist', 'list'], env)).toBe(EXIT_USAGE);
    expect(await runJob(['whitelist', 'sync'], env)).toBe(EXIT_USAGE);
  });
});
