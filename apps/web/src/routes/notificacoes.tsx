import type { NotificationInvite } from '@searud/shared';
import { type AnyRouter, createFileRoute, redirect, useRouter } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { AppShell } from '../components/AppShell';
import { formatRulesetShort } from '../components/campaign/labels';
import { RouterLinkButton } from '../components/RouterLinkButton';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Notification } from '../components/ui/Notification';
import { Panel } from '../components/ui/Panel';
import {
  ApiRequestError,
  acceptEmailInvite,
  declineEmailInvite,
  fetchMe,
  fetchNotifications,
  type User,
} from '../lib/api';
import { formatShortDate } from '../lib/session-entry';
import './notificacoes.css';

interface NotificationsLoaderData {
  user: User;
  invites: NotificationInvite[];
}

export const Route = createFileRoute('/notificacoes')({
  loader: async (): Promise<NotificationsLoaderData> => {
    const user = await fetchMe();
    if (user === null) {
      throw redirect({ to: '/' });
    }
    const { invites } = await fetchNotifications();
    return { user, invites };
  },
  component: NotificationsPage,
});

type PageFeedback =
  | { status: 'idle' }
  | { status: 'ok'; message: string }
  | { status: 'error'; message: string };

function NotificationsPage() {
  const { invites: loadedInvites } = Route.useLoaderData();
  const router = useRouter();
  const [invites, setInvites] = useState<NotificationInvite[]>(loadedInvites);
  const [busyInviteId, setBusyInviteId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<PageFeedback>({ status: 'idle' });

  useEffect(() => {
    setInvites(loadedInvites);
  }, [loadedInvites]);

  async function handleAccept(invite: NotificationInvite) {
    setBusyInviteId(invite.id);
    setFeedback({ status: 'idle' });
    try {
      const response = await acceptEmailInvite(invite.id);
      setInvites((current) => current.filter((item) => item.id !== invite.id));
      router.clearCache();
      await router.navigate({
        to: '/campanhas/$campaignId',
        params: { campaignId: response.campaignId },
        search: response.rejoined ? { rejoined: true } : {},
      });
    } catch (error) {
      if (error instanceof ApiRequestError && (error.status === 404 || error.status === 409)) {
        setInvites((current) => current.filter((item) => item.id !== invite.id));
        setFeedback({
          status: 'error',
          message: 'Este convite não está mais pendente.',
        });
      } else {
        setFeedback({
          status: 'error',
          message: 'Não foi possível aceitar o convite. Tente de novo.',
        });
      }
    } finally {
      setBusyInviteId(null);
    }
  }

  async function handleDecline(invite: NotificationInvite) {
    setBusyInviteId(invite.id);
    setFeedback({ status: 'idle' });
    try {
      await declineEmailInvite(invite.id);
      setInvites((current) => current.filter((item) => item.id !== invite.id));
      router.clearCache();
      setFeedback({ status: 'ok', message: 'Convite recusado.' });
    } catch (error) {
      if (error instanceof ApiRequestError && (error.status === 404 || error.status === 409)) {
        setInvites((current) => current.filter((item) => item.id !== invite.id));
        setFeedback({
          status: 'error',
          message: 'Este convite não está mais pendente.',
        });
      } else {
        setFeedback({
          status: 'error',
          message: 'Não foi possível recusar o convite. Tente de novo.',
        });
      }
    } finally {
      setBusyInviteId(null);
    }
  }

  return (
    <AppShell title="Notificações" wide pendingInvitesCount={invites.length}>
      <div className="notifications-page">
        {feedback.status === 'ok' ? (
          <Notification tone="normal" icon="letter">
            {feedback.message}
          </Notification>
        ) : null}
        {feedback.status === 'error' ? (
          <Notification tone="error">{feedback.message}</Notification>
        ) : null}

        {invites.length === 0 ? (
          <Panel as="section" className="notifications-page__empty">
            <p className="notifications-page__empty-text">Nenhuma notificação pendente.</p>
            <div className="notifications-page__empty-actions">
              <RouterLinkButton<AnyRouter> to="/campanhas">Minhas campanhas</RouterLinkButton>
            </div>
          </Panel>
        ) : (
          <ul className="notifications-page__list">
            {invites.map((invite) => {
              const isBusy = busyInviteId === invite.id;
              const isAnyBusy = busyInviteId !== null;
              return (
                <li key={invite.id}>
                  <Panel as="section" className="notifications-page__card">
                    <div className="notifications-page__card-header">
                      <h3 className="notifications-page__campaign">{invite.campaignName}</h3>
                      <Badge tone="neutral">{formatRulesetShort(invite.ruleset)}</Badge>
                    </div>
                    <p className="notifications-page__meta">
                      <span>Mestre: {invite.gmDisplayName}</span>
                      <span aria-hidden="true">·</span>
                      <time className="numeric" dateTime={invite.createdAt}>
                        {formatShortDate(invite.createdAt)}
                      </time>
                    </p>
                    <div className="notifications-page__actions">
                      <Button disabled={isAnyBusy} onClick={() => void handleAccept(invite)}>
                        {isBusy ? 'Processando…' : 'Aceitar'}
                      </Button>
                      <Button disabled={isAnyBusy} onClick={() => void handleDecline(invite)}>
                        Recusar
                      </Button>
                    </div>
                  </Panel>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </AppShell>
  );
}
