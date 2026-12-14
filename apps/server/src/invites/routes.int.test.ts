import {
  AcceptInviteResponseSchema,
  ApiErrorSchema,
  CampaignEmailInviteSchema,
  InviteLinkPreviewSchema,
  InviteLinkSchema,
  NotificationsResponseSchema,
} from '@searud/shared';
import { and, eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  allowedEmails,
  campaignInviteLinks,
  campaignInvites,
  campaignMembers,
  campaigns,
  users,
} from '../db/schema';
import { createTestApp, request, type TestApp } from '../test/app';
import { logIn, OWN_ORIGIN } from '../test/auth';
import { describeWithDatabase, useTestDatabase } from '../test/db';
import { DAY_MS, MINUTE_MS } from '../test/fakes';

describeWithDatabase('/api invites, notifications and invite-links with a real database', () => {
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

  async function logInAs(identity: { subject: string; email: string; name: string | null }) {
    await orm()
      .insert(allowedEmails)
      .values({ email: identity.email.toLowerCase() })
      .onConflictDoNothing();
    testApp.oidc.identity = {
      subject: identity.subject,
      email: identity.email,
      name: identity.name,
      emailVerified: true,
    };
    const result = await logIn(testApp);
    if (result.sessionCookie === undefined) throw new Error('login failed in test setup');
    const [user] = await orm()
      .select({ id: users.id, email: users.email, name: users.name })
      .from(users)
      .where(eq(users.googleSub, identity.subject))
      .limit(1);
    if (user === undefined) throw new Error('user not found after login');
    return { cookie: result.sessionCookie, user };
  }

  async function seedCampaign(
    gmUserId: string,
    options: { readonly name?: string; readonly ruleset?: 'sotdl' | 'free' } = {},
  ): Promise<string> {
    const [campaign] = await orm()
      .insert(campaigns)
      .values({
        name: options.name ?? 'Sombras de Rûl',
        description: 'Campanha de teste',
        ruleset: options.ruleset ?? 'sotdl',
        rulesetSettings: {},
        gmUserId,
      })
      .returning({ id: campaigns.id });
    if (campaign === undefined) throw new Error('failed to seed campaign');
    await orm().insert(campaignMembers).values({
      campaignId: campaign.id,
      userId: gmUserId,
      role: 'gm',
      status: 'active',
    });
    return campaign.id;
  }

  describe('e-mail invites and revocation', () => {
    it('normalizes e-mail, prevents duplicates (409) and active members (409), allows re-inviting ex-members, and masks logs', async () => {
      const gm = await logInAs({
        subject: 'sub-gm',
        email: 'gm@example.com',
        name: 'Mestre',
      });
      const activePlayer = await logInAs({
        subject: 'sub-active',
        email: 'active.player@example.com',
        name: 'Ativo',
      });
      const exMember = await logInAs({
        subject: 'sub-ex',
        email: 'ex.member@example.com',
        name: 'Ex',
      });
      const campaignId = await seedCampaign(gm.user.id);

      await orm()
        .insert(campaignMembers)
        .values([
          {
            campaignId,
            userId: activePlayer.user.id,
            role: 'player',
            status: 'active',
          },
          {
            campaignId,
            userId: exMember.user.id,
            role: 'player',
            status: 'left',
            leftAt: testApp.clock.now(),
          },
        ]);

      // Inviting with uppercase/spaces normalizes to lowercase and logs only masked e-mail.
      const created = await request(testApp.app, {
        method: 'POST',
        url: `/api/campaigns/${campaignId}/invites`,
        headers: { ...OWN_ORIGIN, cookie: gm.cookie },
        payload: { email: `  ${'New.Friend@example.com'.toUpperCase()}  ` },
      });
      expect(created.statusCode).toBe(201);
      expect(created.headers['cache-control']).toBe('no-store');
      const invite = CampaignEmailInviteSchema.parse(created.json());
      expect(invite.email).toBe('new.friend@example.com');
      expect(invite.status).toBe('pending');

      const createdLog = testApp.logs().find((entry) => entry.message === 'invite.created');
      expect(createdLog).toMatchObject({
        campaignId,
        inviteId: invite.id,
        email: 'ne***@ex***.com',
      });
      expect(testApp.logLines.join('\n')).not.toContain('new.friend@example.com');

      // Duplicate pending invite for the same address (different casing) returns 409 already_invited.
      const duplicate = await request(testApp.app, {
        method: 'POST',
        url: `/api/campaigns/${campaignId}/invites`,
        headers: { ...OWN_ORIGIN, cookie: gm.cookie },
        payload: { email: 'new.friend@example.com'.toUpperCase() },
      });
      expect(duplicate.statusCode).toBe(409);
      expect(ApiErrorSchema.parse(duplicate.json()).error).toBe('already_invited');

      // Inviting an active player or the GM returns 409 already_member.
      const alreadyPlayer = await request(testApp.app, {
        method: 'POST',
        url: `/api/campaigns/${campaignId}/invites`,
        headers: { ...OWN_ORIGIN, cookie: gm.cookie },
        payload: { email: activePlayer.user.email },
      });
      expect(alreadyPlayer.statusCode).toBe(409);
      expect(ApiErrorSchema.parse(alreadyPlayer.json()).error).toBe('already_member');

      const alreadyGm = await request(testApp.app, {
        method: 'POST',
        url: `/api/campaigns/${campaignId}/invites`,
        headers: { ...OWN_ORIGIN, cookie: gm.cookie },
        payload: { email: gm.user.email },
      });
      expect(alreadyGm.statusCode).toBe(409);
      expect(ApiErrorSchema.parse(alreadyGm.json()).error).toBe('already_member');

      // Ex-member (`status = 'left'`) CAN be invited again (domínio D15).
      const reInvite = await request(testApp.app, {
        method: 'POST',
        url: `/api/campaigns/${campaignId}/invites`,
        headers: { ...OWN_ORIGIN, cookie: gm.cookie },
        payload: { email: exMember.user.email },
      });
      expect(reInvite.statusCode).toBe(201);
      expect(CampaignEmailInviteSchema.parse(reInvite.json()).email).toBe('ex.member@example.com');
    });

    it('enforces GM-only authorization (403 for players, 404 for outsiders and ex-members) and supports revocation', async () => {
      const gm = await logInAs({ subject: 'sub-gm2', email: 'gm2@example.com', name: 'GM2' });
      const player = await logInAs({
        subject: 'sub-pl2',
        email: 'player2@example.com',
        name: 'Player2',
      });
      const outsider = await logInAs({
        subject: 'sub-out2',
        email: 'outsider2@example.com',
        name: 'Outsider2',
      });
      const exMember = await logInAs({
        subject: 'sub-ex2',
        email: 'ex2@example.com',
        name: 'Ex2',
      });
      const campaignId = await seedCampaign(gm.user.id);
      const otherCampaignId = await seedCampaign(gm.user.id, { name: 'Outra Campanha' });

      await orm()
        .insert(campaignMembers)
        .values([
          { campaignId, userId: player.user.id, role: 'player', status: 'active' },
          {
            campaignId,
            userId: exMember.user.id,
            role: 'player',
            status: 'left',
            leftAt: testApp.clock.now(),
          },
        ]);

      // Player gets 403; outsider and ex-member get 404.
      expect(
        (
          await request(testApp.app, {
            method: 'POST',
            url: `/api/campaigns/${campaignId}/invites`,
            headers: { ...OWN_ORIGIN, cookie: player.cookie },
            payload: { email: 'someone@example.com' },
          })
        ).statusCode,
      ).toBe(403);
      expect(
        (
          await request(testApp.app, {
            method: 'POST',
            url: `/api/campaigns/${campaignId}/invites`,
            headers: { ...OWN_ORIGIN, cookie: outsider.cookie },
            payload: { email: 'someone@example.com' },
          })
        ).statusCode,
      ).toBe(404);
      expect(
        (
          await request(testApp.app, {
            method: 'POST',
            url: `/api/campaigns/${campaignId}/invites`,
            headers: { ...OWN_ORIGIN, cookie: exMember.cookie },
            payload: { email: 'someone@example.com' },
          })
        ).statusCode,
      ).toBe(404);

      const created = await request(testApp.app, {
        method: 'POST',
        url: `/api/campaigns/${campaignId}/invites`,
        headers: { ...OWN_ORIGIN, cookie: gm.cookie },
        payload: { email: 'guest@example.com' },
      });
      const invite = CampaignEmailInviteSchema.parse(created.json());

      // Wrong campaign ID cannot revoke another campaign's invite.
      expect(
        (
          await request(testApp.app, {
            method: 'DELETE',
            url: `/api/campaigns/${otherCampaignId}/invites/${invite.id}`,
            headers: { ...OWN_ORIGIN, cookie: gm.cookie },
          })
        ).statusCode,
      ).toBe(404);

      // Player gets 403 and outsider gets 404 on revoke.
      expect(
        (
          await request(testApp.app, {
            method: 'DELETE',
            url: `/api/campaigns/${campaignId}/invites/${invite.id}`,
            headers: { ...OWN_ORIGIN, cookie: player.cookie },
          })
        ).statusCode,
      ).toBe(403);
      expect(
        (
          await request(testApp.app, {
            method: 'DELETE',
            url: `/api/campaigns/${campaignId}/invites/${invite.id}`,
            headers: { ...OWN_ORIGIN, cookie: outsider.cookie },
          })
        ).statusCode,
      ).toBe(404);

      // GM revokes successfully -> 204; second revoke -> 404.
      testApp.clock.advance(5 * MINUTE_MS);
      const revokedAt = testApp.clock.now();
      const revokeResponse = await request(testApp.app, {
        method: 'DELETE',
        url: `/api/campaigns/${campaignId}/invites/${invite.id}`,
        headers: { ...OWN_ORIGIN, cookie: gm.cookie },
      });
      expect(revokeResponse.statusCode).toBe(204);

      const [row] = await orm()
        .select()
        .from(campaignInvites)
        .where(eq(campaignInvites.id, invite.id));
      expect(row).toMatchObject({ status: 'revoked', respondedAt: revokedAt });

      expect(
        (
          await request(testApp.app, {
            method: 'DELETE',
            url: `/api/campaigns/${campaignId}/invites/${invite.id}`,
            headers: { ...OWN_ORIGIN, cookie: gm.cookie },
          })
        ).statusCode,
      ).toBe(404);

      // After revoking, inviting the same e-mail again succeeds (partial unique index only covers pending).
      const reInvited = await request(testApp.app, {
        method: 'POST',
        url: `/api/campaigns/${campaignId}/invites`,
        headers: { ...OWN_ORIGIN, cookie: gm.cookie },
        payload: { email: 'guest@example.com' },
      });
      expect(reInvited.statusCode).toBe(201);
    });
  });

  describe('notifications inbox, accept (including rejoin) and decline', () => {
    it('lists only pending invites for the logged-in user ordered newest first, with GM name fallback', async () => {
      const gmNamed = await logInAs({
        subject: 'sub-gm-named',
        email: 'gm.named@example.com',
        name: 'Aldric',
      });
      const gmUnnamed = await logInAs({
        subject: 'sub-gm-unnamed',
        email: 'gm.unnamed@example.com',
        name: null,
      });
      const recipient = await logInAs({
        subject: 'sub-recipient',
        email: 'recipient@example.com',
        name: 'Convidado',
      });

      const firstCampaignId = await seedCampaign(gmNamed.user.id, {
        name: 'Primeira Mesa',
        ruleset: 'sotdl',
      });
      const secondCampaignId = await seedCampaign(gmUnnamed.user.id, {
        name: 'Segunda Mesa',
        ruleset: 'free',
      });

      await request(testApp.app, {
        method: 'POST',
        url: `/api/campaigns/${firstCampaignId}/invites`,
        headers: { ...OWN_ORIGIN, cookie: gmNamed.cookie },
        payload: { email: 'recipient@example.com' },
      });
      await request(testApp.app, {
        method: 'POST',
        url: `/api/campaigns/${firstCampaignId}/invites`,
        headers: { ...OWN_ORIGIN, cookie: gmNamed.cookie },
        payload: { email: 'other.person@example.com' },
      });
      testApp.clock.advance(10 * MINUTE_MS);
      await request(testApp.app, {
        method: 'POST',
        url: `/api/campaigns/${secondCampaignId}/invites`,
        headers: { ...OWN_ORIGIN, cookie: gmUnnamed.cookie },
        payload: { email: 'recipient@example.com'.toUpperCase() },
      });

      const notifications = await request(testApp.app, {
        url: '/api/notifications',
        headers: { cookie: recipient.cookie },
      });
      expect(notifications.statusCode).toBe(200);
      expect(notifications.headers['cache-control']).toBe('no-store');
      const parsed = NotificationsResponseSchema.parse(notifications.json());
      expect(parsed.invites).toHaveLength(2);
      expect(parsed.invites[0]).toMatchObject({
        campaignId: secondCampaignId,
        campaignName: 'Segunda Mesa',
        ruleset: 'free',
        gmDisplayName: 'Mestre',
      });
      expect(parsed.invites[1]).toMatchObject({
        campaignId: firstCampaignId,
        campaignName: 'Primeira Mesa',
        ruleset: 'sotdl',
        gmDisplayName: 'Aldric',
      });
    });

    it('accepts a pending invite, rejects other users (404) and re-accepts (409), and reactivates ex-members with rejoined: true', async () => {
      const gm = await logInAs({ subject: 'sub-gm3', email: 'gm3@example.com', name: 'Mestre 3' });
      const player = await logInAs({
        subject: 'sub-pl3',
        email: 'player3@example.com',
        name: 'Jogador 3',
      });
      const stranger = await logInAs({
        subject: 'sub-str3',
        email: 'stranger3@example.com',
        name: 'Estranho',
      });
      const campaignId = await seedCampaign(gm.user.id);

      const invite = CampaignEmailInviteSchema.parse(
        (
          await request(testApp.app, {
            method: 'POST',
            url: `/api/campaigns/${campaignId}/invites`,
            headers: { ...OWN_ORIGIN, cookie: gm.cookie },
            payload: { email: player.user.email },
          })
        ).json(),
      );

      // Another user cannot accept or see the invite -> 404.
      expect(
        (
          await request(testApp.app, {
            method: 'POST',
            url: `/api/invites/${invite.id}/accept`,
            headers: { ...OWN_ORIGIN, cookie: stranger.cookie },
          })
        ).statusCode,
      ).toBe(404);

      // Recipient accepts -> 200 { campaignId, rejoined: false }.
      const firstJoinTime = testApp.clock.now();
      const accepted = await request(testApp.app, {
        method: 'POST',
        url: `/api/invites/${invite.id}/accept`,
        headers: { ...OWN_ORIGIN, cookie: player.cookie },
      });
      expect(accepted.statusCode).toBe(200);
      expect(AcceptInviteResponseSchema.parse(accepted.json())).toEqual({
        campaignId,
        rejoined: false,
      });

      // Accepting again returns 409 invite_already_handled.
      const acceptedAgain = await request(testApp.app, {
        method: 'POST',
        url: `/api/invites/${invite.id}/accept`,
        headers: { ...OWN_ORIGIN, cookie: player.cookie },
      });
      expect(acceptedAgain.statusCode).toBe(409);
      expect(ApiErrorSchema.parse(acceptedAgain.json()).error).toBe('invite_already_handled');

      // Notifications inbox is now empty.
      const afterAccept = NotificationsResponseSchema.parse(
        (
          await request(testApp.app, {
            url: '/api/notifications',
            headers: { cookie: player.cookie },
          })
        ).json(),
      );
      expect(afterAccept.invites).toEqual([]);

      // Simulate player leaving the campaign (domínio D15: row preserved with status = 'left').
      testApp.clock.advance(DAY_MS);
      await orm()
        .update(campaignMembers)
        .set({ status: 'left', leftAt: testApp.clock.now() })
        .where(
          and(
            eq(campaignMembers.campaignId, campaignId),
            eq(campaignMembers.userId, player.user.id),
          ),
        );

      // GM re-invites the ex-member; accepting reactivates the SAME row with rejoined: true and preserves joinedAt.
      testApp.clock.advance(DAY_MS);
      const secondInvite = CampaignEmailInviteSchema.parse(
        (
          await request(testApp.app, {
            method: 'POST',
            url: `/api/campaigns/${campaignId}/invites`,
            headers: { ...OWN_ORIGIN, cookie: gm.cookie },
            payload: { email: player.user.email },
          })
        ).json(),
      );
      const rejoined = await request(testApp.app, {
        method: 'POST',
        url: `/api/invites/${secondInvite.id}/accept`,
        headers: { ...OWN_ORIGIN, cookie: player.cookie },
      });
      expect(rejoined.statusCode).toBe(200);
      expect(AcceptInviteResponseSchema.parse(rejoined.json())).toEqual({
        campaignId,
        rejoined: true,
      });

      const [memberRow] = await orm()
        .select()
        .from(campaignMembers)
        .where(
          and(
            eq(campaignMembers.campaignId, campaignId),
            eq(campaignMembers.userId, player.user.id),
          ),
        );
      expect(memberRow).toMatchObject({
        role: 'player',
        status: 'active',
        joinedAt: firstJoinTime,
        leftAt: null,
      });
    });

    it('declines a pending invite (204), rejects other users (404) and repeat declines (409), and allows re-inviting', async () => {
      const gm = await logInAs({ subject: 'sub-gm4', email: 'gm4@example.com', name: 'Mestre 4' });
      const player = await logInAs({
        subject: 'sub-pl4',
        email: 'player4@example.com',
        name: 'Jogador 4',
      });
      const stranger = await logInAs({
        subject: 'sub-str4',
        email: 'stranger4@example.com',
        name: 'Estranho 4',
      });
      const campaignId = await seedCampaign(gm.user.id);

      const invite = CampaignEmailInviteSchema.parse(
        (
          await request(testApp.app, {
            method: 'POST',
            url: `/api/campaigns/${campaignId}/invites`,
            headers: { ...OWN_ORIGIN, cookie: gm.cookie },
            payload: { email: player.user.email },
          })
        ).json(),
      );

      expect(
        (
          await request(testApp.app, {
            method: 'POST',
            url: `/api/invites/${invite.id}/decline`,
            headers: { ...OWN_ORIGIN, cookie: stranger.cookie },
          })
        ).statusCode,
      ).toBe(404);

      const declined = await request(testApp.app, {
        method: 'POST',
        url: `/api/invites/${invite.id}/decline`,
        headers: { ...OWN_ORIGIN, cookie: player.cookie },
      });
      expect(declined.statusCode).toBe(204);

      // No membership was created.
      const members = await orm()
        .select()
        .from(campaignMembers)
        .where(
          and(
            eq(campaignMembers.campaignId, campaignId),
            eq(campaignMembers.userId, player.user.id),
          ),
        );
      expect(members).toEqual([]);

      // Second decline or accept returns 409.
      expect(
        (
          await request(testApp.app, {
            method: 'POST',
            url: `/api/invites/${invite.id}/decline`,
            headers: { ...OWN_ORIGIN, cookie: player.cookie },
          })
        ).statusCode,
      ).toBe(409);
      expect(
        (
          await request(testApp.app, {
            method: 'POST',
            url: `/api/invites/${invite.id}/accept`,
            headers: { ...OWN_ORIGIN, cookie: player.cookie },
          })
        ).statusCode,
      ).toBe(409);

      // GM can invite the declined user again later.
      expect(
        (
          await request(testApp.app, {
            method: 'POST',
            url: `/api/campaigns/${campaignId}/invites`,
            headers: { ...OWN_ORIGIN, cookie: gm.cookie },
            payload: { email: player.user.email },
          })
        ).statusCode,
      ).toBe(201);
    });
  });

  describe('shareable invite links lifecycle', () => {
    it('creates, rotates (revoking previous), revokes idempotently, and enforces GM-only management', async () => {
      const gm = await logInAs({ subject: 'sub-gm5', email: 'gm5@example.com', name: 'Mestre 5' });
      const player = await logInAs({
        subject: 'sub-pl5',
        email: 'player5@example.com',
        name: 'Jogador 5',
      });
      const outsider = await logInAs({
        subject: 'sub-out5',
        email: 'outsider5@example.com',
        name: 'Fora 5',
      });
      const campaignId = await seedCampaign(gm.user.id);
      await orm().insert(campaignMembers).values({
        campaignId,
        userId: player.user.id,
        role: 'player',
        status: 'active',
      });

      // Player gets 403, outsider gets 404.
      expect(
        (
          await request(testApp.app, {
            method: 'POST',
            url: `/api/campaigns/${campaignId}/invite-link`,
            headers: { ...OWN_ORIGIN, cookie: player.cookie },
            payload: {},
          })
        ).statusCode,
      ).toBe(403);
      expect(
        (
          await request(testApp.app, {
            method: 'DELETE',
            url: `/api/campaigns/${campaignId}/invite-link`,
            headers: { ...OWN_ORIGIN, cookie: outsider.cookie },
          })
        ).statusCode,
      ).toBe(404);

      // First link with default 7-day expiry.
      const firstCreated = await request(testApp.app, {
        method: 'POST',
        url: `/api/campaigns/${campaignId}/invite-link`,
        headers: { ...OWN_ORIGIN, cookie: gm.cookie },
        payload: {},
      });
      expect(firstCreated.statusCode).toBe(201);
      const firstLink = InviteLinkSchema.parse(firstCreated.json());
      expect(firstLink.code).toMatch(/^[A-Za-z0-9_-]{22}$/);
      expect(firstLink.expiresAt).toBe(
        new Date(testApp.clock.now().getTime() + 7 * DAY_MS).toISOString(),
      );

      // Generating a second link revokes the first immediately.
      testApp.clock.advance(MINUTE_MS);
      const secondCreated = await request(testApp.app, {
        method: 'POST',
        url: `/api/campaigns/${campaignId}/invite-link`,
        headers: { ...OWN_ORIGIN, cookie: gm.cookie },
        payload: { expiresInDays: null },
      });
      expect(secondCreated.statusCode).toBe(201);
      const secondLink = InviteLinkSchema.parse(secondCreated.json());
      expect(secondLink.code).not.toBe(firstLink.code);
      expect(secondLink.expiresAt).toBeNull();

      // Old link is immediately 404 on preview and accept.
      expect(
        (
          await request(testApp.app, {
            url: `/api/invite-links/${firstLink.code}`,
            headers: { cookie: outsider.cookie },
          })
        ).statusCode,
      ).toBe(404);
      expect(
        (
          await request(testApp.app, {
            method: 'POST',
            url: `/api/invite-links/${firstLink.code}/accept`,
            headers: { ...OWN_ORIGIN, cookie: outsider.cookie },
          })
        ).statusCode,
      ).toBe(404);

      // Never-expiring link stays valid even a year later (re-login since sessions expire at 30d).
      testApp.clock.advance(365 * DAY_MS);
      const gmLater = await logInAs({
        subject: 'sub-gm5',
        email: 'gm5@example.com',
        name: 'Mestre 5',
      });
      const outsiderLater = await logInAs({
        subject: 'sub-out5',
        email: 'outsider5@example.com',
        name: 'Fora 5',
      });
      const preview = InviteLinkPreviewSchema.parse(
        (
          await request(testApp.app, {
            url: `/api/invite-links/${secondLink.code}`,
            headers: { cookie: outsiderLater.cookie },
          })
        ).json(),
      );
      expect(preview).toEqual({
        code: secondLink.code,
        campaignId,
        campaignName: 'Sombras de Rûl',
        ruleset: 'sotdl',
        gmDisplayName: 'Mestre 5',
        alreadyMember: false,
        expired: false,
      });

      // Revoking returns 204 and is idempotent; link immediately returns 404.
      expect(
        (
          await request(testApp.app, {
            method: 'DELETE',
            url: `/api/campaigns/${campaignId}/invite-link`,
            headers: { ...OWN_ORIGIN, cookie: gmLater.cookie },
          })
        ).statusCode,
      ).toBe(204);
      expect(
        (
          await request(testApp.app, {
            method: 'DELETE',
            url: `/api/campaigns/${campaignId}/invite-link`,
            headers: { ...OWN_ORIGIN, cookie: gmLater.cookie },
          })
        ).statusCode,
      ).toBe(204);
      expect(
        (
          await request(testApp.app, {
            url: `/api/invite-links/${secondLink.code}`,
            headers: { cookie: outsiderLater.cookie },
          })
        ).statusCode,
      ).toBe(404);

      const allLinks = await orm()
        .select()
        .from(campaignInviteLinks)
        .where(eq(campaignInviteLinks.campaignId, campaignId));
      expect(allLinks).toHaveLength(2);
      expect(allLinks.every((row) => row.revokedAt !== null)).toBe(true);
    });

    it('handles expired links (preview expired: true, accept 410), idempotent active member accept, ex-member rejoin, and clears pending e-mail invites', async () => {
      const gm = await logInAs({ subject: 'sub-gm6', email: 'gm6@example.com', name: 'Mestre 6' });
      const invitedPlayer = await logInAs({
        subject: 'sub-pl6',
        email: 'invited.via.both@example.com',
        name: 'Duplo',
      });
      const exMember = await logInAs({
        subject: 'sub-ex6',
        email: 'ex6@example.com',
        name: 'Retorno',
      });
      const lateComer = await logInAs({
        subject: 'sub-late6',
        email: 'late6@example.com',
        name: 'Atrasado',
      });
      const campaignId = await seedCampaign(gm.user.id, { name: 'Forte das Cinzas' });

      const originalJoinTime = testApp.clock.now();
      await orm().insert(campaignMembers).values({
        campaignId,
        userId: exMember.user.id,
        role: 'player',
        status: 'left',
        joinedAt: originalJoinTime,
        leftAt: originalJoinTime,
      });

      // Create a pending e-mail invite for invitedPlayer AND a 2-day shareable link.
      const pendingInvite = CampaignEmailInviteSchema.parse(
        (
          await request(testApp.app, {
            method: 'POST',
            url: `/api/campaigns/${campaignId}/invites`,
            headers: { ...OWN_ORIGIN, cookie: gm.cookie },
            payload: { email: invitedPlayer.user.email },
          })
        ).json(),
      );
      const link = InviteLinkSchema.parse(
        (
          await request(testApp.app, {
            method: 'POST',
            url: `/api/campaigns/${campaignId}/invite-link`,
            headers: { ...OWN_ORIGIN, cookie: gm.cookie },
            payload: { expiresInDays: 2 },
          })
        ).json(),
      );

      // GM sees alreadyMember: true on preview and accepting keeps role === 'gm' idempotently.
      const gmPreview = InviteLinkPreviewSchema.parse(
        (
          await request(testApp.app, {
            url: `/api/invite-links/${link.code}`,
            headers: { cookie: gm.cookie },
          })
        ).json(),
      );
      expect(gmPreview.alreadyMember).toBe(true);
      expect(gmPreview.expired).toBe(false);

      const gmAccept = await request(testApp.app, {
        method: 'POST',
        url: `/api/invite-links/${link.code}/accept`,
        headers: { ...OWN_ORIGIN, cookie: gm.cookie },
      });
      expect(gmAccept.statusCode).toBe(200);
      expect(AcceptInviteResponseSchema.parse(gmAccept.json())).toEqual({
        campaignId,
        rejoined: false,
      });
      const [gmMembership] = await orm()
        .select()
        .from(campaignMembers)
        .where(
          and(eq(campaignMembers.campaignId, campaignId), eq(campaignMembers.userId, gm.user.id)),
        );
      expect(gmMembership?.role).toBe('gm');

      // invitedPlayer accepts via link -> joins AND their pending e-mail invite is marked accepted!
      testApp.clock.advance(MINUTE_MS);
      const acceptedAt = testApp.clock.now();
      const playerAccept = await request(testApp.app, {
        method: 'POST',
        url: `/api/invite-links/${link.code}/accept`,
        headers: { ...OWN_ORIGIN, cookie: invitedPlayer.cookie },
      });
      expect(playerAccept.statusCode).toBe(200);
      expect(AcceptInviteResponseSchema.parse(playerAccept.json())).toEqual({
        campaignId,
        rejoined: false,
      });

      const [updatedInvite] = await orm()
        .select()
        .from(campaignInvites)
        .where(eq(campaignInvites.id, pendingInvite.id));
      expect(updatedInvite).toMatchObject({ status: 'accepted', respondedAt: acceptedAt });

      const notificationsAfter = NotificationsResponseSchema.parse(
        (
          await request(testApp.app, {
            url: '/api/notifications',
            headers: { cookie: invitedPlayer.cookie },
          })
        ).json(),
      );
      expect(notificationsAfter.invites).toEqual([]);

      // Ex-member accepts via link -> rejoined: true, leftAt cleared, joinedAt preserved.
      const exAccept = await request(testApp.app, {
        method: 'POST',
        url: `/api/invite-links/${link.code}/accept`,
        headers: { ...OWN_ORIGIN, cookie: exMember.cookie },
      });
      expect(exAccept.statusCode).toBe(200);
      expect(AcceptInviteResponseSchema.parse(exAccept.json())).toEqual({
        campaignId,
        rejoined: true,
      });
      const [exRow] = await orm()
        .select()
        .from(campaignMembers)
        .where(
          and(
            eq(campaignMembers.campaignId, campaignId),
            eq(campaignMembers.userId, exMember.user.id),
          ),
        );
      expect(exRow).toMatchObject({
        role: 'player',
        status: 'active',
        joinedAt: originalJoinTime,
        leftAt: null,
      });

      // Advance past expiry (2 days total): preview returns expired: true, accept returns 410 invite_expired.
      testApp.clock.advance(2 * DAY_MS);
      const expiredPreview = InviteLinkPreviewSchema.parse(
        (
          await request(testApp.app, {
            url: `/api/invite-links/${link.code}`,
            headers: { cookie: lateComer.cookie },
          })
        ).json(),
      );
      expect(expiredPreview.expired).toBe(true);
      expect(expiredPreview.alreadyMember).toBe(false);

      const expiredAccept = await request(testApp.app, {
        method: 'POST',
        url: `/api/invite-links/${link.code}/accept`,
        headers: { ...OWN_ORIGIN, cookie: lateComer.cookie },
      });
      expect(expiredAccept.statusCode).toBe(410);
      expect(ApiErrorSchema.parse(expiredAccept.json()).error).toBe('invite_expired');

      const lateMembers = await orm()
        .select()
        .from(campaignMembers)
        .where(
          and(
            eq(campaignMembers.campaignId, campaignId),
            eq(campaignMembers.userId, lateComer.user.id),
          ),
        );
      expect(lateMembers).toEqual([]);
    });
  });
});
