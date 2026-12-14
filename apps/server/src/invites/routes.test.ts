import {
  AcceptInviteResponseSchema,
  ApiErrorSchema,
  CampaignEmailInviteSchema,
  InviteLinkPreviewSchema,
  InviteLinkSchema,
  NotificationsResponseSchema,
} from '@searud/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { generateSessionToken } from '../auth/session';
import { createTestApp, request, type TestApp } from '../test/app';
import { DEV_COOKIES, OWN_ORIGIN } from '../test/auth';
import { type Responder, scriptedDatabase } from '../test/recording';
import { generateInviteCode, INVITE_CODE_BYTES, isInviteCodeFormat } from './repo';
import { INVITE_LINK_RATE_LIMIT_MAX } from './routes';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const CAMPAIGN_ID = '22222222-2222-4222-8222-222222222222';
const INVITE_ID = '33333333-3333-4333-8333-333333333333';
const USER_EMAIL = 'gm.one@example.com';
const USER_NAME = 'Mestre Um';
const NOW = new Date('2026-12-13T12:00:00.000Z');
const TOKEN = generateSessionToken();
const SESSION_COOKIE = `${DEV_COOKIES.session}=${TOKEN}`;
const VALID_CODE = generateInviteCode();

interface Script {
  readonly authenticated?: boolean;
  readonly membershipRole?: 'gm' | 'player' | null;
  readonly activeMemberEmailMatch?: boolean;
  readonly duplicatePendingError?: boolean;
  readonly inviteEmail?: string;
  readonly inviteStatus?: 'pending' | 'accepted' | 'declined' | 'revoked';
  readonly gmName?: string | null;
}

function scriptFor(script: Script = {}): Responder {
  return ({ sql, params }) => {
    if (sql.startsWith('select "users"."id"')) {
      return script.authenticated === false
        ? []
        : [[USER_ID, USER_EMAIL, USER_NAME, NOW.toISOString()]];
    }
    if (sql.startsWith('select "role" from "campaign_members"')) {
      return script.membershipRole === undefined || script.membershipRole === null
        ? []
        : [[script.membershipRole]];
    }
    if (sql.startsWith('select "campaign_members"."user_id" from "campaign_members" inner join')) {
      return script.activeMemberEmailMatch ? [[USER_ID]] : [];
    }
    if (sql.startsWith('insert into "campaign_invites"')) {
      if (script.duplicatePendingError) {
        const pgCause = Object.assign(new Error('duplicate key'), {
          code: '23505',
          constraint: 'campaign_invites_pending_unique',
        });
        throw Object.assign(new Error('Failed query'), { cause: pgCause });
      }
      // params: [campaignId, invitedByUserId, email, status, createdAt]
      return [[INVITE_ID, params[2], params[3], params[4]]];
    }
    if (
      sql.startsWith(
        'select "campaign_invites"."id", "campaign_invites"."campaign_id", "campaigns"."name"',
      )
    ) {
      return [
        [
          INVITE_ID,
          CAMPAIGN_ID,
          'Crônicas de Urth',
          'sotdl',
          script.gmName === undefined ? 'Mestre Um' : script.gmName,
          NOW.toISOString(),
        ],
      ];
    }
    if (sql.startsWith('select "campaign_invite_links"."code"')) {
      return [
        [
          VALID_CODE,
          CAMPAIGN_ID,
          new Date(NOW.getTime() + 86_400_000).toISOString(),
          'Crônicas de Urth',
          'sotdl',
          script.gmName === undefined ? 'Mestre Um' : script.gmName,
        ],
      ];
    }
    if (sql.startsWith('select "campaign_members"."user_id" from "campaign_members" where')) {
      return [];
    }
    if (sql.startsWith('insert into "campaign_invite_links"')) {
      // params: [campaignId, createdByUserId, code, expiresAt, createdAt]
      return [[params[2], params[3], params[4]]];
    }
    if (sql.startsWith('select "id", "campaign_id", "email", "status" from "campaign_invites"')) {
      return [
        [
          INVITE_ID,
          CAMPAIGN_ID,
          script.inviteEmail ?? USER_EMAIL,
          script.inviteStatus ?? 'pending',
        ],
      ];
    }
    if (sql.startsWith('update "campaign_invites"')) {
      return [[INVITE_ID]];
    }
    if (sql.startsWith('select "status" from "campaign_members"')) {
      return [];
    }
    return [];
  };
}

let testApp: TestApp | undefined;
afterEach(async () => {
  await testApp?.close();
  testApp = undefined;
});

async function startApp(script?: Script) {
  const scripted = scriptedDatabase(scriptFor(script));
  testApp = await createTestApp({ database: scripted.database });
  return { app: testApp, queries: scripted.queries };
}

describe('invite code generation and validation', () => {
  it('generates 128-bit base64url codes (22 unpadded characters) with no collisions', () => {
    expect(INVITE_CODE_BYTES).toBe(16);
    const seen = new Set<string>();
    for (let i = 0; i < 100; i += 1) {
      const code = generateInviteCode();
      expect(code).toMatch(/^[A-Za-z0-9_-]{22}$/);
      expect(isInviteCodeFormat(code)).toBe(true);
      seen.add(code);
    }
    expect(seen.size).toBe(100);
  });

  it.each([
    ['too short (15 chars)', 'a'.repeat(15)],
    ['too long (65 chars)', 'a'.repeat(65)],
    ['contains slash', 'abcdefgh/ijklmnopqrst'],
    ['contains plus', 'abcdefgh+ijklmnopqrst'],
    ['contains padding =', 'abcdefghijklmno123456='],
    ['contains space', 'abcdefgh ijklmnopqrst'],
    ['empty string', ''],
  ])('rejects malformed invite code (%s)', (_label, value) => {
    expect(isInviteCodeFormat(value)).toBe(false);
  });

  it('accepts boundary code lengths (16 and 64 base64url chars)', () => {
    expect(isInviteCodeFormat('A'.repeat(16))).toBe(true);
    expect(isInviteCodeFormat('z_-9'.repeat(16))).toBe(true);
  });
});

describe('invite routes authentication, CSRF and parameter validation', () => {
  it.each([
    ['GET', '/api/notifications'],
    ['POST', `/api/campaigns/${CAMPAIGN_ID}/invites`],
    ['DELETE', `/api/campaigns/${CAMPAIGN_ID}/invites/${INVITE_ID}`],
    ['POST', `/api/invites/${INVITE_ID}/accept`],
    ['POST', `/api/invites/${INVITE_ID}/decline`],
    ['POST', `/api/campaigns/${CAMPAIGN_ID}/invite-link`],
    ['DELETE', `/api/campaigns/${CAMPAIGN_ID}/invite-link`],
    ['GET', `/api/invite-links/${VALID_CODE}`],
    ['POST', `/api/invite-links/${VALID_CODE}/accept`],
  ] as const)(
    'returns 401 unauthenticated with Cache-Control: no-store on %s %s',
    async (method, url) => {
      const { app, queries } = await startApp();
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
    ['POST', `/api/campaigns/${CAMPAIGN_ID}/invites`],
    ['DELETE', `/api/campaigns/${CAMPAIGN_ID}/invites/${INVITE_ID}`],
    ['POST', `/api/invites/${INVITE_ID}/accept`],
    ['POST', `/api/invites/${INVITE_ID}/decline`],
    ['POST', `/api/campaigns/${CAMPAIGN_ID}/invite-link`],
    ['DELETE', `/api/campaigns/${CAMPAIGN_ID}/invite-link`],
    ['POST', `/api/invite-links/${VALID_CODE}/accept`],
  ] as const)('rejects %s %s with 403 when Origin is missing', async (method, url) => {
    const { app, queries } = await startApp();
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
    ['POST', '/api/campaigns/not-a-uuid/invites', { email: 'friend@example.com' }],
    ['DELETE', `/api/campaigns/not-a-uuid/invites/${INVITE_ID}`, undefined],
    ['DELETE', `/api/campaigns/${CAMPAIGN_ID}/invites/not-a-uuid`, undefined],
    ['POST', '/api/invites/not-a-uuid/accept', undefined],
    ['POST', '/api/invites/not-a-uuid/decline', undefined],
    ['POST', '/api/campaigns/not-a-uuid/invite-link', {}],
    ['DELETE', '/api/campaigns/not-a-uuid/invite-link', undefined],
  ] as const)(
    'returns 404 without querying campaign tables for invalid UUID on %s %s',
    async (method, url, payload) => {
      const { app, queries } = await startApp();
      const response = await request(app.app, {
        method,
        url,
        headers: { ...OWN_ORIGIN, cookie: SESSION_COOKIE },
        ...(payload === undefined ? {} : { payload }),
      });

      expect(response.statusCode).toBe(404);
      expect(response.headers['cache-control']).toBe('no-store');
      expect(ApiErrorSchema.parse(response.json())).toEqual({ error: 'not_found' });
      // Only the session lookup query ran.
      expect(queries).toHaveLength(1);
    },
  );

  it('returns 404 without hitting campaign_invite_links when invite code format is invalid', async () => {
    const { app, queries } = await startApp();

    const preview = await request(app.app, {
      url: '/api/invite-links/short',
      headers: { cookie: SESSION_COOKIE },
    });
    const accept = await request(app.app, {
      method: 'POST',
      url: '/api/invite-links/bad!code!1234567890/accept',
      headers: { ...OWN_ORIGIN, cookie: SESSION_COOKIE },
    });

    expect(preview.statusCode).toBe(404);
    expect(accept.statusCode).toBe(404);
    expect(queries.some((q) => q.sql.includes('campaign_invite_links'))).toBe(false);
  });
});

describe('invite payload validation, duplicate handling and masked logging', () => {
  it.each([
    ['missing body', undefined],
    ['empty object', {}],
    ['not an email', { email: 'not-an-email' }],
    ['too long email', { email: `${'a'.repeat(245)}@example.com` }],
  ])('returns 400 for invalid e-mail invite payload (%s)', async (_label, payload) => {
    const { app, queries } = await startApp({ membershipRole: 'gm' });
    const response = await request(app.app, {
      method: 'POST',
      url: `/api/campaigns/${CAMPAIGN_ID}/invites`,
      headers: { ...OWN_ORIGIN, cookie: SESSION_COOKIE },
      ...(payload === undefined ? {} : { payload }),
    });

    expect(response.statusCode).toBe(400);
    expect(ApiErrorSchema.parse(response.json()).error).toBe('bad_request');
    expect(queries.some((q) => q.sql.includes('campaign_invites'))).toBe(false);
  });

  it.each([
    ['zero days', { expiresInDays: 0 }],
    ['31 days', { expiresInDays: 31 }],
    ['fractional days', { expiresInDays: 3.5 }],
    ['string days', { expiresInDays: '7' }],
  ])('returns 400 for invalid invite-link payload (%s)', async (_label, payload) => {
    const { app, queries } = await startApp({ membershipRole: 'gm' });
    const response = await request(app.app, {
      method: 'POST',
      url: `/api/campaigns/${CAMPAIGN_ID}/invite-link`,
      headers: { ...OWN_ORIGIN, cookie: SESSION_COOKIE },
      payload,
    });

    expect(response.statusCode).toBe(400);
    expect(ApiErrorSchema.parse(response.json()).error).toBe('bad_request');
    expect(queries.some((q) => q.sql.includes('campaign_invite_links'))).toBe(false);
  });

  it('maps Postgres 23505 on campaign_invites_pending_unique to 409 already_invited', async () => {
    const { app } = await startApp({ membershipRole: 'gm', duplicatePendingError: true });

    const response = await request(app.app, {
      method: 'POST',
      url: `/api/campaigns/${CAMPAIGN_ID}/invites`,
      headers: { ...OWN_ORIGIN, cookie: SESSION_COOKIE },
      payload: { email: 'friend@example.com' },
    });

    expect(response.statusCode).toBe(409);
    expect(ApiErrorSchema.parse(response.json()).error).toBe('already_invited');
  });

  it('creates an e-mail invite, masks the e-mail in logs and never logs the raw address', async () => {
    const { app } = await startApp({ membershipRole: 'gm' });

    const response = await request(app.app, {
      method: 'POST',
      url: `/api/campaigns/${CAMPAIGN_ID}/invites`,
      headers: { ...OWN_ORIGIN, cookie: SESSION_COOKIE },
      payload: { email: `  ${'New.Player@example.com'.toUpperCase()}  ` },
    });

    expect(response.statusCode).toBe(201);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(CampaignEmailInviteSchema.parse(response.json())).toEqual({
      id: INVITE_ID,
      email: 'new.player@example.com',
      status: 'pending',
      createdAt: app.clock.now().toISOString(),
    });

    const createdLog = app.logs().find((entry) => entry.message === 'invite.created');
    expect(createdLog).toMatchObject({
      campaignId: CAMPAIGN_ID,
      inviteId: INVITE_ID,
      email: 'ne***@ex***.com',
    });
    expect(app.logLines.join('\n')).not.toContain('new.player@example.com');
  });

  it('defaults gmDisplayName to "Mestre" when the GM has no name in notifications and link preview', async () => {
    const { app } = await startApp({ gmName: null });

    const notifications = await request(app.app, {
      url: '/api/notifications',
      headers: { cookie: SESSION_COOKIE },
    });
    expect(notifications.statusCode).toBe(200);
    expect(NotificationsResponseSchema.parse(notifications.json()).invites[0]?.gmDisplayName).toBe(
      'Mestre',
    );

    const preview = await request(app.app, {
      url: `/api/invite-links/${VALID_CODE}`,
      headers: { cookie: SESSION_COOKIE },
    });
    expect(preview.statusCode).toBe(200);
    expect(InviteLinkPreviewSchema.parse(preview.json()).gmDisplayName).toBe('Mestre');
  });

  it('creates an invite link with default 7-day expiry when no body is sent and does not log the code', async () => {
    const { app } = await startApp({ membershipRole: 'gm' });

    const response = await request(app.app, {
      method: 'POST',
      url: `/api/campaigns/${CAMPAIGN_ID}/invite-link`,
      headers: { ...OWN_ORIGIN, cookie: SESSION_COOKIE },
    });

    expect(response.statusCode).toBe(201);
    const link = InviteLinkSchema.parse(response.json());
    expect(link.code).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(link.expiresAt).toBe(new Date(app.clock.now().getTime() + 7 * 86_400_000).toISOString());
    const createdLog = app.logs().find((entry) => entry.message === 'invite_link.created');
    expect(createdLog).toMatchObject({ campaignId: CAMPAIGN_ID, userId: USER_ID });
    expect(JSON.stringify(createdLog)).not.toContain(link.code);
  });

  it('accepts an e-mail invite and logs masked user e-mail', async () => {
    const { app } = await startApp({ inviteEmail: USER_EMAIL, inviteStatus: 'pending' });

    const response = await request(app.app, {
      method: 'POST',
      url: `/api/invites/${INVITE_ID}/accept`,
      headers: { ...OWN_ORIGIN, cookie: SESSION_COOKIE },
    });

    expect(response.statusCode).toBe(200);
    expect(AcceptInviteResponseSchema.parse(response.json())).toEqual({
      campaignId: CAMPAIGN_ID,
      rejoined: false,
    });
    const acceptedLog = app.logs().find((entry) => entry.message === 'invite.accepted');
    expect(acceptedLog).toMatchObject({
      campaignId: CAMPAIGN_ID,
      inviteId: INVITE_ID,
      email: 'gm***@ex***.com',
      rejoined: false,
    });
    expect(app.logLines.join('\n')).not.toContain(USER_EMAIL);
  });
});

describe('/api/invite-links/* dedicated rate limit (S1 DP-03)', () => {
  it('allows INVITE_LINK_RATE_LIMIT_MAX (30) requests/min across GET and POST and returns 429 on the next', async () => {
    const { app } = await startApp();
    const ip = { 'x-forwarded-for': '203.0.113.77' };

    expect(INVITE_LINK_RATE_LIMIT_MAX).toBe(30);
    for (let i = 0; i < INVITE_LINK_RATE_LIMIT_MAX; i += 1) {
      const response =
        i % 2 === 0
          ? await request(app.app, { url: `/api/invite-links/${VALID_CODE}`, headers: ip })
          : await request(app.app, {
              method: 'POST',
              url: `/api/invite-links/${VALID_CODE}/accept`,
              headers: { ...OWN_ORIGIN, ...ip },
            });
      expect(response.statusCode, `request #${i}`).toBe(401);
    }

    const blockedPreview = await request(app.app, {
      url: `/api/invite-links/${VALID_CODE}`,
      headers: ip,
    });
    expect(blockedPreview.statusCode).toBe(429);
    expect(Number(blockedPreview.headers['retry-after'])).toBeGreaterThan(0);
    expect(ApiErrorSchema.parse(blockedPreview.json()).error).toBe('too_many_requests');

    const blockedAccept = await request(app.app, {
      method: 'POST',
      url: `/api/invite-links/${VALID_CODE}/accept`,
      headers: { ...OWN_ORIGIN, ...ip },
    });
    expect(blockedAccept.statusCode).toBe(429);

    // Other /api/* routes for the same IP are still under the broader 120/min /api budget.
    const otherApiRoute = await request(app.app, {
      url: '/api/notifications',
      headers: ip,
    });
    expect(otherApiRoute.statusCode).toBe(401);

    // A different IP is unaffected on /api/invite-links/*.
    const otherIp = await request(app.app, {
      url: `/api/invite-links/${VALID_CODE}`,
      headers: { 'x-forwarded-for': '203.0.113.78' },
    });
    expect(otherIp.statusCode).toBe(401);
  });
});
