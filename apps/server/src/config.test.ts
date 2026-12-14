import { describe, expect, it } from 'vitest';
import { ConfigError, type Env, loadJobConfig, loadServerConfig } from './config';

// Fake values only. The "secret" ones are distinctive on purpose: the tests check that they
// never show up in an error message.
const SECRET_DB_PASSWORD = 'db-password-that-must-not-leak';
const SECRET_COOKIE = 'cookie-secret-that-must-not-leak-0123456789';
const SECRET_CLIENT = 'client-secret-that-must-not-leak';

const productionEnv: Env = {
  NODE_ENV: 'production',
  PORT: '8080',
  PUBLIC_URL: 'https://searud.example.com',
  APP_VERSION: 'abc1234',
  PUBLIC_DIR: '/app/public',
  MIGRATIONS_DIR: '/app/drizzle',
  DB_HOST: '10.20.0.10',
  DB_PORT: '5432',
  DB_NAME: 'searud',
  DB_USER: 'searud',
  DB_PASSWORD: SECRET_DB_PASSWORD,
  GOOGLE_CLIENT_ID: 'client-id.apps.googleusercontent.com',
  GOOGLE_CLIENT_SECRET: SECRET_CLIENT,
  COOKIE_SECRET: SECRET_COOKIE,
  DEPLOY_SA_EMAIL: 'searud-deploy@example.com',
  LOG_LEVEL: 'info',
};

const developmentEnv: Env = {
  NODE_ENV: 'development',
  PORT: '8080',
  PUBLIC_URL: 'http://localhost:5173',
  APP_VERSION: 'dev',
  PUBLIC_DIR: '',
  MIGRATIONS_DIR: './drizzle',
  DATABASE_URL: 'postgres://searud:searud@localhost:5432/searud',
  GOOGLE_CLIENT_ID: 'dev-placeholder.apps.googleusercontent.com',
  GOOGLE_CLIENT_SECRET: 'dev-placeholder',
  COOKIE_SECRET: 'dev-only-cookie-secret-change-me-0123456789abcdef',
  LOG_LEVEL: 'debug',
};

function without(env: Env, ...names: string[]): Env {
  return Object.fromEntries(Object.entries(env).filter(([name]) => !names.includes(name)));
}

function configError(run: () => unknown): ConfigError {
  try {
    run();
  } catch (error) {
    if (error instanceof ConfigError) return error;
    throw error;
  }
  throw new Error('expected a ConfigError, but nothing was thrown');
}

describe('loadServerConfig', () => {
  it('loads a production environment that connects through the DB_* parts', () => {
    const config = loadServerConfig(productionEnv);

    expect(config).toEqual({
      nodeEnv: 'production',
      isProduction: true,
      port: 8080,
      publicUrl: 'https://searud.example.com',
      appVersion: 'abc1234',
      publicDir: '/app/public',
      migrationsDir: '/app/drizzle',
      database: {
        kind: 'parts',
        host: '10.20.0.10',
        port: 5432,
        database: 'searud',
        user: 'searud',
        password: SECRET_DB_PASSWORD,
      },
      google: {
        clientId: 'client-id.apps.googleusercontent.com',
        clientSecret: SECRET_CLIENT,
      },
      cookieSecret: SECRET_COOKIE,
      deploySaEmail: 'searud-deploy@example.com',
      openSignup: false,
      logLevel: 'info',
    });
  });

  it('loads a development environment that uses DATABASE_URL and has no SPA directory', () => {
    const config = loadServerConfig(developmentEnv);

    expect(config.isProduction).toBe(false);
    expect(config.publicUrl).toBe('http://localhost:5173');
    expect(config.publicDir).toBeUndefined();
    expect(config.deploySaEmail).toBeUndefined();
    expect(config.database).toEqual({
      kind: 'url',
      connectionString: 'postgres://searud:searud@localhost:5432/searud',
    });
  });

  it('also accepts the DB_* parts in development, and NODE_ENV=test', () => {
    const env: Env = { ...productionEnv, NODE_ENV: 'test' };

    expect(loadServerConfig(env).database.kind).toBe('parts');
    expect(loadServerConfig(env).isProduction).toBe(false);
  });

  it('stores PUBLIC_URL as a bare origin', () => {
    expect(
      loadServerConfig({ ...productionEnv, PUBLIC_URL: 'https://searud.example.com/' }),
    ).toMatchObject({ publicUrl: 'https://searud.example.com' });
    expect(
      loadServerConfig({ ...productionEnv, PUBLIC_URL: 'HTTP://LocalHost:5173' }),
    ).toMatchObject({ publicUrl: 'http://localhost:5173' });
  });

  it('treats an empty value as not set', () => {
    const config = loadServerConfig({ ...productionEnv, DEPLOY_SA_EMAIL: '', PUBLIC_DIR: '' });

    expect(config.deploySaEmail).toBeUndefined();
    expect(config.publicDir).toBeUndefined();
    expect(configError(() => loadServerConfig({ ...productionEnv, PORT: '' })).missing).toEqual([
      'PORT',
    ]);
  });

  it('defaults LOG_LEVEL to info and accepts it in any case', () => {
    expect(loadServerConfig(without(productionEnv, 'LOG_LEVEL')).logLevel).toBe('info');
    expect(loadServerConfig({ ...productionEnv, LOG_LEVEL: 'DEBUG' }).logLevel).toBe('debug');
  });

  it('lists every missing variable by name, and only by name', () => {
    const env = without(
      productionEnv,
      'PUBLIC_URL',
      'COOKIE_SECRET',
      'GOOGLE_CLIENT_SECRET',
      'DB_HOST',
    );

    const error = configError(() => loadServerConfig(env));

    expect(error.missing).toEqual(
      expect.arrayContaining(['PUBLIC_URL', 'COOKIE_SECRET', 'GOOGLE_CLIENT_SECRET', 'DB_HOST']),
    );
    expect(error.missing).toHaveLength(4);
    expect(error.invalid).toEqual([]);
    expect(error.message).toContain('missing variables:');
    for (const secret of [SECRET_DB_PASSWORD, SECRET_CLIENT]) {
      expect(error.message).not.toContain(secret);
    }
  });

  it('lists invalid variables by name without echoing their values', () => {
    const env: Env = {
      ...productionEnv,
      NODE_ENV: 'staging-secret-value',
      PORT: 'not-a-port',
      PUBLIC_URL: 'not a url, with a secret',
      COOKIE_SECRET: 'too-short-secret',
      DEPLOY_SA_EMAIL: 'not-an-email-secret',
      LOG_LEVEL: 'loud-secret',
    };

    const error = configError(() => loadServerConfig(env));

    expect(error.invalid).toEqual(
      expect.arrayContaining([
        'NODE_ENV',
        'PORT',
        'PUBLIC_URL',
        'COOKIE_SECRET',
        'DEPLOY_SA_EMAIL',
        'LOG_LEVEL',
      ]),
    );
    expect(error.missing).toEqual([]);
    for (const value of ['staging-secret-value', 'not-a-port', 'with a secret', 'too-short']) {
      expect(error.message).not.toContain(value);
    }
  });

  it.each([
    'https://searud.example.com/some/path',
    'https://searud.example.com/?q=1',
    'https://searud.example.com/#hash',
    'http://user:pass@localhost:5173',
    'ftp://searud.example.com',
  ])('rejects PUBLIC_URL that is not a bare http(s) origin (%s)', (publicUrl) => {
    const error = configError(() => loadServerConfig({ ...productionEnv, PUBLIC_URL: publicUrl }));

    expect(error.invalid).toEqual(['PUBLIC_URL']);
  });

  it('requires COOKIE_SECRET to have at least 32 characters', () => {
    const error = configError(() =>
      loadServerConfig({ ...productionEnv, COOKIE_SECRET: 'x'.repeat(31) }),
    );
    expect(error.invalid).toEqual(['COOKIE_SECRET']);

    expect(() =>
      loadServerConfig({ ...productionEnv, COOKIE_SECRET: 'x'.repeat(32) }),
    ).not.toThrow();
  });

  it('reports missing and invalid variables together', () => {
    const env = { ...without(productionEnv, 'APP_VERSION'), PORT: '99999' };

    const error = configError(() => loadServerConfig(env));

    expect(error.missing).toEqual(['APP_VERSION']);
    expect(error.invalid).toEqual(['PORT']);
    expect(error.message).toBe(
      'Invalid configuration (missing variables: APP_VERSION; invalid variables: PORT)',
    );
  });

  it('ignores DATABASE_URL in production and asks for the DB_* parts', () => {
    const env = {
      ...without(productionEnv, 'DB_HOST', 'DB_PORT', 'DB_NAME', 'DB_USER', 'DB_PASSWORD'),
      DATABASE_URL: 'postgres://searud:searud@localhost:5432/searud',
    };

    const error = configError(() => loadServerConfig(env));

    expect(error.missing).toEqual(['DB_HOST', 'DB_PORT', 'DB_NAME', 'DB_USER', 'DB_PASSWORD']);
  });

  it('requires a postgres URL when DATABASE_URL is used, and a valid DB_PORT otherwise', () => {
    expect(
      configError(() =>
        loadServerConfig({ ...developmentEnv, DATABASE_URL: 'mysql://u:p@localhost/db' }),
      ).invalid,
    ).toEqual(['DATABASE_URL']);
    expect(
      configError(() => loadServerConfig({ ...productionEnv, DB_PORT: 'five-four-three-two' }))
        .invalid,
    ).toEqual(['DB_PORT']);
  });

  describe('AUTH_OPEN_SIGNUP', () => {
    it('is off when it is not set, and when it is empty (an empty value means "not set")', () => {
      expect(loadServerConfig(productionEnv).openSignup).toBe(false);
      expect(loadServerConfig({ ...productionEnv, AUTH_OPEN_SIGNUP: '' }).openSignup).toBe(false);
    });

    it.each([
      ['true', true],
      ['false', false],
    ])('reads %s', (value, expected) => {
      const config = loadServerConfig({ ...productionEnv, AUTH_OPEN_SIGNUP: value });

      expect(config.openSignup).toBe(expected);
    });

    it.each([
      'TRUE',
      'True',
      'False',
      '1',
      '0',
      'yes',
      'no',
      'on',
      ' true',
      'true ',
      'treu-secret-looking-value',
    ])('fails at startup for %j, naming the variable and not its value', (value) => {
      const error = configError(() =>
        loadServerConfig({ ...productionEnv, AUTH_OPEN_SIGNUP: value }),
      );

      expect(error.invalid).toEqual(['AUTH_OPEN_SIGNUP']);
      expect(error.missing).toEqual([]);
      // The whole message: the name, and nothing of the value.
      expect(error.message).toBe('Invalid configuration (invalid variables: AUTH_OPEN_SIGNUP)');
    });

    it('is reported together with the other invalid variables', () => {
      const error = configError(() =>
        loadServerConfig({ ...productionEnv, AUTH_OPEN_SIGNUP: 'maybe', PORT: 'not-a-port' }),
      );

      expect(error.invalid).toEqual(expect.arrayContaining(['AUTH_OPEN_SIGNUP', 'PORT']));
      expect(error.invalid).toHaveLength(2);
    });

    it('is a variable of the service only: the job config does not read it', () => {
      const jobEnv: Env = {
        NODE_ENV: 'production',
        MIGRATIONS_DIR: '/app/drizzle',
        DB_HOST: '10.20.0.10',
        DB_PORT: '5432',
        DB_NAME: 'searud',
        DB_USER: 'searud',
        DB_PASSWORD: SECRET_DB_PASSWORD,
        AUTH_OPEN_SIGNUP: 'not-a-boolean',
      };

      expect(() => loadJobConfig(jobEnv)).not.toThrow();
    });
  });

  it('never needs ALLOWED_EMAILS (only the whitelist CLI reads it)', () => {
    expect(() => loadServerConfig(without(productionEnv, 'ALLOWED_EMAILS'))).not.toThrow();
  });
});

describe('loadJobConfig', () => {
  const jobProductionEnv: Env = {
    NODE_ENV: 'production',
    MIGRATIONS_DIR: '/app/drizzle',
    DB_HOST: '10.20.0.10',
    DB_PORT: '5432',
    DB_NAME: 'searud',
    DB_USER: 'searud',
    DB_PASSWORD: SECRET_DB_PASSWORD,
  };

  it('needs only the job variables: no GOOGLE_*, COOKIE_SECRET, PUBLIC_URL or PORT', () => {
    const config = loadJobConfig(jobProductionEnv);

    expect(config).toEqual({
      nodeEnv: 'production',
      migrationsDir: '/app/drizzle',
      database: {
        kind: 'parts',
        host: '10.20.0.10',
        port: 5432,
        database: 'searud',
        user: 'searud',
        password: SECRET_DB_PASSWORD,
      },
      allowedEmails: undefined,
      logLevel: 'info',
    });
  });

  it('works with DATABASE_URL in development', () => {
    const config = loadJobConfig({
      NODE_ENV: 'development',
      MIGRATIONS_DIR: './drizzle',
      DATABASE_URL: 'postgres://searud:searud@localhost:5432/searud',
      LOG_LEVEL: 'debug',
    });

    expect(config.database.kind).toBe('url');
    expect(config.logLevel).toBe('debug');
  });

  it('reads ALLOWED_EMAILS only when asked to require it', () => {
    const env: Env = { ...jobProductionEnv, ALLOWED_EMAILS: 'one@example.com\ntwo@example.com\n' };

    expect(loadJobConfig(env).allowedEmails).toBe('one@example.com\ntwo@example.com\n');
    expect(loadJobConfig(env, { requireAllowedEmails: true }).allowedEmails).toBe(
      'one@example.com\ntwo@example.com\n',
    );
    expect(
      configError(() => loadJobConfig(jobProductionEnv, { requireAllowedEmails: true })).missing,
    ).toEqual(['ALLOWED_EMAILS']);
  });

  it('lists the missing variables by name', () => {
    const error = configError(() =>
      loadJobConfig(without(jobProductionEnv, 'MIGRATIONS_DIR', 'DB_PASSWORD', 'NODE_ENV')),
    );

    expect(error.missing).toEqual(
      expect.arrayContaining(['NODE_ENV', 'MIGRATIONS_DIR', 'DB_PASSWORD']),
    );
    expect(error.message).not.toContain(SECRET_DB_PASSWORD);
  });
});
