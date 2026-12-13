import { afterEach, describe, expect, it, vi } from 'vitest';
import { createLogger } from '../logger';
import { closedPort } from '../test/db';
import { createDatabase, pingDatabase } from './client';

afterEach(() => {
  vi.useRealTimers();
});

describe('pingDatabase', () => {
  it('is true when the query answers', async () => {
    expect(await pingDatabase({ query: async () => ({ rows: [] }) }, 3_000)).toBe(true);
  });

  it('is false when the query fails', async () => {
    const failing = {
      query: async () => {
        throw new Error('connection refused');
      },
    };

    expect(await pingDatabase(failing, 3_000)).toBe(false);
  });

  it('is false, without waiting forever, when the query never answers', async () => {
    vi.useFakeTimers();
    const hanging = { query: () => new Promise<never>(() => undefined) };

    const result = pingDatabase(hanging, 3_000);
    await vi.advanceTimersByTimeAsync(2_999);
    expect(vi.getTimerCount()).toBe(1);
    await vi.advanceTimersByTimeAsync(1);

    expect(await result).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('leaves no timer behind when the query answers', async () => {
    vi.useFakeTimers();

    await pingDatabase({ query: async () => ({}) }, 3_000);

    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('createDatabase without a reachable server', () => {
  it('does not connect until the first query, and the ping then reports false', async () => {
    const port = await closedPort();
    const database = createDatabase(
      { kind: 'url', connectionString: `postgres://searud:searud@127.0.0.1:${port}/searud` },
      createLogger('silent'),
    );
    try {
      expect(database.pool.totalCount).toBe(0);

      expect(await pingDatabase(database.pool, 3_000)).toBe(false);
    } finally {
      await database.close();
    }
  });
});
