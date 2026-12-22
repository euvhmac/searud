import type { GameSessionStatus, SessionCampaignSummary } from '@searud/shared';
import { Link } from '@tanstack/react-router';
import type { SessionConnectionStatus } from '../../lib/session-ws';
import { formatRulesetShort } from '../campaign/labels';
import { Badge, type BadgeTone } from '../ui/Badge';
import '../ConnectionIndicator.css';

export interface SessionHeaderProps {
  campaign: SessionCampaignSummary;
  sessionNumber: number;
  sessionTitle: string;
  status: GameSessionStatus;
  connectionStatus: SessionConnectionStatus;
  lastSeq: number;
}

const SESSION_STATUS_META: Readonly<Record<GameSessionStatus, { label: string; tone: BadgeTone }>> =
  {
    prepared: { label: 'Antessala', tone: 'neutral' },
    live: { label: 'Ao vivo', tone: 'ember' },
    paused: { label: 'Pausada', tone: 'neutral' },
    completed: { label: 'Concluída', tone: 'success' },
  };

const CONNECTION_LABELS: Readonly<Record<SessionConnectionStatus, string>> = {
  connecting: 'Conectando…',
  connected: 'Conectado',
  reconnecting: 'Reconectando…',
  paused: 'Pausado em segundo plano',
  closed: 'Desconectado',
};

/**
 * Compact session room header (S2 spec 6.3): campaign back link, session heading, ruleset and
 * lifecycle badges, realtime connection status indicator and tabular sequence marker.
 */
export function SessionHeader({
  campaign,
  sessionNumber,
  sessionTitle,
  status,
  connectionStatus,
  lastSeq,
}: SessionHeaderProps) {
  const statusMeta = SESSION_STATUS_META[status];
  const trimmedTitle = sessionTitle.trim();
  const headingText =
    trimmedTitle.length > 0
      ? `Sessão #${sessionNumber} · ${trimmedTitle}`
      : `Sessão #${sessionNumber}`;

  return (
    <header className="session-header">
      <div className="session-header__top">
        <Link
          to="/campanhas/$campaignId"
          params={{ campaignId: campaign.id }}
          className="session-header__back"
        >
          ← Voltar à campanha
        </Link>

        <div className="session-header__meta">
          <output className="connection session-header__connection" data-status={connectionStatus}>
            <span className="connection__dot" aria-hidden="true" />
            {CONNECTION_LABELS[connectionStatus]}
          </output>
          <span className="session-header__seq numeric">Marco #{lastSeq}</span>
        </div>
      </div>

      <div className="session-header__title-row">
        <h3 className="session-header__heading">{headingText}</h3>
        <div className="session-header__badges">
          <Badge tone="neutral">{formatRulesetShort(campaign.ruleset)}</Badge>
          <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
        </div>
      </div>
    </header>
  );
}
