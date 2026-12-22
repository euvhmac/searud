import type { ProjectedSessionState, SessionParticipant } from '@searud/shared';
import { formatSessionDateTime } from '../../lib/session-entry';
import { RouterLinkButton } from '../RouterLinkButton';
import { Badge } from '../ui/Badge';
import { Panel } from '../ui/Panel';
import { ChroniclePanel } from './ChroniclePanel';

export interface CompletedSessionViewProps {
  campaignId: string;
  state: ProjectedSessionState;
  members: readonly SessionParticipant[];
  isGm: boolean;
}

/**
 * Immutable read-only summary rendered for a completed session without opening any WebSocket
 * (S2 spec 6.4, 7).
 */
export function CompletedSessionView({
  campaignId,
  state,
  members,
  isGm,
}: CompletedSessionViewProps) {
  const sceneTitle = state.scene.title.trim().length > 0 ? state.scene.title : 'Sem cena final';

  return (
    <div className="session-completed">
      <Panel as="section" aria-labelledby="completed-summary-heading" className="session-panel">
        <div className="session-panel__header">
          <h4 id="completed-summary-heading" className="session-panel__heading">
            Registro encerrado
          </h4>
          <Badge tone="success">Sessão concluída</Badge>
        </div>

        <p className="session-completed__lead">
          Esta sessão foi encerrada em definitivo. Os marcos visíveis permanecem guardados no
          histórico da campanha.
        </p>

        {state.completedAt !== null ? (
          <p className="session-completed__date numeric">
            Concluída em{' '}
            <time dateTime={state.completedAt}>{formatSessionDateTime(state.completedAt)}</time>
          </p>
        ) : null}

        <div className="session-briefing">
          <p className="session-briefing__title">{sceneTitle}</p>
          {state.scene.subtitle.trim().length > 0 ? (
            <p className="session-briefing__subtitle">{state.scene.subtitle}</p>
          ) : null}
        </div>

        <div className="session-completed__actions">
          <RouterLinkButton to="/campanhas/$campaignId" params={{ campaignId }}>
            Voltar para a campanha
          </RouterLinkButton>
        </div>
      </Panel>

      <ChroniclePanel entries={state.chronicle} members={members} isGm={isGm} readOnly />
    </div>
  );
}
