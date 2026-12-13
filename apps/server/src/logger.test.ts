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
  it('drops the query only for /auth/callback', () => {
    expect(sanitizeUrl('/auth/callback?code=1&state=2')).toBe('/auth/callback');
    expect(sanitizeUrl('/auth/callback')).toBe('/auth/callback');
    expect(sanitizeUrl('/?auth_error=not_allowed')).toBe('/?auth_error=not_allowed');
    expect(sanitizeUrl('/auth/login?next=/')).toBe('/auth/login?next=/');
    expect(sanitizeUrl(undefined)).toBeUndefined();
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
