import {
  ApiErrorSchema,
  type CampaignDetail,
  CampaignDetailSchema,
  CampaignListResponseSchema,
  DEFAULT_FREE_SETTINGS,
  DEFAULT_SOTDL_SETTINGS,
  GameSessionSummarySchema,
} from '@searud/shared';
import { and, eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  allowedEmails,
  campaignInviteLinks,
  campaignInvites,
  campaignMembers,
  campaigns,
  gameSessions,
  users,
} from '../db/schema';
import { createTestApp, request, type TestApp } from '../test/app';
import { logIn, OWN_ORIGIN } from '../test/auth';
import { describeWithDatabase, useTestDatabase } from '../test/db';
import { DAY_MS, MINUTE_MS } from '../test/fakes';

interface LoggedInUser {
  readonly id: string;
  readonly email: string;
  readonly name: string | null;
  readonly cookie: string;
}

const MISSING_UUID = '99999999-9999-4999-8999-999999999999';

describeWithDatabase('/api/campaigns with a real database', () => {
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
    readonly name?: string;
  }): Promise<LoggedInUser> {
    const email = identity.email.toLowerCase();
    await orm().insert(allowedEmails).values({ email }).onConflictDoNothing();
    testApp.oidc.identity = {
      subject: identity.subject,
      email,
      name: identity.name ?? null,
      emailVerified: true,
    };
    const result = await logIn(testApp);
    if (result.sessionCookie === undefined) throw new Error('login failed in test setup');
    const [row] = await orm()
      .select({ id: users.id, email: users.email, name: users.name })
      .from(users)
      .where(eq(users.googleSub, identity.subject))
      .limit(1);
    if (row === undefined) throw new Error('user row missing after login');
    return { ...row, cookie: result.sessionCookie };
  }

  async function addMember(
    campaignId: string,
    userId: string,
    options: {
      readonly role?: 'gm' | 'player';
      readonly status?: 'active' | 'left';
      readonly joinedAt?: Date;
      readonly leftAt?: Date | null;
    } = {},
  ) {
    await orm()
      .insert(campaignMembers)
      .values({
        campaignId,
        userId,
        role: options.role ?? 'player',
        status: options.status ?? 'active',
        joinedAt: options.joinedAt ?? testApp.clock.now(),
        leftAt: options.leftAt ?? null,
      });
  }

  async function createCampaignViaApi(
    user: LoggedInUser,
    payload: Record<string, unknown>,
  ): Promise<CampaignDetail> {
    const response = await request(testApp.app, {
      method: 'POST',
      url: '/api/campaigns',
      headers: { ...OWN_ORIGIN, cookie: user.cookie },
      payload,
    });
    expect(response.statusCode).toBe(201);
    return CampaignDetailSchema.parse(response.json());
  }

  describe('POST /api/campaigns and GET /api/campaigns', () => {
    it('creates both sotdl and free campaigns with active GM membership in a single transaction', async () => {
      const gm = await logInAs({
        subject: 'sub-gm',
        email: 'gm@example.com',
        name: 'Mestre Baldo',
      });

      const sotdl = await createCampaignViaApi(gm, {
        name: '  Sombras de Rûl  ',
        description: '  Mesa semanal de sexta  ',
        ruleset: 'sotdl',
        rulesetSettings: {
          ...DEFAULT_SOTDL_SETTINGS,
          startingLevel: 1,
          diagonalRule: 'alternating_1_2',
        },
      });
      expect(sotdl).toMatchObject({
        name: 'Sombras de Rûl',
        description: 'Mesa semanal de sexta',
        ruleset: 'sotdl',
        rulesetLocked: false,
        role: 'gm',
        memberCount: 1,
        nextSession: null,
        completedSessions: [],
        pendingInvites: [],
        activeInviteLink: null,
      });
      if (sotdl.ruleset === 'sotdl') {
        expect(sotdl.rulesetSettings.startingLevel).toBe(1);
        expect(sotdl.rulesetSettings.diagonalRule).toBe('alternating_1_2');
      }

      const free = await createCampaignViaApi(gm, {
        name: 'Crônicas Livres',
        ruleset: 'free',
        rulesetSettings: { allowPlayerFreeRolls: false },
      });
      expect(free.ruleset).toBe('free');
      if (free.ruleset === 'free') {
        expect(free.rulesetSettings).toEqual({ allowPlayerFreeRolls: false });
      }

      const dbCampaigns = await orm().select().from(campaigns);
      const dbMembers = await orm().select().from(campaignMembers);
      expect(dbCampaigns).toHaveLength(2);
      expect(dbMembers).toHaveLength(2);
      expect(
        dbMembers.every((m) => m.userId === gm.id && m.role === 'gm' && m.status === 'active'),
      ).toBe(true);
    });

    it('lists only active memberships, counts active members only, and sorts by nearest scheduledFor then createdAt DESC', async () => {
      const gm = await logInAs({ subject: 'sub-gm', email: 'gm@example.com', name: 'Mestre' });
      const player = await logInAs({
        subject: 'sub-player',
        email: 'player@example.com',
        name: 'Aldo',
      });
      const leftPlayer = await logInAs({
        subject: 'sub-left',
        email: 'left@example.com',
        name: 'Bram',
      });

      const unscheduledOld = await createCampaignViaApi(gm, {
        name: 'Antiga sem sessão',
        ruleset: 'free',
        rulesetSettings: DEFAULT_FREE_SETTINGS,
      });

      testApp.clock.advance(10 * MINUTE_MS);
      const scheduledLater = await createCampaignViaApi(gm, {
        name: 'Sessão distante',
        ruleset: 'sotdl',
        rulesetSettings: DEFAULT_SOTDL_SETTINGS,
      });

      testApp.clock.advance(10 * MINUTE_MS);
      const unscheduledNew = await createCampaignViaApi(gm, {
        name: 'Recente sem sessão',
        ruleset: 'free',
        rulesetSettings: DEFAULT_FREE_SETTINGS,
      });

      testApp.clock.advance(10 * MINUTE_MS);
      const scheduledSoon = await createCampaignViaApi(gm, {
        name: 'Sessão próxima',
        ruleset: 'sotdl',
        rulesetSettings: DEFAULT_SOTDL_SETTINGS,
      });

      // Add an active player and a left player to `scheduledSoon`: memberCount must be 2, not 3.
      await addMember(scheduledSoon.id, player.id, { role: 'player', status: 'active' });
      await addMember(scheduledSoon.id, leftPlayer.id, {
        role: 'player',
        status: 'left',
        leftAt: testApp.clock.now(),
      });

      // Schedule sessions on two of the campaigns.
      await request(testApp.app, {
        method: 'POST',
        url: `/api/campaigns/${scheduledLater.id}/sessions`,
        headers: { ...OWN_ORIGIN, cookie: gm.cookie },
        payload: { title: 'Mais tarde', scheduledFor: '2026-12-25T20:00:00.000Z' },
      });
      await request(testApp.app, {
        method: 'POST',
        url: `/api/campaigns/${scheduledSoon.id}/sessions`,
        headers: { ...OWN_ORIGIN, cookie: gm.cookie },
        payload: { title: 'Mais cedo', scheduledFor: '2026-12-18T20:00:00.000Z' },
      });

      const gmListRes = await request(testApp.app, {
        url: '/api/campaigns',
        headers: { cookie: gm.cookie },
      });
      expect(gmListRes.statusCode).toBe(200);
      expect(gmListRes.headers['cache-control']).toBe('no-store');
      const gmList = CampaignListResponseSchema.parse(gmListRes.json());
      expect(gmList.campaigns.map((c) => c.id)).toEqual([
        scheduledSoon.id,
        scheduledLater.id,
        unscheduledNew.id,
        unscheduledOld.id,
      ]);
      expect(gmList.campaigns[0]?.memberCount).toBe(2);
      expect(gmList.campaigns[0]?.nextSession?.title).toBe('Mais cedo');

      const playerListRes = await request(testApp.app, {
        url: '/api/campaigns',
        headers: { cookie: player.cookie },
      });
      const playerList = CampaignListResponseSchema.parse(playerListRes.json());
      expect(playerList.campaigns).toHaveLength(1);
      expect(playerList.campaigns[0]).toMatchObject({
        id: scheduledSoon.id,
        role: 'player',
        memberCount: 2,
      });

      const leftListRes = await request(testApp.app, {
        url: '/api/campaigns',
        headers: { cookie: leftPlayer.cookie },
      });
      expect(CampaignListResponseSchema.parse(leftListRes.json())).toEqual({ campaigns: [] });
    });
  });

  describe('GET /api/campaigns/:campaignId authorization and visibility (DP-04)', () => {
    it('returns 404 for outsider, left member, missing UUID and invalid UUID', async () => {
      const gm = await logInAs({ subject: 'sub-gm', email: 'gm@example.com', name: 'Mestre' });
      const outsider = await logInAs({
        subject: 'sub-out',
        email: 'outsider@example.com',
        name: 'Fora',
      });
      const leftUser = await logInAs({
        subject: 'sub-left',
        email: 'left@example.com',
        name: 'Saiu',
      });

      const campaign = await createCampaignViaApi(gm, {
        name: 'Sigilo',
        ruleset: 'sotdl',
        rulesetSettings: DEFAULT_SOTDL_SETTINGS,
      });
      await addMember(campaign.id, leftUser.id, {
        role: 'player',
        status: 'left',
        leftAt: testApp.clock.now(),
      });

      for (const [label, url, cookie] of [
        ['invalid UUID', '/api/campaigns/not-a-uuid', gm.cookie],
        ['missing UUID', `/api/campaigns/${MISSING_UUID}`, gm.cookie],
        ['outsider', `/api/campaigns/${campaign.id}`, outsider.cookie],
        ['left member', `/api/campaigns/${campaign.id}`, leftUser.cookie],
      ] as const) {
        const res = await request(testApp.app, { url, headers: { cookie } });
        expect(res.statusCode, label).toBe(404);
        expect(ApiErrorSchema.parse(res.json())).toEqual({ error: 'not_found' });
      }
    });

    it('shows GM-only invites/link and all emails to GM, but hides them and other emails from players', async () => {
      const gm = await logInAs({ subject: 'sub-gm', email: 'gm@example.com', name: 'Mestre' });
      const player1 = await logInAs({
        subject: 'sub-p1',
        email: 'player1@example.com',
        name: 'Aldo',
      });
      const player2 = await logInAs({
        subject: 'sub-p2',
        email: 'player2@example.com',
      });

      const campaign = await createCampaignViaApi(gm, {
        name: 'Torre de Cinza',
        ruleset: 'sotdl',
        rulesetSettings: DEFAULT_SOTDL_SETTINGS,
      });

      const joined1 = new Date(testApp.clock.now().getTime() + MINUTE_MS);
      const joined2 = new Date(testApp.clock.now().getTime() + 2 * MINUTE_MS);
      await addMember(campaign.id, player2.id, {
        role: 'player',
        status: 'active',
        joinedAt: joined2,
      });
      await addMember(campaign.id, player1.id, {
        role: 'player',
        status: 'active',
        joinedAt: joined1,
      });

      // Seed invites (one pending, one declined) and an active non-expired link.
      await orm()
        .insert(campaignInvites)
        .values([
          {
            campaignId: campaign.id,
            invitedByUserId: gm.id,
            email: 'pending@example.com',
            status: 'pending',
            createdAt: testApp.clock.now(),
          },
          {
            campaignId: campaign.id,
            invitedByUserId: gm.id,
            email: 'declined@example.com',
            status: 'declined',
            createdAt: testApp.clock.now(),
            respondedAt: testApp.clock.now(),
          },
        ]);

      const activeCode = 'ActiveLinkCode12345678';
      await orm()
        .insert(campaignInviteLinks)
        .values({
          campaignId: campaign.id,
          createdByUserId: gm.id,
          code: activeCode,
          expiresAt: new Date(testApp.clock.now().getTime() + 7 * DAY_MS),
          revokedAt: null,
          createdAt: testApp.clock.now(),
        });

      // Seed completed sessions (1 and 2) plus a prepared session (3).
      await orm()
        .insert(gameSessions)
        .values([
          {
            campaignId: campaign.id,
            number: 1,
            title: 'Prólogo',
            status: 'completed',
            scheduledFor: new Date('2026-12-01T20:00:00.000Z'),
          },
          {
            campaignId: campaign.id,
            number: 2,
            title: 'As Catacumbas',
            status: 'completed',
            scheduledFor: new Date('2026-12-08T20:00:00.000Z'),
          },
          {
            campaignId: campaign.id,
            number: 3,
            title: 'O Ritual',
            status: 'prepared',
            scheduledFor: new Date('2026-12-19T20:00:00.000Z'),
          },
        ]);

      // GM view
      const gmRes = await request(testApp.app, {
        url: `/api/campaigns/${campaign.id}`,
        headers: { cookie: gm.cookie },
      });
      expect(gmRes.statusCode).toBe(200);
      const gmDetail = CampaignDetailSchema.parse(gmRes.json());
      expect(
        gmDetail.members.map((m) => ({ id: m.userId, name: m.displayName, email: m.email })),
      ).toEqual([
        { id: gm.id, name: 'Mestre', email: 'gm@example.com' },
        { id: player1.id, name: 'Aldo', email: 'player1@example.com' },
        { id: player2.id, name: 'Jogador', email: 'player2@example.com' },
      ]);
      expect(gmDetail.pendingInvites).toHaveLength(1);
      expect(gmDetail.pendingInvites?.[0]?.email).toBe('pending@example.com');
      expect(gmDetail.activeInviteLink?.code).toBe(activeCode);
      expect(gmDetail.nextSession?.number).toBe(3);
      expect(gmDetail.completedSessions.map((s) => s.number)).toEqual([2, 1]);

      // Player view
      const playerRes = await request(testApp.app, {
        url: `/api/campaigns/${campaign.id}`,
        headers: { cookie: player1.cookie },
      });
      expect(playerRes.statusCode).toBe(200);
      const playerRaw = playerRes.json() as Record<string, unknown>;
      expect('pendingInvites' in playerRaw).toBe(false);
      expect('activeInviteLink' in playerRaw).toBe(false);
      const playerDetail = CampaignDetailSchema.parse(playerRaw);
      expect(playerDetail.members.map((m) => ({ id: m.userId, email: m.email }))).toEqual([
        { id: gm.id, email: undefined },
        { id: player1.id, email: 'player1@example.com' },
        { id: player2.id, email: undefined },
      ]);

      // Advance clock past invite link expiration: GM now sees activeInviteLink === null.
      testApp.clock.advance(8 * DAY_MS);
      const afterExpiryRes = await request(testApp.app, {
        url: `/api/campaigns/${campaign.id}`,
        headers: { cookie: gm.cookie },
      });
      expect(CampaignDetailSchema.parse(afterExpiryRes.json()).activeInviteLink).toBeNull();
    });
  });

  describe('PATCH /api/campaigns/:campaignId', () => {
    it('allows active GM to update name, description and matching rulesetSettings, and blocks players/outsiders/mismatches', async () => {
      const gm = await logInAs({ subject: 'sub-gm', email: 'gm@example.com', name: 'Mestre' });
      const player = await logInAs({
        subject: 'sub-p1',
        email: 'player@example.com',
        name: 'Aldo',
      });
      const outsider = await logInAs({
        subject: 'sub-out',
        email: 'outsider@example.com',
        name: 'Fora',
      });

      const campaign = await createCampaignViaApi(gm, {
        name: 'Original',
        description: 'Desc inicial',
        ruleset: 'sotdl',
        rulesetSettings: DEFAULT_SOTDL_SETTINGS,
      });
      await addMember(campaign.id, player.id, { role: 'player', status: 'active' });

      // Outsider -> 404
      const outsiderRes = await request(testApp.app, {
        method: 'PATCH',
        url: `/api/campaigns/${campaign.id}`,
        headers: { ...OWN_ORIGIN, cookie: outsider.cookie },
        payload: { name: 'Hackeado' },
      });
      expect(outsiderRes.statusCode).toBe(404);

      // Player -> 403
      const playerRes = await request(testApp.app, {
        method: 'PATCH',
        url: `/api/campaigns/${campaign.id}`,
        headers: { ...OWN_ORIGIN, cookie: player.cookie },
        payload: { name: 'Tentativa' },
      });
      expect(playerRes.statusCode).toBe(403);
      expect(ApiErrorSchema.parse(playerRes.json()).error).toBe('forbidden');

      // GM cross-ruleset mismatch -> 400
      const mismatchRes = await request(testApp.app, {
        method: 'PATCH',
        url: `/api/campaigns/${campaign.id}`,
        headers: { ...OWN_ORIGIN, cookie: gm.cookie },
        payload: { rulesetSettings: DEFAULT_FREE_SETTINGS },
      });
      expect(mismatchRes.statusCode).toBe(400);

      // GM valid update (even if an extra `ruleset: 'free'` is passed, ruleset stays immutable `'sotdl'`)
      const updatedSettings = {
        startingLevel: 2,
        useCorruption: false,
        useInsanity: true,
        startingEquipment: 'gm_defined' as const,
        diagonalRule: 'alternating_1_2' as const,
      };
      const gmRes = await request(testApp.app, {
        method: 'PATCH',
        url: `/api/campaigns/${campaign.id}`,
        headers: { ...OWN_ORIGIN, cookie: gm.cookie },
        payload: {
          name: 'Atualizada',
          description: 'Nova descrição',
          ruleset: 'free',
          rulesetSettings: updatedSettings,
        },
      });
      expect(gmRes.statusCode).toBe(200);
      const updated = CampaignDetailSchema.parse(gmRes.json());
      expect(updated.name).toBe('Atualizada');
      expect(updated.description).toBe('Nova descrição');
      expect(updated.ruleset).toBe('sotdl');
      if (updated.ruleset === 'sotdl') {
        expect(updated.rulesetSettings).toEqual(updatedSettings);
      }
    });
  });

  describe('POST /api/campaigns/:campaignId/leave', () => {
    it('preserves campaign_members row with status=left and left_at for players, and rejects GM with 409', async () => {
      const gm = await logInAs({ subject: 'sub-gm', email: 'gm@example.com', name: 'Mestre' });
      const player = await logInAs({
        subject: 'sub-p1',
        email: 'player@example.com',
        name: 'Aldo',
      });
      const outsider = await logInAs({
        subject: 'sub-out',
        email: 'outsider@example.com',
        name: 'Fora',
      });

      const campaign = await createCampaignViaApi(gm, {
        name: 'Jornada',
        ruleset: 'free',
        rulesetSettings: DEFAULT_FREE_SETTINGS,
      });
      await addMember(campaign.id, player.id, { role: 'player', status: 'active' });

      // Outsider -> 404
      const outsiderRes = await request(testApp.app, {
        method: 'POST',
        url: `/api/campaigns/${campaign.id}/leave`,
        headers: { ...OWN_ORIGIN, cookie: outsider.cookie },
      });
      expect(outsiderRes.statusCode).toBe(404);

      // GM -> 409 gm_cannot_leave
      const gmRes = await request(testApp.app, {
        method: 'POST',
        url: `/api/campaigns/${campaign.id}/leave`,
        headers: { ...OWN_ORIGIN, cookie: gm.cookie },
      });
      expect(gmRes.statusCode).toBe(409);
      expect(ApiErrorSchema.parse(gmRes.json()).error).toBe('gm_cannot_leave');

      // Player -> 204
      testApp.clock.advance(5 * MINUTE_MS);
      const leftAt = testApp.clock.now();
      const playerRes = await request(testApp.app, {
        method: 'POST',
        url: `/api/campaigns/${campaign.id}/leave`,
        headers: { ...OWN_ORIGIN, cookie: player.cookie },
      });
      expect(playerRes.statusCode).toBe(204);

      // Row is preserved with status = 'left' and leftAt set (never deleted — domain D15).
      const [row] = await orm()
        .select()
        .from(campaignMembers)
        .where(
          and(eq(campaignMembers.campaignId, campaign.id), eq(campaignMembers.userId, player.id)),
        );
      expect(row).toMatchObject({
        campaignId: campaign.id,
        userId: player.id,
        role: 'player',
        status: 'left',
        leftAt,
      });

      // Leaving again or viewing the campaign now returns 404.
      const secondLeave = await request(testApp.app, {
        method: 'POST',
        url: `/api/campaigns/${campaign.id}/leave`,
        headers: { ...OWN_ORIGIN, cookie: player.cookie },
      });
      expect(secondLeave.statusCode).toBe(404);

      const viewAfterLeave = await request(testApp.app, {
        url: `/api/campaigns/${campaign.id}`,
        headers: { cookie: player.cookie },
      });
      expect(viewAfterLeave.statusCode).toBe(404);
    });
  });

  describe('POST and PATCH /api/campaigns/:campaignId/sessions', () => {
    it('schedules the next prepared session, rejects duplicate 409, reschedules, toggles entryOpen and blocks non-prepared edits', async () => {
      const gm = await logInAs({ subject: 'sub-gm', email: 'gm@example.com', name: 'Mestre' });
      const player = await logInAs({
        subject: 'sub-p1',
        email: 'player@example.com',
        name: 'Aldo',
      });
      const outsider = await logInAs({
        subject: 'sub-out',
        email: 'outsider@example.com',
        name: 'Fora',
      });

      const campaignA = await createCampaignViaApi(gm, {
        name: 'Campanha A',
        ruleset: 'sotdl',
        rulesetSettings: DEFAULT_SOTDL_SETTINGS,
      });
      const campaignB = await createCampaignViaApi(gm, {
        name: 'Campanha B',
        ruleset: 'free',
        rulesetSettings: DEFAULT_FREE_SETTINGS,
      });
      await addMember(campaignA.id, player.id, { role: 'player', status: 'active' });

      // Outsider -> 404, player -> 403
      const outRes = await request(testApp.app, {
        method: 'POST',
        url: `/api/campaigns/${campaignA.id}/sessions`,
        headers: { ...OWN_ORIGIN, cookie: outsider.cookie },
        payload: { title: 'Sessão', scheduledFor: '2026-12-20T22:00:00-03:00' },
      });
      expect(outRes.statusCode).toBe(404);

      const playerRes = await request(testApp.app, {
        method: 'POST',
        url: `/api/campaigns/${campaignA.id}/sessions`,
        headers: { ...OWN_ORIGIN, cookie: player.cookie },
        payload: { title: 'Sessão', scheduledFor: '2026-12-20T22:00:00-03:00' },
      });
      expect(playerRes.statusCode).toBe(403);

      // Seed a completed session #1 so the next scheduled one becomes #2.
      const [completedRow] = await orm()
        .insert(gameSessions)
        .values({
          campaignId: campaignA.id,
          number: 1,
          title: 'Prólogo',
          status: 'completed',
          scheduledFor: new Date('2026-12-01T20:00:00.000Z'),
        })
        .returning({ id: gameSessions.id });
      if (completedRow === undefined) throw new Error('failed to seed completed session');

      // GM schedules session #2 (with -03:00 offset normalized to UTC).
      const createdRes = await request(testApp.app, {
        method: 'POST',
        url: `/api/campaigns/${campaignA.id}/sessions`,
        headers: { ...OWN_ORIGIN, cookie: gm.cookie },
        payload: { title: '  A Estrada Negra  ', scheduledFor: '2026-12-20T19:00:00-03:00' },
      });
      expect(createdRes.statusCode).toBe(201);
      const created = GameSessionSummarySchema.parse(createdRes.json());
      expect(created).toMatchObject({
        number: 2,
        title: 'A Estrada Negra',
        status: 'prepared',
        scheduledFor: '2026-12-20T22:00:00.000Z',
        entryOpenedAt: null,
      });

      // Duplicate schedule while prepared exists -> 409 session_already_scheduled.
      const duplicateRes = await request(testApp.app, {
        method: 'POST',
        url: `/api/campaigns/${campaignA.id}/sessions`,
        headers: { ...OWN_ORIGIN, cookie: gm.cookie },
        payload: { title: 'Outra', scheduledFor: '2026-12-27T22:00:00.000Z' },
      });
      expect(duplicateRes.statusCode).toBe(409);
      expect(ApiErrorSchema.parse(duplicateRes.json()).error).toBe('session_already_scheduled');

      // Player cannot PATCH the session -> 403.
      const playerPatch = await request(testApp.app, {
        method: 'PATCH',
        url: `/api/campaigns/${campaignA.id}/sessions/${created.id}`,
        headers: { ...OWN_ORIGIN, cookie: player.cookie },
        payload: { entryOpen: true },
      });
      expect(playerPatch.statusCode).toBe(403);

      // Cross-campaign PATCH (session from A via campaign B's URL) -> 404.
      const wrongCampaignPatch = await request(testApp.app, {
        method: 'PATCH',
        url: `/api/campaigns/${campaignB.id}/sessions/${created.id}`,
        headers: { ...OWN_ORIGIN, cookie: gm.cookie },
        payload: { entryOpen: true },
      });
      expect(wrongCampaignPatch.statusCode).toBe(404);

      // Completed session cannot be edited -> 409 session_not_prepared.
      const completedPatch = await request(testApp.app, {
        method: 'PATCH',
        url: `/api/campaigns/${campaignA.id}/sessions/${completedRow.id}`,
        headers: { ...OWN_ORIGIN, cookie: gm.cookie },
        payload: { title: 'Editada' },
      });
      expect(completedPatch.statusCode).toBe(409);
      expect(ApiErrorSchema.parse(completedPatch.json()).error).toBe('session_not_prepared');

      // GM reschedules and opens entry.
      testApp.clock.advance(10 * MINUTE_MS);
      const openedAt = testApp.clock.now().toISOString();
      const openRes = await request(testApp.app, {
        method: 'PATCH',
        url: `/api/campaigns/${campaignA.id}/sessions/${created.id}`,
        headers: { ...OWN_ORIGIN, cookie: gm.cookie },
        payload: {
          title: 'A Estrada Negra (Reagendada)',
          scheduledFor: '2026-12-21T23:00:00.000Z',
          entryOpen: true,
        },
      });
      expect(openRes.statusCode).toBe(200);
      expect(GameSessionSummarySchema.parse(openRes.json())).toEqual({
        id: created.id,
        number: 2,
        title: 'A Estrada Negra (Reagendada)',
        status: 'prepared',
        scheduledFor: '2026-12-21T23:00:00.000Z',
        entryOpenedAt: openedAt,
      });

      // GM closes entry.
      const closeRes = await request(testApp.app, {
        method: 'PATCH',
        url: `/api/campaigns/${campaignA.id}/sessions/${created.id}`,
        headers: { ...OWN_ORIGIN, cookie: gm.cookie },
        payload: { entryOpen: false },
      });
      expect(closeRes.statusCode).toBe(200);
      expect(GameSessionSummarySchema.parse(closeRes.json()).entryOpenedAt).toBeNull();
    });

    it('exposes live and paused sessions in nextSession, allows editing paused sessions, and blocks scheduling until completed (S2 DP-11)', async () => {
      const gm = await logInAs({ subject: 'sub-gm', email: 'gm@example.com', name: 'Mestre' });
      const campaign = await createCampaignViaApi(gm, {
        name: 'Mesa Contínua',
        ruleset: 'sotdl',
        rulesetSettings: DEFAULT_SOTDL_SETTINGS,
      });

      const createdRes = await request(testApp.app, {
        method: 'POST',
        url: `/api/campaigns/${campaign.id}/sessions`,
        headers: { ...OWN_ORIGIN, cookie: gm.cookie },
        payload: { title: 'A Noite Longa', scheduledFor: '2026-12-22T20:00:00.000Z' },
      });
      expect(createdRes.statusCode).toBe(201);
      const session = GameSessionSummarySchema.parse(createdRes.json());

      // Move session to `live`.
      await orm()
        .update(gameSessions)
        .set({ status: 'live', startedAt: testApp.clock.now() })
        .where(eq(gameSessions.id, session.id));

      // `live` session appears in both list and detail `nextSession`.
      const listLive = CampaignListResponseSchema.parse(
        (
          await request(testApp.app, { url: '/api/campaigns', headers: { cookie: gm.cookie } })
        ).json(),
      );
      expect(listLive.campaigns[0]?.nextSession).toMatchObject({
        id: session.id,
        status: 'live',
      });

      const detailLive = CampaignDetailSchema.parse(
        (
          await request(testApp.app, {
            url: `/api/campaigns/${campaign.id}`,
            headers: { cookie: gm.cookie },
          })
        ).json(),
      );
      expect(detailLive.nextSession).toMatchObject({ id: session.id, status: 'live' });
      expect(detailLive.completedSessions).toEqual([]);

      // Scheduling another session while `live` -> 409 session_already_scheduled.
      const scheduleWhileLive = await request(testApp.app, {
        method: 'POST',
        url: `/api/campaigns/${campaign.id}/sessions`,
        headers: { ...OWN_ORIGIN, cookie: gm.cookie },
        payload: { title: 'Próxima', scheduledFor: '2026-12-29T20:00:00.000Z' },
      });
      expect(scheduleWhileLive.statusCode).toBe(409);
      expect(ApiErrorSchema.parse(scheduleWhileLive.json()).error).toBe(
        'session_already_scheduled',
      );

      // Editing a `live` session -> 409 session_not_prepared.
      const patchWhileLive = await request(testApp.app, {
        method: 'PATCH',
        url: `/api/campaigns/${campaign.id}/sessions/${session.id}`,
        headers: { ...OWN_ORIGIN, cookie: gm.cookie },
        payload: { title: 'Editada ao vivo' },
      });
      expect(patchWhileLive.statusCode).toBe(409);
      expect(ApiErrorSchema.parse(patchWhileLive.json()).error).toBe('session_not_prepared');

      // Move session to `paused`.
      testApp.clock.advance(30 * MINUTE_MS);
      await orm()
        .update(gameSessions)
        .set({ status: 'paused', pausedAt: testApp.clock.now() })
        .where(eq(gameSessions.id, session.id));

      // `paused` session appears in list and detail `nextSession`.
      const listPaused = CampaignListResponseSchema.parse(
        (
          await request(testApp.app, { url: '/api/campaigns', headers: { cookie: gm.cookie } })
        ).json(),
      );
      expect(listPaused.campaigns[0]?.nextSession).toMatchObject({
        id: session.id,
        status: 'paused',
      });

      const detailPaused = CampaignDetailSchema.parse(
        (
          await request(testApp.app, {
            url: `/api/campaigns/${campaign.id}`,
            headers: { cookie: gm.cookie },
          })
        ).json(),
      );
      expect(detailPaused.nextSession).toMatchObject({ id: session.id, status: 'paused' });

      // Scheduling another session while `paused` -> 409 session_already_scheduled.
      const scheduleWhilePaused = await request(testApp.app, {
        method: 'POST',
        url: `/api/campaigns/${campaign.id}/sessions`,
        headers: { ...OWN_ORIGIN, cookie: gm.cookie },
        payload: { title: 'Próxima', scheduledFor: '2026-12-29T20:00:00.000Z' },
      });
      expect(scheduleWhilePaused.statusCode).toBe(409);
      expect(ApiErrorSchema.parse(scheduleWhilePaused.json()).error).toBe(
        'session_already_scheduled',
      );

      // Editing a `paused` session is allowed (domain D8: resume on another date).
      testApp.clock.advance(5 * MINUTE_MS);
      const reopenedAt = testApp.clock.now().toISOString();
      const patchPaused = await request(testApp.app, {
        method: 'PATCH',
        url: `/api/campaigns/${campaign.id}/sessions/${session.id}`,
        headers: { ...OWN_ORIGIN, cookie: gm.cookie },
        payload: {
          title: 'A Noite Longa (Parte II)',
          scheduledFor: '2026-12-29T20:00:00.000Z',
          entryOpen: true,
        },
      });
      expect(patchPaused.statusCode).toBe(200);
      expect(GameSessionSummarySchema.parse(patchPaused.json())).toEqual({
        id: session.id,
        number: 1,
        title: 'A Noite Longa (Parte II)',
        status: 'paused',
        scheduledFor: '2026-12-29T20:00:00.000Z',
        entryOpenedAt: reopenedAt,
      });

      // Completing session 1 moves it to `completedSessions` and unlocks scheduling session 2.
      await orm()
        .update(gameSessions)
        .set({ status: 'completed', completedAt: testApp.clock.now() })
        .where(eq(gameSessions.id, session.id));

      const detailCompleted = CampaignDetailSchema.parse(
        (
          await request(testApp.app, {
            url: `/api/campaigns/${campaign.id}`,
            headers: { cookie: gm.cookie },
          })
        ).json(),
      );
      expect(detailCompleted.nextSession).toBeNull();
      expect(detailCompleted.completedSessions.map((s) => s.id)).toEqual([session.id]);

      const nextRes = await request(testApp.app, {
        method: 'POST',
        url: `/api/campaigns/${campaign.id}/sessions`,
        headers: { ...OWN_ORIGIN, cookie: gm.cookie },
        payload: { title: 'Capítulo 2', scheduledFor: '2027-01-05T20:00:00.000Z' },
      });
      expect(nextRes.statusCode).toBe(201);
      expect(GameSessionSummarySchema.parse(nextRes.json())).toMatchObject({
        number: 2,
        title: 'Capítulo 2',
        status: 'prepared',
      });
    });
  });
});
