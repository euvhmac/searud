import { createFileRoute, redirect } from '@tanstack/react-router';
import { SessionPage } from '../components/session/SessionPage';
import {
  type FetchSessionBootstrapResult,
  fetchMe,
  fetchNotifications,
  fetchSessionBootstrap,
  type User,
} from '../lib/api';

interface SessionRouteLoaderData {
  user: User;
  bootstrap: FetchSessionBootstrapResult;
  pendingInvitesCount: number;
}

export const Route = createFileRoute('/sessao/$sessionId')({
  loader: async ({ params }): Promise<SessionRouteLoaderData> => {
    const user = await fetchMe();
    if (user === null) {
      throw redirect({ to: '/' });
    }
    const [bootstrap, notifications] = await Promise.all([
      fetchSessionBootstrap(params.sessionId),
      fetchNotifications().catch(() => ({ invites: [] })),
    ]);
    return {
      user,
      bootstrap,
      pendingInvitesCount: notifications.invites.length,
    };
  },
  component: SessionRoutePage,
});

function SessionRoutePage() {
  const { bootstrap, pendingInvitesCount } = Route.useLoaderData();
  return <SessionPage bootstrap={bootstrap} pendingInvitesCount={pendingInvitesCount} />;
}
