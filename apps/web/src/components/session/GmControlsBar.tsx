import type { GameSessionStatus } from '@searud/shared';
import { useState } from 'react';
import { Button } from '../ui/Button';
import { Modal, ModalClose } from '../ui/Modal';
import { Panel } from '../ui/Panel';

export interface GmControlsBarProps {
  status: GameSessionStatus;
  canUndo: boolean;
  nextUndoLabel: string | null;
  disabled: boolean;
  onUndo: () => void;
  onPause: () => void;
  onResume: () => void;
  onComplete: () => void;
}

/**
 * GM live table command bar (S2 spec 6.4, sessão D20):
 * - Undo and Pause/Resume execute directly without modal confirmation (reversible actions).
 * - Only "Concluir sessão…" requires explicit Modal confirmation (irreversible action).
 */
export function GmControlsBar({
  status,
  canUndo,
  nextUndoLabel,
  disabled,
  onUndo,
  onPause,
  onResume,
  onComplete,
}: GmControlsBarProps) {
  const [confirmCompleteOpen, setConfirmCompleteOpen] = useState(false);

  if (status !== 'live' && status !== 'paused') {
    return null;
  }

  const undoDisabled = disabled || !canUndo;

  return (
    <Panel as="section" aria-label="Controles do mestre" className="session-gm-bar">
      <div className="session-gm-bar__group">
        <Button
          disabled={undoDisabled}
          title={nextUndoLabel ?? 'Nada para desfazer'}
          aria-label={nextUndoLabel ?? 'Desfazer'}
          onClick={onUndo}
        >
          Desfazer
        </Button>
        {canUndo && nextUndoLabel !== null ? (
          <span className="session-gm-bar__undo-hint">{nextUndoLabel}</span>
        ) : null}
      </div>

      <div className="session-gm-bar__actions">
        {status === 'live' ? (
          <Button disabled={disabled} onClick={onPause}>
            Pausar sessão
          </Button>
        ) : (
          <Button disabled={disabled} onClick={onResume}>
            Retomar sessão
          </Button>
        )}

        <Button disabled={disabled} onClick={() => setConfirmCompleteOpen(true)}>
          Concluir sessão…
        </Button>

        <Modal
          open={confirmCompleteOpen}
          onOpenChange={setConfirmCompleteOpen}
          title="Concluir sessão"
          headingLevel={3}
        >
          <p className="session-modal__text">
            Concluir encerra esta noite de jogo em definitivo. A crônica fica salva no histórico da
            campanha e não será possível reabrir esta sessão.
          </p>
          <div className="session-modal__actions">
            <ModalClose>Cancelar</ModalClose>
            <Button
              disabled={disabled}
              onClick={() => {
                setConfirmCompleteOpen(false);
                onComplete();
              }}
            >
              Concluir em definitivo
            </Button>
          </div>
        </Modal>
      </div>
    </Panel>
  );
}
