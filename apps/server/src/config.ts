import { z } from 'zod';

// Environment configuration (spec 2.1). Two loaders, because the Cloud Run Job (migrations and
// whitelist CLI) only receives a subset of the variables the service gets:
//   - loadServerConfig(): everything the HTTP service needs (never ALLOWED_EMAILS);
//   - loadJobConfig():    NODE_ENV, MIGRATIONS_DIR, LOG_LEVEL, the database and, only for the
//                         whitelist commands, ALLOWED_EMAILS. Never GOOGLE_*, COOKIE_SECRET
//                         or PUBLIC_URL.
// A missing or invalid value stops the process with a message that lists variable NAMES only,
// never values: they may be secrets, and the message ends up in the logs.
// Never log a whole config object either: it carries secrets.

/** Environment variables as `process.env` exposes them (or as a test passes them). */
export type Env = Readonly<Record<string, string | undefined>>;

export const NODE_ENVS = ['development', 'production', 'test'] as const;
export type NodeEnv = (typeof NODE_ENVS)[number];

export const LOG_LEVELS = ['trace', 'debug', 'info', 'warn', 'error', 'fatal', 'silent'] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

/** How to reach Postgres: one URL (development and tests only) or separate parts (production). */
export type DatabaseConfig =
  | { readonly kind: 'url'; readonly connectionString: string }
  | {
      readonly kind: 'parts';
      readonly host: string;
      readonly port: number;
      readonly database: string;
      readonly user: string;
      readonly password: string;
    };

export interface ServerConfig {
  readonly nodeEnv: NodeEnv;
  readonly isProduction: boolean;
  readonly port: number;
  /** Canonical public origin, without a trailing slash (e.g. `https://searud.vhmac.com`). */
  readonly publicUrl: string;
  readonly appVersion: string;
  /** Directory with the built SPA; undefined means "do not serve it" (Vite does in development). */
  readonly publicDir: string | undefined;
  readonly migrationsDir: string;
  readonly database: DatabaseConfig;
  readonly google: { readonly clientId: string; readonly clientSecret: string };
  readonly cookieSecret: string;
  /** Service account allowed to call `/internal/*`; undefined makes those routes answer 503. */
  readonly deploySaEmail: string | undefined;
  /**
   * `AUTH_OPEN_SIGNUP`: when true, any Google account with a verified e-mail may log in and the
   * whitelist is not consulted. Off by default; the whitelist stays in the database either way.
   */
  readonly openSignup: boolean;
  readonly logLevel: LogLevel;
}

export interface JobConfig {
  readonly nodeEnv: NodeEnv;
  readonly migrationsDir: string;
  readonly database: DatabaseConfig;
  /** Raw `ALLOWED_EMAILS` text (one e-mail per line); only set when the environment has it. */
  readonly allowedEmails: string | undefined;
  readonly logLevel: LogLevel;
}

export interface JobConfigOptions {
  /** The whitelist commands need `ALLOWED_EMAILS`; `migrate` does not. */
  readonly requireAllowedEmails?: boolean;
}

/** Thrown when the environment is incomplete or invalid. The message never contains values. */
export class ConfigError extends Error {
  readonly missing: readonly string[];
  readonly invalid: readonly string[];

  constructor(missing: readonly string[], invalid: readonly string[]) {
    const parts: string[] = [];
    if (missing.length > 0) parts.push(`missing variables: ${missing.join(', ')}`);
    if (invalid.length > 0) parts.push(`invalid variables: ${invalid.join(', ')}`);
    super(`Invalid configuration (${parts.join('; ')})`);
    this.name = 'ConfigError';
    this.missing = missing;
    this.invalid = invalid;
  }
}

const portSchema = z.coerce.number().int().min(1).max(65535);

/** The origin of `value` if it is an http(s) origin and nothing else (no path, query or login). */
function toOrigin(value: string): string | undefined {
  try {
    const url = new URL(value);
    const isOrigin =
      (url.protocol === 'http:' || url.protocol === 'https:') &&
      url.pathname === '/' &&
      url.search === '' &&
      url.hash === '' &&
      url.username === '' &&
      url.password === '';
    return isOrigin ? url.origin : undefined;
  } catch {
    return undefined;
  }
}

/** `PUBLIC_URL`: an http(s) origin, stored without the trailing slash. */
const publicUrlSchema = z
  .string()
  .refine((value) => toOrigin(value) !== undefined)
  .transform((value) => toOrigin(value) ?? value);

/**
 * A strict boolean flag: only the exact texts `true` and `false`. Anything else (`1`, `yes`,
 * `TRUE`, a typo) is invalid, so a mistake never silently opens or closes the login.
 */
const strictBooleanSchema = z.enum(['true', 'false']).transform((value) => value === 'true');

const commonShape = {
  NODE_ENV: z.enum(NODE_ENVS),
  MIGRATIONS_DIR: z.string().min(1),
  // Optional, defaulting to `info`: the Cloud Run Job's variable list (spec 4.3) has no LOG_LEVEL.
  LOG_LEVEL: z.string().toLowerCase().pipe(z.enum(LOG_LEVELS)).default('info'),
};

const serverSchema = z.object({
  ...commonShape,
  PORT: portSchema,
  PUBLIC_URL: publicUrlSchema,
  APP_VERSION: z.string().min(1),
  PUBLIC_DIR: z.string().min(1).optional(),
  GOOGLE_CLIENT_ID: z.string().min(1),
  GOOGLE_CLIENT_SECRET: z.string().min(1),
  COOKIE_SECRET: z.string().min(32),
  DEPLOY_SA_EMAIL: z.email().optional(),
  // Optional, defaulting to `false`: the login is restricted to the whitelist unless asked.
  AUTH_OPEN_SIGNUP: strictBooleanSchema.optional(),
});

const jobSchema = z.object(commonShape);

/** Collects the names of everything wrong, so one error reports all of it at once. */
class Problems {
  readonly missing = new Set<string>();
  readonly invalid = new Set<string>();

  addZodIssues(error: z.ZodError, input: Env): void {
    for (const issue of error.issues) {
      const name = String(issue.path[0] ?? 'configuration');
      (input[name] === undefined ? this.missing : this.invalid).add(name);
    }
  }

  hasAny(): boolean {
    return this.missing.size > 0 || this.invalid.size > 0;
  }

  fail(): never {
    throw new ConfigError([...this.missing], [...this.invalid]);
  }
}

/** Drops unset and empty variables: an empty value (`FOO=`) means "not set". */
function definedValues(env: Env): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [name, value] of Object.entries(env)) {
    if (value !== undefined && value !== '') result[name] = value;
  }
  return result;
}

function isPostgresUrl(value: string): boolean {
  try {
    const { protocol } = new URL(value);
    return protocol === 'postgres:' || protocol === 'postgresql:';
  } catch {
    return false;
  }
}

const DB_PART_NAMES = ['DB_HOST', 'DB_PORT', 'DB_NAME', 'DB_USER', 'DB_PASSWORD'] as const;

/**
 * Production builds the connection from DB_* parts (no URL, no password escaping) and ignores
 * `DATABASE_URL`. Development and tests may use `DATABASE_URL` instead (spec 2.1).
 */
function resolveDatabase(
  input: Env,
  isProduction: boolean,
  problems: Problems,
): DatabaseConfig | undefined {
  const url = input.DATABASE_URL;
  if (!isProduction && url !== undefined) {
    if (isPostgresUrl(url)) return { kind: 'url', connectionString: url };
    problems.invalid.add('DATABASE_URL');
    return undefined;
  }

  for (const name of DB_PART_NAMES) {
    if (input[name] === undefined) problems.missing.add(name);
  }
  const { DB_HOST: host, DB_NAME: database, DB_USER: user, DB_PASSWORD: password } = input;
  const port = input.DB_PORT === undefined ? undefined : portSchema.safeParse(input.DB_PORT);
  if (port !== undefined && !port.success) problems.invalid.add('DB_PORT');

  if (host === undefined || database === undefined || user === undefined) return undefined;
  if (password === undefined || !port?.success) return undefined;
  return { kind: 'parts', host, port: port.data, database, user, password };
}

export function loadServerConfig(env: Env = process.env): ServerConfig {
  const input = definedValues(env);
  const problems = new Problems();

  const parsed = serverSchema.safeParse(input);
  if (!parsed.success) problems.addZodIssues(parsed.error, input);
  const database = resolveDatabase(input, input.NODE_ENV === 'production', problems);
  if (!parsed.success || database === undefined || problems.hasAny()) return problems.fail();

  const data = parsed.data;
  return {
    nodeEnv: data.NODE_ENV,
    isProduction: data.NODE_ENV === 'production',
    port: data.PORT,
    publicUrl: data.PUBLIC_URL,
    appVersion: data.APP_VERSION,
    publicDir: data.PUBLIC_DIR,
    migrationsDir: data.MIGRATIONS_DIR,
    database,
    google: { clientId: data.GOOGLE_CLIENT_ID, clientSecret: data.GOOGLE_CLIENT_SECRET },
    cookieSecret: data.COOKIE_SECRET,
    deploySaEmail: data.DEPLOY_SA_EMAIL,
    openSignup: data.AUTH_OPEN_SIGNUP ?? false,
    logLevel: data.LOG_LEVEL,
  };
}

export function loadJobConfig(env: Env = process.env, options: JobConfigOptions = {}): JobConfig {
  const input = definedValues(env);
  const problems = new Problems();

  const parsed = jobSchema.safeParse(input);
  if (!parsed.success) problems.addZodIssues(parsed.error, input);
  const database = resolveDatabase(input, input.NODE_ENV === 'production', problems);
  const allowedEmails = input.ALLOWED_EMAILS;
  if (options.requireAllowedEmails === true && allowedEmails === undefined) {
    problems.missing.add('ALLOWED_EMAILS');
  }
  if (!parsed.success || database === undefined || problems.hasAny()) return problems.fail();

  const data = parsed.data;
  return {
    nodeEnv: data.NODE_ENV,
    migrationsDir: data.MIGRATIONS_DIR,
    database,
    allowedEmails,
    logLevel: data.LOG_LEVEL,
  };
}
