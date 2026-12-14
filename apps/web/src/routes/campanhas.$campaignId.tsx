import type { CampaignDetail } from '@searud/shared';
import { type AnyRouter, createFileRoute, Link, redirect } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { AppShell } from '../components/AppShell';
import { GmPanel } from '../components/campaign/GmPanel';
import { LeaveCampaignSection } from '../components/campaign/LeaveCampaignSection';
import { formatCampaignRole, formatRulesetShort } from '../components/campaign/labels';
import { MembersSection } from '../components/campaign/MembersSection';
import { NextSessionCard } from '../components/campaign/NextSessionCard';
import { SessionHistorySection } from '../components/campaign/SessionHistorySection';
import { RouterLinkButton } from '../components/RouterLinkButton';
import { Badge } from '../components/ui/Badge';
import { Notification } from '../components/ui/Notification';
import { fetchCampaignDetail, fetchMe, fetchNotifications, type User } from '../lib/api';
import './campanhas.$campaignId.css';

interface CampaignDetailLoaderData {
  user: User;
  campaign: CampaignDetail | null;
  pendingInvitesCount: number;
}

export const Route = createFileRoute('/campanhas/$campaignId')({
  validateSearch: (search: Record<string, unknown>): { rejoined?: boolean } => ({
    rejoined: search.rejoined === true || search.rejoined === 'true' ? true : undefined,
  }),
  loader: async ({ params }): Promise<CampaignDetailLoaderData> => {
    const user = await fetchMe();
    if (user === null) {
      throw redirect({ to: '/' });
    }
    const [campaign, notifications] = await Promise.all([
      fetchCampaignDetail(params.campaignId),
      fetchNotifications().catch(() => ({ invites: [] })),
    ]);
    return {
      user,
      campaign,
      pendingInvitesCount: notifications.invites.length,
    };
  },
  component: CampaignDetailPage,
});

function CampaignDetailPage() {
  const { campaign: loadedCampaign, pendingInvitesCount } = Route.useLoaderData();
  const { rejoined } = Route.useSearch();
  const [campaign, setCampaign] = useState<CampaignDetail | null>(loadedCampaign);

  useEffect(() => {
    setCampaign(loadedCampaign);
  }, [loadedCampaign]);

  if (campaign === null) {
    return (
      <AppShell title="Campanha não encontrada" pendingInvitesCount={pendingInvitesCount}>
        <div className="campaign-not-found">
          <p className="campaign-not-found__text">
            Esta campanha não foi encontrada ou você não participa dela no momento.
          </p>
          <div className="campaign-not-found__actions">
            <RouterLinkButton<AnyRouter> to="/campanhas">
              Voltar para Minhas campanhas
            </RouterLinkButton>
          </div>
        </div>
      </AppShell>
    );
  }

  const isGm = campaign.role === 'gm';

  return (
    <AppShell title={campaign.name} wide pendingInvitesCount={pendingInvitesCount}>
      <div className="campaign-detail">
        <header className="campaign-detail__header">
          <div className="campaign-detail__topbar">
            <Link<AnyRouter> to="/campanhas" className="campaign-detail__back">
              ← Minhas campanhas
            </Link>
            <div className="campaign-detail__badges">
              <Badge tone="neutral">{formatRulesetShort(campaign.ruleset)}</Badge>
              <Badge tone={isGm ? 'ember' : 'neutral'}>{formatCampaignRole(campaign.role)}</Badge>
            </div>
          </div>

          {campaign.description.trim().length > 0 ? (
            <p className="campaign-detail__description">{campaign.description}</p>
          ) : null}
        </header>

        {rejoined === true ? (
          <Notification tone="normal" icon="door">
            Você voltou para a campanha.
          </Notification>
        ) : null}

        <NextSessionCard
          campaignId={campaign.id}
          isGm={isGm}
          session={campaign.nextSession}
          onSessionChange={(nextSession) =>
            setCampaign((current) => (current === null ? null : { ...current, nextSession }))
          }
        />

        <MembersSection members={campaign.members} />

        {isGm ? (
          <GmPanel
            campaign={campaign}
            onCampaignUpdated={(updated) => setCampaign(updated)}
            onPendingInvitesChange={(updater) =>
              setCampaign((current) =>
                current === null
                  ? null
                  : { ...current, pendingInvites: updater(current.pendingInvites ?? []) },
              )
            }
            onActiveInviteLinkChange={(activeInviteLink) =>
              setCampaign((current) => (current === null ? null : { ...current, activeInviteLink }))
            }
          />
        ) : null}

        <SessionHistorySection sessions={campaign.completedSessions} />

        {!isGm ? <LeaveCampaignSection campaignId={campaign.id} /> : null}
      </div>
    </AppShell>
  );
}
