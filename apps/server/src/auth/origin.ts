import type { ApiError } from '@searud/shared';
import type { FastifyInstance } from 'fastify';

// CSRF defense (spec 2.4), second layer after `SameSite=Lax`: a request that changes something
// must come from our own page. Browsers always send `Origin` on a POST, PUT, PATCH or DELETE,
// and a page of another site cannot forge it. The check is on the whole app, not on a list of
// routes, so a route added later is covered without anyone remembering.

/** Methods that only read. Everything else needs the right `Origin`. */
const SAFE_METHODS: ReadonlySet<string> = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Answers 403 to any request that is not GET, HEAD or OPTIONS unless its `Origin` header is
 * exactly the origin of `publicUrl`. A missing header, `Origin: null`, another site, another
 * scheme, a look-alike host or a trailing slash all fail: the comparison is on the whole string.
 */
export function registerOriginCheck(app: FastifyInstance, publicUrl: string): void {
  const allowedOrigin = new URL(publicUrl).origin;

  app.addHook('onRequest', async (request, reply) => {
    if (SAFE_METHODS.has(request.method)) return;
    if (request.headers.origin === allowedOrigin) return;

    // The value helps to spot a wrong PUBLIC_URL; it is the client's text, so it is cut short.
    request.log.warn(
      { method: request.method, origin: request.headers.origin?.slice(0, 100) },
      'csrf.origin_rejected',
    );
    const body: ApiError = { error: 'forbidden', message: 'Origin header missing or not allowed' };
    return reply.code(403).send(body);
  });
}
