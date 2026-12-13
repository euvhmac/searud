import type { FastifyInstance, InjectOptions, LightMyRequestResponse } from 'fastify';
import { buildApp } from '../app';
import { type Env, loadServerConfig, type ServerConfig } from '../config';
import { createDatabase, type Database } from '../db/client';
import { createLogger } from '../logger';
import { closedPort } from './db';

// Helpers to build the app in tests: no network, and a database that is down unless the test
// hands in a real one (see `test/db.ts`).

export const TEST_PUBLIC_URL = 'https://searud.example.com';
export const TEST_HOST = 'searud.example.com';
export const TEST_VERSION = 'test-version';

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
  COOKIE_SECRET: 'test-cookie-secret-0123456789abcdef-0123456789',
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
}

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

  let app: FastifyInstance;
  try {
    app = await buildApp({ config: testConfig(options.env), database, logger });
  } catch (error) {
    if (ownsDatabase) await database.close();
    throw error;
  }

  return {
    app,
    database,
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
