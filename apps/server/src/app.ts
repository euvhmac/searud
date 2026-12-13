import Fastify, { type FastifyBaseLogger, type FastifyInstance } from 'fastify';
import type { OidcClient } from './auth/oidc';
import { registerAuth } from './auth/routes';
import type { ServerConfig } from './config';
import type { Database } from './db/client';
import { registerErrorHandling } from './http/errors';
import { registerHealthRoutes } from './http/health';
import { registerSecurity, trustFrontEnd } from './http/security';
import { registerSpa } from './http/static';
import type { AppLogger } from './logger';

/**
 * Everything the app needs from the outside, injected so tests can build it without a network:
 * a real database in the integration tests, a fake OIDC client and a movable clock. (S0-14 adds
 * the Google JWKS for `/internal/*`.) `main.ts` is the only place that builds the real ones.
 */
export interface AppDeps {
  readonly config: ServerConfig;
  readonly database: Database;
  readonly logger: AppLogger;
  /** Talks to Google: the real client in `main.ts`, a fake in tests. */
  readonly oidc: OidcClient;
  /** The clock. Defaults to the system clock; tests move it to expire sessions. */
  readonly now?: () => Date;
}

/**
 * Builds the Fastify app without listening. Order matters:
 *   1. error handler and security (headers, canonical host) before any route;
 *   2. S0-14 registers `@fastify/websocket` here, BEFORE the routes (spec 2.2);
 *   3. API routes: health, then the login (cookies, CSRF check, /auth/*, /api/me); S0-14 adds
 *      its own next to them;
 *   4. the SPA and the not-found handler last.
 */
export async function buildApp(deps: AppDeps): Promise<FastifyInstance> {
  const { config, database, oidc } = deps;
  // Typed as Fastify's own logger interface, so the app is a plain `FastifyInstance` everywhere.
  const loggerInstance: FastifyBaseLogger = deps.logger;
  // One trusted hop, the Google front end of Cloud Run: `request.ip` is the client address it
  // appended to X-Forwarded-For, and a header the client sent itself cannot change it. The rate
  // limit of /auth/* keys on this address (see `trustFrontEnd` for why it is not `trustProxy: 1`).
  const app = Fastify({ loggerInstance, trustProxy: trustFrontEnd });

  registerErrorHandling(app);
  await registerSecurity(app, config);

  registerHealthRoutes(app, { appVersion: config.appVersion, pool: database.pool });
  await registerAuth(app, { config, database, oidc, now: deps.now ?? (() => new Date()) });

  await registerSpa(app, config.publicDir);
  return app;
}
