import {
  ApiErrorSchema,
  type CampaignDetail,
  CampaignDetailSchema,
  CLOSE_FORBIDDEN,
  DEFAULT_SOTDL_SETTINGS,
  type GameSessionSummary,
  GameSessionSummarySchema,
  SessionBootstrapResponseSchema,
  type SessionParticipant,
  type WsSessionServerMessage,
} from '@searud/shared';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { allowedEmails, campaignMembers, users } from '../db/schema';
import { createTestApp, request, type TestApp } from '../test/app';
import { logIn, OWN_ORIGIN } from '../test/auth';
import { describeWithDatabase, useTestDatabase } from '../test/db';
import { MINUTE_MS } from '../test/fakes';
import type { SessionRoomSubscriber } from './room-manager';

interface LoggedInUser {
  readonly id: string;
  readonly email: string;
  readonly name: string | null;
  readonly cookie: string;
}

const MISSING_UUID = '99999999-9999-4999-8999-999999999999';

function cmdUuid(n: number): string {
  const hex = n.toString(16).padStart(12, '0');
  return `dddddddd-dddd-4ddd-8ddd-${hex}`;
}

function makeFakeSubscriber(id: string, participant: SessionParticipant) {
  const messages: WsSessionServerMessage[] = [];
  const closed: { readonly code: number; readonly reason: string }[] = [];
  const subscriber: SessionRoomSubscriber = {
    id,
    userId: participant.userId,
    displayName: participant.displayName,
    role: participant.role,
    send: (msg) => void messages.push(msg),
    close: (code, reason) => void closed.push({ code, reason }),
  };
  return { subscriber, messages, closed };
}

describeWithDatabase('GET /api/sessions/:sessionId and campaign hooks with a real database', () => {
  const testDb = useTestDatabase();
  const orm = () => testDb().database.orm;
  let testApp: TestApp;

  beforeEach(async () => {
    await testDb().database.pool.query('truncate table users, allowed_emails cascade');
    testApp = await createTestApp({ database: testDb().database });
  });

  afterEach(async () => {
    await testApp.close();
  });

  async function logInAs(identity: {
    readonly subject: string;
    readonly email: string;
    readonly name: string;
  }): Promise<LoggedInUser> {
    const email = identity.email.toLowerCase();
    await orm().insert(allowedEmails).values({ email }).onConflictDoNothing();
    testApp.oidc.identity = {
      subject: identity.subject,
      email,
      name: identity.name,
      emailVerified: true,
    };
    const result = await logIn(testApp);
    if (result.sessionCookie === undefined) throw new Error('login failed in test setup');
    const [row] = await orm()
      .select({ id: users.id, email: users.email, name: users.name })
      .from(users)
      .where(eq(users.googleSub, identity.subject))
      .limit(1);
    if (row === undefined) throw new Error('user missing after login');
    return { ...row, cookie: result.sessionCookie };
  }

  async function setupCampaignAndSession() {
    const gm = await logInAs({
      subject: 'sub-sr-gm',
      email: 'sr-gm@example.com',
      name: 'Mestre Baldo',
    });
    const player1 = await logInAs({
      subject: 'sub-sr-p1',
      email: 'sr-p1@example.com',
      name: 'Lira',
    });
    const player2 = await logInAs({
      subject: 'sub-sr-p2',
      email: 'sr-p2@example.com',
      name: 'Doran',
    });
    const outsider = await logInAs({
      subject: 'sub-sr-out',
      email: 'sr-out@example.com',
      name: 'Forasteiro',
    });

    const createCampRes = await request(testApp.app, {
      method: 'POST',
      url: '/api/campaigns',
      headers: { ...OWN_ORIGIN, cookie: gm.cookie },
      payload: {
        name: 'Sombras de Rûl',
        description: 'Mesa semanal',
        ruleset: 'sotdl',
        rulesetSettings: DEFAULT_SOTDL_SETTINGS,
      },
    });
    expect(createCampRes.statusCode).toBe(201);
    const campaign: CampaignDetail = CampaignDetailSchema.parse(createCampRes.json());

    await orm()
      .insert(campaignMembers)
      .values([
        {
          campaignId: campaign.id,
          userId: player1.id,
          role: 'player',
          status: 'active',
          joinedAt: testApp.clock.now(),
        },
        {
          campaignId: campaign.id,
          userId: player2.id,
          role: 'player',
          status: 'active',
          joinedAt: new Date(testApp.clock.now().getTime() + 1000),
        },
      ]);

    const scheduledFor = new Date(testApp.clock.now().getTime() + 10 * MINUTE_MS).toISOString();
    const createSessRes = await request(testApp.app, {
      method: 'POST',
      url: `/api/campaigns/${campaign.id}/sessions`,
      headers: { ...OWN_ORIGIN, cookie: gm.cookie },
      payload: { title: 'Abertura da Cripta', scheduledFor },
    });
    expect(createSessRes.statusCode).toBe(201);
    const session: GameSessionSummary = GameSessionSummarySchema.parse(createSessRes.json());

    return { gm, player1, player2, outsider, campaign, session };
  }

  it('enforces 401, 404 (invalid/missing/non-member), 403 entry_closed and viewer-projected 200 bootstrap', async () => {
    const fx = await setupCampaignAndSession();

    // 401 without cookie.
    const unauth = await request(testApp.app, { url: `/api/sessions/${fx.session.id}` });
    expect(unauth.statusCode).toBe(401);
    expect(unauth.headers['cache-control']).toBe('no-store');

    // 404 for malformed UUID, missing UUID and non-member.
    const badUuid = await request(testApp.app, {
      url: '/api/sessions/not-a-uuid',
      headers: { cookie: fx.gm.cookie },
    });
    expect(badUuid.statusCode).toBe(404);

    const missing = await request(testApp.app, {
      url: `/api/sessions/${MISSING_UUID}`,
      headers: { cookie: fx.gm.cookie },
    });
    expect(missing.statusCode).toBe(404);

    const outsiderRes = await request(testApp.app, {
      url: `/api/sessions/${fx.session.id}`,
      headers: { cookie: fx.outsider.cookie },
    });
    expect(outsiderRes.statusCode).toBe(404);

    // Before entry is opened: GM gets 200, player gets 403 entry_closed.
    const gmEarly = await request(testApp.app, {
      url: `/api/sessions/${fx.session.id}`,
      headers: { cookie: fx.gm.cookie },
    });
    expect(gmEarly.statusCode).toBe(200);
    expect(gmEarly.headers['cache-control']).toBe('no-store');
    expect(SessionBootstrapResponseSchema.parse(gmEarly.json()).viewer.role).toBe('gm');

    const playerClosed = await request(testApp.app, {
      url: `/api/sessions/${fx.session.id}`,
      headers: { cookie: fx.player1.cookie },
    });
    expect(playerClosed.statusCode).toBe(403);
    expect(playerClosed.headers['cache-control']).toBe('no-store');
    expect(ApiErrorSchema.parse(playerClosed.json()).error).toBe('entry_closed');

    // GM enables entry, but scheduledFor is still 10 min in the future -> player still 403.
    const openEntryRes = await request(testApp.app, {
      method: 'PATCH',
      url: `/api/campaigns/${fx.campaign.id}/sessions/${fx.session.id}`,
      headers: { ...OWN_ORIGIN, cookie: fx.gm.cookie },
      payload: { entryOpen: true },
    });
    expect(openEntryRes.statusCode).toBe(200);

    const playerTooEarly = await request(testApp.app, {
      url: `/api/sessions/${fx.session.id}`,
      headers: { cookie: fx.player1.cookie },
    });
    expect(playerTooEarly.statusCode).toBe(403);
    expect(ApiErrorSchema.parse(playerTooEarly.json()).error).toBe('entry_closed');

    // Advance clock to scheduledFor -> player gets 200.
    testApp.clock.advance(10 * MINUTE_MS);

    // GM writes public, gm_only and whisper (to player1) chronicle entries via room manager.
    const gmActor: SessionParticipant = {
      userId: fx.gm.id,
      displayName: 'Mestre Baldo',
      role: 'gm',
    };
    await testApp.sessionRooms.executeCommand(fx.session.id, gmActor, {
      type: 'chronicle.add_entry',
      commandId: cmdUuid(1),
      text: 'As portas de ferro rangem',
      audience: { scope: 'public' },
    });
    await testApp.sessionRooms.executeCommand(fx.session.id, gmActor, {
      type: 'chronicle.add_entry',
      commandId: cmdUuid(2),
      text: 'Nota secreta do mestre',
      audience: { scope: 'gm_only' },
    });
    await testApp.sessionRooms.executeCommand(fx.session.id, gmActor, {
      type: 'chronicle.add_entry',
      commandId: cmdUuid(3),
      text: 'Sussurro exclusivo para Lira',
      audience: { scope: 'participants', userIds: [fx.player1.id] },
    });

    // GM sees all 3 entries + canUndo.
    const gmBootstrapRes = await request(testApp.app, {
      url: `/api/sessions/${fx.session.id}`,
      headers: { cookie: fx.gm.cookie },
    });
    expect(gmBootstrapRes.statusCode).toBe(200);
    const gmBootstrap = SessionBootstrapResponseSchema.parse(gmBootstrapRes.json());
    expect(gmBootstrap.state.chronicle.map((e) => e.text)).toEqual([
      'As portas de ferro rangem',
      'Nota secreta do mestre',
      'Sussurro exclusivo para Lira',
    ]);
    expect(gmBootstrap.state.canUndo).toBe(true);
    expect(gmBootstrap.state.nextUndoLabel).toBe('Desfazer nota na crônica');
    expect(JSON.stringify(gmBootstrap.members)).not.toContain('example.com');

    // Player 1 sees public + whisper, NEVER gm_only, and canUndo is false.
    const p1Res = await request(testApp.app, {
      url: `/api/sessions/${fx.session.id}`,
      headers: { cookie: fx.player1.cookie },
    });
    expect(p1Res.statusCode).toBe(200);
    const p1Bootstrap = SessionBootstrapResponseSchema.parse(p1Res.json());
    expect(p1Bootstrap.state.chronicle.map((e) => e.text)).toEqual([
      'As portas de ferro rangem',
      'Sussurro exclusivo para Lira',
    ]);
    expect(p1Bootstrap.state.canUndo).toBe(false);
    expect(p1Bootstrap.state.nextUndoLabel).toBeNull();

    // Player 2 sees ONLY public entry.
    const p2Res = await request(testApp.app, {
      url: `/api/sessions/${fx.session.id}`,
      headers: { cookie: fx.player2.cookie },
    });
    expect(p2Res.statusCode).toBe(200);
    const p2Bootstrap = SessionBootstrapResponseSchema.parse(p2Res.json());
    expect(p2Bootstrap.state.chronicle.map((e) => e.text)).toEqual(['As portas de ferro rangem']);

    // Open and complete session -> completed session remains readable via HTTP (200, canUndo: false).
    await testApp.sessionRooms.executeCommand(fx.session.id, gmActor, {
      type: 'session.open',
      commandId: cmdUuid(4),
    });
    await testApp.sessionRooms.executeCommand(fx.session.id, gmActor, {
      type: 'session.complete',
      commandId: cmdUuid(5),
    });

    const completedRes = await request(testApp.app, {
      url: `/api/sessions/${fx.session.id}`,
      headers: { cookie: fx.player1.cookie },
    });
    expect(completedRes.statusCode).toBe(200);
    const completedBootstrap = SessionBootstrapResponseSchema.parse(completedRes.json());
    expect(completedBootstrap.session.status).toBe('completed');
    expect(completedBootstrap.campaign.rulesetLocked).toBe(true);
    expect(completedBootstrap.state.status).toBe('completed');
    expect(completedBootstrap.state.canUndo).toBe(false);
  });

  it('disconnects active sockets with 4003 on POST /leave and returns 404 on subsequent bootstrap', async () => {
    const fx = await setupCampaignAndSession();
    const gmSub = makeFakeSubscriber('sub-gm', {
      userId: fx.gm.id,
      displayName: 'Mestre Baldo',
      role: 'gm',
    });
    const p1Sub = makeFakeSubscriber('sub-p1', {
      userId: fx.player1.id,
      displayName: 'Lira',
      role: 'player',
    });

    await testApp.sessionRooms.joinRoom(fx.session.id, gmSub.subscriber);
    await testApp.sessionRooms.joinRoom(fx.session.id, p1Sub.subscriber);
    gmSub.messages.length = 0;

    const leaveRes = await request(testApp.app, {
      method: 'POST',
      url: `/api/campaigns/${fx.campaign.id}/leave`,
      headers: { ...OWN_ORIGIN, cookie: fx.player1.cookie },
    });
    expect(leaveRes.statusCode).toBe(204);

    // Player 1's active socket was closed with 4003 immediately.
    expect(p1Sub.closed).toEqual([{ code: CLOSE_FORBIDDEN, reason: 'campaign membership ended' }]);
    expect(gmSub.closed).toEqual([]);
    expect(gmSub.messages.some((m) => m.type === 'presence')).toBe(true);

    // Subsequent bootstrap returns 404 for the ex-member.
    const afterLeave = await request(testApp.app, {
      url: `/api/sessions/${fx.session.id}`,
      headers: { cookie: fx.player1.cookie },
    });
    expect(afterLeave.statusCode).toBe(404);
  });

  it('invalidates an idle cached room when PATCH updates session title so next bootstrap reflects the new title', async () => {
    const fx = await setupCampaignAndSession();

    // Warm the room cache via GM bootstrap (0 WS subscribers -> idle).
    const first = await request(testApp.app, {
      url: `/api/sessions/${fx.session.id}`,
      headers: { cookie: fx.gm.cookie },
    });
    expect(first.statusCode).toBe(200);
    expect(testApp.sessionRooms.hasCachedRoom(fx.session.id)).toBe(true);

    const patchRes = await request(testApp.app, {
      method: 'PATCH',
      url: `/api/campaigns/${fx.campaign.id}/sessions/${fx.session.id}`,
      headers: { ...OWN_ORIGIN, cookie: fx.gm.cookie },
      payload: { title: 'A Cripta Submersa' },
    });
    expect(patchRes.statusCode).toBe(200);
    expect(testApp.sessionRooms.hasCachedRoom(fx.session.id)).toBe(false);

    const second = await request(testApp.app, {
      url: `/api/sessions/${fx.session.id}`,
      headers: { cookie: fx.gm.cookie },
    });
    expect(second.statusCode).toBe(200);
    const parsed = SessionBootstrapResponseSchema.parse(second.json());
    expect(parsed.session.title).toBe('A Cripta Submersa');
    expect(parsed.state.title).toBe('A Cripta Submersa');
    expect(parsed.state.scene.title).toBe('A Cripta Submersa');
  });
});
