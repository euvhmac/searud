import type { ChronicleEntry, EventAudience, SessionParticipant, StageScene } from '@searud/shared';
import { type FormEvent, useEffect, useId, useMemo, useState } from 'react';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { ChoiceCard, type ChoiceCardOption } from '../ui/ChoiceCard';
import { Divider } from '../ui/Divider';
import { Panel } from '../ui/Panel';
import { TextArea } from '../ui/TextArea';
import { TextField } from '../ui/TextField';

export interface ChroniclePanelProps {
  entries: readonly ChronicleEntry[];
  members: readonly SessionParticipant[];
  isGm: boolean;
  readOnly?: boolean;
  isConnected?: boolean;
  scene?: StageScene;
  onAddEntry?: (text: string, audience: EventAudience) => void;
  onUpdateScene?: (title: string, subtitle: string) => void;
}

type AudienceMode = 'public' | 'gm_only' | 'participants';

const TIME_FORMATTER = new Intl.DateTimeFormat('pt-BR', {
  hour: '2-digit',
  minute: '2-digit',
});

function formatEntryTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return TIME_FORMATTER.format(date);
}

/**
 * Projected session chronicle panel (S2 spec 6.4, sessão D19): renders visible entries with
 * "Só mestre" (`ember`) and "Sussurro" badges, plus GM forms for publishing entries and updating
 * the active table scene while the session is open.
 */
export function ChroniclePanel({
  entries,
  members,
  isGm,
  readOnly = false,
  isConnected = true,
  scene,
  onAddEntry,
  onUpdateScene,
}: ChroniclePanelProps) {
  const selectId = useId();
  const playerMembers = useMemo(
    () => members.filter((member) => member.role === 'player'),
    [members],
  );
  const memberNameById = useMemo(
    () => new Map(members.map((member) => [member.userId, member.displayName])),
    [members],
  );

  const [audienceMode, setAudienceMode] = useState<AudienceMode>('public');
  const [recipientId, setRecipientId] = useState<string>(() => playerMembers[0]?.userId ?? '');
  const [entryText, setEntryText] = useState('');

  const [isEditingScene, setIsEditingScene] = useState(false);
  const [sceneTitle, setSceneTitle] = useState(scene?.title ?? '');
  const [sceneSubtitle, setSceneSubtitle] = useState(scene?.subtitle ?? '');

  useEffect(() => {
    if (
      playerMembers.length > 0 &&
      !playerMembers.some((player) => player.userId === recipientId)
    ) {
      setRecipientId(playerMembers[0]?.userId ?? '');
    }
  }, [playerMembers, recipientId]);

  useEffect(() => {
    if (!isEditingScene && scene !== undefined) {
      setSceneTitle(scene.title);
      setSceneSubtitle(scene.subtitle);
    }
  }, [scene, isEditingScene]);

  const audienceOptions: ChoiceCardOption<AudienceMode>[] = [
    { value: 'public', title: 'Público' },
    { value: 'gm_only', title: 'Só mestre', badgeTone: 'ember' },
    {
      value: 'participants',
      title: 'Sussurro',
      disabled: playerMembers.length === 0,
    },
  ];

  function handleEntrySubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!onAddEntry || !isConnected) {
      return;
    }
    const trimmed = entryText.trim();
    if (trimmed.length === 0) {
      return;
    }
    let audience: EventAudience;
    if (audienceMode === 'public') {
      audience = { scope: 'public' };
    } else if (audienceMode === 'gm_only') {
      audience = { scope: 'gm_only' };
    } else {
      if (recipientId.length === 0) {
        return;
      }
      audience = { scope: 'participants', userIds: [recipientId] };
    }
    onAddEntry(trimmed, audience);
    setEntryText('');
  }

  function handleSceneSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!onUpdateScene || !isConnected) {
      return;
    }
    onUpdateScene(sceneTitle.trim(), sceneSubtitle.trim());
    setIsEditingScene(false);
  }

  const orderedEntries = [...entries].reverse();
  const canSubmitEntry =
    isConnected &&
    entryText.trim().length > 0 &&
    (audienceMode !== 'participants' || recipientId.length > 0);

  return (
    <Panel
      as="section"
      aria-labelledby="chronicle-heading"
      className="session-panel session-chronicle"
    >
      <div className="session-panel__header">
        <h4 id="chronicle-heading" className="session-panel__heading">
          Crônica da sessão
        </h4>
        <span className="session-chronicle__count numeric">
          {entries.length} {entries.length === 1 ? 'marco' : 'marcos'}
        </span>
      </div>

      {isGm && !readOnly && onAddEntry ? (
        <form
          className="session-form session-chronicle__form"
          aria-label="Registrar na crônica"
          onSubmit={handleEntrySubmit}
          noValidate
        >
          <ChoiceCard
            label="Visibilidade"
            columns={3}
            value={audienceMode}
            onValueChange={setAudienceMode}
            options={audienceOptions}
            disabled={!isConnected}
          />

          {audienceMode === 'participants' && playerMembers.length > 0 ? (
            <div className="session-select">
              <label htmlFor={selectId} className="session-select__label">
                Destinatário
              </label>
              <select
                id={selectId}
                className="session-select__input"
                value={recipientId}
                disabled={!isConnected}
                onChange={(event) => setRecipientId(event.currentTarget.value)}
              >
                {playerMembers.map((player) => (
                  <option key={player.userId} value={player.userId}>
                    {player.displayName}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          <TextArea
            label="Registro na crônica"
            value={entryText}
            maxLength={600}
            rows={3}
            disabled={!isConnected}
            placeholder={
              audienceMode === 'gm_only'
                ? 'Anotação oculta, visível apenas para o mestre.'
                : audienceMode === 'participants'
                  ? 'Mensagem secreta apenas para o jogador selecionado.'
                  : 'Registre um acontecimento visível para toda a mesa.'
            }
            onChange={(event) => setEntryText(event.currentTarget.value)}
          />

          <div className="session-form__actions">
            <Button type="submit" disabled={!canSubmitEntry}>
              Registrar na crônica
            </Button>
            {onUpdateScene && scene !== undefined ? (
              <Button
                disabled={!isConnected}
                onClick={() => {
                  setSceneTitle(scene.title);
                  setSceneSubtitle(scene.subtitle);
                  setIsEditingScene((current) => !current);
                }}
              >
                {isEditingScene ? 'Fechar edição de cena' : 'Editar cena'}
              </Button>
            ) : null}
          </div>
        </form>
      ) : null}

      {isGm && !readOnly && isEditingScene && onUpdateScene ? (
        <form
          className="session-form session-chronicle__scene-form"
          aria-label="Atualizar cena da mesa"
          onSubmit={handleSceneSubmit}
          noValidate
        >
          <TextField
            label="Título da cena"
            value={sceneTitle}
            maxLength={100}
            disabled={!isConnected}
            onChange={(event) => setSceneTitle(event.currentTarget.value)}
          />
          <TextArea
            label="Subtítulo da cena"
            value={sceneSubtitle}
            maxLength={280}
            rows={2}
            disabled={!isConnected}
            onChange={(event) => setSceneSubtitle(event.currentTarget.value)}
          />
          <div className="session-form__actions">
            <Button type="submit" disabled={!isConnected}>
              Atualizar cena
            </Button>
            <Button onClick={() => setIsEditingScene(false)}>Cancelar</Button>
          </div>
        </form>
      ) : null}

      {isGm && !readOnly ? <Divider /> : null}

      {orderedEntries.length === 0 ? (
        <p className="session-chronicle__empty">
          Nenhum marco registrado ainda na crônica desta sessão.
        </p>
      ) : (
        <ol className="session-chronicle__list">
          {orderedEntries.map((entry) => {
            const whisperTargets =
              isGm && entry.audience.scope === 'participants'
                ? entry.audience.userIds
                    .map((id) => memberNameById.get(id))
                    .filter((name): name is string => name !== undefined)
                : [];

            return (
              <li
                key={entry.entryId}
                className="session-chronicle__item"
                data-scope={entry.audience.scope}
              >
                <div className="session-chronicle__item-header">
                  <div className="session-chronicle__origin">
                    <span className="session-chronicle__author">{entry.actorDisplayName}</span>
                    <span className="session-chronicle__meta numeric">
                      #{entry.seq} · {formatEntryTime(entry.createdAt)}
                    </span>
                  </div>
                  <div className="session-chronicle__badges">
                    {entry.audience.scope === 'gm_only' ? (
                      <Badge tone="ember">Só mestre</Badge>
                    ) : null}
                    {entry.audience.scope === 'participants' ? (
                      <Badge tone="neutral">
                        {whisperTargets.length > 0
                          ? `Sussurro · ${whisperTargets.join(', ')}`
                          : 'Sussurro'}
                      </Badge>
                    ) : null}
                  </div>
                </div>
                <p className="session-chronicle__text">{entry.text}</p>
              </li>
            );
          })}
        </ol>
      )}
    </Panel>
  );
}
