import type { AuthErrorCode } from '@searud/shared';
import { createFileRoute, useRouter } from '@tanstack/react-router';
import { useState } from 'react';
import { ConnectionIndicator } from '../components/ConnectionIndicator';
import { RouteErrorContent } from '../components/RouteFallbacks';
import { LoginMenu, SignedInMenu } from '../components/title/TitleMenu';
import { TitleScreen } from '../components/title/TitleScreen';
import { fetchMe, fetchNotifications, logout, type User } from '../lib/api';
import { parseAuthError } from '../lib/auth-errors';

interface HomeLoaderData {
  user: User | null;
  pendingInvitesCount: number;
}

export const Route = createFileRoute('/')({
  // `?auth_error=<code>` is how the server reports a failed login. Anything that is not one of
  // the known codes becomes `undefined`. The key is returned even then: the router merges the raw
  // search with this result, so leaving the key out would let the raw value through. The return
  // type says `?` so that links to "/" need no `search`.
  validateSearch: (search: Record<string, unknown>): { auth_error?: AuthErrorCode } => ({
    auth_error: parseAuthError(search.auth_error),
  }),
  // `null` means "no session": the visitor sees the login menu without calling notifications.
  loader: async (): Promise<HomeLoaderData> => {
    const user = await fetchMe();
    if (user === null) {
      return { user: null, pendingInvitesCount: 0 };
    }
    // Notifications failure (or 404 before S1-05 is live) must never block the title screen.
    const pendingInvitesCount = await fetchNotifications()
      .then((response) => response.invites.length)
      .catch(() => 0);
    return { user, pendingInvitesCount };
  },
  component: HomePage,
  // While the loader waits or fails the player still sees the scene (I2 spec, 7.4), never a blank
  // screen: with no menu while it waits, and with the way out of the error when it fails.
  pendingComponent: TitlePending,
  errorComponent: TitleError,
});

function HomePage() {
  const { user, pendingInvitesCount } = Route.useLoaderData();
  const { auth_error: authError } = Route.useSearch();
  // One TitleScreen for both menus: logging out swaps the menu and the scene keeps playing.
  return (
    <TitleScreen>
      {user === null ? (
        <LoginMenu authError={authError} />
      ) : (
        <UserMenu user={user} pendingInvitesCount={pendingInvitesCount} />
      )}
    </TitleScreen>
  );
}

function TitlePending() {
  return (
    <TitleScreen>
      <p className="muted">Carregando…</p>
    </TitleScreen>
  );
}

function TitleError() {
  return (
    <TitleScreen>
      <RouteErrorContent />
    </TitleScreen>
  );
}

function UserMenu({ user, pendingInvitesCount }: { user: User; pendingInvitesCount: number }) {
  const router = useRouter();
  const [logoutState, setLogoutState] = useState<'idle' | 'pending' | 'failed'>('idle');

  async function handleLogout() {
    setLogoutState('pending');
    try {
      await logout();
      // Clear cached authenticated routes and re-read /api/me (now 401) so the login menu takes over.
      router.clearCache();
      await router.invalidate();
    } catch {
      setLogoutState('failed');
    }
  }

  return (
    <SignedInMenu
      name={user.name ?? user.email}
      connection={<ConnectionIndicator />}
      pendingInvitesCount={pendingInvitesCount}
      logoutFailed={logoutState === 'failed'}
      logoutPending={logoutState === 'pending'}
      onLogout={handleLogout}
    />
  );
}
