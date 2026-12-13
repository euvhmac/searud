import { DrizzleQueryError } from 'drizzle-orm';
import { DatabaseError } from 'pg';
import { pino } from 'pino';
import { describe, expect, it } from 'vitest';
import { createBootstrapLogger, createLogger, createLoggerOptions, sanitizeUrl } from './logger';

type LogLine = Record<string, unknown>;

/** A logger whose output is captured as parsed JSON lines instead of going to stdout. */
function captureLogger(level: Parameters<typeof createLogger>[0] = 'trace') {
  const lines: string[] = [];
  const logger = createLogger(level, { write: (line) => void lines.push(line) });
  return { logger, lines, parsed: (): LogLine[] => lines.map((line) => JSON.parse(line)) };
}

describe('logger output', () => {
  it('writes one JSON object per line with severity, message and an ISO time', () => {
    const { logger, lines, parsed } = captureLogger();

    logger.info({ requestId: 'req-1' }, 'hello world');

    expect(lines).toHaveLength(1);
    expect(lines[0]?.endsWith('\n')).toBe(true);
    const [line] = parsed();
    expect(line).toMatchObject({ severity: 'INFO', message: 'hello world', requestId: 'req-1' });
    expect(new Date(String(line?.time)).toISOString()).toBe(line?.time);
    // The numeric level, pid and hostname are replaced or dropped: Cloud Logging has its own.
    expect(line).not.toHaveProperty('level');
    expect(line).not.toHaveProperty('pid');
    expect(line).not.toHaveProperty('hostname');
    expect(line).not.toHaveProperty('msg');
  });

  it.each([
    ['trace', 'DEBUG'],
    ['debug', 'DEBUG'],
    ['info', 'INFO'],
    ['warn', 'WARNING'],
    ['error', 'ERROR'],
    ['fatal', 'CRITICAL'],
  ] as const)('maps pino level %s to the Cloud Logging severity %s', (level, severity) => {
    const { logger, parsed } = captureLogger();

    logger[level]('message');

    expect(parsed()[0]?.severity).toBe(severity);
  });

  it('respects the configured level', () => {
    const { logger, lines } = captureLogger('warn');

    logger.debug('hidden');
    logger.info('hidden too');
    logger.warn('visible');

    expect(lines).toHaveLength(1);
  });

  it('serializes errors with their message and stack', () => {
    const { logger, parsed } = captureLogger();

    logger.error({ err: new Error('boom') }, 'it failed');

    const err = parsed()[0]?.err as { message: string; stack: string; type: string };
    expect(err.message).toBe('boom');
    expect(err.type).toBe('Error');
    expect(err.stack).toContain('boom');
  });
});

describe('e-mail masking', () => {
  it('masks an e-mail logged under the email key, whether the caller masked it or not', () => {
    const { logger, lines, parsed } = captureLogger();

    logger.warn({ email: 'joao.silva@example.com' }, 'auth.denied');
    logger.warn({ email: 'jo***@ex***.com' }, 'auth.denied');

    expect(parsed().map((line) => line.email)).toEqual(['jo***@ex***.com', 'jo***@ex***.com']);
    expect(lines.join('')).not.toContain('joao.silva');
  });

  it('leaves a missing or non-string email alone', () => {
    const { logger, parsed } = captureLogger();

    logger.info({ email: undefined }, 'no email');
    logger.info({ email: 42 }, 'odd email');

    expect(parsed().map((line) => line.email)).toEqual([undefined, 42]);
  });
});

describe('request and response serializers', () => {
  it('logs the request without headers', () => {
    const { logger, parsed } = captureLogger();

    logger.info(
      {
        req: {
          method: 'GET',
          url: '/api/me',
          host: 'searud.example.com',
          ip: '203.0.113.7',
          socket: { remotePort: 51234 },
          headers: { cookie: 'sid=secret-session', authorization: 'Bearer secret-token' },
        },
      },
      'incoming request',
    );

    const line = parsed()[0];
    expect(line?.req).toEqual({
      method: 'GET',
      url: '/api/me',
      host: 'searud.example.com',
      remoteAddress: '203.0.113.7',
      remotePort: 51234,
    });
    expect(JSON.stringify(line)).not.toContain('secret');
  });

  it('never logs the query string of /auth/callback (it carries code and state)', () => {
    const { logger, lines, parsed } = captureLogger();

    logger.info({ req: { method: 'GET', url: '/auth/callback?code=4%2Fabc&state=xyz' } }, 'in');

    expect(parsed()[0]?.req).toMatchObject({ url: '/auth/callback' });
    expect(lines.join('')).not.toContain('4%2Fabc');
    expect(lines.join('')).not.toContain('state=');
  });

  it('logs only the status code of a response', () => {
    const { logger, parsed } = captureLogger();

    logger.info({ res: { statusCode: 302, headers: { 'set-cookie': ['sid=secret'] } } }, 'done');

    expect(parsed()[0]?.res).toEqual({ statusCode: 302 });
  });
});

describe('sanitizeUrl', () => {
  it('drops the query of every /auth route', () => {
    expect(sanitizeUrl('/auth/callback?code=1&state=2')).toBe('/auth/callback');
    expect(sanitizeUrl('/auth/callback')).toBe('/auth/callback');
    expect(sanitizeUrl('/auth/login?next=/')).toBe('/auth/login');
    expect(sanitizeUrl('/auth/logout?x=1')).toBe('/auth/logout');
    expect(sanitizeUrl('/auth/anything/else?x=1')).toBe('/auth/anything/else');
    expect(sanitizeUrl('/auth?x=1')).toBe('/auth');
  });

  it('drops it however the path is spelled', () => {
    for (const url of [
      '/AUTH/callback?code=secret',
      '/%61uth/callback?code=secret',
      '/auth%2Fcallback?code=secret',
      '//auth/callback?code=secret',
      '/auth/callback/?code=secret',
      '/auth/%E0%A4%A?code=secret', // a malformed escape must not make it throw
    ]) {
      expect(sanitizeUrl(url), url).not.toContain('secret');
    }
  });

  it('drops the query of a target that is not an origin-form path', () => {
    expect(sanitizeUrl('http://searud.example.com/auth/callback?code=secret')).toBe(
      'http://searud.example.com/auth/callback',
    );
  });

  it('keeps the query of every other route', () => {
    expect(sanitizeUrl('/?auth_error=not_allowed')).toBe('/?auth_error=not_allowed');
    expect(sanitizeUrl('/api/me?x=1')).toBe('/api/me?x=1');
    expect(sanitizeUrl('/authors?id=1')).toBe('/authors?id=1');
    expect(sanitizeUrl('/healthz')).toBe('/healthz');
    expect(sanitizeUrl(undefined)).toBeUndefined();
  });
});

describe('error serializer', () => {
  /** What the app logs when a login query fails: a Drizzle error around a Postgres one. */
  function failedLoginQuery(email: string): Error {
    const cause = new DatabaseError(
      'duplicate key value violates unique constraint "users_google_sub_unique"',
      100,
      'error',
    );
    cause.code = '23505';
    cause.detail = `Key (email)=(${email}) already exists.`;
    return new DrizzleQueryError(
      'insert into "users" ("id", "google_sub", "email", "name") values (default, $1, $2, $3)',
      ['1234567890', email, 'Joao da Silva'],
      cause,
    );
  }

  it('keeps no e-mail, name or sub of a failed query, anywhere in the log line', () => {
    const { logger, lines } = captureLogger();

    logger.error({ err: failedLoginQuery('joao.silva@example.com') }, 'request failed');

    const line = lines.join('');
    expect(line).not.toContain('joao.silva');
    expect(line).not.toContain('Joao da Silva');
    expect(line).not.toContain('1234567890');
  });

  it('drops params and hides the params line, but keeps the query and the reason', () => {
    const { logger, parsed } = captureLogger();

    logger.error({ err: failedLoginQuery('joao.silva@example.com') }, 'request failed');

    const err = parsed()[0]?.err as Record<string, unknown>;
    expect(err).not.toHaveProperty('params');
    expect(err.type).toBe('DrizzleQueryError');
    expect(err.query).toBe(
      'insert into "users" ("id", "google_sub", "email", "name") values (default, $1, $2, $3)',
    );
    expect(String(err.message)).toContain('Failed query: insert into "users"');
    expect(String(err.message)).toContain('params: [omitted]');
    expect(String(err.message)).toContain('duplicate key value violates unique constraint');
    expect(String(err.stack)).toContain('params: [omitted]');
  });

  it('masks an e-mail that survives in a text of the error', () => {
    const { logger, lines, parsed } = captureLogger();
    const error = Object.assign(new Error('could not notify joao.silva@example.com'), {
      detail: 'Key (email)=(joao.silva@example.com) already exists.',
      nested: { deeper: ['also joao.silva@example.com'] },
    });

    logger.error({ err: error }, 'request failed');

    expect(lines.join('')).not.toContain('joao.silva');
    const err = parsed()[0]?.err as Record<string, unknown>;
    expect(err.message).toBe('could not notify jo***@ex***.com');
    expect(err.detail).toBe('Key (email)=(jo***@ex***.com) already exists.');
    expect(err.nested).toEqual({ deeper: ['also jo***@ex***.com'] });
  });

  it('masks the e-mail of an error that is only a cause', () => {
    const { logger, lines } = captureLogger();
    const outer = new Error('login failed', {
      cause: new Error('no such user joao.silva@example.com'),
    });

    logger.error({ err: outer }, 'request failed');

    expect(lines.join('')).not.toContain('joao.silva');
    expect(lines.join('')).toContain('no such user jo***@ex***.com');
  });

  it('survives circular references and very deep objects', () => {
    const { logger, lines } = captureLogger();
    const circular: Record<string, unknown> = { note: 'dev@example.com' };
    circular.self = circular;
    let deep: Record<string, unknown> = { leaf: 'dev@example.com' };
    for (let level = 0; level < 20; level += 1) deep = { child: deep };
    const error = Object.assign(new Error('odd'), { circular, deep });

    logger.error({ err: error }, 'request failed');

    expect(lines).toHaveLength(1);
    expect(lines.join('')).not.toContain('dev@example.com');
    expect(lines.join('')).toContain('[Circular]');
  });

  it('leaves what is not an error alone, and what is plain text readable', () => {
    const { logger, parsed } = captureLogger();

    logger.error({ err: 'just a string' }, 'a string was thrown');
    logger.error({ err: undefined }, 'nothing was thrown');
    logger.error({ err: new Error('plain failure at /app/dist/main.mjs') }, 'request failed');

    const [thrownString, nothing, plain] = parsed();
    expect(thrownString?.err).toBe('just a string');
    expect(nothing).not.toHaveProperty('err');
    expect(plain?.err).toMatchObject({ message: 'plain failure at /app/dist/main.mjs' });
  });
});

describe('redaction safety net', () => {
  it('censors cookies, authorization and set-cookie if a log call carries them', () => {
    // Same options as the real logger, minus the serializers (which already keep headers out),
    // so this exercises the redact paths themselves.
    const lines: string[] = [];
    const logger = pino(
      { ...createLoggerOptions('info'), serializers: {} },
      { write: (line) => void lines.push(line) },
    );

    logger.info(
      {
        req: {
          headers: {
            cookie: 'sid=secret-session',
            authorization: 'Bearer secret-token',
            host: 'h',
          },
        },
        res: { headers: { 'set-cookie': ['sid=secret-session'], 'content-type': 'text/html' } },
      },
      'headers were logged by mistake',
    );

    const line = JSON.parse(lines[0] ?? '{}') as {
      req: { headers: Record<string, string> };
      res: { headers: Record<string, unknown> };
    };
    expect(line.req.headers.cookie).toBe('[Redacted]');
    expect(line.req.headers.authorization).toBe('[Redacted]');
    expect(line.res.headers['set-cookie']).toBe('[Redacted]');
    // Everything else stays readable.
    expect(line.req.headers.host).toBe('h');
    expect(line.res.headers['content-type']).toBe('text/html');
    expect(lines[0]).not.toContain('secret');
  });
});

describe('createBootstrapLogger', () => {
  it('honours a valid LOG_LEVEL, whatever its letter case', () => {
    expect(createBootstrapLogger({ LOG_LEVEL: 'debug' }).level).toBe('debug');
    expect(createBootstrapLogger({ LOG_LEVEL: 'WARN' }).level).toBe('warn');
  });

  it('falls back to info when LOG_LEVEL is missing or not a level', () => {
    expect(createBootstrapLogger({}).level).toBe('info');
    expect(createBootstrapLogger({ LOG_LEVEL: '' }).level).toBe('info');
    expect(createBootstrapLogger({ LOG_LEVEL: 'verbose' }).level).toBe('info');
  });
});
