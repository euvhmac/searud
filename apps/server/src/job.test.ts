import { describe, expect, it } from 'vitest';
import { EXIT_FAILED, EXIT_USAGE, runJob } from './job';
import { closedPort } from './test/db';

describe('runJob', () => {
  it('exits with the usage code when no command is given', async () => {
    expect(await runJob([], { LOG_LEVEL: 'silent' })).toBe(EXIT_USAGE);
  });

  it.each(['nope', 'whitelist', 'constructor', '__proto__', 'toString'])(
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
