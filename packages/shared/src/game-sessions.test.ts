import { describe, expect, it } from 'vitest';
import {
  GameSessionDetailSchema,
  GameSessionStatusSchema,
  GameSessionSummarySchema,
  ScheduleSessionRequestSchema,
  UpdateSessionRequestSchema,
} from './index';

const validSessionId = 'f47ac10b-58cc-4372-a567-0e02b2c3d479';
const validCampaignId = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';
const validIso = '2026-12-20T22:00:00.000Z';
const validIsoNoMs = '2026-12-20T22:00:00Z';
const validIsoWithOffset = '2026-12-20T19:00:00-03:00';

describe('GameSessionStatusSchema', () => {
  it.each(['prepared', 'live', 'paused', 'completed'])('accepts %s', (status) => {
    expect(GameSessionStatusSchema.safeParse(status).success).toBe(true);
  });

  it.each([
    ['unknown status', 'cancelled'],
    ['uppercase', 'PREPARED'],
    ['empty string', ''],
    ['null', null],
  ])('rejects %s', (_label, value) => {
    expect(GameSessionStatusSchema.safeParse(value).success).toBe(false);
  });
});

describe('GameSessionSummarySchema', () => {
  const validSummary = {
    id: validSessionId,
    number: 1,
    title: 'A Chegada à Cruzamento',
    status: 'prepared' as const,
    scheduledFor: validIso,
    entryOpenedAt: null,
  };

  it('accepts a valid session with scheduledFor and nullable entryOpenedAt', () => {
    expect(GameSessionSummarySchema.safeParse(validSummary).success).toBe(true);
  });

  it('accepts null scheduledFor and populated entryOpenedAt', () => {
    const result = GameSessionSummarySchema.safeParse({
      ...validSummary,
      number: 12,
      title: '',
      status: 'live',
      scheduledFor: null,
      entryOpenedAt: validIsoNoMs,
    });
    expect(result.success).toBe(true);
  });

  it.each([
    ['non-uuid id', { ...validSummary, id: 'session-1' }],
    ['number zero', { ...validSummary, number: 0 }],
    ['negative number', { ...validSummary, number: -1 }],
    ['non-integer number', { ...validSummary, number: 1.5 }],
    ['non-string title', { ...validSummary, title: 123 }],
    ['invalid status', { ...validSummary, status: 'archived' }],
    [
      'naive scheduledFor without timezone',
      { ...validSummary, scheduledFor: '2026-12-20T22:00:00' },
    ],
    ['invalid scheduledFor date', { ...validSummary, scheduledFor: 'not-a-date' }],
    [
      'naive entryOpenedAt without timezone',
      { ...validSummary, entryOpenedAt: '2026-12-20T22:00:00' },
    ],
    [
      'missing entryOpenedAt',
      { id: validSessionId, number: 1, title: '', status: 'prepared', scheduledFor: null },
    ],
  ])('rejects %s', (_label, value) => {
    expect(GameSessionSummarySchema.safeParse(value).success).toBe(false);
  });
});

describe('ScheduleSessionRequestSchema', () => {
  it('defaults title to empty string when omitted and trims whitespace', () => {
    const omitted = ScheduleSessionRequestSchema.parse({ scheduledFor: validIso });
    expect(omitted).toEqual({ title: '', scheduledFor: validIso });

    const trimmed = ScheduleSessionRequestSchema.parse({
      title: '  Sessão 1 · O Sino Quebrado  ',
      scheduledFor: validIsoNoMs,
    });
    expect(trimmed).toEqual({
      title: 'Sessão 1 · O Sino Quebrado',
      scheduledFor: validIsoNoMs,
    });
  });

  it('accepts a title at the 100-character limit and ISO datetimes with explicit timezone offset', () => {
    const title = 'a'.repeat(100);
    const parsed = ScheduleSessionRequestSchema.parse({
      title: `  ${title}  `,
      scheduledFor: validIso,
    });
    expect(parsed.title).toHaveLength(100);

    const withOffset = ScheduleSessionRequestSchema.parse({
      scheduledFor: validIsoWithOffset,
    });
    expect(withOffset).toEqual({ title: '', scheduledFor: validIsoWithOffset });
  });

  it.each([
    ['title over 100 chars', { title: 'a'.repeat(101), scheduledFor: validIso }],
    ['missing scheduledFor', { title: 'Sessão 1' }],
    ['null scheduledFor', { title: 'Sessão 1', scheduledFor: null }],
    ['naive datetime without timezone', { title: 'Sessão 1', scheduledFor: '2026-12-20T19:00:00' }],
    ['invalid timezone offset', { title: 'Sessão 1', scheduledFor: '2026-12-20T19:00:00+99:00' }],
    ['invalid datetime', { title: 'Sessão 1', scheduledFor: '2026-13-40' }],
  ])('rejects %s', (_label, value) => {
    expect(ScheduleSessionRequestSchema.safeParse(value).success).toBe(false);
  });
});

describe('UpdateSessionRequestSchema', () => {
  it('accepts partial updates including clearing scheduledFor and toggling entryOpen', () => {
    expect(UpdateSessionRequestSchema.parse({})).toEqual({});
    expect(
      UpdateSessionRequestSchema.parse({
        title: '  Prólogo  ',
        scheduledFor: validIso,
        entryOpen: true,
      }),
    ).toEqual({
      title: 'Prólogo',
      scheduledFor: validIso,
      entryOpen: true,
    });
    expect(UpdateSessionRequestSchema.parse({ scheduledFor: null, entryOpen: false })).toEqual({
      scheduledFor: null,
      entryOpen: false,
    });
    expect(UpdateSessionRequestSchema.parse({ scheduledFor: validIsoWithOffset })).toEqual({
      scheduledFor: validIsoWithOffset,
    });
  });

  it('accepts a 100-character title and rejects 101 characters', () => {
    expect(UpdateSessionRequestSchema.safeParse({ title: 'a'.repeat(100) }).success).toBe(true);
    expect(UpdateSessionRequestSchema.safeParse({ title: 'a'.repeat(101) }).success).toBe(false);
  });

  it.each([
    ['naive scheduledFor', { scheduledFor: '2026-12-20T19:00:00' }],
    ['invalid scheduledFor', { scheduledFor: 'tomorrow' }],
    ['non-boolean entryOpen', { entryOpen: 'yes' }],
    ['non-string title', { title: 42 }],
  ])('rejects %s', (_label, value) => {
    expect(UpdateSessionRequestSchema.safeParse(value).success).toBe(false);
  });
});

describe('GameSessionDetailSchema', () => {
  const validDetail = {
    id: validSessionId,
    campaignId: validCampaignId,
    number: 1,
    title: 'A Chegada à Cruzamento',
    status: 'prepared' as const,
    scheduledFor: validIso,
    entryOpenedAt: validIso,
    startedAt: null,
    pausedAt: null,
    completedAt: null,
    lastSeq: 0,
  };

  it('keeps GameSessionSummarySchema intact with exactly 6 fields', () => {
    expect(Object.keys(GameSessionSummarySchema.shape).sort()).toEqual([
      'entryOpenedAt',
      'id',
      'number',
      'scheduledFor',
      'status',
      'title',
    ]);
  });

  it('accepts prepared, live, paused and completed session details', () => {
    expect(GameSessionDetailSchema.safeParse(validDetail).success).toBe(true);
    expect(
      GameSessionDetailSchema.safeParse({
        ...validDetail,
        status: 'completed',
        startedAt: validIso,
        pausedAt: validIsoNoMs,
        completedAt: validIso,
        lastSeq: 42,
      }).success,
    ).toBe(true);
  });

  it.each([
    ['non-uuid campaignId', { ...validDetail, campaignId: 'camp-1' }],
    ['missing campaignId', { ...validDetail, campaignId: undefined }],
    ['naive startedAt', { ...validDetail, startedAt: '2026-12-20T22:00:00' }],
    ['naive pausedAt', { ...validDetail, pausedAt: '2026-12-20T22:00:00' }],
    ['naive completedAt', { ...validDetail, completedAt: '2026-12-20T22:00:00' }],
    ['negative lastSeq', { ...validDetail, lastSeq: -1 }],
    ['non-integer lastSeq', { ...validDetail, lastSeq: 1.5 }],
    ['missing lastSeq', { ...validDetail, lastSeq: undefined }],
  ])('rejects %s', (_label, value) => {
    expect(GameSessionDetailSchema.safeParse(value).success).toBe(false);
  });
});
