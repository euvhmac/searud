import { expect, it } from 'vitest';
import { createLogger } from '../logger';
import { describeWithDatabase, useTestDatabase } from '../test/db';
import { createDatabase, pingDatabase } from './client';

/** Polls until `condition` holds, so a test never depends on a fixed sleep. */
async function eventually(condition: () => boolean, timeoutMs = 5_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error('condition not met in time');
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

describeWithDatabase('database client', () => {
  const testDb = useTestDatabase();

  it('connects with a connection URL', async () => {
    const result = await testDb().database.pool.query('select 1 as one');

    expect(result.rows).toEqual([{ one: 1 }]);
  });

  it('connects with separate parts, as in production', async () => {
    const url = new URL(testDb().url);
    const database = createDatabase(
      {
        kind: 'parts',
        host: url.hostname,
        port: Number(url.port || 5432),
        database: url.pathname.slice(1),
        user: decodeURIComponent(url.username),
        password: decodeURIComponent(url.password),
      },
      createLogger('silent'),
    );
    try {
      const result = await database.pool.query('select current_database() as name');

      expect(result.rows).toEqual([{ name: testDb().name }]);
    } finally {
      await database.close();
    }
  });

  it('answers the readiness ping', async () => {
    expect(await pingDatabase(testDb().database.pool, 3_000)).toBe(true);
  });

  it('logs and recovers when the server drops an idle connection', async () => {
    // Simulates the VM restarting or the Direct VPC network resetting connections. Without the
    // pool 'error' listener this would be an unhandled event and would crash the process.
    const lines: string[] = [];
    const logger = createLogger('info', { write: (line) => void lines.push(line) });
    const probeUrl = new URL(testDb().url);
    probeUrl.searchParams.set('application_name', 'searud_terminate_probe');
    const database = createDatabase({ kind: 'url', connectionString: probeUrl.toString() }, logger);
    try {
      await database.pool.query('select 1'); // leaves one idle connection in the pool

      await testDb().database.pool.query(
        `select pg_terminate_backend(pid) from pg_stat_activity
          where application_name = 'searud_terminate_probe'`,
      );
      await eventually(() => lines.some((line) => line.includes('"severity":"ERROR"')));

      const result = await database.pool.query('select 2 as two');
      expect(result.rows).toEqual([{ two: 2 }]);
      expect(lines.join('')).toContain('idle database connection failed');
    } finally {
      await database.close();
    }
  });
});
