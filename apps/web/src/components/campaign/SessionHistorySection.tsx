import type { GameSessionSummary } from '@searud/shared';
import { formatSessionDateTime } from '../../lib/session-entry';
import { Panel } from '../ui/Panel';

export interface SessionHistorySectionProps {
  sessions: ReadonlyArray<GameSessionSummary>;
}

/** Completed sessions archive (S1 spec, 6.5). Renders an informative empty state in S1. */
export function SessionHistorySection({ sessions }: SessionHistorySectionProps) {
  return (
    <Panel as="section" aria-labelledby="campaign-history-title" className="campaign-section">
      <h3 id="campaign-history-title" className="campaign-section__heading">
        Histórico de sessões
      </h3>
      {sessions.length === 0 ? (
        <p className="campaign-note muted">
          Nenhuma sessão concluída ainda. Quando a primeira terminar, o histórico aparece aqui.
        </p>
      ) : (
        <ol className="campaign-history__list">
          {sessions.map((session) => (
            <li key={session.id} className="campaign-history__item">
              <span className="campaign-history__title">
                Sessão #{session.number}
                {session.title.trim().length > 0 ? ` · ${session.title}` : ''}
              </span>
              {session.scheduledFor !== null ? (
                <time className="campaign-history__date numeric" dateTime={session.scheduledFor}>
                  {formatSessionDateTime(session.scheduledFor)}
                </time>
              ) : null}
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}
