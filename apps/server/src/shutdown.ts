import type { AppLogger } from './logger';

// Graceful shutdown. Cloud Run stops an idle instance with SIGTERM and gives it about 10 s, so
// the process closes the HTTP server and the database pool within 8 s and then exits (spec 2.2).

export const SHUTDOWN_TIMEOUT_MS = 8_000;

export interface ShutdownDeps {
  readonly app: { close(): Promise<unknown> };
  readonly database: { close(): Promise<void> };
  readonly logger: Pick<AppLogger, 'info' | 'error'>;
  readonly timeoutMs?: number;
  /** Replaced in tests; defaults to `process.exit`. */
  readonly exit?: (code: number) => void;
}

/** Returns the shutdown routine: the first call runs it, later calls are ignored. */
export function createShutdown(deps: ShutdownDeps): (signal: string) => Promise<void> {
  const { app, database, logger } = deps;
  const exit = deps.exit ?? ((code: number) => process.exit(code));
  let started = false;

  return async (signal) => {
    if (started) return;
    started = true;
    logger.info({ signal }, 'shutting down');

    const watchdog = setTimeout(() => {
      logger.error('shutdown took too long; forcing exit');
      exit(1);
    }, deps.timeoutMs ?? SHUTDOWN_TIMEOUT_MS);
    try {
      await app.close(); // stops accepting, lets in-flight requests finish, closes sockets
      await database.close();
      clearTimeout(watchdog);
      exit(0);
    } catch (error) {
      clearTimeout(watchdog);
      logger.error({ err: error }, 'shutdown failed');
      exit(1);
    }
  };
}

/** Wires the routine to SIGTERM (Cloud Run) and SIGINT (Ctrl+C). A second signal kills at once. */
export function installShutdownHandlers(deps: ShutdownDeps): void {
  const shutdown = createShutdown(deps);
  for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    process.once(signal, () => void shutdown(signal));
  }
}
