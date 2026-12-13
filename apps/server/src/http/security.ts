import helmet from '@fastify/helmet';
import type { FastifyInstance } from 'fastify';
import type { ServerConfig } from '../config';

// Security headers (helmet) and the canonical host redirect (spec 2.4 and 2.7).

/** Paths answered on any host: the deploy and the smoke test reach the service by its run.app URL. */
const HOST_EXEMPT_PATHS: ReadonlySet<string> = new Set(['/healthz', '/readyz', '/internal']);
const HOST_EXEMPT_PREFIX = '/internal/';

export function pathOf(url: string): string {
  const queryStart = url.indexOf('?');
  return queryStart === -1 ? url : url.slice(0, queryStart);
}

export function isHostExempt(path: string): boolean {
  return HOST_EXEMPT_PATHS.has(path) || path.startsWith(HOST_EXEMPT_PREFIX);
}

/**
 * The CSP of spec 2.4. `connect-src` also names the WebSocket form of the public origin, because
 * not every browser lets 'self' cover `ws:`/`wss:`.
 */
export function buildContentSecurityPolicy(publicUrl: string): Record<string, string[]> {
  const { protocol, host } = new URL(publicUrl);
  const webSocketOrigin = `${protocol === 'https:' ? 'wss' : 'ws'}://${host}`;
  return {
    'default-src': ["'self'"],
    'img-src': ["'self'", 'data:', 'blob:'],
    'style-src': ["'self'"],
    'script-src': ["'self'"],
    'connect-src': ["'self'", webSocketOrigin],
    'frame-ancestors': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
  };
}

/** How many proxies stand between the client and the app: the Google front end of Cloud Run. */
export const TRUSTED_PROXY_HOPS = 1;

/**
 * Fastify's `trustProxy` for spec 2.4 ("`trustProxy: 1`, one hop"). Fastify 5.12 does not accept
 * a number: its types refuse it and at run time it fails closed (trusts nobody), which would make
 * `request.ip` the address of Google's front end for every user, and with it one shared bucket in
 * the rate limit of /auth/*. The same rule as a function: hop 0 is the TCP peer (the front end),
 * and the first address that is not trusted, the last entry the front end appended to
 * `X-Forwarded-For`, becomes `request.ip`. Entries the client wrote itself sit further left and
 * are ignored. Only valid because Cloud Run is reachable through that front end alone.
 */
export const trustFrontEnd = (_address: string, hop: number): boolean => hop < TRUSTED_PROXY_HOPS;

type SecurityConfig = Pick<ServerConfig, 'publicUrl' | 'isProduction'>;

export async function registerSecurity(
  app: FastifyInstance,
  config: SecurityConfig,
): Promise<void> {
  await app.register(helmet, {
    contentSecurityPolicy: {
      // Only the directives above: helmet's defaults would add `upgrade-insecure-requests`,
      // which breaks http://localhost in development.
      useDefaults: false,
      directives: buildContentSecurityPolicy(config.publicUrl),
    },
    xFrameOptions: { action: 'deny' },
    // vhmac.com hosts other subdomains, so HSTS must not cover them and must not be preloaded.
    // Browsers ignore HSTS over plain http, so development simply leaves it out.
    strictTransportSecurity: config.isProduction
      ? { maxAge: 31_536_000, includeSubDomains: false, preload: false }
      : false,
  });

  registerCanonicalHost(app, config.publicUrl);
}

/**
 * The service also answers on its `*.run.app` URL. A login started on one host cannot finish on
 * another (the `__Host-` cookie belongs to one host), so every other host gets a 308 to the
 * canonical URL, except for `isHostExempt` paths.
 *
 * It compares the raw `Host` header with the host of PUBLIC_URL. In development Vite proxies
 * with `changeOrigin: false`, so the server sees `localhost:5173`, which is exactly PUBLIC_URL's
 * host: no redirect, no loop.
 */
function registerCanonicalHost(app: FastifyInstance, publicUrl: string): void {
  const { origin, host: canonicalHost } = new URL(publicUrl);

  app.addHook('onRequest', async (request, reply) => {
    if (request.headers.host?.toLowerCase() === canonicalHost) return;
    if (isHostExempt(pathOf(request.url))) return;

    // Concatenate onto our own origin: never resolve the request target against it, so an
    // absolute-form target cannot turn this into an open redirect.
    const target = request.url.startsWith('/') ? `${origin}${request.url}` : `${origin}/`;
    return reply.redirect(target, 308);
  });
}
