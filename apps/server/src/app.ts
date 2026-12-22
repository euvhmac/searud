import rateLimit from '@fastify/rate-limit';
import websocket from '@fastify/websocket';
import Fastify, { type FastifyBaseLogger, type FastifyInstance } from 'fastify';
import type { JWTVerifyGetKey } from 'jose';
import type { OidcClient } from './auth/oidc';
import { registerAuth, registerMeRoute } from './auth/routes';
import { registerCampaignRoutes } from './campaigns/routes';
import type { ServerConfig } from './config';
import type { Database } from './db/client';
import { registerErrorHandling } from './http/errors';
import { registerHealthRoutes } from './http/health';
import { registerSecurity, trustFrontEnd } from './http/security';
import { registerSpa } from './http/static';
import {
  createDbLiveSessionProvider,
  type LiveSessionProvider,
  registerLiveSessionsRoute,
} from './internal/live-sessions';
import { registerInviteRoutes } from './invites/routes';
import type { AppLogger } from './logger';
import { registerPreferencesRoutes } from './preferences/routes';
import { createDbSessionRoomRepository, SessionRoomManager } from './sessions/room-manager';
import { registerSessionRoutes } from './sessions/routes';
import { registerDiagnosticChannel, WS_MAX_PAYLOAD_BYTES } from './ws/diagnostic';
import { registerSessionChannel } from './ws/session-channel';

/** Requests per minute per IP on `/api/*`. In memory: one instance (max-instances = 1). */
export const API_RATE_LIMIT_MAX = 120;

/**
 * Everything the app needs from the outside, injected so tests can build it without a network:
 * a real database in the integration tests, a fake OIDC client, a movable clock and a JWKS built
 * from a key of the test. `main.ts` is the only place that builds the real ones.
 */
export interface AppDeps {
  readonly config: ServerConfig;
  readonly database: Database;
  readonly logger: AppLogger;
  /** Talks to Google: the real client in `main.ts`, a fake in tests. */
  readonly oidc: OidcClient;
  /**
   * Google's public signing keys, to check the ID token of the deploy service account on
   * `/internal/*`. The remote set in `main.ts` (it fetches and caches the keys on first use), a
   * local one in tests.
   */
  readonly jwks: JWTVerifyGetKey;
  /**
   * Which game sessions are live, for the deploy lock. Defaults to querying `game_sessions` where
   * `status = 'live'` in Postgres (S2 spec 5.2, ADR 0006).
   */
  readonly liveSessions?: LiveSessionProvider;
  /**
   * In-memory cache of live session rooms. Defaults to a new `SessionRoomManager` backed by
   * `database.orm`; injected in tests that inspect or attach subscribers directly.
   */
  readonly sessionRooms?: SessionRoomManager;
  /** The clock. Defaults to the system clock; tests move it to expire sessions. */
  readonly now?: () => Date;
}

/**
 * Builds the Fastify app without listening. Order matters:
 *   1. error handler and security (headers, canonical host) before any route;
 *   2. `@fastify/websocket`, BEFORE the routes (spec 2.2): it wraps the handler of every route
 *      registered after it;
 *   3. API routes: health, then the login (cookies, CSRF check, /auth/*), then the rate-limited
 *      /api/* scope (/api/me, /api/preferences...), then the deploy lock (/internal/live-sessions),
 *      then the diagnostic channel (/ws), which needs the cookies of the login;
 *   4. the SPA and the not-found handler last.
 */
export async function buildApp(deps: AppDeps): Promise<FastifyInstance> {
  const { config, database, oidc } = deps;
  const now = deps.now ?? (() => new Date());
  // Typed as Fastify's own logger interface, so the app is a plain `FastifyInstance` everywhere.
  const loggerInstance: FastifyBaseLogger = deps.logger;
  // One trusted hop, the Google front end of Cloud Run: `request.ip` is the client address it
  // appended to X-Forwarded-For, and a header the client sent itself cannot change it. The rate
  // limit of /auth/* keys on this address (see `trustFrontEnd` for why it is not `trustProxy: 1`).
  const app = Fastify({ loggerInstance, trustProxy: trustFrontEnd });

  registerErrorHandling(app);
  await registerSecurity(app, config);
  const sessionRooms =
    deps.sessionRooms ??
    new SessionRoomManager({
      repo: createDbSessionRoomRepository(database.orm),
      now,
      logger: deps.logger,
    });

  // Register BEFORE `@fastify/websocket` so `preClose` sends 1012 (`CLOSE_SERVICE_RESTART`) to all
  // live session sockets before `@fastify/websocket`'s own `preClose` closes remaining clients.
  app.addHook('preClose', async () => {
    sessionRooms.closeAll();
  });

  await app.register(websocket, { options: { maxPayload: WS_MAX_PAYLOAD_BYTES } });

  // Belt-and-suspenders cleanup on close (idempotent with `preClose`).
  app.addHook('onClose', async () => {
    sessionRooms.closeAll();
  });

  registerHealthRoutes(app, { appVersion: config.appVersion, pool: database.pool });
  await registerAuth(app, { config, database, oidc, now });
  // Its own scope, so the API rate limit covers every route under /api and nothing else.
  await app.register(
    async (scope) => {
      await scope.register(rateLimit, { max: API_RATE_LIMIT_MAX, timeWindow: '1 minute' });
      const guardDeps = { isProduction: config.isProduction, database, now };
      registerMeRoute(scope, guardDeps);
      registerPreferencesRoutes(scope, guardDeps);
      registerCampaignRoutes(scope, { ...guardDeps, sessionRooms });
      registerSessionRoutes(scope, { ...guardDeps, sessionRooms });
      await registerInviteRoutes(scope, guardDeps);
    },
    { prefix: '/api' },
  );
  registerLiveSessionsRoute(app, {
    publicUrl: config.publicUrl,
    deploySaEmail: config.deploySaEmail,
    jwks: deps.jwks,
    liveSessions: deps.liveSessions ?? createDbLiveSessionProvider(database.orm),
  });
  registerDiagnosticChannel(app, {
    publicUrl: config.publicUrl,
    isProduction: config.isProduction,
    appVersion: config.appVersion,
    database,
    now,
  });
  registerSessionChannel(app, {
    publicUrl: config.publicUrl,
    isProduction: config.isProduction,
    database,
    sessionRooms,
    now,
  });

  await registerSpa(app, config.publicDir);
  return app;
}
