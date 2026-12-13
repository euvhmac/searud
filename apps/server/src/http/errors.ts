import { STATUS_CODES } from 'node:http';
import type { ApiError } from '@searud/shared';
import type { FastifyInstance } from 'fastify';

// Every error answer is an `ApiError` (`{ error, message? }` from @searud/shared), and an
// unexpected failure never leaks its message to the client: it could carry SQL, paths or
// connection details. The details go to the logs instead.

/** `Not Found` -> `not_found`, `Internal Server Error` -> `internal_server_error`. */
export function errorCodeForStatus(statusCode: number): string {
  const text = STATUS_CODES[statusCode] ?? 'Error';
  return text.toLowerCase().replaceAll(/[^a-z0-9]+/g, '_');
}

/** The 4xx/5xx status an error carries (Fastify sets it on its own errors), else 500. */
function statusCodeOf(error: unknown): number {
  if (typeof error === 'object' && error !== null && 'statusCode' in error) {
    const { statusCode } = error;
    if (typeof statusCode === 'number' && statusCode >= 400 && statusCode <= 599) {
      return statusCode;
    }
  }
  return 500;
}

export function registerErrorHandling(app: FastifyInstance): void {
  app.setErrorHandler((error, request, reply) => {
    const statusCode = statusCodeOf(error);

    if (statusCode >= 500) {
      request.log.error({ err: error }, 'request failed');
      const body: ApiError = { error: errorCodeForStatus(statusCode) };
      return reply.code(statusCode).send(body);
    }

    // A client error (bad JSON, unsupported media type...): its message is safe to show.
    const message = error instanceof Error ? error.message : undefined;
    const body: ApiError = { error: errorCodeForStatus(statusCode), message };
    return reply.code(statusCode).send(body);
  });
}
