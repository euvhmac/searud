import type { AuthoritativeSessionState, EventAudience } from '@searud/shared';
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

// Tables fixed by the specs (S0 2.6, S1 3, S2 3). The login table is `sessions`; the game sessions
// table is `game_sessions` (S0 DP-24). After changing this file run `pnpm --filter @searud/server
// run db:generate` and commit the new SQL under `drizzle/`: CI fails if it is out of date.
// Every migration must work with the previous app revision (expand, migrate, contract; S0 DP-29).

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  googleSub: text('google_sub').notNull().unique(),
  email: text('email').notNull(), // lowercased
  name: text('name'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
});

export const sessions = pgTable(
  'sessions',
  {
    id: text('id').primaryKey(), // hex SHA-256 of the cookie token, never the token itself
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('sessions_user_id_idx').on(t.userId),
    index('sessions_expires_at_idx').on(t.expiresAt),
  ],
);

export const allowedEmails = pgTable(
  'allowed_emails',
  {
    email: text('email').primaryKey(), // lowercased
    addedAt: timestamp('added_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check('allowed_emails_lowercase', sql`${t.email} = lower(${t.email})`)],
);

export const userPreferences = pgTable(
  'user_preferences',
  {
    userId: uuid('user_id')
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    masterVolume: integer('master_volume').notNull().default(80),
    sfxVolume: integer('sfx_volume').notNull().default(80),
    musicVolume: integer('music_volume').notNull().default(60),
    muted: boolean('muted').notNull().default(false),
    graphicsQuality: text('graphics_quality').notNull().default('high'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('user_preferences_master_volume_range', sql`${t.masterVolume} between 0 and 100`),
    check('user_preferences_sfx_volume_range', sql`${t.sfxVolume} between 0 and 100`),
    check('user_preferences_music_volume_range', sql`${t.musicVolume} between 0 and 100`),
    check(
      'user_preferences_graphics_quality_valid',
      sql`${t.graphicsQuality} in ('low', 'medium', 'high')`,
    ),
  ],
);

export const campaigns = pgTable(
  'campaigns',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    ruleset: text('ruleset').notNull(),
    rulesetSettings: jsonb('ruleset_settings')
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    rulesetLocked: boolean('ruleset_locked').notNull().default(false),
    gmUserId: uuid('gm_user_id')
      .notNull()
      .references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('campaigns_name_length', sql`char_length(${t.name}) between 2 and 80`),
    check('campaigns_ruleset_valid', sql`${t.ruleset} in ('sotdl', 'free')`),
  ],
);

export const campaignMembers = pgTable(
  'campaign_members',
  {
    campaignId: uuid('campaign_id')
      .notNull()
      .references(() => campaigns.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: text('role').notNull(),
    status: text('status').notNull().default('active'),
    joinedAt: timestamp('joined_at', { withTimezone: true }).notNull().defaultNow(),
    leftAt: timestamp('left_at', { withTimezone: true }),
  },
  (t) => [
    primaryKey({ columns: [t.campaignId, t.userId] }),
    index('campaign_members_user_status_idx').on(t.userId, t.status),
    check('campaign_members_role_valid', sql`${t.role} in ('gm', 'player')`),
    check('campaign_members_status_valid', sql`${t.status} in ('active', 'left')`),
  ],
);

export const campaignInvites = pgTable(
  'campaign_invites',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    campaignId: uuid('campaign_id')
      .notNull()
      .references(() => campaigns.id, { onDelete: 'cascade' }),
    invitedByUserId: uuid('invited_by_user_id')
      .notNull()
      .references(() => users.id),
    email: text('email').notNull(),
    status: text('status').notNull().default('pending'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    respondedAt: timestamp('responded_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('campaign_invites_pending_unique')
      .on(t.campaignId, t.email)
      .where(sql`${t.status} = 'pending'`),
    index('campaign_invites_email_status_idx').on(t.email, t.status),
    check('campaign_invites_email_lowercase', sql`${t.email} = lower(${t.email})`),
    check(
      'campaign_invites_status_valid',
      sql`${t.status} in ('pending', 'accepted', 'declined', 'revoked')`,
    ),
  ],
);

export const campaignInviteLinks = pgTable(
  'campaign_invite_links',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    campaignId: uuid('campaign_id')
      .notNull()
      .references(() => campaigns.id, { onDelete: 'cascade' }),
    createdByUserId: uuid('created_by_user_id')
      .notNull()
      .references(() => users.id),
    code: text('code').notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('campaign_invite_links_campaign_revoked_idx').on(t.campaignId, t.revokedAt),
    uniqueIndex('campaign_invite_links_one_active_idx')
      .on(t.campaignId)
      .where(sql`${t.revokedAt} is null`),
  ],
);

export const gameSessions = pgTable(
  'game_sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    campaignId: uuid('campaign_id')
      .notNull()
      .references(() => campaigns.id, { onDelete: 'cascade' }),
    number: integer('number').notNull(),
    title: text('title').notNull().default(''),
    status: text('status').notNull().default('prepared'),
    scheduledFor: timestamp('scheduled_for', { withTimezone: true }),
    entryOpenedAt: timestamp('entry_opened_at', { withTimezone: true }),
    startedAt: timestamp('started_at', { withTimezone: true }),
    pausedAt: timestamp('paused_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    lastSeq: integer('last_seq').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('game_sessions_campaign_number_unique').on(t.campaignId, t.number),
    uniqueIndex('game_sessions_one_prepared_idx')
      .on(t.campaignId)
      .where(sql`${t.status} = 'prepared'`),
    uniqueIndex('game_sessions_one_open_idx')
      .on(t.campaignId)
      .where(sql`${t.status} in ('prepared', 'live', 'paused')`),
    index('game_sessions_live_idx').on(t.id).where(sql`${t.status} = 'live'`),
    check('game_sessions_number_positive', sql`${t.number} >= 1`),
    check(
      'game_sessions_status_valid',
      sql`${t.status} in ('prepared', 'live', 'paused', 'completed')`,
    ),
    check('game_sessions_last_seq_non_negative', sql`${t.lastSeq} >= 0`),
  ],
);

export const gameSessionEvents = pgTable(
  'game_session_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sessionId: uuid('session_id')
      .notNull()
      .references(() => gameSessions.id, { onDelete: 'cascade' }),
    seq: integer('seq').notNull(),
    type: text('type').notNull(),
    actorUserId: uuid('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    actorDisplayName: text('actor_display_name').notNull(),
    commandId: uuid('command_id'),
    audience: jsonb('audience').$type<EventAudience>().notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('game_session_events_session_seq_unique').on(t.sessionId, t.seq),
    uniqueIndex('game_session_events_command_id_unique')
      .on(t.sessionId, t.commandId)
      .where(sql`${t.commandId} is not null`),
    check('game_session_events_seq_positive', sql`${t.seq} >= 1`),
  ],
);

export const gameSessionSnapshots = pgTable(
  'game_session_snapshots',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sessionId: uuid('session_id')
      .notNull()
      .references(() => gameSessions.id, { onDelete: 'cascade' }),
    seq: integer('seq').notNull(),
    kind: text('kind').notNull(),
    stateVersion: integer('state_version').notNull().default(1),
    state: jsonb('state').$type<AuthoritativeSessionState>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('game_session_snapshots_session_seq_unique').on(t.sessionId, t.seq),
    uniqueIndex('game_session_snapshots_one_opening_idx')
      .on(t.sessionId)
      .where(sql`${t.kind} = 'opening'`),
    check('game_session_snapshots_seq_non_negative', sql`${t.seq} >= 0`),
    check(
      'game_session_snapshots_kind_valid',
      sql`${t.kind} in ('opening', 'checkpoint', 'closing')`,
    ),
    check('game_session_snapshots_state_version_positive', sql`${t.stateVersion} >= 1`),
  ],
);
