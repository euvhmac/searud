import type { GameSessionStatus, GameSessionSummary } from '@searud/shared';

// Pure session entry state calculation and datetime-local <-> ISO 8601 UTC conversion helpers
// (S1 spec, 6.5 / DP-11 / R04; extended for live & paused lifecycle in S2 spec, 6.2).

export type SessionEntryState =
  'none' | 'waiting_time_and_gm' | 'waiting_time' | 'waiting_gm' | 'open' | 'live';

export type SessionEntryBadgeTone = 'neutral' | 'ember' | 'success';

export interface SessionEntryBadge {
  label: string;
  tone: SessionEntryBadgeTone;
}

const DATETIME_LOCAL_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function pad4(value: number): string {
  return String(value).padStart(4, '0');
}

/**
 * Computes whether a campaign's open session can be entered at `now` (S1 DP-11, S2 spec 6.2).
 * - `live`: always `'live'` (entry button active regardless of `scheduledFor` / `entryOpenedAt`).
 * - `prepared`: active (`'open'`) exclusively when `scheduledFor <= now` AND `entryOpenedAt !== null`.
 * - `paused`: respects `scheduledFor` + `entryOpenedAt` (if `scheduledFor` is `null`, depends only
 *   on `entryOpenedAt`, matching `canEnterSession`).
 * - `null` or `completed`: `'none'`.
 */
export function getSessionEntryState(
  session: GameSessionSummary | null,
  now: Date,
): SessionEntryState {
  if (session === null || session.status === 'completed') {
    return 'none';
  }
  if (session.status === 'live') {
    return 'live';
  }

  const gmOpened = session.entryOpenedAt !== null;
  if (session.scheduledFor === null) {
    if (session.status === 'paused') {
      return gmOpened ? 'open' : 'waiting_gm';
    }
    return 'none';
  }

  const scheduledMs = Date.parse(session.scheduledFor);
  const nowMs = now.getTime();
  if (Number.isNaN(scheduledMs) || Number.isNaN(nowMs)) {
    return 'none';
  }

  const timeReached = scheduledMs <= nowMs;

  if (!timeReached && !gmOpened) return 'waiting_time_and_gm';
  if (!timeReached && gmOpened) return 'waiting_time';
  if (timeReached && !gmOpened) return 'waiting_gm';
  return 'open';
}

const SESSION_ENTRY_MESSAGES: Readonly<Record<SessionEntryState, string>> = {
  none: 'Nenhuma sessão agendada ainda.',
  waiting_time_and_gm: 'Falta chegar o horário e o mestre liberar a entrada.',
  waiting_time: 'O mestre já liberou; o botão ativa no horário marcado.',
  waiting_gm: 'Horário atingido. Aguardando o mestre liberar a entrada.',
  open: 'Entrada liberada! Você já pode entrar na sessão.',
  live: 'Sessão ao vivo agora. Entre para juntar-se à mesa.',
};

const PAUSED_SESSION_ENTRY_MESSAGES: Readonly<Record<SessionEntryState, string>> = {
  none: 'Nenhuma sessão agendada ainda.',
  waiting_time_and_gm:
    'Sessão pausada. Falta chegar o horário da retomada e o mestre liberar a entrada.',
  waiting_time: 'Sessão pausada. O mestre já liberou; o botão ativa no horário marcado.',
  waiting_gm: 'Sessão pausada. Aguardando o mestre liberar a entrada para retomar.',
  open: 'Sessão pausada com entrada liberada. Você já pode entrar na sessão para retomar.',
  live: 'Sessão ao vivo agora. Entre para juntar-se à mesa.',
};

/** Human-readable pt-BR status explanation for each session entry state (S1 spec 6.5, S2 spec 6.2). */
export function getSessionEntryMessage(
  state: SessionEntryState,
  sessionStatus?: GameSessionStatus,
): string {
  if (sessionStatus === 'paused') {
    return PAUSED_SESSION_ENTRY_MESSAGES[state];
  }
  return SESSION_ENTRY_MESSAGES[state];
}

const SESSION_ENTRY_BADGES: Readonly<Record<SessionEntryState, SessionEntryBadge>> = {
  none: { label: 'Sem agenda', tone: 'neutral' },
  waiting_time_and_gm: { label: 'Agendada', tone: 'neutral' },
  waiting_time: { label: 'Aguardando horário', tone: 'ember' },
  waiting_gm: { label: 'Aguardando mestre', tone: 'ember' },
  open: { label: 'Entrada liberada', tone: 'success' },
  live: { label: 'Ao vivo', tone: 'ember' },
};

const PAUSED_SESSION_ENTRY_BADGES: Readonly<Record<SessionEntryState, SessionEntryBadge>> = {
  none: { label: 'Sem agenda', tone: 'neutral' },
  waiting_time_and_gm: { label: 'Sessão pausada', tone: 'neutral' },
  waiting_time: { label: 'Sessão pausada · Aguardando horário', tone: 'ember' },
  waiting_gm: { label: 'Sessão pausada · Aguardando mestre', tone: 'ember' },
  open: { label: 'Sessão pausada · Entrada liberada', tone: 'success' },
  live: { label: 'Ao vivo', tone: 'ember' },
};

/** Compact pt-BR status badge label and semantic tone for each session entry state. */
export function getSessionEntryBadge(
  state: SessionEntryState,
  sessionStatus?: GameSessionStatus,
): SessionEntryBadge {
  if (sessionStatus === 'paused') {
    return PAUSED_SESSION_ENTRY_BADGES[state];
  }
  return SESSION_ENTRY_BADGES[state];
}

/**
 * Converts an ISO 8601 timestamp (typically UTC) into the local `YYYY-MM-DDTHH:mm` format
 * expected by `<input type="datetime-local">` (S1 spec, R04). Returns `''` on invalid input.
 */
export function toDateTimeLocalValue(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  const year = pad4(date.getFullYear());
  const month = pad2(date.getMonth() + 1);
  const day = pad2(date.getDate());
  const hours = pad2(date.getHours());
  const minutes = pad2(date.getMinutes());
  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

/**
 * Converts a local `<input type="datetime-local">` string (`YYYY-MM-DDTHH:mm` or
 * `YYYY-MM-DDTHH:mm:ss`) into an ISO 8601 UTC string (`…Z`) suitable for the API (S1 spec, R04).
 * Returns `null` when the string is empty, malformed, or represents an impossible calendar date.
 */
export function fromDateTimeLocalValue(localValue: string): string | null {
  const match = DATETIME_LOCAL_PATTERN.exec(localValue.trim());
  if (match === null) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hours = Number(match[4]);
  const minutes = Number(match[5]);
  const seconds = match[6] === undefined ? 0 : Number(match[6]);

  const date = new Date(year, month - 1, day, hours, minutes, seconds, 0);
  if (
    Number.isNaN(date.getTime()) ||
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day ||
    date.getHours() !== hours ||
    date.getMinutes() !== minutes ||
    date.getSeconds() !== seconds
  ) {
    return null;
  }
  return date.toISOString();
}

/** Formats an ISO 8601 timestamp in `pt-BR` (date and time) in the browser's timezone. */
export function formatSessionDateTime(iso: string, timeZone?: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    ...(timeZone === undefined ? {} : { timeZone }),
  }).format(date);
}

/** Formats an ISO 8601 timestamp as a short `pt-BR` calendar date (e.g. `14/12/2026`). */
export function formatShortDate(iso: string, timeZone?: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    ...(timeZone === undefined ? {} : { timeZone }),
  }).format(date);
}
