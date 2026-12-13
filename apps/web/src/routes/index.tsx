import type { AuthErrorCode } from '@searud/shared';
import { createFileRoute, Link, useRouter } from '@tanstack/react-router';
import { useState } from 'react';
import { ConnectionIndicator } from '../components/ConnectionIndicator';
import { fetchMe, logout, type User } from '../lib/api';
import { AUTH_ERROR_MESSAGES, parseAuthError } from '../lib/auth-errors';

export const Route = createFileRoute('/')({
  // `?auth_error=<code>` is how the server reports a failed login. Anything that is not one of
  // the known codes becomes `undefined`. The key is returned even then: the router merges the raw
  // search with this result, so leaving the key out would let the raw value through. The return
  // type says `?` so that links to "/" need no `search`.
  validateSearch: (search: Record<string, unknown>): { auth_error?: AuthErrorCode } => ({
    auth_error: parseAuthError(search.auth_error),
  }),
  // `null` means "no session": the visitor sees the login screen.
  loader: () => fetchMe(),
  component: HomePage,
});

function HomePage() {
  const user = Route.useLoaderData();
  const { auth_error: authError } = Route.useSearch();
  return user === null ? <LoginScreen authError={authError} /> : <Greeting user={user} />;
}

function LoginScreen({ authError }: { authError: AuthErrorCode | undefined }) {
  return (
    <>
      {authError === undefined ? null : (
        <p className="notice" role="alert">
          {AUTH_ERROR_MESSAGES[authError]}
        </p>
      )}
      {/* A plain link on purpose: /auth/login is a server route, not a route of this SPA. */}
      <a className="button" href="/auth/login">
        Entrar com Google
      </a>
      <p className="fine-print">
        <Link to="/privacidade">Política de privacidade</Link>
      </p>
    </>
  );
}

function Greeting({ user }: { user: User }) {
  const router = useRouter();
  const [logoutState, setLogoutState] = useState<'idle' | 'pending' | 'failed'>('idle');

  async function handleLogout() {
    setLogoutState('pending');
    try {
      await logout();
      // Re-reads /api/me, which now answers 401, and the login screen takes over.
      await router.invalidate();
    } catch {
      setLogoutState('failed');
    }
  }

  return (
    <>
      <p className="greeting">Olá, {user.name ?? user.email}</p>
      <ConnectionIndicator />
      {logoutState === 'failed' ? (
        <p className="notice" role="alert">
          Não foi possível sair. Tente de novo.
        </p>
      ) : null}
      <button
        className="button button-quiet"
        type="button"
        disabled={logoutState === 'pending'}
        onClick={handleLogout}
      >
        Sair
      </button>
    </>
  );
}
