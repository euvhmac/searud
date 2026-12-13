import Fastify, { type FastifyBaseLogger, type FastifyInstance } from 'fastify';
import type { ServerConfig } from './config';
import type { Database } from './db/client';
import { registerErrorHandling } from './http/errors';
import { registerHealthRoutes } from './http/health';
import { registerSecurity } from './http/security';
import { registerSpa } from './http/static';
import type { AppLogger } from './logger';

/**
 * Everything the app needs from the outside, injected so tests can build it without a network:
 * a real database in the integration tests, and (from S0-13 on) fakes for OIDC, the clock and
 * the Google JWKS. `main.ts` is the only place that builds the real ones.
 */
export interface AppDeps {
  readonly config: ServerConfig;
  readonly database: Database;
  readonly logger: AppLogger;
}

/**
 * Builds the Fastify app without listening. Order matters:
 *   1. error handler and security (headers, canonical host) before any route;
 *   2. S0-14 registers `@fastify/websocket` here, BEFORE the routes (spec 2.2);
 *   3. API routes (S0-13 and S0-14 add theirs next to the health routes);
 *   4. the SPA and the not-found handler last.
 */
export async function buildApp(deps: AppDeps): Promise<FastifyInstance> {
  const { config, database } = deps;
  // Typed as Fastify's own logger interface, so the app is a plain `FastifyInstance` everywhere.
  const loggerInstance: FastifyBaseLogger = deps.logger;
  const app = Fastify({ loggerInstance });

  registerErrorHandling(app);
  await registerSecurity(app, config);

  registerHealthRoutes(app, { appVersion: config.appVersion, pool: database.pool });

  await registerSpa(app, config.publicDir);
  return app;
}
