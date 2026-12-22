import type { FastifyInstance, InjectOptions, LightMyRequestResponse } from 'fastify';
import { createLocalJWKSet, type JWTVerifyGetKey } from 'jose';
import { buildApp } from '../app';
import { type Env, loadServerConfig, type ServerConfig } from '../config';
import { createDatabase, type Database } from '../db/client';
import { type LiveSessionProvider, noLiveSessions } from '../internal/live-sessions';
import { createLogger } from '../logger';
import { createDbSessionRoomRepository, SessionRoomManager } from '../sessions/room-manager';
import { closedPort } from './db';
import { FakeOidc, TestClock } from './fakes';

// Helpers to build the app in tests: no network (Google is a fake, see `test/fakes.ts` and
// `test/google.ts`), and a database that is down unless the test hands in a real one (see
// `test/db.ts`).

export const TEST_PUBLIC_URL = 'https://searud.example.com';
export const TEST_HOST = 'searud.example.com';
export const TEST_VERSION = 'test-version';
/** The key that signs the flow cookie. Public here, so tests can sign cookies of their own. */
export const TEST_COOKIE_SECRET = 'test-cookie-secret-0123456789abcdef-0123456789';

const BASE_ENV: Env = {
  NODE_ENV: 'test',
  PORT: '8080',
  PUBLIC_URL: TEST_PUBLIC_URL,
  APP_VERSION: TEST_VERSION,
  MIGRATIONS_DIR: './drizzle',
  // Replaced by an unreachable database in `createTestApp`; only here to make the config valid.
  DATABASE_URL: 'postgres://searud:searud@127.0.0.1:1/searud',
  GOOGLE_CLIENT_ID: 'test-client-id',
  GOOGLE_CLIENT_SECRET: 'test-client-secret',
  COOKIE_SECRET: TEST_COOKIE_SECRET,
  LOG_LEVEL: 'info',
};

/** A valid environment for the server, with `overrides` on top (`undefined` removes a variable). */
export function testEnv(overrides: Readonly<Record<string, string | undefined>> = {}): Env {
  return { ...BASE_ENV, ...overrides };
}

export function testConfig(
  overrides: Readonly<Record<string, string | undefined>> = {},
): ServerConfig {
  return loadServerConfig(testEnv(overrides));
}

export interface TestApp {
  readonly app: FastifyInstance;
  readonly database: Database;
  readonly sessionRooms: SessionRoomManager;
  /** The Google the app talks to: tell it who logs in, or make it fail. */
  readonly oidc: FakeOidc;
  /** The app's clock; move it to expire sessions. */
  readonly clock: TestClock;
  /** Everything the app logged, one JSON string per line. */
  readonly logLines: string[];
  /** Same, parsed. */
  logs(): Record<string, unknown>[];
  close(): Promise<void>;
}

export interface TestAppOptions {
  /** Environment overrides (see `testEnv`). */
  readonly env?: Readonly<Record<string, string | undefined>>;
  /** A real database. Without it the app gets one that refuses connections. */
  readonly database?: Database;
  /** Google's signing keys (see `test/google.ts`). Without it Google publishes no keys at all. */
  readonly jwks?: JWTVerifyGetKey;
  /**
   * Which game sessions are live. Without it: uses `noLiveSessions` when no `database` is passed
   * (preserving DB-free unit tests), or the real Postgres provider when `database` is provided.
   */
  readonly liveSessions?: LiveSessionProvider;
  /** Optional `SessionRoomManager` override for tests that inspect room state or subscribers. */
  readonly sessionRooms?: SessionRoomManager;
}

/** A Google that publishes no keys: every ID token fails to verify against it. */
const NO_GOOGLE_KEYS: JWTVerifyGetKey = createLocalJWKSet({ keys: [] });

export async function createTestApp(options: TestAppOptions = {}): Promise<TestApp> {
  const logLines: string[] = [];
  const logger = createLogger('info', { write: (line) => void logLines.push(line) });

  const ownsDatabase = options.database === undefined;
  const database =
    options.database ??
    createDatabase(
      {
        kind: 'url',
        connectionString: `postgres://searud:searud@127.0.0.1:${await closedPort()}/searud`,
      },
      createLogger('silent'),
    );

  const config = testConfig(options.env);
  const oidc = new FakeOidc(`${config.publicUrl}/auth/callback`);
  const clock = new TestClock();
  const sessionRooms =
    options.sessionRooms ??
    new SessionRoomManager({
      repo: createDbSessionRoomRepository(database.orm),
      now: clock.now,
      logger,
    });

  let app: FastifyInstance;
  try {
    app = await buildApp({
      config,
      database,
      logger,
      oidc,
      jwks: options.jwks ?? NO_GOOGLE_KEYS,
      liveSessions:
        options.liveSessions ?? (options.database === undefined ? noLiveSessions : undefined),
      sessionRooms,
      now: clock.now,
    });
  } catch (error) {
    if (ownsDatabase) await database.close();
    throw error;
  }

  return {
    app,
    database,
    sessionRooms,
    oidc,
    clock,
    logLines,
    logs: () => logLines.map((line) => JSON.parse(line) as Record<string, unknown>),
    close: async () => {
      await app.close();
      if (ownsDatabase) await database.close();
    },
  };
}

/** `app.inject` with the canonical `Host` header unless the test sets another one. */
export function request(
  app: FastifyInstance,
  options: InjectOptions & { url: string },
): Promise<LightMyRequestResponse> {
  return app.inject({
    method: 'GET',
    ...options,
    headers: { host: TEST_HOST, ...options.headers },
  });
}
