import { ApiErrorSchema, LiveSessionsResponseSchema } from '@searud/shared';
import { eq } from 'drizzle-orm';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { campaigns, gameSessions, users } from '../db/schema';
import { createTestApp, request, type TestApp } from '../test/app';
import { describeWithDatabase, useTestDatabase } from '../test/db';
import { type FakeGoogleKeys, sharedFakeGoogleKeys, TEST_DEPLOY_SA_EMAIL } from '../test/google';

// Real Postgres integration tests for the deploy live-session lock (S2 spec 5.2, ADR 0006, DP-11).
// Uses `createTestApp({ database })` WITHOUT overriding `liveSessions` so `buildApp`'s default
// `createDbLiveSessionProvider(database.orm)` is exercised end-to-end with real ID tokens.

const URL_PATH = '/internal/live-sessions';

describeWithDatabase('GET /internal/live-sessions with a real database', () => {
  const testDb = useTestDatabase();
  const orm = () => testDb().database.orm;

  let google: FakeGoogleKeys;
  let testApp: TestApp;

  beforeAll(async () => {
    google = await sharedFakeGoogleKeys();
  });

  beforeEach(async () => {
    await testDb().database.pool.query('truncate table users, allowed_emails cascade');
    testApp = await createTestApp({
      database: testDb().database,
      env: { DEPLOY_SA_EMAIL: TEST_DEPLOY_SA_EMAIL },
      jwks: google.jwks,
    });
  });

  afterEach(async () => {
    await testApp.close();
  });

  async function askLiveSessions(token?: string) {
    const authToken = token ?? (await google.sign());
    return request(testApp.app, {
      url: URL_PATH,
      headers: { authorization: `Bearer ${authToken}` },
    });
  }

  async function seedGmAndCampaign(suffix: string): Promise<{ gmId: string; campaignId: string }> {
    const [user] = await orm()
      .insert(users)
      .values({
        googleSub: `sub-live-${suffix}`,
        email: `gm-${suffix}@example.com`,
        name: `Mestre ${suffix}`,
      })
      .returning({ id: users.id });
    if (user === undefined) throw new Error('failed to insert test user');

    const [campaign] = await orm()
      .insert(campaigns)
      .values({
        name: `Campanha ${suffix}`,
        ruleset: 'sotdl',
        gmUserId: user.id,
      })
      .returning({ id: campaigns.id });
    if (campaign === undefined) throw new Error('failed to insert test campaign');

    return { gmId: user.id, campaignId: campaign.id };
  }

  describe('lifecycle visibility (S2 DP-11)', () => {
    it('tracks prepared ([]), live ([{ id }]), paused ([]) and completed ([]) in Postgres', async () => {
      const { campaignId } = await seedGmAndCampaign('cycle');

      // Empty table -> deploy allowed.
      const emptyRes = await askLiveSessions();
      expect(emptyRes.statusCode).toBe(200);
      expect(emptyRes.headers['cache-control']).toBe('no-store');
      expect(LiveSessionsResponseSchema.parse(emptyRes.json())).toEqual({ live: [] });

      // Prepared session -> deploy still allowed.
      const [session] = await orm()
        .insert(gameSessions)
        .values({
          campaignId,
          number: 1,
          title: 'Abertura',
          status: 'prepared',
          scheduledFor: new Date('2026-12-22T20:00:00.000Z'),
        })
        .returning({ id: gameSessions.id });
      if (session === undefined) throw new Error('failed to insert prepared session');

      const preparedRes = await askLiveSessions();
      expect(preparedRes.statusCode).toBe(200);
      expect(LiveSessionsResponseSchema.parse(preparedRes.json())).toEqual({ live: [] });

      // Live session -> deploy blocked with its exact id.
      await orm()
        .update(gameSessions)
        .set({ status: 'live', startedAt: new Date('2026-12-22T20:05:00.000Z') })
        .where(eq(gameSessions.id, session.id));

      const liveRes = await askLiveSessions();
      expect(liveRes.statusCode).toBe(200);
      expect(LiveSessionsResponseSchema.parse(liveRes.json())).toEqual({
        live: [{ id: session.id }],
      });

      // Paused session -> deploy unblocked (S2 R06 / DP-11).
      await orm()
        .update(gameSessions)
        .set({ status: 'paused', pausedAt: new Date('2026-12-22T21:30:00.000Z') })
        .where(eq(gameSessions.id, session.id));

      const pausedRes = await askLiveSessions();
      expect(pausedRes.statusCode).toBe(200);
      expect(LiveSessionsResponseSchema.parse(pausedRes.json())).toEqual({ live: [] });

      // Completed session -> deploy unblocked.
      await orm()
        .update(gameSessions)
        .set({ status: 'completed', completedAt: new Date('2026-12-22T23:00:00.000Z') })
        .where(eq(gameSessions.id, session.id));

      const completedRes = await askLiveSessions();
      expect(completedRes.statusCode).toBe(200);
      expect(LiveSessionsResponseSchema.parse(completedRes.json())).toEqual({ live: [] });
    });

    it('returns multiple live sessions across campaigns ordered by started_at ASC, id ASC', async () => {
      const campA = await seedGmAndCampaign('a');
      const campB = await seedGmAndCampaign('b');
      const campC = await seedGmAndCampaign('c');
      const campD = await seedGmAndCampaign('d');

      const earlierId = '11111111-1111-4111-8111-111111111111';
      const tieLowId = '22222222-2222-4222-8222-222222222222';
      const tieHighId = '33333333-3333-4333-8333-333333333333';

      const t1 = new Date('2026-12-22T19:00:00.000Z');
      const t2 = new Date('2026-12-22T20:00:00.000Z');

      await orm()
        .insert(gameSessions)
        .values([
          {
            id: tieHighId,
            campaignId: campA.campaignId,
            number: 1,
            title: 'Live Tie High',
            status: 'live',
            startedAt: t2,
          },
          {
            id: earlierId,
            campaignId: campB.campaignId,
            number: 1,
            title: 'Live Earlier',
            status: 'live',
            startedAt: t1,
          },
          {
            id: tieLowId,
            campaignId: campC.campaignId,
            number: 1,
            title: 'Live Tie Low',
            status: 'live',
            startedAt: t2,
          },
          {
            campaignId: campD.campaignId,
            number: 1,
            title: 'Paused Other',
            status: 'paused',
            startedAt: t1,
            pausedAt: t2,
          },
        ]);

      const response = await askLiveSessions();
      expect(response.statusCode).toBe(200);
      expect(LiveSessionsResponseSchema.parse(response.json())).toEqual({
        live: [{ id: earlierId }, { id: tieLowId }, { id: tieHighId }],
      });
    });

    it('still rejects missing or unauthorized tokens when live sessions exist', async () => {
      const { campaignId } = await seedGmAndCampaign('auth');
      await orm()
        .insert(gameSessions)
        .values({
          campaignId,
          number: 1,
          title: 'Live',
          status: 'live',
          startedAt: new Date('2026-12-22T20:00:00.000Z'),
        });

      const unauth = await request(testApp.app, { url: URL_PATH });
      expect(unauth.statusCode).toBe(401);
      expect(ApiErrorSchema.parse(unauth.json()).error).toBe('unauthenticated');

      const forbidden = await askLiveSessions(
        await google.sign({ email: 'not-deploy@example.com' }),
      );
      expect(forbidden.statusCode).toBe(403);
      expect(ApiErrorSchema.parse(forbidden.json()).error).toBe('forbidden');
    });
  });
});
