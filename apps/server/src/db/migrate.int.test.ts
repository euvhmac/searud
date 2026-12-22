import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  describeWithDatabase,
  MIGRATIONS_DIR,
  useTestDatabase,
  withTestDatabase,
} from '../test/db';
import type { Database } from './client';
import { runMigrations } from './migrate';

/** Writes a throw-away migrations folder (journal and SQL files) in the format drizzle-kit uses. */
function writeMigrationsFolder(migrations: readonly { tag: string; sql: string }[]): string {
  const folder = mkdtempSync(join(tmpdir(), 'searud-migrations-'));
  mkdirSync(join(folder, 'meta'));
  const entries = migrations.map((migration, idx) => ({
    idx,
    version: '7',
    when: 1_700_000_000_000 + idx * 1_000,
    tag: migration.tag,
    breakpoints: true,
  }));
  writeFileSync(
    join(folder, 'meta', '_journal.json'),
    JSON.stringify({ version: '7', dialect: 'postgresql', entries }),
  );
  for (const migration of migrations) {
    writeFileSync(join(folder, `${migration.tag}.sql`), migration.sql);
  }
  return folder;
}

async function appliedMigrations(database: Database): Promise<number> {
  const result = await database.pool.query<{ total: string }>(
    'select count(*) as total from drizzle.__drizzle_migrations',
  );
  return Number(result.rows[0]?.total);
}

describeWithDatabase('migrations', () => {
  it('creates the schema in a new database', async () => {
    await withTestDatabase(
      async ({ database }) => {
        await runMigrations(database, MIGRATIONS_DIR);

        const tables = await database.pool.query<{ table_name: string }>(
          `select table_name from information_schema.tables
            where table_schema = 'public' order by table_name`,
        );
        expect(tables.rows.map((row) => row.table_name)).toEqual([
          'allowed_emails',
          'campaign_invite_links',
          'campaign_invites',
          'campaign_members',
          'campaigns',
          'game_session_events',
          'game_session_snapshots',
          'game_sessions',
          'sessions',
          'user_preferences',
          'users',
        ]);
        const indexes = await database.pool.query<{ indexname: string }>(
          `select indexname from pg_indexes where schemaname = 'public'`,
        );
        expect(indexes.rows.map((row) => row.indexname)).toEqual(
          expect.arrayContaining([
            'sessions_user_id_idx',
            'sessions_expires_at_idx',
            'campaign_members_user_status_idx',
            'campaign_invites_pending_unique',
            'campaign_invites_email_status_idx',
            'campaign_invite_links_campaign_revoked_idx',
            'campaign_invite_links_one_active_idx',
            'game_sessions_campaign_number_unique',
            'game_sessions_one_prepared_idx',
            'game_sessions_one_open_idx',
            'game_sessions_live_idx',
            'game_session_events_session_seq_unique',
            'game_session_events_command_id_unique',
            'game_session_snapshots_session_seq_unique',
            'game_session_snapshots_one_opening_idx',
          ]),
        );
      },
      { migrate: false },
    );
  });

  it('is a no-op when run again with nothing pending', async () => {
    await withTestDatabase(
      async ({ database }) => {
        await runMigrations(database, MIGRATIONS_DIR);
        expect(await appliedMigrations(database)).toBe(3);

        await runMigrations(database, MIGRATIONS_DIR);
        await runMigrations(database, MIGRATIONS_DIR);

        expect(await appliedMigrations(database)).toBe(3);
      },
      { migrate: false },
    );
  });

  it('rolls everything back when one of the pending migrations fails', async () => {
    // Drizzle applies all pending migrations in ONE transaction. The deploy relies on it: a
    // failed migration must leave the schema untouched (spec 2.6 and 7.6).
    const folder = writeMigrationsFolder([
      { tag: '0000_first', sql: 'CREATE TABLE first_table (id integer);' },
      { tag: '0001_second', sql: 'CREATE TABLE second_table (id integer);' },
      { tag: '0002_broken', sql: 'SELECT 1 / 0;' },
    ]);
    try {
      await withTestDatabase(
        async ({ database }) => {
          await expect(runMigrations(database, folder)).rejects.toThrow();

          const created = await database.pool.query<{
            first: string | null;
            second: string | null;
          }>(
            `select to_regclass('public.first_table')::text as first,
                    to_regclass('public.second_table')::text as second`,
          );
          expect(created.rows[0]).toEqual({ first: null, second: null });
          expect(await appliedMigrations(database)).toBe(0);
        },
        { migrate: false },
      );
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });

  describe('the resulting schema', () => {
    const testDb = useTestDatabase();

    it('fills in ids and timestamps by itself, and keeps google_sub unique', async () => {
      const { pool } = testDb().database;

      const user = await pool.query<{ id: string; created_at: Date; last_login_at: Date | null }>(
        `insert into users (google_sub, email) values ('sub-defaults', 'one@example.com')
         returning id, created_at, last_login_at`,
      );
      expect(user.rows[0]?.id).toMatch(/^[0-9a-f-]{36}$/);
      expect(user.rows[0]?.created_at).toBeInstanceOf(Date);
      expect(user.rows[0]?.last_login_at).toBeNull();

      await expect(
        pool.query(
          `insert into users (google_sub, email) values ('sub-defaults', 'other@example.com')`,
        ),
      ).rejects.toMatchObject({ code: '23505' }); // unique_violation
    });

    it('only accepts lowercase e-mails in allowed_emails', async () => {
      const { pool } = testDb().database;

      await pool.query(`insert into allowed_emails (email) values ('friend@example.com')`);

      await expect(
        pool.query(`insert into allowed_emails (email) values ('Friend2@example.com')`),
      ).rejects.toMatchObject({ code: '23514' }); // check_violation
      await expect(
        pool.query(`insert into allowed_emails (email) values ('friend@example.com')`),
      ).rejects.toMatchObject({ code: '23505' }); // primary key
    });

    it('ties a session to an existing user and removes it together with the user', async () => {
      const { pool } = testDb().database;
      const user = await pool.query<{ id: string }>(
        `insert into users (google_sub, email) values ('sub-sessions', 'two@example.com') returning id`,
      );
      const userId = user.rows[0]?.id;

      await expect(
        pool.query(
          `insert into sessions (id, user_id, expires_at)
           values ('hash-orphan', '00000000-0000-0000-0000-000000000000', now() + interval '1 day')`,
        ),
      ).rejects.toMatchObject({ code: '23503' }); // foreign_key_violation

      await pool.query(
        `insert into sessions (id, user_id, expires_at)
         values ('hash-1', $1, now() + interval '1 day')`,
        [userId],
      );
      await pool.query('delete from users where id = $1', [userId]);
      const remaining = await pool.query(`select id from sessions where id = 'hash-1'`);
      expect(remaining.rowCount).toBe(0);
    });

    it('enforces S1 check constraints and partial unique indexes', async () => {
      const { pool } = testDb().database;
      const gm = await pool.query<{ id: string }>(
        `insert into users (google_sub, email) values ('sub-s1-gm', 'gm@example.com') returning id`,
      );
      const gmId = gm.rows[0]?.id;

      // user_preferences checks
      await expect(
        pool.query(`insert into user_preferences (user_id, master_volume) values ($1, 101)`, [
          gmId,
        ]),
      ).rejects.toMatchObject({ code: '23514' });
      await expect(
        pool.query(
          `insert into user_preferences (user_id, graphics_quality) values ($1, 'ultra')`,
          [gmId],
        ),
      ).rejects.toMatchObject({ code: '23514' });

      // campaigns checks
      await expect(
        pool.query(`insert into campaigns (name, ruleset, gm_user_id) values ('X', 'sotdl', $1)`, [
          gmId,
        ]),
      ).rejects.toMatchObject({ code: '23514' });
      await expect(
        pool.query(
          `insert into campaigns (name, ruleset, gm_user_id) values ('Valid Name', 'other', $1)`,
          [gmId],
        ),
      ).rejects.toMatchObject({ code: '23514' });

      const campaign = await pool.query<{ id: string }>(
        `insert into campaigns (name, ruleset, gm_user_id)
         values ('Iron Vale', 'sotdl', $1) returning id`,
        [gmId],
      );
      const campaignId = campaign.rows[0]?.id;

      // campaign_invites partial unique on pending + lowercase check
      await expect(
        pool.query(
          `insert into campaign_invites (campaign_id, invited_by_user_id, email)
           values ($1, $2, 'Upper@example.com')`,
          [campaignId, gmId],
        ),
      ).rejects.toMatchObject({ code: '23514' });
      await pool.query(
        `insert into campaign_invites (campaign_id, invited_by_user_id, email)
         values ($1, $2, 'friend@example.com')`,
        [campaignId, gmId],
      );
      await expect(
        pool.query(
          `insert into campaign_invites (campaign_id, invited_by_user_id, email)
           values ($1, $2, 'friend@example.com')`,
          [campaignId, gmId],
        ),
      ).rejects.toMatchObject({ code: '23505' });
      await pool.query(`update campaign_invites set status = 'revoked' where campaign_id = $1`, [
        campaignId,
      ]);
      await pool.query(
        `insert into campaign_invites (campaign_id, invited_by_user_id, email)
         values ($1, $2, 'friend@example.com')`,
        [campaignId, gmId],
      );

      // campaign_invite_links partial unique on active (revoked_at is null)
      await pool.query(
        `insert into campaign_invite_links (campaign_id, created_by_user_id, code)
         values ($1, $2, 'AbCdEfGh01234567890123')`,
        [campaignId, gmId],
      );
      await expect(
        pool.query(
          `insert into campaign_invite_links (campaign_id, created_by_user_id, code)
           values ($1, $2, 'ZyXwVuTs98765432109876')`,
          [campaignId, gmId],
        ),
      ).rejects.toMatchObject({ code: '23505' });
      await pool.query(
        `update campaign_invite_links set revoked_at = now() where campaign_id = $1`,
        [campaignId],
      );
      await pool.query(
        `insert into campaign_invite_links (campaign_id, created_by_user_id, code)
         values ($1, $2, 'ZyXwVuTs98765432109876')`,
        [campaignId, gmId],
      );

      // game_sessions partial unique on prepared + number >= 1
      await expect(
        pool.query(`insert into game_sessions (campaign_id, number) values ($1, 0)`, [campaignId]),
      ).rejects.toMatchObject({ code: '23514' });
      await pool.query(`insert into game_sessions (campaign_id, number) values ($1, 1)`, [
        campaignId,
      ]);
      await expect(
        pool.query(`insert into game_sessions (campaign_id, number) values ($1, 2)`, [campaignId]),
      ).rejects.toMatchObject({ code: '23505' });
      await pool.query(
        `update game_sessions set status = 'completed' where campaign_id = $1 and number = 1`,
        [campaignId],
      );
      await pool.query(`insert into game_sessions (campaign_id, number) values ($1, 2)`, [
        campaignId,
      ]);
    });

    it('enforces S2 realtime session constraints, event log uniqueness and snapshot indexes', async () => {
      const { pool } = testDb().database;
      const gm = await pool.query<{ id: string }>(
        `insert into users (google_sub, email, name)
         values ('sub-s2-gm', 's2-gm@example.com', 'Mestre S2') returning id`,
      );
      const gmId = gm.rows[0]?.id;
      const actor = await pool.query<{ id: string }>(
        `insert into users (google_sub, email, name)
         values ('sub-s2-actor', 's2-actor@example.com', 'Aldo') returning id`,
      );
      const actorId = actor.rows[0]?.id;

      const campaign = await pool.query<{ id: string }>(
        `insert into campaigns (name, ruleset, gm_user_id)
         values ('Ashen Keep', 'sotdl', $1) returning id`,
        [gmId],
      );
      const campaignId = campaign.rows[0]?.id;

      // game_sessions: last_seq default 0, CHECK (last_seq >= 0), nullable lifecycle timestamps
      await expect(
        pool.query(`insert into game_sessions (campaign_id, number, last_seq) values ($1, 1, -1)`, [
          campaignId,
        ]),
      ).rejects.toMatchObject({ code: '23514' });

      const session1 = await pool.query<{
        id: string;
        last_seq: number;
        started_at: Date | null;
        paused_at: Date | null;
        completed_at: Date | null;
      }>(
        `insert into game_sessions (campaign_id, number, status, started_at)
         values ($1, 1, 'live', now())
         returning id, last_seq, started_at, paused_at, completed_at`,
        [campaignId],
      );
      const session1Id = session1.rows[0]?.id;
      expect(session1.rows[0]?.last_seq).toBe(0);
      expect(session1.rows[0]?.started_at).toBeInstanceOf(Date);
      expect(session1.rows[0]?.paused_at).toBeNull();
      expect(session1.rows[0]?.completed_at).toBeNull();

      // game_sessions_one_open_idx blocks prepared/live/paused while another open session exists
      await expect(
        pool.query(
          `insert into game_sessions (campaign_id, number, status) values ($1, 2, 'prepared')`,
          [campaignId],
        ),
      ).rejects.toMatchObject({ code: '23505', constraint: 'game_sessions_one_open_idx' });

      await pool.query(
        `update game_sessions set status = 'paused', paused_at = now() where id = $1`,
        [session1Id],
      );
      await expect(
        pool.query(
          `insert into game_sessions (campaign_id, number, status) values ($1, 2, 'prepared')`,
          [campaignId],
        ),
      ).rejects.toMatchObject({ code: '23505', constraint: 'game_sessions_one_open_idx' });

      // Completing session 1 frees the partial unique index for session 2
      await pool.query(
        `update game_sessions set status = 'completed', completed_at = now() where id = $1`,
        [session1Id],
      );
      const session2 = await pool.query<{ id: string }>(
        `insert into game_sessions (campaign_id, number, status)
         values ($1, 2, 'prepared') returning id`,
        [campaignId],
      );
      const session2Id = session2.rows[0]?.id;

      // game_session_events: CHECK (seq >= 1), UNIQUE (session_id, seq), partial UNIQUE command_id
      const publicAudience = JSON.stringify({ scope: 'public' });
      const samplePayload = JSON.stringify({ ready: true });
      const cmdId = '11111111-1111-4111-8111-111111111111';

      await expect(
        pool.query(
          `insert into game_session_events
             (session_id, seq, type, actor_user_id, actor_display_name, audience, payload)
           values ($1, 0, 'session.opened', $2, 'Mestre S2', $3::jsonb, $4::jsonb)`,
          [session1Id, gmId, publicAudience, samplePayload],
        ),
      ).rejects.toMatchObject({ code: '23514' });

      await pool.query(
        `insert into game_session_events
           (session_id, seq, type, actor_user_id, actor_display_name, command_id, audience, payload)
         values ($1, 1, 'participant.ready_changed', $2, 'Aldo', $3, $4::jsonb, $5::jsonb)`,
        [session1Id, actorId, cmdId, publicAudience, samplePayload],
      );

      // Duplicate (session_id, seq) fails
      await expect(
        pool.query(
          `insert into game_session_events
             (session_id, seq, type, actor_user_id, actor_display_name, audience, payload)
           values ($1, 1, 'participant.ready_changed', $2, 'Aldo', $3::jsonb, $4::jsonb)`,
          [session1Id, actorId, publicAudience, samplePayload],
        ),
      ).rejects.toMatchObject({
        code: '23505',
        constraint: 'game_session_events_session_seq_unique',
      });

      // Duplicate non-null (session_id, command_id) fails
      await expect(
        pool.query(
          `insert into game_session_events
             (session_id, seq, type, actor_user_id, actor_display_name, command_id, audience, payload)
           values ($1, 2, 'participant.ready_changed', $2, 'Aldo', $3, $4::jsonb, $5::jsonb)`,
          [session1Id, actorId, cmdId, publicAudience, samplePayload],
        ),
      ).rejects.toMatchObject({
        code: '23505',
        constraint: 'game_session_events_command_id_unique',
      });

      // Multiple NULL command_ids in the same session are allowed, and same seq in session 2 is allowed
      await pool.query(
        `insert into game_session_events
           (session_id, seq, type, actor_user_id, actor_display_name, command_id, audience, payload)
         values
           ($1, 2, 'session.paused', $2, 'Mestre S2', null, $4::jsonb, $5::jsonb),
           ($1, 3, 'session.resumed', $2, 'Mestre S2', null, $4::jsonb, $5::jsonb),
           ($3, 1, 'session.opened', $2, 'Mestre S2', $6, $4::jsonb, $5::jsonb)`,
        [session1Id, gmId, session2Id, publicAudience, samplePayload, cmdId],
      );

      // Deleting actor user sets actor_user_id = NULL without losing the event row
      await pool.query('delete from users where id = $1', [actorId]);
      const preserved = await pool.query<{
        actor_user_id: string | null;
        actor_display_name: string;
      }>(
        `select actor_user_id, actor_display_name from game_session_events
         where session_id = $1 and seq = 1`,
        [session1Id],
      );
      expect(preserved.rows[0]).toEqual({ actor_user_id: null, actor_display_name: 'Aldo' });

      // game_session_snapshots: CHECK constraints, UNIQUE (session_id, seq), partial UNIQUE opening
      const stateJson = JSON.stringify({ stateVersion: 1, lastSeq: 1 });
      await expect(
        pool.query(
          `insert into game_session_snapshots (session_id, seq, kind, state)
           values ($1, -1, 'opening', $2::jsonb)`,
          [session1Id, stateJson],
        ),
      ).rejects.toMatchObject({ code: '23514' });

      await expect(
        pool.query(
          `insert into game_session_snapshots (session_id, seq, kind, state)
           values ($1, 1, 'invalid', $2::jsonb)`,
          [session1Id, stateJson],
        ),
      ).rejects.toMatchObject({ code: '23514' });

      await expect(
        pool.query(
          `insert into game_session_snapshots (session_id, seq, kind, state_version, state)
           values ($1, 1, 'opening', 0, $2::jsonb)`,
          [session1Id, stateJson],
        ),
      ).rejects.toMatchObject({ code: '23514' });

      await pool.query(
        `insert into game_session_snapshots (session_id, seq, kind, state)
         values ($1, 1, 'opening', $2::jsonb)`,
        [session1Id, stateJson],
      );

      // Duplicate (session_id, seq) fails
      await expect(
        pool.query(
          `insert into game_session_snapshots (session_id, seq, kind, state)
           values ($1, 1, 'checkpoint', $2::jsonb)`,
          [session1Id, stateJson],
        ),
      ).rejects.toMatchObject({
        code: '23505',
        constraint: 'game_session_snapshots_session_seq_unique',
      });

      // Second 'opening' snapshot on the same session fails even at a different seq
      await expect(
        pool.query(
          `insert into game_session_snapshots (session_id, seq, kind, state)
           values ($1, 2, 'opening', $2::jsonb)`,
          [session1Id, stateJson],
        ),
      ).rejects.toMatchObject({
        code: '23505',
        constraint: 'game_session_snapshots_one_opening_idx',
      });

      // Multiple checkpoints and a closing snapshot at distinct seqs succeed
      await pool.query(
        `insert into game_session_snapshots (session_id, seq, kind, state)
         values
           ($1, 2, 'checkpoint', $2::jsonb),
           ($1, 3, 'checkpoint', $2::jsonb),
           ($1, 4, 'closing', $2::jsonb)`,
        [session1Id, stateJson],
      );
    });
  });
});
