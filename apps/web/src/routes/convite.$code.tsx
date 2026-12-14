import type { InviteLinkPreview } from '@searud/shared';
import { createFileRoute, Link, useRouter } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { AppShell } from '../components/AppShell';
import { formatRulesetShort } from '../components/campaign/labels';
import { PageShell } from '../components/PageShell';
import { RouterLinkButton } from '../components/RouterLinkButton';
import { Badge } from '../components/ui/Badge';
import { Button, LinkButton } from '../components/ui/Button';
import { Notification } from '../components/ui/Notification';
import { Panel } from '../components/ui/Panel';
import {
  ApiRequestError,
  acceptInviteLink,
  fetchInviteLinkPreview,
  fetchMe,
  fetchNotifications,
  type User,
} from '../lib/api';
import './convite.$code.css';

interface InviteLinkLoaderData {
  user: User | null;
  preview: InviteLinkPreview | null;
  pendingInvitesCount: number;
}

export const Route = createFileRoute('/convite/$code')({
  loader: async ({ params }): Promise<InviteLinkLoaderData> => {
    const user = await fetchMe();
    // Visitors without a session see the Google login prompt with safe returnTo;
    // never call protected invite-link endpoints while logged out (S1 spec, 6.6).
    if (user === null) {
      return { user: null, preview: null, pendingInvitesCount: 0 };
    }
    const [preview, notifications] = await Promise.all([
      fetchInviteLinkPreview(params.code),
      fetchNotifications().catch(() => ({ invites: [] })),
    ]);
    return {
      user,
      preview,
      pendingInvitesCount: notifications.invites.length,
    };
  },
  component: InviteLinkPage,
});

function InviteLinkPage() {
  const { code } = Route.useParams();
  const { user, preview, pendingInvitesCount } = Route.useLoaderData();
  const router = useRouter();
  const [expiredOnAccept, setExpiredOnAccept] = useState(false);
  const [revokedOnAccept, setRevokedOnAccept] = useState(false);
  const [isAccepting, setIsAccepting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: reset local state when invite code changes
  useEffect(() => {
    setExpiredOnAccept(false);
    setRevokedOnAccept(false);
    setErrorMessage(null);
  }, [code]);

  if (user === null) {
    const loginHref = `/auth/login?returnTo=${encodeURIComponent(`/convite/${code}`)}`;
    return (
      <PageShell title="Convite de campanha">
        <div className="invite-link-page">
          <p className="invite-link-page__text">
            Você recebeu um link de convite para uma campanha no Searud. Entre com sua conta Google
            para ver os detalhes e aceitar o convite.
          </p>
          <div className="invite-link-page__actions">
            <LinkButton href={loginHref}>Entrar com Google</LinkButton>
          </div>
          <p className="invite-link-page__footer">
            <Link to="/">Voltar ao início</Link>
            <span aria-hidden="true">·</span>
            <Link to="/privacidade">Política de privacidade</Link>
          </p>
        </div>
      </PageShell>
    );
  }

  async function handleAccept() {
    setIsAccepting(true);
    setErrorMessage(null);
    try {
      const response = await acceptInviteLink(code);
      router.clearCache();
      await router.navigate({
        to: '/campanhas/$campaignId',
        params: { campaignId: response.campaignId },
        search: response.rejoined ? { rejoined: true } : {},
      });
    } catch (error) {
      if (error instanceof ApiRequestError) {
        if (error.status === 410 || error.code === 'invite_expired') {
          setExpiredOnAccept(true);
        } else if (error.status === 404) {
          setRevokedOnAccept(true);
        } else {
          setErrorMessage('Não foi possível aceitar o convite. Tente de novo.');
        }
      } else {
        setErrorMessage('Não foi possível aceitar o convite. Tente de novo.');
      }
    } finally {
      setIsAccepting(false);
    }
  }

  const isMissingOrRevoked = preview === null || revokedOnAccept;
  const isExpired = !isMissingOrRevoked && (preview.expired || expiredOnAccept);

  return (
    <AppShell title="Convite de campanha" pendingInvitesCount={pendingInvitesCount}>
      <div className="invite-link-page">
        {isMissingOrRevoked ? (
          <Panel as="section" className="invite-link-page__card">
            <p className="invite-link-page__text">
              Este link de convite é inválido ou foi revogado pelo mestre.
            </p>
            <div className="invite-link-page__actions">
              <RouterLinkButton to="/">Voltar ao início</RouterLinkButton>
            </div>
          </Panel>
        ) : isExpired ? (
          <Panel as="section" className="invite-link-page__card">
            <div className="invite-link-page__header">
              <h3 className="invite-link-page__campaign">{preview.campaignName}</h3>
              <Badge tone="danger">Expirado</Badge>
            </div>
            <p className="invite-link-page__text">
              Este link de convite expirou. Peça um novo ao mestre.
            </p>
            <div className="invite-link-page__actions">
              <RouterLinkButton to="/">Voltar ao início</RouterLinkButton>
            </div>
          </Panel>
        ) : preview.alreadyMember ? (
          <Panel as="section" className="invite-link-page__card">
            <div className="invite-link-page__header">
              <h3 className="invite-link-page__campaign">{preview.campaignName}</h3>
              <Badge tone="neutral">{formatRulesetShort(preview.ruleset)}</Badge>
            </div>
            <p className="invite-link-page__meta">Mestre: {preview.gmDisplayName}</p>
            <p className="invite-link-page__text">Você já participa desta campanha.</p>
            <div className="invite-link-page__actions">
              <RouterLinkButton
                to="/campanhas/$campaignId"
                params={{ campaignId: preview.campaignId }}
              >
                Abrir campanha
              </RouterLinkButton>
            </div>
          </Panel>
        ) : (
          <Panel as="section" className="invite-link-page__card">
            <div className="invite-link-page__header">
              <h3 className="invite-link-page__campaign">{preview.campaignName}</h3>
              <Badge tone="neutral">{formatRulesetShort(preview.ruleset)}</Badge>
            </div>
            <p className="invite-link-page__meta">Mestre: {preview.gmDisplayName}</p>
            <p className="invite-link-page__text">
              Você foi convidado para entrar nesta campanha como jogador.
            </p>
            {errorMessage !== null ? (
              <Notification tone="error">{errorMessage}</Notification>
            ) : null}
            <div className="invite-link-page__actions">
              <Button disabled={isAccepting} onClick={() => void handleAccept()}>
                {isAccepting ? 'Entrando…' : 'Aceitar convite'}
              </Button>
              <RouterLinkButton to="/">Voltar ao início</RouterLinkButton>
            </div>
          </Panel>
        )}
      </div>
    </AppShell>
  );
}
