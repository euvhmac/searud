import type { CampaignRole, CampaignSummary, Ruleset } from '@searud/shared';
import { type AnyRouter, createFileRoute, Link, redirect } from '@tanstack/react-router';
import { AppShell } from '../components/AppShell';
import { RouterLinkButton } from '../components/RouterLinkButton';
import { Badge, type BadgeTone } from '../components/ui/Badge';
import { Panel } from '../components/ui/Panel';
import { fetchCampaigns, fetchMe, fetchNotifications } from '../lib/api';
import './campanhas.index.css';

interface CampaignsLoaderData {
  campaigns: CampaignSummary[];
  pendingInvitesCount: number;
}

const RULESET_LABELS: Record<Ruleset, string> = {
  sotdl: 'SotDL',
  free: 'Livre',
};

const ROLE_META: Record<CampaignRole, { label: string; tone: BadgeTone }> = {
  gm: { label: 'Mestre', tone: 'ember' },
  player: { label: 'Jogador', tone: 'neutral' },
};

function formatParticipantCount(count: number): string {
  return count === 1 ? '1 participante' : `${count} participantes`;
}

function formatCampaignCount(count: number): string {
  return count === 1 ? '1 campanha ativa' : `${count} campanhas ativas`;
}

function formatPendingInvites(count: number): string {
  return count === 1 ? 'Você tem 1 convite pendente.' : `Você tem ${count} convites pendentes.`;
}

function formatNextSessionDate(iso: string): string | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(date);
}

export const Route = createFileRoute('/campanhas/')({
  loader: async (): Promise<CampaignsLoaderData> => {
    const user = await fetchMe();
    if (user === null) {
      throw redirect({ to: '/' });
    }
    const [campaignList, notifications] = await Promise.all([
      fetchCampaigns(),
      fetchNotifications().catch(() => ({ invites: [] })),
    ]);
    return {
      campaigns: campaignList.campaigns,
      pendingInvitesCount: notifications.invites.length,
    };
  },
  component: CampaignsIndexPage,
});

function CampaignsIndexPage() {
  const { campaigns, pendingInvitesCount } = Route.useLoaderData();

  return (
    <AppShell title="Minhas campanhas" wide pendingInvitesCount={pendingInvitesCount}>
      <div className="campaigns-page">
        {pendingInvitesCount > 0 ? (
          <div className="campaigns-page__invites-banner" role="status">
            <p className="campaigns-page__invites-copy">
              <Badge tone="ember">{pendingInvitesCount}</Badge>
              <span>{formatPendingInvites(pendingInvitesCount)}</span>
            </p>
            <Link<AnyRouter> to="/notificacoes" className="campaigns-page__invites-link">
              Ver notificações
            </Link>
          </div>
        ) : null}

        {campaigns.length === 0 ? (
          <Panel
            as="section"
            aria-labelledby="campaigns-empty-title"
            className="campaigns-page__empty"
          >
            <h3 id="campaigns-empty-title" className="campaigns-page__empty-title">
              Nenhuma campanha ainda.
            </h3>
            <p className="campaigns-page__empty-copy">
              Crie sua primeira campanha como mestre ou aceite um convite para entrar numa mesa.
            </p>
            <RouterLinkButton to="/campanhas/nova">Criar campanha</RouterLinkButton>
          </Panel>
        ) : (
          <>
            <div className="campaigns-page__header">
              <p className="campaigns-page__summary numeric">
                {formatCampaignCount(campaigns.length)}
              </p>
              <RouterLinkButton to="/campanhas/nova">Criar campanha</RouterLinkButton>
            </div>

            <ul className="campaigns-page__grid" aria-label="Lista de campanhas">
              {campaigns.map((campaign) => {
                const roleMeta = ROLE_META[campaign.role];
                const scheduledFor = campaign.nextSession?.scheduledFor ?? null;
                const formattedSessionDate =
                  scheduledFor === null ? null : formatNextSessionDate(scheduledFor);

                return (
                  <li key={campaign.id} className="campaigns-page__item">
                    <Panel className="campaign-card">
                      <div className="campaign-card__top">
                        <div className="campaign-card__badges">
                          <Badge tone="neutral">{RULESET_LABELS[campaign.ruleset]}</Badge>
                          <Badge tone={roleMeta.tone}>{roleMeta.label}</Badge>
                        </div>
                        <h3 className="campaign-card__title">
                          <Link<AnyRouter>
                            to={`/campanhas/${campaign.id}`}
                            className="campaign-card__link"
                          >
                            {campaign.name}
                          </Link>
                        </h3>
                      </div>

                      {campaign.description.trim().length > 0 ? (
                        <p className="campaign-card__description">{campaign.description}</p>
                      ) : null}

                      <dl className="campaign-card__meta">
                        <div className="campaign-card__meta-row">
                          <dt>Participantes</dt>
                          <dd className="numeric">
                            {formatParticipantCount(campaign.memberCount)}
                          </dd>
                        </div>
                        <div className="campaign-card__meta-row">
                          <dt>Próxima sessão</dt>
                          <dd className="numeric">
                            {formattedSessionDate !== null && scheduledFor !== null ? (
                              <time dateTime={scheduledFor}>{formattedSessionDate}</time>
                            ) : (
                              <span className="campaign-card__session-none">
                                Sem sessão agendada
                              </span>
                            )}
                          </dd>
                        </div>
                      </dl>
                    </Panel>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
    </AppShell>
  );
}
