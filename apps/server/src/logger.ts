import type { DestinationStream, Logger, LoggerOptions } from 'pino';
import { pino } from 'pino';
import { type Env, LOG_LEVELS, type LogLevel } from './config';
import { maskEmail } from './whitelist/parse';

// Structured logs for Cloud Logging (spec 2.2): one JSON object per line on stdout, with the
// Cloud Logging `severity` and the text under `message`.

export type AppLogger = Logger;

/** pino level name -> Cloud Logging severity. */
const SEVERITY: Readonly<Record<string, string>> = {
  trace: 'DEBUG',
  debug: 'DEBUG',
  info: 'INFO',
  warn: 'WARNING',
  error: 'ERROR',
  fatal: 'CRITICAL',
};

/**
 * Paths pino censors if a log call ever carries them. The serializers below already keep headers
 * out of the request line; this is the safety net for a handler that logs them anyway.
 */
export const REDACT_PATHS: readonly string[] = [
  'req.headers.cookie',
  'req.headers.authorization',
  'res.headers["set-cookie"]',
];

interface RequestLike {
  readonly method?: string;
  readonly url?: string;
  readonly host?: string;
  readonly ip?: string;
  readonly socket?: { readonly remotePort?: number };
}

interface ResponseLike {
  readonly statusCode?: number;
}

/** `/auth/callback` carries the OAuth `code` and `state` in its query string: never log it. */
export function sanitizeUrl(url: string | undefined): string | undefined {
  if (url === undefined) return undefined;
  const queryStart = url.indexOf('?');
  if (queryStart === -1) return url;
  const path = url.slice(0, queryStart);
  return path === '/auth/callback' ? path : url;
}

function serializeRequest(request: RequestLike) {
  return {
    method: request.method,
    url: sanitizeUrl(request.url),
    host: request.host,
    remoteAddress: request.ip,
    remotePort: request.socket?.remotePort,
  };
}

function serializeResponse(response: ResponseLike) {
  return { statusCode: response.statusCode };
}

export function createLoggerOptions(logLevel: LogLevel): LoggerOptions {
  return {
    level: logLevel,
    messageKey: 'message',
    base: null,
    timestamp: pino.stdTimeFunctions.isoTime,
    formatters: {
      // Replaces the numeric `level` with the Cloud Logging `severity`.
      level: (label) => ({ severity: SEVERITY[label] ?? 'DEFAULT' }),
    },
    redact: { paths: [...REDACT_PATHS], censor: '[Redacted]' },
    serializers: {
      req: serializeRequest,
      res: serializeResponse,
      err: pino.stdSerializers.err,
      // An e-mail is only ever written masked, even if a caller forgets to mask it.
      email: (value: unknown) => (typeof value === 'string' ? maskEmail(value) : value),
    },
  };
}

/** `destination` is only for tests; by default the logger writes to stdout. */
export function createLogger(logLevel: LogLevel, destination?: DestinationStream): AppLogger {
  const options = createLoggerOptions(logLevel);
  return destination === undefined ? pino(options) : pino(options, destination);
}

/**
 * A logger for failures that happen before the configuration is valid (so there is no parsed
 * LOG_LEVEL yet): honours LOG_LEVEL when it is a valid level, otherwise logs at `info`.
 */
export function createBootstrapLogger(env: Env): AppLogger {
  const requested = env.LOG_LEVEL?.toLowerCase();
  return createLogger(LOG_LEVELS.find((level) => level === requested) ?? 'info');
}
