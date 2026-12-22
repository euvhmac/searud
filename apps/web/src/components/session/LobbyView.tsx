import type {
  SessionCampaignSummary,
  SessionParticipant,
  SessionPresenceMember,
  StageScene,
} from '@searud/shared';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { formatCampaignRole, formatRulesetFull } from '../campaign/labels';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Notification } from '../ui/Notification';
import { Panel } from '../ui/Panel';
import { TextArea } from '../ui/TextArea';
import { TextField } from '../ui/TextField';

export interface LobbyViewProps {
  campaign: SessionCampaignSummary;
  viewer: SessionParticipant;
  members: readonly SessionParticipant[];
  presence: readonly SessionPresenceMember[];
  readyByUserId: Readonly<Record<string, boolean>>;
  scene: StageScene;
  isConnected: boolean;
  onToggleReady: (nextReady: boolean) => void;
  onUpdateScene: (title: string, subtitle: string) => void;
  onOpenSession: () => void;
}

interface RosterMember {
  userId: string;
  displayName: string;
  role: SessionParticipant['role'];
  connected: boolean;
}

function buildOrderedRoster(
  members: readonly SessionParticipant[],
  presence: readonly SessionPresenceMember[],
): RosterMember[] {
  const byId = new Map<string, RosterMember>();
  for (const member of members) {
    byId.set(member.userId, {
      userId: member.userId,
      displayName: member.displayName,
      role: member.role,
      connected: false,
    });
  }
  for (const item of presence) {
    byId.set(item.userId, {
      userId: item.userId,
      displayName: item.displayName,
      role: item.role,
      connected: item.connected,
    });
  }
  return [...byId.values()].sort((a, b) => {
    if (a.role !== b.role) {
      return a.role === 'gm' ? -1 : 1;
    }
    return a.displayName.localeCompare(b.displayName, 'pt-BR');
  });
}

/**
 * Antessala (`prepared` status, S2 spec 6.3): live room presence (`Na sala` vs `Offline`),
 * readiness toggles (`Pronto` vs `Aguardando`), tabular counters, opening scene briefing and
 * GM controls for editing the scene and opening the live table.
 */
export function LobbyView({
  campaign,
  viewer,
  members,
  presence,
  readyByUserId,
  scene,
  isConnected,
  onToggleReady,
  onUpdateScene,
  onOpenSession,
}: LobbyViewProps) {
  const isGm = viewer.role === 'gm';
  const isViewerReady = Boolean(readyByUserId[viewer.userId]);
  const roster = buildOrderedRoster(members, presence);

  const connectedCount = roster.filter((member) => member.connected).length;
  const players = roster.filter((member) => member.role === 'player');
  const readyPlayersCount = players.filter((player) =>
    Boolean(readyByUserId[player.userId]),
  ).length;

  const [sceneTitle, setSceneTitle] = useState(scene.title);
  const [sceneSubtitle, setSceneSubtitle] = useState(scene.subtitle);
  const [sceneDirty, setSceneDirty] = useState(false);
  const lastAuthoritativeSceneRef = useRef({ title: scene.title, subtitle: scene.subtitle });

  // Sync draft inputs only when the authoritative scene changes externally (e.g. undo or another
  // GM tab), so submitting never flashes stale text back before the server event returns.
  useEffect(() => {
    const prev = lastAuthoritativeSceneRef.current;
    if (prev.title === scene.title && prev.subtitle === scene.subtitle) {
      return;
    }
    lastAuthoritativeSceneRef.current = { title: scene.title, subtitle: scene.subtitle };
    if (!sceneDirty) {
      setSceneTitle(scene.title);
      setSceneSubtitle(scene.subtitle);
    }
  }, [scene.title, scene.subtitle, sceneDirty]);

  function handleSceneSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onUpdateScene(sceneTitle.trim(), sceneSubtitle.trim());
    setSceneDirty(false);
  }

  const displaySceneTitle = scene.title.trim().length > 0 ? scene.title : 'Sem cena definida';

  return (
    <div className="session-lobby">
      <Panel as="section" aria-labelledby="lobby-roster-heading" className="session-panel">
        <div className="session-panel__header">
          <h4 id="lobby-roster-heading" className="session-panel__heading">
            À volta da mesa
          </h4>
          <p className="session-lobby__summary numeric">
            {connectedCount} de {roster.length} na sala · {readyPlayersCount} de {players.length}{' '}
            prontos
          </p>
        </div>

        <ul className="session-roster">
          {roster.map((member) => {
            const isReady = Boolean(readyByUserId[member.userId]);
            const isSelf = member.userId === viewer.userId;

            return (
              <li
                key={member.userId}
                className="session-roster__card"
                data-connected={member.connected ? 'true' : 'false'}
              >
                <div className="session-roster__identity">
                  <span className="session-roster__name">
                    {member.displayName}
                    {isSelf ? <span className="session-roster__self"> (você)</span> : null}
                  </span>
                  <div className="session-roster__presence">
                    <span
                      className="session-roster__dot"
                      data-connected={member.connected ? 'true' : 'false'}
                      aria-hidden="true"
                    />
                    <span className="session-roster__presence-text">
                      {member.connected ? 'Na sala' : 'Offline'}
                    </span>
                  </div>
                </div>

                <div className="session-roster__badges">
                  <Badge tone={member.role === 'gm' ? 'ember' : 'neutral'}>
                    {formatCampaignRole(member.role)}
                  </Badge>
                  {member.role === 'player' ? (
                    <Badge tone={isReady ? 'success' : 'neutral'}>
                      {isReady ? 'Pronto' : 'Aguardando'}
                    </Badge>
                  ) : isReady ? (
                    <Badge tone="success">Pronto</Badge>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>

        <div className="session-lobby__ready-row">
          <Button
            disabled={!isConnected}
            aria-pressed={isViewerReady}
            onClick={() => onToggleReady(!isViewerReady)}
          >
            {isViewerReady ? 'Aguardar' : 'Estou pronto'}
          </Button>
          <p className="session-lobby__hint">
            {isViewerReady
              ? 'Você marcou que está pronto para começar.'
              : 'Avise o mestre quando estiver pronto para abrir a mesa.'}
          </p>
        </div>
      </Panel>

      <Panel as="section" aria-labelledby="lobby-scene-heading" className="session-panel">
        <div className="session-panel__header">
          <h4 id="lobby-scene-heading" className="session-panel__heading">
            Ambientação de abertura
          </h4>
        </div>

        <div className="session-briefing">
          <p className="session-briefing__title">{displaySceneTitle}</p>
          {scene.subtitle.trim().length > 0 ? (
            <p className="session-briefing__subtitle">{scene.subtitle}</p>
          ) : (
            <p className="session-briefing__empty">
              {isGm
                ? 'Adicione um subtítulo para situar o grupo antes de abrir a mesa.'
                : 'O mestre está preparando o ponto de partida desta noite.'}
            </p>
          )}
        </div>

        {isGm ? (
          <>
            <form
              className="session-form"
              aria-label="Editar ambientação inicial"
              onSubmit={handleSceneSubmit}
              noValidate
            >
              <TextField
                label="Título da cena"
                value={sceneTitle}
                maxLength={100}
                disabled={!isConnected}
                placeholder="Ex.: A taverna em chamas"
                onChange={(event) => {
                  setSceneTitle(event.currentTarget.value);
                  setSceneDirty(true);
                }}
              />
              <TextArea
                label="Ambientação inicial"
                value={sceneSubtitle}
                maxLength={280}
                rows={3}
                disabled={!isConnected}
                placeholder="Descreva em poucas linhas onde o grupo se encontra ao abrir a sessão."
                onChange={(event) => {
                  setSceneSubtitle(event.currentTarget.value);
                  setSceneDirty(true);
                }}
              />
              <div className="session-form__actions">
                <Button type="submit" disabled={!isConnected}>
                  Salvar cena
                </Button>
              </div>
            </form>

            {!campaign.rulesetLocked ? (
              <Notification tone="normal" icon="books">
                Ao abrir a primeira sessão, as Regras ({formatRulesetFull(campaign.ruleset)}) ficam
                travadas na campanha. Os ajustes continuam editáveis.
              </Notification>
            ) : null}

            <div className="session-lobby__open-row">
              <Button disabled={!isConnected} onClick={onOpenSession}>
                Abrir sessão
              </Button>
              <p className="session-lobby__hint">
                Você pode abrir a mesa a qualquer momento — mesmo que alguém entre depois.
              </p>
            </div>
          </>
        ) : (
          <p className="session-lobby__waiting">
            Aguardando o mestre abrir a sessão. Quando a mesa abrir, todos entram juntos.
          </p>
        )}
      </Panel>
    </div>
  );
}
