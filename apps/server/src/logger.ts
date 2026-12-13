import type { DestinationStream, Logger, LoggerOptions } from 'pino';
import { pino } from 'pino';
import { type Env, LOG_LEVELS, type LogLevel } from './config';
import { maskEmail, maskEmailsInText } from './whitelist/parse';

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

/** True for `/auth` and everything under it, however the path is spelled (case, `%61`, `//`). */
function isAuthPath(path: string): boolean {
  let decoded = path;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    // A malformed escape: judge the text as it came.
  }
  const normalized = decoded.toLowerCase().replace(/^\/+/, '/');
  return normalized === '/auth' || normalized.startsWith('/auth/');
}

/**
 * The URL as it is logged. `/auth/callback` carries the OAuth `code` and `state` in its query
 * string, so the query of every `/auth` route is dropped (a new route there cannot leak it by
 * accident), and so is the query of anything that is not an origin-form target.
 */
export function sanitizeUrl(url: string | undefined): string | undefined {
  if (url === undefined) return undefined;
  const queryStart = url.indexOf('?');
  if (queryStart === -1) return url;
  const path = url.slice(0, queryStart);
  return isAuthPath(path) || !path.startsWith('/') ? path : url;
}

// What an error may not show (spec 2.2: an e-mail only appears masked). A failing Drizzle query
// puts its values in the message, in the stack and in `params`, and the Postgres error under
// `cause` adds a `detail` such as `Key (email)=(...) already exists`.
const OMITTED = '[omitted]';
const MAX_ERROR_DEPTH = 8;

/** The text Drizzle prints after `params:` for each error of the `cause` chain that has `params`. */
function printedParams(error: unknown): string[] {
  const printed: string[] = [];
  const seen = new Set<unknown>();
  for (let current = error; typeof current === 'object' && current !== null; ) {
    if (seen.has(current)) break;
    seen.add(current);
    const { params, cause } = current as { params?: unknown; cause?: unknown };
    if (Array.isArray(params)) printed.push(String(params));
    current = cause;
  }
  return printed;
}

function scrub(value: unknown, depth: number, onPath: WeakSet<object>): unknown {
  if (typeof value === 'string') return maskEmailsInText(value);
  if (typeof value !== 'object' || value === null) return value;
  if (onPath.has(value)) return '[Circular]';
  if (depth >= MAX_ERROR_DEPTH) return '[Truncated]';

  onPath.add(value);
  try {
    if (Array.isArray(value)) return value.map((item) => scrub(item, depth + 1, onPath));
    // Dates, URLs, buffers and the like are left to the JSON encoder.
    if (Object.prototype.toString.call(value) !== '[object Object]') return value;

    const clean: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(value)) {
      if (key !== 'params') clean[key] = scrub(child, depth + 1, onPath);
    }
    return clean;
  } finally {
    onPath.delete(value);
  }
}

/** Replaces the `params: ...` text of a failed query in the message and in the stack. */
function hidePrintedParams(serialized: unknown, printed: readonly string[]): unknown {
  if (printed.length === 0 || typeof serialized !== 'object' || serialized === null) {
    return serialized;
  }
  const copy: Record<string, unknown> = { ...serialized };
  for (const field of ['message', 'stack']) {
    const text = copy[field];
    if (typeof text === 'string') {
      copy[field] = printed.reduce(
        (result, params) => result.replaceAll(`\nparams: ${params}`, `\nparams: ${OMITTED}`),
        text,
      );
    }
  }
  return copy;
}

/**
 * The `err` serializer: pino's own (type, message, stack with its causes, extra properties), then
 *   - the values of a failed query are cut out (`params`, and the `params: ...` line that Drizzle
 *     puts in `message` and `stack`), and
 *   - every e-mail left in any text of the error is masked.
 */
export function serializeError(error: unknown): unknown {
  const serialized = pino.stdSerializers.err(error as Error);
  return scrub(hidePrintedParams(serialized, printedParams(error)), 0, new WeakSet());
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
      err: serializeError,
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
