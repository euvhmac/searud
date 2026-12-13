import type { ApiError, HealthResponse, ReadyResponse } from '@searud/shared';
import type { FastifyInstance } from 'fastify';
import { pingDatabase, type Queryable } from '../db/client';

/** How long `/ready` waits for the database before answering 503 (spec 2.3). */
export const READY_TIMEOUT_MS = 3_000;

export interface HealthDeps {
  readonly appVersion: string;
  /** What `/ready` pings: the connection pool. */
  readonly pool: Queryable;
  readonly readyTimeoutMs?: number;
}

/**
 * Why `/health` and `/ready`, not `/healthz` and `/readyz`: the Google front end of Cloud Run reserves
 * paths ending in `z` and answers some of them (`/healthz`) with its own 404 before the app sees the
 * request. The docs say to avoid them all ("Reserved URL paths" in the Cloud Run known issues).
 *
 * `/health`: the process is alive; it never touches the database, so a database outage does not
 *   make anyone restart the app.
 * `/ready`: `select 1` answers in time. It is the Cloud Run startup probe, so a revision that
 *   cannot reach the database (for example, Direct VPC egress not up yet) never gets traffic.
 */
export function registerHealthRoutes(app: FastifyInstance, deps: HealthDeps): void {
  app.get('/health', async (_request, reply) => {
    reply.header('cache-control', 'no-store');
    const body: HealthResponse = { status: 'ok', version: deps.appVersion };
    return body;
  });

  app.get('/ready', async (request, reply) => {
    reply.header('cache-control', 'no-store');
    if (await pingDatabase(deps.pool, deps.readyTimeoutMs ?? READY_TIMEOUT_MS)) {
      const body: ReadyResponse = { status: 'ready' };
      return body;
    }
    request.log.warn('readiness check failed: the database did not answer');
    reply.code(503);
    const body: ApiError = { error: 'not_ready', message: 'database unavailable' };
    return body;
  });
}
