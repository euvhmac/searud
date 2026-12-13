import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createShutdown, SHUTDOWN_TIMEOUT_MS } from './shutdown';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

function setup(
  overrides: { appClose?: () => Promise<unknown>; databaseClose?: () => Promise<void> } = {},
) {
  const calls: string[] = [];
  const exit = vi.fn<(code: number) => void>();
  const logger = {
    info: vi.fn(),
    error: vi.fn(),
  };
  const shutdown = createShutdown({
    app: {
      close:
        overrides.appClose ??
        (async () => {
          calls.push('app.close');
        }),
    },
    database: {
      close:
        overrides.databaseClose ??
        (async () => {
          calls.push('database.close');
        }),
    },
    logger,
    exit,
  });
  return { shutdown, calls, exit, logger };
}

describe('createShutdown', () => {
  it('closes the HTTP server, then the database, then exits with 0', async () => {
    const { shutdown, calls, exit, logger } = setup();

    await shutdown('SIGTERM');

    expect(calls).toEqual(['app.close', 'database.close']);
    expect(exit).toHaveBeenCalledExactlyOnceWith(0);
    expect(logger.info).toHaveBeenCalledWith({ signal: 'SIGTERM' }, 'shutting down');
    // The watchdog is cancelled once everything closed.
    expect(vi.getTimerCount()).toBe(0);
  });

  it('ignores a second signal while the first shutdown runs', async () => {
    const { shutdown, calls, exit } = setup();

    await Promise.all([shutdown('SIGTERM'), shutdown('SIGINT')]);

    expect(calls).toEqual(['app.close', 'database.close']);
    expect(exit).toHaveBeenCalledTimes(1);
  });

  it('exits with 1 and logs when closing fails', async () => {
    const { shutdown, exit, logger } = setup({
      appClose: async () => {
        throw new Error('close failed');
      },
    });

    await shutdown('SIGTERM');

    expect(exit).toHaveBeenCalledExactlyOnceWith(1);
    expect(logger.error).toHaveBeenCalledWith(expect.any(Object), 'shutdown failed');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('forces the exit after 8 s when closing hangs', async () => {
    const { shutdown, exit, logger } = setup({
      appClose: () => new Promise<never>(() => undefined),
    });

    void shutdown('SIGTERM');
    await vi.advanceTimersByTimeAsync(SHUTDOWN_TIMEOUT_MS - 1);
    expect(exit).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);

    expect(SHUTDOWN_TIMEOUT_MS).toBe(8_000);
    expect(exit).toHaveBeenCalledExactlyOnceWith(1);
    expect(logger.error).toHaveBeenCalledWith('shutdown took too long; forcing exit');
  });
});
