import { statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import fastifyStatic from '@fastify/static';
import type { ApiError } from '@searud/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { pathOf } from './security';

// The SPA, served by the same process (spec 2.7), and the 404 rules of the whole server.

/** Routes owned by the server: they answer 404 in JSON and never fall back to the SPA. */
const RESERVED_PREFIXES = ['/api', '/auth', '/internal', '/ws'] as const;

const IMMUTABLE = 'public, max-age=31536000, immutable';
const REVALIDATE = 'no-cache';

export function isReservedPath(path: string): boolean {
  return RESERVED_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}

function acceptsHtml(request: FastifyRequest): boolean {
  return request.headers.accept?.includes('text/html') === true;
}

/** Vite names everything under `assets/` with a content hash, so those files never change. */
function isHashedAsset(root: string, filePath: string): boolean {
  const [firstSegment] = relative(root, filePath).split(sep);
  return firstSegment === 'assets';
}

function isFile(path: string): boolean {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

/**
 * Serves `publicDir` (the built SPA) when it is set, and installs the not-found handler:
 *   - `GET` for HTML outside the reserved prefixes -> `index.html` with status 200 (the SPA
 *     router takes over, so reloading a deep link works);
 *   - everything else -> `404` with a JSON body.
 * With no `publicDir` (development: Vite serves the SPA) nothing is served and every unknown
 * path is a JSON 404.
 */
export async function registerSpa(
  app: FastifyInstance,
  publicDir: string | undefined,
): Promise<void> {
  const root = publicDir === undefined ? undefined : resolve(publicDir);

  if (root !== undefined) {
    // @fastify/static only warns about a missing directory and then serves nothing. A wrong
    // PUBLIC_DIR (a broken image, a build that did not run) must stop the start instead.
    if (!isFile(join(root, 'index.html'))) {
      throw new Error(`PUBLIC_DIR (${root}) has no index.html: is the web app built?`);
    }
    await app.register(fastifyStatic, {
      root,
      // One route per file found at startup, so unknown paths reach the not-found handler below.
      wildcard: false,
      setHeaders: (reply, filePath) => {
        reply.header('cache-control', isHashedAsset(root, filePath) ? IMMUTABLE : REVALIDATE);
      },
    });
  }

  app.setNotFoundHandler(async (request, reply) => {
    const isSpaNavigation =
      root !== undefined &&
      request.method === 'GET' &&
      acceptsHtml(request) &&
      !isReservedPath(pathOf(request.url));
    if (isSpaNavigation) {
      return reply.sendFile('index.html');
    }

    const body: ApiError = { error: 'not_found' };
    return reply.code(404).send(body);
  });
}
