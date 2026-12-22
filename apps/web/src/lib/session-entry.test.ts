import type { GameSessionSummary } from '@searud/shared';
import { describe, expect, it } from 'vitest';
import {
  formatSessionDateTime,
  formatShortDate,
  fromDateTimeLocalValue,
  getSessionEntryBadge,
  getSessionEntryMessage,
  getSessionEntryState,
  toDateTimeLocalValue,
} from './session-entry';

function makeSession(overrides: Partial<GameSessionSummary> = {}): GameSessionSummary {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    number: 1,
    title: 'A taverna em chamas',
    status: 'prepared',
    scheduledFor: '2026-12-20T22:00:00.000Z',
    entryOpenedAt: null,
    ...overrides,
  };
}

describe('getSessionEntryState', () => {
  it('returns "none" when there is no session', () => {
    expect(getSessionEntryState(null, new Date('2026-12-20T22:00:00.000Z'))).toBe('none');
  });

  it('returns "none" when scheduledFor is null', () => {
    const session = makeSession({ scheduledFor: null, entryOpenedAt: '2026-12-20T21:00:00.000Z' });
    expect(getSessionEntryState(session, new Date('2026-12-20T22:00:00.000Z'))).toBe('none');
  });

  it('returns "waiting_time_and_gm" when scheduledFor is in the future and GM has not opened entry', () => {
    const session = makeSession({
      scheduledFor: '2026-12-20T22:00:00.000Z',
      entryOpenedAt: null,
    });
    expect(getSessionEntryState(session, new Date('2026-12-20T21:59:59.000Z'))).toBe(
      'waiting_time_and_gm',
    );
  });

  it('returns "waiting_time" when scheduledFor is in the future but GM already opened entry', () => {
    const session = makeSession({
      scheduledFor: '2026-12-20T22:00:00.000Z',
      entryOpenedAt: '2026-12-20T21:30:00.000Z',
    });
    expect(getSessionEntryState(session, new Date('2026-12-20T21:59:59.000Z'))).toBe(
      'waiting_time',
    );
  });

  it('returns "waiting_gm" when scheduledFor is reached (exact or past) and GM has not opened entry', () => {
    const session = makeSession({
      scheduledFor: '2026-12-20T22:00:00.000Z',
      entryOpenedAt: null,
    });
    expect(getSessionEntryState(session, new Date('2026-12-20T22:00:00.000Z'))).toBe('waiting_gm');
    expect(getSessionEntryState(session, new Date('2026-12-20T22:15:00.000Z'))).toBe('waiting_gm');
  });

  it('returns "open" when scheduledFor <= now and entryOpenedAt is set', () => {
    const session = makeSession({
      scheduledFor: '2026-12-20T22:00:00.000Z',
      entryOpenedAt: '2026-12-20T21:50:00.000Z',
    });
    expect(getSessionEntryState(session, new Date('2026-12-20T22:00:00.000Z'))).toBe('open');
    expect(getSessionEntryState(session, new Date('2026-12-20T22:30:00.000Z'))).toBe('open');
  });

  it('returns "none" defensively on invalid timestamps', () => {
    const session = makeSession({ scheduledFor: 'not-a-date' });
    expect(getSessionEntryState(session, new Date('2026-12-20T22:00:00.000Z'))).toBe('none');
  });

  it('always returns "live" when status is "live", regardless of scheduledFor or entryOpenedAt', () => {
    const futureClosed = makeSession({
      status: 'live',
      scheduledFor: '2026-12-25T22:00:00.000Z',
      entryOpenedAt: null,
    });
    const unscheduled = makeSession({
      status: 'live',
      scheduledFor: null,
      entryOpenedAt: null,
    });

    expect(getSessionEntryState(futureClosed, new Date('2026-12-20T10:00:00.000Z'))).toBe('live');
    expect(getSessionEntryState(unscheduled, new Date('2026-12-20T10:00:00.000Z'))).toBe('live');
  });

  it('evaluates scheduledFor + entryOpenedAt for "paused" sessions (and handles null scheduledFor)', () => {
    const now = new Date('2026-12-20T22:00:00.000Z');

    expect(
      getSessionEntryState(
        makeSession({
          status: 'paused',
          scheduledFor: '2026-12-21T22:00:00.000Z',
          entryOpenedAt: null,
        }),
        now,
      ),
    ).toBe('waiting_time_and_gm');

    expect(
      getSessionEntryState(
        makeSession({
          status: 'paused',
          scheduledFor: '2026-12-21T22:00:00.000Z',
          entryOpenedAt: '2026-12-20T21:00:00.000Z',
        }),
        now,
      ),
    ).toBe('waiting_time');

    expect(
      getSessionEntryState(
        makeSession({
          status: 'paused',
          scheduledFor: '2026-12-20T20:00:00.000Z',
          entryOpenedAt: null,
        }),
        now,
      ),
    ).toBe('waiting_gm');

    expect(
      getSessionEntryState(
        makeSession({
          status: 'paused',
          scheduledFor: '2026-12-20T20:00:00.000Z',
          entryOpenedAt: '2026-12-20T19:50:00.000Z',
        }),
        now,
      ),
    ).toBe('open');

    expect(
      getSessionEntryState(
        makeSession({
          status: 'paused',
          scheduledFor: null,
          entryOpenedAt: '2026-12-20T19:50:00.000Z',
        }),
        now,
      ),
    ).toBe('open');

    expect(
      getSessionEntryState(
        makeSession({
          status: 'paused',
          scheduledFor: null,
          entryOpenedAt: null,
        }),
        now,
      ),
    ).toBe('waiting_gm');
  });

  it('returns "none" when status is "completed"', () => {
    const session = makeSession({
      status: 'completed',
      scheduledFor: '2026-12-20T20:00:00.000Z',
      entryOpenedAt: '2026-12-20T19:50:00.000Z',
    });
    expect(getSessionEntryState(session, new Date('2026-12-20T22:00:00.000Z'))).toBe('none');
  });
});

describe('getSessionEntryMessage & getSessionEntryBadge', () => {
  it('provides pt-BR messages and badge tones for every state', () => {
    expect(getSessionEntryMessage('none')).toBe('Nenhuma sessão agendada ainda.');
    expect(getSessionEntryMessage('waiting_time_and_gm')).toBe(
      'Falta chegar o horário e o mestre liberar a entrada.',
    );
    expect(getSessionEntryMessage('waiting_time')).toBe(
      'O mestre já liberou; o botão ativa no horário marcado.',
    );
    expect(getSessionEntryMessage('waiting_gm')).toBe(
      'Horário atingido. Aguardando o mestre liberar a entrada.',
    );
    expect(getSessionEntryMessage('open')).toBe('Entrada liberada! Você já pode entrar na sessão.');

    expect(getSessionEntryBadge('open')).toEqual({ label: 'Entrada liberada', tone: 'success' });
    expect(getSessionEntryBadge('waiting_gm')).toEqual({
      label: 'Aguardando mestre',
      tone: 'ember',
    });
    expect(getSessionEntryBadge('waiting_time')).toEqual({
      label: 'Aguardando horário',
      tone: 'ember',
    });
    expect(getSessionEntryBadge('waiting_time_and_gm')).toEqual({
      label: 'Agendada',
      tone: 'neutral',
    });
    expect(getSessionEntryBadge('none')).toEqual({ label: 'Sem agenda', tone: 'neutral' });
  });

  it('provides live and paused badges and messages', () => {
    expect(getSessionEntryBadge('live')).toEqual({ label: 'Ao vivo', tone: 'ember' });
    expect(getSessionEntryBadge('live', 'live')).toEqual({ label: 'Ao vivo', tone: 'ember' });
    expect(getSessionEntryMessage('live')).toBe(
      'Sessão ao vivo agora. Entre para juntar-se à mesa.',
    );

    expect(getSessionEntryBadge('open', 'paused')).toEqual({
      label: 'Sessão pausada · Entrada liberada',
      tone: 'success',
    });
    expect(getSessionEntryBadge('waiting_time_and_gm', 'paused')).toEqual({
      label: 'Sessão pausada',
      tone: 'neutral',
    });
    expect(getSessionEntryBadge('waiting_time', 'paused')).toEqual({
      label: 'Sessão pausada · Aguardando horário',
      tone: 'ember',
    });
    expect(getSessionEntryBadge('waiting_gm', 'paused')).toEqual({
      label: 'Sessão pausada · Aguardando mestre',
      tone: 'ember',
    });

    expect(getSessionEntryMessage('open', 'paused')).toContain('Sessão pausada');
    expect(getSessionEntryMessage('waiting_gm', 'paused')).toContain('Sessão pausada');
    expect(getSessionEntryMessage('waiting_time', 'paused')).toContain('Sessão pausada');
    expect(getSessionEntryMessage('waiting_time_and_gm', 'paused')).toContain('Sessão pausada');
  });
});

describe('datetime-local <-> ISO 8601 UTC conversion (R04)', () => {
  it('round-trips a local datetime-local string through ISO UTC and back identically', () => {
    const localInput = '2026-12-20T19:30';
    const isoUtc = fromDateTimeLocalValue(localInput);

    expect(isoUtc).not.toBeNull();
    expect(isoUtc).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00\.000Z$/);
    expect(toDateTimeLocalValue(isoUtc ?? '')).toBe(localInput);
  });

  it('round-trips an ISO UTC string through datetime-local and back to the same instant', () => {
    const isoUtc = '2026-07-15T23:45:00.000Z';
    const localValue = toDateTimeLocalValue(isoUtc);

    expect(localValue).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
    expect(fromDateTimeLocalValue(localValue)).toBe(isoUtc);
  });

  it('respects the local timezone offset when converting to UTC', () => {
    const localInput = '2026-01-10T14:15';
    const expected = new Date(2026, 0, 10, 14, 15, 0, 0).toISOString();
    expect(fromDateTimeLocalValue(localInput)).toBe(expected);
  });

  it('accepts optional seconds in datetime-local values', () => {
    const expected = new Date(2026, 5, 1, 9, 5, 30, 0).toISOString();
    expect(fromDateTimeLocalValue('2026-06-01T09:05:30')).toBe(expected);
  });

  it('returns null for empty, malformed, or impossible calendar dates', () => {
    expect(fromDateTimeLocalValue('')).toBeNull();
    expect(fromDateTimeLocalValue('2026-12-20')).toBeNull();
    expect(fromDateTimeLocalValue('not-a-date')).toBeNull();
    expect(fromDateTimeLocalValue('2026-02-30T10:00')).toBeNull();
    expect(fromDateTimeLocalValue('2026-13-01T10:00')).toBeNull();
    expect(fromDateTimeLocalValue('2026-12-20T25:00')).toBeNull();
  });

  it('returns empty string from toDateTimeLocalValue on invalid ISO input', () => {
    expect(toDateTimeLocalValue('invalid')).toBe('');
  });
});

describe('formatSessionDateTime & formatShortDate', () => {
  it('formats ISO timestamps in pt-BR with explicit timezone', () => {
    const formatted = formatSessionDateTime('2026-12-20T22:30:00.000Z', 'America/Sao_Paulo');
    expect(formatted).toContain('20/12/2026');
    expect(formatted).toContain('19:30');

    expect(formatShortDate('2026-12-20T22:30:00.000Z', 'America/Sao_Paulo')).toBe('20/12/2026');
  });

  it('returns empty string for invalid ISO values', () => {
    expect(formatSessionDateTime('bad-date')).toBe('');
    expect(formatShortDate('bad-date')).toBe('');
  });
});
