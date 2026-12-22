import type { EventAudience, ProjectedSessionState, SessionParticipant } from '@searud/shared';
import type { SessionClient } from '../../lib/session-ws';
import { ChroniclePanel } from './ChroniclePanel';
import { GmControlsBar } from './GmControlsBar';
import { StageBoard } from './StageBoard';

export interface LiveTableViewProps {
  client: SessionClient | null;
  viewer: SessionParticipant;
  members: readonly SessionParticipant[];
  state: ProjectedSessionState;
  isConnected: boolean;
  onUndo: () => void;
  onPause: () => void;
  onResume: () => void;
  onComplete: () => void;
  onAddEntry: (text: string, audience: EventAudience) => void;
  onUpdateScene: (title: string, subtitle: string) => void;
}

/**
 * Live and paused tabletop workspace layout (S2 spec 1.2, 6.4): GM command bar, 16:10 stage
 * board with isolated ephemeral subscription, and viewer-projected chronicle panel.
 */
export function LiveTableView({
  client,
  viewer,
  members,
  state,
  isConnected,
  onUndo,
  onPause,
  onResume,
  onComplete,
  onAddEntry,
  onUpdateScene,
}: LiveTableViewProps) {
  const isGm = viewer.role === 'gm';

  return (
    <div className="session-table">
      {isGm ? (
        <GmControlsBar
          status={state.status}
          canUndo={state.canUndo}
          nextUndoLabel={state.nextUndoLabel}
          disabled={!isConnected}
          onUndo={onUndo}
          onPause={onPause}
          onResume={onResume}
          onComplete={onComplete}
        />
      ) : null}

      <div className="session-table__grid">
        <StageBoard
          client={client}
          viewerUserId={viewer.userId}
          viewerRole={viewer.role}
          status={state.status}
          scene={state.scene}
          isConnected={isConnected}
        />

        <ChroniclePanel
          entries={state.chronicle}
          members={members}
          isGm={isGm}
          isConnected={isConnected}
          scene={state.scene}
          onAddEntry={onAddEntry}
          onUpdateScene={onUpdateScene}
        />
      </div>
    </div>
  );
}
