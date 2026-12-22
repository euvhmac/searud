import {
  ApiErrorSchema,
  type CampaignDetail,
  CampaignDetailSchema,
  CampaignListResponseSchema,
  type CampaignSummary,
  DEFAULT_FREE_SETTINGS,
  DEFAULT_SOTDL_SETTINGS,
  GameSessionSummarySchema,
} from '@searud/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { generateSessionToken } from '../auth/session';
import { createTestApp, request, type TestApp } from '../test/app';
import { DEV_COOKIES, OWN_ORIGIN } from '../test/auth';
import { type RecordedQuery, type Responder, scriptedDatabase } from '../test/recording';
import { compareCampaignSummaries, validateRulesetSettings } from './repo';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_USER_ID = '22222222-2222-4222-8222-222222222222';
const THIRD_USER_ID = '33333333-3333-4333-8333-333333333333';
const CAMPAIGN_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const CAMPAIGN_B_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const SESSION_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const INVITE_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const INVITE_CODE = 'AbCdEfGhIjKlMnOpQrStUv';

const USER_EMAIL = 'gm@example.com';
const USER_NAME = 'Mestre Baldo';
const NOW = new Date('2026-12-14T18:00:00.000Z');
const TOKEN = generateSessionToken();
const SESSION_COOKIE = `${DEV_COOKIES.session}=${TOKEN}`;

function summarize(query: RecordedQuery): string {
  const [verb = ''] = query.sql.split(' ');
  const table = /^(?:insert into|delete from|update) "(\w+)"/.exec(query.sql)?.[1];
  return table === undefined ? verb : `${verb} ${table}`;
}

let testApp: TestApp | undefined;
afterEach(async () => {
  await testApp?.close();
  testApp = undefined;
});

async function startApp(respond: Responder) {
  const scripted = scriptedDatabase(respond);
  testApp = await createTestApp({ database: scripted.database });
  return { app: testApp, queries: scripted.queries };
}

function withAuth(respond: Responder = () => []): Responder {
  return (query) => {
    if (query.sql.startsWith('select "users"."id", "users"."email", "users"."name", "sessions"')) {
      return [[USER_ID, USER_EMAIL, USER_NAME, NOW.toISOString()]];
    }
    return respond(query);
  };
}

describe('compareCampaignSummaries', () => {
  const makeSummary = (overrides: Partial<CampaignSummary>): CampaignSummary => ({
    id: CAMPAIGN_ID,
    name: 'Campanha',
    description: '',
    ruleset: 'sotdl',
    role: 'gm',
    memberCount: 1,
    nextSession: null,
    createdAt: '2026-12-10T10:00:00.000Z',
    ...overrides,
  });

  it('orders nearest scheduledFor first, nulls last, then createdAt DESC', () => {
    const soon = makeSummary({
      id: '00000000-0000-4000-8000-000000000001',
      createdAt: '2026-12-01T10:00:00.000Z',
      nextSession: {
        id: SESSION_ID,
        number: 1,
        title: 'Logo',
        status: 'prepared',
        scheduledFor: '2026-12-15T20:00:00.000Z',
        entryOpenedAt: null,
      },
    });
    const later = makeSummary({
      id: '00000000-0000-4000-8000-000000000002',
      createdAt: '2026-12-14T10:00:00.000Z',
      nextSession: {
        id: SESSION_ID,
        number: 1,
        title: 'Depois',
        status: 'prepared',
        scheduledFor: '2026-12-20T20:00:00.000Z',
        entryOpenedAt: null,
      },
    });
    const unscheduledNew = makeSummary({
      id: '00000000-0000-4000-8000-000000000003',
      createdAt: '2026-12-13T10:00:00.000Z',
      nextSession: null,
    });
    const unscheduledOld = makeSummary({
      id: '00000000-0000-4000-8000-000000000004',
      createdAt: '2026-12-05T10:00:00.000Z',
      nextSession: {
        id: SESSION_ID,
        number: 1,
        title: 'Sem data',
        status: 'prepared',
        scheduledFor: null,
        entryOpenedAt: null,
      },
    });

    const sorted = [unscheduledOld, later, unscheduledNew, soon].sort(compareCampaignSummaries);
    expect(sorted.map((item) => item.id)).toEqual([
      soon.id,
      later.id,
      unscheduledNew.id,
      unscheduledOld.id,
    ]);
  });
});

describe('validateRulesetSettings', () => {
  it('accepts matching ruleset settings and rejects cross-ruleset payloads', () => {
    expect(validateRulesetSettings('sotdl', DEFAULT_SOTDL_SETTINGS)).toEqual(
      DEFAULT_SOTDL_SETTINGS,
    );
    expect(validateRulesetSettings('free', DEFAULT_FREE_SETTINGS)).toEqual(DEFAULT_FREE_SETTINGS);
    expect(validateRulesetSettings('sotdl', DEFAULT_FREE_SETTINGS)).toBeUndefined();
    expect(validateRulesetSettings('free', DEFAULT_SOTDL_SETTINGS)).toBeUndefined();
  });
});

describe('/api/campaigns authentication, CSRF and UUID validation', () => {
  it.each([
    ['GET', '/api/campaigns'],
    ['POST', '/api/campaigns'],
    ['GET', `/api/campaigns/${CAMPAIGN_ID}`],
    ['PATCH', `/api/campaigns/${CAMPAIGN_ID}`],
    ['POST', `/api/campaigns/${CAMPAIGN_ID}/leave`],
    ['POST', `/api/campaigns/${CAMPAIGN_ID}/sessions`],
    ['PATCH', `/api/campaigns/${CAMPAIGN_ID}/sessions/${SESSION_ID}`],
  ] as const)(
    'returns 401 with Cache-Control: no-store on %s %s when unauthenticated',
    async (method, url) => {
      const { app, queries } = await startApp(() => []);

      const response = await request(app.app, {
        method,
        url,
        headers: method === 'GET' ? {} : OWN_ORIGIN,
      });

      expect(response.statusCode).toBe(401);
      expect(response.headers['cache-control']).toBe('no-store');
      expect(ApiErrorSchema.parse(response.json())).toEqual({ error: 'unauthenticated' });
      expect(queries).toHaveLength(0);
    },
  );

  it.each([
    ['POST', '/api/campaigns'],
    ['PATCH', `/api/campaigns/${CAMPAIGN_ID}`],
    ['POST', `/api/campaigns/${CAMPAIGN_ID}/leave`],
    ['POST', `/api/campaigns/${CAMPAIGN_ID}/sessions`],
    ['PATCH', `/api/campaigns/${CAMPAIGN_ID}/sessions/${SESSION_ID}`],
  ] as const)('returns 403 CSRF error on %s %s without Origin', async (method, url) => {
    const { app, queries } = await startApp(withAuth());

    const response = await request(app.app, {
      method,
      url,
      headers: { cookie: SESSION_COOKIE },
    });

    expect(response.statusCode).toBe(403);
    expect(ApiErrorSchema.parse(response.json()).error).toBe('forbidden');
    expect(queries).toHaveLength(0);
  });

  it.each([
    ['GET', '/api/campaigns/not-a-uuid'],
    ['PATCH', '/api/campaigns/not-a-uuid'],
    ['POST', '/api/campaigns/not-a-uuid/leave'],
    ['POST', '/api/campaigns/not-a-uuid/sessions'],
    ['PATCH', `/api/campaigns/not-a-uuid/sessions/${SESSION_ID}`],
    ['PATCH', `/api/campaigns/${CAMPAIGN_ID}/sessions/not-a-uuid`],
  ] as const)(
    'returns 404 on invalid UUID for %s %s without querying campaigns',
    async (method, url) => {
      const { app, queries } = await startApp(withAuth());

      const response = await request(app.app, {
        method,
        url,
        headers:
          method === 'GET' ? { cookie: SESSION_COOKIE } : { ...OWN_ORIGIN, cookie: SESSION_COOKIE },
        payload: method === 'GET' || url.endsWith('/leave') ? undefined : {},
      });

      expect(response.statusCode).toBe(404);
      expect(response.headers['cache-control']).toBe('no-store');
      expect(ApiErrorSchema.parse(response.json())).toEqual({ error: 'not_found' });
      // Only the session lookup query should have run.
      expect(queries).toHaveLength(1);
    },
  );
});

describe('POST /api/campaigns', () => {
  it('returns 400 on invalid or cross-ruleset payload without opening a transaction', async () => {
    const { app, queries } = await startApp(withAuth());

    const response = await request(app.app, {
      method: 'POST',
      url: '/api/campaigns',
      headers: { ...OWN_ORIGIN, cookie: SESSION_COOKIE },
      payload: {
        name: 'Sombras',
        ruleset: 'sotdl',
        rulesetSettings: DEFAULT_FREE_SETTINGS,
      },
    });

    expect(response.statusCode).toBe(400);
    expect(ApiErrorSchema.parse(response.json()).error).toBe('bad_request');
    expect(queries).toHaveLength(1);
  });

  it('creates campaign and active GM member in a single transaction', async () => {
    const createdAt = NOW.toISOString();
    const { app, queries } = await startApp(
      withAuth(({ sql }) => {
        if (sql.startsWith('insert into "campaigns"')) {
          return [
            [CAMPAIGN_ID, 'Sombras de Rûl', '', 'sotdl', DEFAULT_SOTDL_SETTINGS, false, createdAt],
          ];
        }
        if (sql.startsWith('insert into "campaign_members"')) {
          return [[createdAt]];
        }
        if (sql.startsWith('select "name", "email" from "users"')) {
          return [[USER_NAME, USER_EMAIL]];
        }
        return [];
      }),
    );

    const response = await request(app.app, {
      method: 'POST',
      url: '/api/campaigns',
      headers: { ...OWN_ORIGIN, cookie: SESSION_COOKIE },
      payload: {
        name: '  Sombras de Rûl  ',
        ruleset: 'sotdl',
        rulesetSettings: DEFAULT_SOTDL_SETTINGS,
      },
    });

    expect(response.statusCode).toBe(201);
    expect(response.headers['cache-control']).toBe('no-store');
    const body: CampaignDetail = CampaignDetailSchema.parse(response.json());
    expect(body).toMatchObject({
      id: CAMPAIGN_ID,
      name: 'Sombras de Rûl',
      description: '',
      ruleset: 'sotdl',
      rulesetSettings: DEFAULT_SOTDL_SETTINGS,
      rulesetLocked: false,
      role: 'gm',
      memberCount: 1,
      nextSession: null,
      completedSessions: [],
      pendingInvites: [],
      activeInviteLink: null,
    });
    expect(body.members).toEqual([
      {
        userId: USER_ID,
        displayName: USER_NAME,
        role: 'gm',
        joinedAt: createdAt,
        email: USER_EMAIL,
      },
    ]);
    expect(queries.map(summarize)).toEqual([
      'select',
      'begin',
      'insert campaigns',
      'insert campaign_members',
      'select',
      'commit',
    ]);
  });
});

describe('GET /api/campaigns', () => {
  it('returns an empty list in a single query when the user has no active campaigns', async () => {
    const { app, queries } = await startApp(withAuth(() => []));

    const response = await request(app.app, {
      url: '/api/campaigns',
      headers: { cookie: SESSION_COOKIE },
    });

    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(CampaignListResponseSchema.parse(response.json())).toEqual({ campaigns: [] });
    expect(queries).toHaveLength(2);
  });

  it('assembles member counts, next sessions and sorts by nearest scheduledFor then createdAt DESC', async () => {
    const { app } = await startApp(
      withAuth(({ sql }) => {
        if (sql.includes('from "campaign_members" inner join "campaigns"')) {
          return [
            [CAMPAIGN_ID, 'Sem Sessão', '', 'free', 'gm', '2026-12-14T10:00:00.000Z'],
            [CAMPAIGN_B_ID, 'Com Sessão', 'Mesa', 'sotdl', 'player', '2026-12-10T10:00:00.000Z'],
          ];
        }
        if (sql.includes('group by "campaign_members"."campaign_id"')) {
          return [
            [CAMPAIGN_ID, 2],
            [CAMPAIGN_B_ID, 4],
          ];
        }
        if (sql.includes('from "game_sessions"')) {
          return [
            [
              CAMPAIGN_B_ID,
              SESSION_ID,
              2,
              'Sessão 2',
              'prepared',
              '2026-12-16T21:00:00.000Z',
              null,
            ],
          ];
        }
        return [];
      }),
    );

    const response = await request(app.app, {
      url: '/api/campaigns',
      headers: { cookie: SESSION_COOKIE },
    });

    expect(response.statusCode).toBe(200);
    const body = CampaignListResponseSchema.parse(response.json());
    expect(body.campaigns.map((c) => c.id)).toEqual([CAMPAIGN_B_ID, CAMPAIGN_ID]);
    expect(body.campaigns[0]?.memberCount).toBe(4);
    expect(body.campaigns[0]?.nextSession?.number).toBe(2);
    expect(body.campaigns[1]?.nextSession).toBeNull();
  });
});

describe('GET /api/campaigns/:campaignId', () => {
  it('omits GM-only fields and other members emails for a player viewer (DP-04)', async () => {
    const joinedAt = '2026-12-12T10:00:00.000Z';
    const { app, queries } = await startApp(
      withAuth(({ sql }) => {
        if (sql.includes('from "campaign_members" inner join "campaigns"')) {
          return [
            [
              CAMPAIGN_ID,
              'Mesa Livre',
              'Desc',
              'free',
              DEFAULT_FREE_SETTINGS,
              false,
              joinedAt,
              'player',
            ],
          ];
        }
        if (sql.includes('from "campaign_members" inner join "users"')) {
          return [
            [OTHER_USER_ID, 'gm', joinedAt, null, 'other-gm@example.com'],
            [USER_ID, 'player', joinedAt, USER_NAME, USER_EMAIL],
            [THIRD_USER_ID, 'player', joinedAt, 'Aldo', 'aldo@example.com'],
          ];
        }
        if (sql.includes('from "game_sessions"')) {
          return [];
        }
        return [];
      }),
    );

    const response = await request(app.app, {
      url: `/api/campaigns/${CAMPAIGN_ID}`,
      headers: { cookie: SESSION_COOKIE },
    });

    expect(response.statusCode).toBe(200);
    const raw = response.json() as Record<string, unknown>;
    expect('pendingInvites' in raw).toBe(false);
    expect('activeInviteLink' in raw).toBe(false);

    const detail = CampaignDetailSchema.parse(raw);
    expect(detail.members).toEqual([
      { userId: OTHER_USER_ID, displayName: 'Jogador', role: 'gm', joinedAt },
      { userId: USER_ID, displayName: USER_NAME, role: 'player', joinedAt, email: USER_EMAIL },
      { userId: THIRD_USER_ID, displayName: 'Aldo', role: 'player', joinedAt },
    ]);
    // Player view must not query invites or invite links at all.
    expect(queries.some((q) => q.sql.includes('campaign_invites'))).toBe(false);
    expect(queries.some((q) => q.sql.includes('campaign_invite_links'))).toBe(false);
  });

  it('includes pendingInvites, activeInviteLink and all member emails for a GM viewer', async () => {
    const joinedAt = '2026-12-12T10:00:00.000Z';
    const expiresAt = '2026-12-21T18:00:00.000Z';
    const { app } = await startApp(
      withAuth(({ sql }) => {
        if (sql.includes('from "campaign_members" inner join "campaigns"')) {
          return [
            [CAMPAIGN_ID, 'Mesa SotDL', '', 'sotdl', DEFAULT_SOTDL_SETTINGS, false, joinedAt, 'gm'],
          ];
        }
        if (sql.includes('from "campaign_members" inner join "users"')) {
          return [
            [USER_ID, 'gm', joinedAt, USER_NAME, USER_EMAIL],
            [OTHER_USER_ID, 'player', joinedAt, 'Aldo', 'aldo@example.com'],
          ];
        }
        if (sql.includes('from "game_sessions"')) return [];
        if (sql.includes('from "campaign_invites"')) {
          return [[INVITE_ID, 'invitee@example.com', 'pending', joinedAt]];
        }
        if (sql.includes('from "campaign_invite_links"')) {
          return [[INVITE_CODE, expiresAt, joinedAt]];
        }
        return [];
      }),
    );

    const response = await request(app.app, {
      url: `/api/campaigns/${CAMPAIGN_ID}`,
      headers: { cookie: SESSION_COOKIE },
    });

    expect(response.statusCode).toBe(200);
    const detail = CampaignDetailSchema.parse(response.json());
    expect(detail.members.map((m) => m.email)).toEqual([USER_EMAIL, 'aldo@example.com']);
    expect(detail.pendingInvites).toEqual([
      { id: INVITE_ID, email: 'invitee@example.com', status: 'pending', createdAt: joinedAt },
    ]);
    expect(detail.activeInviteLink).toEqual({
      code: INVITE_CODE,
      expiresAt,
      createdAt: joinedAt,
    });
  });
});

describe('PATCH /api/campaigns/:campaignId', () => {
  it('returns 403 for an active player and 400 when GM sends mismatched rulesetSettings', async () => {
    const { app: playerApp } = await startApp(
      withAuth(({ sql }) => {
        if (sql.includes('from "campaign_members" inner join "campaigns"')) {
          return [['player', 'sotdl']];
        }
        return [];
      }),
    );
    const playerRes = await request(playerApp.app, {
      method: 'PATCH',
      url: `/api/campaigns/${CAMPAIGN_ID}`,
      headers: { ...OWN_ORIGIN, cookie: SESSION_COOKIE },
      payload: { name: 'Novo Nome' },
    });
    expect(playerRes.statusCode).toBe(403);
    expect(ApiErrorSchema.parse(playerRes.json()).error).toBe('forbidden');
    await playerApp.close();
    testApp = undefined;

    const { app: gmApp, queries } = await startApp(
      withAuth(({ sql }) => {
        if (sql.includes('from "campaign_members" inner join "campaigns"')) {
          return [['gm', 'sotdl']];
        }
        return [];
      }),
    );
    const mismatchRes = await request(gmApp.app, {
      method: 'PATCH',
      url: `/api/campaigns/${CAMPAIGN_ID}`,
      headers: { ...OWN_ORIGIN, cookie: SESSION_COOKIE },
      payload: { rulesetSettings: DEFAULT_FREE_SETTINGS },
    });
    expect(mismatchRes.statusCode).toBe(400);
    expect(ApiErrorSchema.parse(mismatchRes.json()).error).toBe('bad_request');
    expect(queries.some((q) => q.sql.startsWith('update'))).toBe(false);
  });
});

describe('POST /api/campaigns/:campaignId/leave', () => {
  it('returns 409 gm_cannot_leave when the GM tries to leave', async () => {
    const { app, queries } = await startApp(
      withAuth(({ sql }) => {
        if (sql.startsWith('select "role" from "campaign_members"')) return [['gm']];
        return [];
      }),
    );

    const response = await request(app.app, {
      method: 'POST',
      url: `/api/campaigns/${CAMPAIGN_ID}/leave`,
      headers: { ...OWN_ORIGIN, cookie: SESSION_COOKIE },
    });

    expect(response.statusCode).toBe(409);
    expect(ApiErrorSchema.parse(response.json()).error).toBe('gm_cannot_leave');
    expect(queries.some((q) => q.sql.startsWith('update') || q.sql.startsWith('delete'))).toBe(
      false,
    );
  });

  it('updates status to left without deleting the membership row for a player', async () => {
    const { app, queries } = await startApp(
      withAuth(({ sql }) => {
        if (sql.startsWith('select "role" from "campaign_members"')) return [['player']];
        if (sql.startsWith('update "campaign_members"')) return [[USER_ID]];
        return [];
      }),
    );

    const response = await request(app.app, {
      method: 'POST',
      url: `/api/campaigns/${CAMPAIGN_ID}/leave`,
      headers: { ...OWN_ORIGIN, cookie: SESSION_COOKIE },
    });

    expect(response.statusCode).toBe(204);
    expect(queries.some((q) => q.sql.startsWith('delete'))).toBe(false);
    expect(queries.some((q) => q.sql.startsWith('update "campaign_members"'))).toBe(true);
  });
});

describe('POST /api/campaigns/:campaignId/sessions and PATCH .../sessions/:sessionId', () => {
  it('maps Postgres 23505 on game_sessions_one_prepared_idx to 409 session_already_scheduled', async () => {
    const { app } = await startApp(
      withAuth(({ sql }) => {
        if (sql.includes('from "campaign_members" inner join "campaigns"'))
          return [['gm', 'sotdl']];
        if (sql.includes('for update')) return [[CAMPAIGN_ID]];
        if (sql.includes('from "game_sessions"')) return [[1, 0]];
        if (sql.startsWith('insert into "game_sessions"')) {
          const pgError = Object.assign(new Error('duplicate key value'), {
            code: '23505',
            constraint: 'game_sessions_one_prepared_idx',
          });
          throw Object.assign(new Error('Failed query'), { cause: pgError });
        }
        return [];
      }),
    );

    const response = await request(app.app, {
      method: 'POST',
      url: `/api/campaigns/${CAMPAIGN_ID}/sessions`,
      headers: { ...OWN_ORIGIN, cookie: SESSION_COOKIE },
      payload: { title: 'Sessão 2', scheduledFor: '2026-12-20T22:00:00.000Z' },
    });

    expect(response.statusCode).toBe(409);
    expect(ApiErrorSchema.parse(response.json()).error).toBe('session_already_scheduled');
  });

  it('returns 409 session_not_prepared when editing a completed session and 200 when toggling entryOpen', async () => {
    const { app: completedApp } = await startApp(
      withAuth(({ sql }) => {
        if (sql.includes('from "campaign_members" inner join "campaigns"'))
          return [['gm', 'sotdl']];
        if (sql.includes('from "game_sessions"')) {
          return [[SESSION_ID, 1, 'Passada', 'completed', '2026-12-01T20:00:00.000Z', null]];
        }
        return [];
      }),
    );

    const completedRes = await request(completedApp.app, {
      method: 'PATCH',
      url: `/api/campaigns/${CAMPAIGN_ID}/sessions/${SESSION_ID}`,
      headers: { ...OWN_ORIGIN, cookie: SESSION_COOKIE },
      payload: { entryOpen: true },
    });
    expect(completedRes.statusCode).toBe(409);
    expect(ApiErrorSchema.parse(completedRes.json()).error).toBe('session_not_prepared');
    await completedApp.close();
    testApp = undefined;

    const { app: preparedApp } = await startApp(
      withAuth(({ sql, params }) => {
        if (sql.includes('from "campaign_members" inner join "campaigns"'))
          return [['gm', 'sotdl']];
        if (sql.startsWith('select "id", "number"')) {
          return [[SESSION_ID, 1, 'Próxima', 'prepared', '2026-12-20T22:00:00.000Z', null]];
        }
        if (sql.startsWith('update "game_sessions"')) {
          return [[SESSION_ID, 1, 'Próxima', 'prepared', '2026-12-20T22:00:00.000Z', params[1]]];
        }
        return [];
      }),
    );

    const opened = await request(preparedApp.app, {
      method: 'PATCH',
      url: `/api/campaigns/${CAMPAIGN_ID}/sessions/${SESSION_ID}`,
      headers: { ...OWN_ORIGIN, cookie: SESSION_COOKIE },
      payload: { entryOpen: true },
    });
    expect(opened.statusCode).toBe(200);
    expect(GameSessionSummarySchema.parse(opened.json()).entryOpenedAt).toBe(
      preparedApp.clock.now().toISOString(),
    );
  });

  it('maps Postgres 23505 on game_sessions_one_open_idx to 409 session_already_scheduled', async () => {
    const { app } = await startApp(
      withAuth(({ sql }) => {
        if (sql.includes('from "campaign_members" inner join "campaigns"'))
          return [['gm', 'sotdl']];
        if (sql.includes('for update')) return [[CAMPAIGN_ID]];
        if (sql.includes('from "game_sessions"')) return [[1, 0]];
        if (sql.startsWith('insert into "game_sessions"')) {
          const pgError = Object.assign(new Error('duplicate key value'), {
            code: '23505',
            constraint: 'game_sessions_one_open_idx',
          });
          throw Object.assign(new Error('Failed query'), { cause: pgError });
        }
        return [];
      }),
    );

    const response = await request(app.app, {
      method: 'POST',
      url: `/api/campaigns/${CAMPAIGN_ID}/sessions`,
      headers: { ...OWN_ORIGIN, cookie: SESSION_COOKIE },
      payload: { title: 'Sessão 2', scheduledFor: '2026-12-20T22:00:00.000Z' },
    });

    expect(response.statusCode).toBe(409);
    expect(ApiErrorSchema.parse(response.json()).error).toBe('session_already_scheduled');
  });

  it('allows editing a paused session and rejects editing a live session with 409 session_not_prepared', async () => {
    const { app: liveApp } = await startApp(
      withAuth(({ sql }) => {
        if (sql.includes('from "campaign_members" inner join "campaigns"'))
          return [['gm', 'sotdl']];
        if (sql.includes('from "game_sessions"')) {
          return [[SESSION_ID, 1, 'Ao vivo', 'live', '2026-12-20T20:00:00.000Z', null]];
        }
        return [];
      }),
    );

    const liveRes = await request(liveApp.app, {
      method: 'PATCH',
      url: `/api/campaigns/${CAMPAIGN_ID}/sessions/${SESSION_ID}`,
      headers: { ...OWN_ORIGIN, cookie: SESSION_COOKIE },
      payload: { title: 'Bloqueada' },
    });
    expect(liveRes.statusCode).toBe(409);
    expect(ApiErrorSchema.parse(liveRes.json()).error).toBe('session_not_prepared');
    await liveApp.close();
    testApp = undefined;

    const { app: pausedApp, queries } = await startApp(
      withAuth(({ sql, params }) => {
        if (sql.includes('from "campaign_members" inner join "campaigns"'))
          return [['gm', 'sotdl']];
        if (sql.startsWith('select "id", "number"')) {
          return [[SESSION_ID, 1, 'Pausada', 'paused', '2026-12-20T20:00:00.000Z', null]];
        }
        if (sql.startsWith('update "game_sessions"')) {
          return [[SESSION_ID, 1, 'Retomada', 'paused', '2026-12-27T20:00:00.000Z', params[3]]];
        }
        return [];
      }),
    );

    const pausedRes = await request(pausedApp.app, {
      method: 'PATCH',
      url: `/api/campaigns/${CAMPAIGN_ID}/sessions/${SESSION_ID}`,
      headers: { ...OWN_ORIGIN, cookie: SESSION_COOKIE },
      payload: {
        title: 'Retomada',
        scheduledFor: '2026-12-27T20:00:00.000Z',
        entryOpen: true,
      },
    });
    expect(pausedRes.statusCode).toBe(200);
    expect(GameSessionSummarySchema.parse(pausedRes.json())).toEqual({
      id: SESSION_ID,
      number: 1,
      title: 'Retomada',
      status: 'paused',
      scheduledFor: '2026-12-27T20:00:00.000Z',
      entryOpenedAt: pausedApp.clock.now().toISOString(),
    });
    const updateQuery = queries.find((q) => q.sql.startsWith('update "game_sessions"'));
    expect(updateQuery?.params).toEqual(expect.arrayContaining(['prepared', 'paused']));
  });

  it('returns live and paused open sessions in GET /api/campaigns and GET /api/campaigns/:campaignId', async () => {
    const joinedAt = '2026-12-12T10:00:00.000Z';
    const { app: listApp, queries: listQueries } = await startApp(
      withAuth(({ sql }) => {
        if (sql.includes('from "campaign_members" inner join "campaigns"')) {
          return [
            [CAMPAIGN_ID, 'Mesa Ao Vivo', '', 'sotdl', 'gm', joinedAt],
            [CAMPAIGN_B_ID, 'Mesa Pausada', '', 'free', 'player', joinedAt],
          ];
        }
        if (sql.includes('group by "campaign_members"."campaign_id"')) {
          return [
            [CAMPAIGN_ID, 3],
            [CAMPAIGN_B_ID, 2],
          ];
        }
        if (sql.includes('from "game_sessions"')) {
          return [
            [CAMPAIGN_ID, SESSION_ID, 1, 'Sessão Viva', 'live', '2026-12-20T20:00:00.000Z', null],
            [
              CAMPAIGN_B_ID,
              'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
              2,
              'Sessão Pausada',
              'paused',
              '2026-12-22T20:00:00.000Z',
              null,
            ],
          ];
        }
        return [];
      }),
    );

    const listRes = await request(listApp.app, {
      url: '/api/campaigns',
      headers: { cookie: SESSION_COOKIE },
    });
    expect(listRes.statusCode).toBe(200);
    const listBody = CampaignListResponseSchema.parse(listRes.json());
    expect(listBody.campaigns.map((c) => c.nextSession?.status)).toEqual(['live', 'paused']);
    const listSessionsQuery = listQueries.find((q) => q.sql.includes('from "game_sessions"'));
    expect(listSessionsQuery?.params).toEqual(
      expect.arrayContaining(['prepared', 'live', 'paused']),
    );
    await listApp.close();
    testApp = undefined;

    const { app: detailApp } = await startApp(
      withAuth(({ sql }) => {
        if (sql.includes('from "campaign_members" inner join "campaigns"')) {
          return [
            [
              CAMPAIGN_ID,
              'Mesa Ao Vivo',
              '',
              'sotdl',
              DEFAULT_SOTDL_SETTINGS,
              true,
              joinedAt,
              'player',
            ],
          ];
        }
        if (sql.includes('from "campaign_members" inner join "users"')) {
          return [[USER_ID, 'player', joinedAt, USER_NAME, USER_EMAIL]];
        }
        if (sql.includes('from "game_sessions"')) {
          return [
            [SESSION_ID, 2, 'Sessão Atual', 'paused', '2026-12-22T20:00:00.000Z', null],
            [
              'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
              1,
              'Passada',
              'completed',
              '2026-12-15T20:00:00.000Z',
              null,
            ],
          ];
        }
        return [];
      }),
    );

    const detailRes = await request(detailApp.app, {
      url: `/api/campaigns/${CAMPAIGN_ID}`,
      headers: { cookie: SESSION_COOKIE },
    });
    expect(detailRes.statusCode).toBe(200);
    const detail = CampaignDetailSchema.parse(detailRes.json());
    expect(detail.nextSession).toMatchObject({ id: SESSION_ID, number: 2, status: 'paused' });
    expect(detail.completedSessions.map((s) => s.number)).toEqual([1]);
  });
});
