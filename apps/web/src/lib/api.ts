import { type MeResponse, MeResponseSchema } from '@searud/shared';

/** The logged-in user, as `GET /api/me` describes it. */
export type User = MeResponse['user'];

/**
 * `GET /api/me`. Resolves to the user, or to `null` when there is no session (HTTP 401, the
 * normal state of a visitor who has not logged in). Any other failure throws.
 */
export async function fetchMe(): Promise<User | null> {
  // `Accept` keeps the Vite dev server from answering with index.html if the proxy is missing.
  const response = await fetch('/api/me', { headers: { Accept: 'application/json' } });
  if (response.status === 401) {
    return null;
  }
  if (!response.ok) {
    throw new Error(`GET /api/me failed with HTTP ${response.status}`);
  }
  return MeResponseSchema.parse(await response.json()).user;
}

/**
 * `POST /auth/logout`: the server deletes the session and the cookie. The browser adds the
 * `Origin` header the server's CSRF check requires. A 401 means the session was already gone,
 * which is what the user asked for.
 */
export async function logout(): Promise<void> {
  const response = await fetch('/auth/logout', { method: 'POST' });
  if (!response.ok && response.status !== 401) {
    throw new Error(`POST /auth/logout failed with HTTP ${response.status}`);
  }
}
