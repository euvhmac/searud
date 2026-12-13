import { sql } from 'drizzle-orm';
import { check, index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

// Tables fixed by the spec (2.6). The login table is `sessions`; the game sessions of the future
// will be `game_sessions` (DP-24). After changing this file run `pnpm --filter @searud/server
// run db:generate` and commit the new SQL under `drizzle/`: CI fails if it is out of date.
// Every migration must work with the previous app revision (expand, migrate, contract; DP-29).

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
