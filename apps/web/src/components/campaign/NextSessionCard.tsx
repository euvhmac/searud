import type { GameSessionSummary } from '@searud/shared';
import { type FormEvent, useEffect, useState } from 'react';
import { ApiRequestError, scheduleSession, updateSession } from '../../lib/api';
import {
  formatSessionDateTime,
  fromDateTimeLocalValue,
  getSessionEntryBadge,
  getSessionEntryMessage,
  getSessionEntryState,
  toDateTimeLocalValue,
} from '../../lib/session-entry';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Modal, ModalClose } from '../ui/Modal';
import { Notification } from '../ui/Notification';
import { Panel } from '../ui/Panel';
import { TextField } from '../ui/TextField';

const CLOCK_POLL_INTERVAL_MS = 15_000;

export interface NextSessionCardProps {
  campaignId: string;
  isGm: boolean;
  session: GameSessionSummary | null;
  onSessionChange: (session: GameSessionSummary) => void;
}

type SessionFeedback =
  | { status: 'idle' }
  | { status: 'ok'; message: string }
  | { status: 'error'; message: string };

/**
 * Main campaign block showing the next scheduled session, live entry eligibility clock
 * (15s interval + `visibilitychange`), S2 info modal, and GM schedule/entry controls
 * (S1 spec, 6.5 / DP-11 / R04).
 */
export function NextSessionCard({
  campaignId,
  isGm,
  session,
  onSessionChange,
}: NextSessionCardProps) {
  const [now, setNow] = useState<Date>(() => new Date());
  const [enterModalOpen, setEnterModalOpen] = useState(false);

  const [isRescheduling, setIsRescheduling] = useState(false);
  const [titleInput, setTitleInput] = useState('');
  const [dateTimeInput, setDateTimeInput] = useState('');
  const [dateTimeError, setDateTimeError] = useState<string | undefined>(undefined);
  const [pendingAction, setPendingAction] = useState<'none' | 'schedule' | 'toggle' | 'reschedule'>(
    'none',
  );
  const [feedback, setFeedback] = useState<SessionFeedback>({ status: 'idle' });

  // Re-evaluate entry eligibility every 15 seconds and when returning to the tab (S1 spec, 6.5).
  useEffect(() => {
    const refreshClock = () => setNow(new Date());
    const intervalId = window.setInterval(refreshClock, CLOCK_POLL_INTERVAL_MS);
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        refreshClock();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  // Reset inline editor and modal state when switching campaigns.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset editor when navigating to another campaign
  useEffect(() => {
    setEnterModalOpen(false);
    setIsRescheduling(false);
    setTitleInput('');
    setDateTimeInput('');
    setDateTimeError(undefined);
    setFeedback({ status: 'idle' });
  }, [campaignId]);

  const entryState = getSessionEntryState(session, now);
  const entryBadge = getSessionEntryBadge(entryState);
  const entryMessage = getSessionEntryMessage(entryState);
  const isBusy = pendingAction !== 'none';

  function openRescheduleForm() {
    setTitleInput(session?.title ?? '');
    setDateTimeInput(session?.scheduledFor ? toDateTimeLocalValue(session.scheduledFor) : '');
    setDateTimeError(undefined);
    setFeedback({ status: 'idle' });
    setIsRescheduling(true);
  }

  function closeRescheduleForm() {
    setIsRescheduling(false);
    setDateTimeError(undefined);
  }

  async function handleScheduleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const scheduledIso = fromDateTimeLocalValue(dateTimeInput);
    if (scheduledIso === null) {
      setDateTimeError('Informe uma data e hora válidas.');
      return;
    }

    setDateTimeError(undefined);
    setPendingAction('schedule');
    setFeedback({ status: 'idle' });
    try {
      const created = await scheduleSession(campaignId, {
        title: titleInput.trim(),
        scheduledFor: scheduledIso,
      });
      onSessionChange(created);
      setTitleInput('');
      setDateTimeInput('');
      setNow(new Date());
      setFeedback({ status: 'ok', message: 'Próxima sessão agendada.' });
    } catch (error) {
      if (error instanceof ApiRequestError && error.code === 'session_already_scheduled') {
        setFeedback({
          status: 'error',
          message: 'Já existe uma sessão agendada. Recarregue a página para reagendar.',
        });
      } else {
        setFeedback({
          status: 'error',
          message: 'Não foi possível agendar a sessão. Tente de novo.',
        });
      }
    } finally {
      setPendingAction('none');
    }
  }

  async function handleRescheduleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (session === null) return;
    const scheduledIso = fromDateTimeLocalValue(dateTimeInput);
    if (scheduledIso === null) {
      setDateTimeError('Informe uma data e hora válidas.');
      return;
    }

    setDateTimeError(undefined);
    setPendingAction('reschedule');
    setFeedback({ status: 'idle' });
    try {
      const updated = await updateSession(campaignId, session.id, {
        title: titleInput.trim(),
        scheduledFor: scheduledIso,
      });
      onSessionChange(updated);
      setIsRescheduling(false);
      setNow(new Date());
      setFeedback({ status: 'ok', message: 'Agendamento atualizado.' });
    } catch {
      setFeedback({
        status: 'error',
        message: 'Não foi possível reagendar a sessão. Tente de novo.',
      });
    } finally {
      setPendingAction('none');
    }
  }

  async function handleToggleEntry() {
    if (session === null) return;
    const nextEntryOpen = session.entryOpenedAt === null;
    setPendingAction('toggle');
    setFeedback({ status: 'idle' });
    try {
      const updated = await updateSession(campaignId, session.id, { entryOpen: nextEntryOpen });
      onSessionChange(updated);
      setNow(new Date());
      setFeedback({
        status: 'ok',
        message: nextEntryOpen ? 'Entrada liberada pelo mestre.' : 'Entrada fechada pelo mestre.',
      });
    } catch {
      setFeedback({
        status: 'error',
        message: 'Não foi possível atualizar a liberação da entrada. Tente de novo.',
      });
    } finally {
      setPendingAction('none');
    }
  }

  const sessionHeading =
    session === null
      ? null
      : session.title.trim().length > 0
        ? `Sessão #${session.number} · ${session.title}`
        : `Sessão #${session.number}`;

  return (
    <Panel as="section" aria-labelledby="campaign-next-session-title" className="campaign-section">
      <div className="campaign-section__header">
        <h3 id="campaign-next-session-title" className="campaign-section__heading">
          Próxima sessão
        </h3>
        <Badge tone={entryBadge.tone}>{entryBadge.label}</Badge>
      </div>

      {session !== null ? (
        <div className="session-card__details">
          <p className="session-card__title">{sessionHeading}</p>
          {session.scheduledFor !== null ? (
            <p className="session-card__schedule numeric">
              <span className="session-card__schedule-label">Horário marcado:</span>{' '}
              <time dateTime={session.scheduledFor}>
                {formatSessionDateTime(session.scheduledFor)}
              </time>
            </p>
          ) : null}
          <p className="session-card__status">{entryMessage}</p>
        </div>
      ) : (
        <div className="session-card__empty">
          <p className="session-card__status">{entryMessage}</p>
          {!isGm ? (
            <p className="campaign-note muted">
              Quando o mestre agendar a próxima sessão, o horário e o botão de entrada aparecem
              aqui.
            </p>
          ) : null}
        </div>
      )}

      <div className="session-card__actions">
        <Button
          disabled={entryState !== 'open'}
          onClick={() => {
            if (entryState === 'open') {
              setEnterModalOpen(true);
            }
          }}
        >
          Entrar na sessão
        </Button>

        {isGm && session !== null ? (
          <>
            <Button disabled={isBusy} onClick={() => void handleToggleEntry()}>
              {pendingAction === 'toggle'
                ? 'Atualizando…'
                : session.entryOpenedAt === null
                  ? 'Liberar entrada'
                  : 'Fechar entrada'}
            </Button>
            {!isRescheduling ? (
              <Button disabled={isBusy} onClick={openRescheduleForm}>
                Reagendar
              </Button>
            ) : null}
          </>
        ) : null}
      </div>

      {feedback.status === 'ok' ? (
        <Notification tone="normal" icon="candle">
          {feedback.message}
        </Notification>
      ) : null}
      {feedback.status === 'error' ? (
        <Notification tone="error">{feedback.message}</Notification>
      ) : null}

      {isGm && session === null ? (
        <form
          className="campaign-form session-card__form"
          aria-label="Agendar próxima sessão"
          onSubmit={(event) => void handleScheduleSubmit(event)}
          noValidate
        >
          <h4 className="campaign-subsection__heading">Agendar próxima sessão</h4>
          <div className="session-card__fields">
            <TextField
              label="Título da sessão (opcional)"
              value={titleInput}
              maxLength={100}
              disabled={isBusy}
              placeholder="Ex.: A taverna em chamas"
              onChange={(event) => setTitleInput(event.currentTarget.value)}
            />
            <TextField
              type="datetime-local"
              label="Data e hora"
              value={dateTimeInput}
              disabled={isBusy}
              required
              hint="No fuso horário do seu navegador."
              error={dateTimeError}
              onChange={(event) => {
                setDateTimeInput(event.currentTarget.value);
                if (dateTimeError !== undefined) setDateTimeError(undefined);
              }}
            />
          </div>
          <div className="campaign-form__actions">
            <Button type="submit" disabled={isBusy}>
              {pendingAction === 'schedule' ? 'Agendando…' : 'Agendar sessão'}
            </Button>
          </div>
        </form>
      ) : null}

      {isGm && session !== null && isRescheduling ? (
        <form
          className="campaign-form session-card__form"
          aria-label="Reagendar sessão"
          onSubmit={(event) => void handleRescheduleSubmit(event)}
          noValidate
        >
          <h4 className="campaign-subsection__heading">Reagendar sessão</h4>
          <div className="session-card__fields">
            <TextField
              label="Título da sessão (opcional)"
              value={titleInput}
              maxLength={100}
              disabled={isBusy}
              placeholder="Ex.: A taverna em chamas"
              onChange={(event) => setTitleInput(event.currentTarget.value)}
            />
            <TextField
              type="datetime-local"
              label="Nova data e hora"
              value={dateTimeInput}
              disabled={isBusy}
              required
              hint="No fuso horário do seu navegador."
              error={dateTimeError}
              onChange={(event) => {
                setDateTimeInput(event.currentTarget.value);
                if (dateTimeError !== undefined) setDateTimeError(undefined);
              }}
            />
          </div>
          <div className="campaign-form__actions">
            <Button type="submit" disabled={isBusy}>
              {pendingAction === 'reschedule' ? 'Salvando…' : 'Salvar agendamento'}
            </Button>
            <Button disabled={isBusy} onClick={closeRescheduleForm}>
              Cancelar
            </Button>
          </div>
        </form>
      ) : null}

      <Modal
        open={enterModalOpen}
        onOpenChange={setEnterModalOpen}
        title="Entrada liberada"
        headingLevel={3}
      >
        <p className="campaign-modal__text">
          Entrada liberada! A antessala em tempo real chega na próxima etapa (S2).
        </p>
        <div className="campaign-modal__actions">
          <ModalClose>Entendi</ModalClose>
        </div>
      </Modal>
    </Panel>
  );
}
