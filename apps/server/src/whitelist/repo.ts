import { count, eq, inArray } from 'drizzle-orm';
import type { Executor, Orm } from '../db/client';
import { allowedEmails, sessions, users } from '../db/schema';
import { normalizeEmail } from './parse';

// The whitelist table (`allowed_emails`): the login reads it (`isAllowed`) and the whitelist CLI
// fills it (`syncAllowedEmails`, `listAllowedEmails`). The source of truth for the CLI is the text
// of the `searud-allowed-emails` secret (spec 2.5); this table is what it was last synced to.
// Everything here works on normalized addresses (trimmed, lowercase): a CHECK constraint refuses
// anything else, and `parseAllowedEmails` already returns them that way.

/**
 * Is this address on the whitelist? The comparison is exact on the normalized form (trimmed,
 * lowercase): the table only stores that form (a CHECK constraint enforces it), so an address in
 * capitals and the same one in lowercase are the same person, while `googlemail.com` and
 * `gmail.com` are two domains, however much the provider treats them alike (R19).
 */
export async function isAllowed(db: Executor, email: string): Promise<boolean> {
  const rows = await db
    .select({ email: allowedEmails.email })
    .from(allowedEmails)
    .where(eq(allowedEmails.email, normalizeEmail(email)))
    .limit(1);
  return rows.length > 0;
}

/** Every address on the whitelist, in alphabetical order. */
export async function listAllowedEmails(db: Executor): Promise<string[]> {
  const rows = await db
    .select({ email: allowedEmails.email })
    .from(allowedEmails)
    .orderBy(allowedEmails.email);
  return rows.map((row) => row.email);
}

export interface SyncOptions {
  /** Also take off the whitelist what left the list, and end the sessions of those people. */
  readonly prune: boolean;
  /** Work everything out and report it, but write nothing. */
  readonly dryRun: boolean;
}

/**
 * What a sync did, as counts only: an address never shows up in a report (it ends in the logs).
 * In a dry run the numbers are what the sync WOULD do.
 */
export interface SyncReport {
  /** Addresses of the list that were not on the whitelist yet. */
  readonly added: number;
  /** Addresses of the list that were already on the whitelist. */
  readonly existing: number;
  /** Addresses on the whitelist once the sync is done (those it does not touch included). */
  readonly total: number;
  /** With `prune`: addresses taken off the whitelist because they are no longer in the list. */
  readonly removed: number;
  /** With `prune`: login sessions deleted because the person was taken off the whitelist. */
  readonly revokedSessions: number;
}

/** What a sync has to do, worked out from what is on the whitelist and what the list says. */
export interface SyncPlan {
  /** In the list and not on the whitelist, in the order of the list. */
  readonly add: readonly string[];
  /** In the list and already on the whitelist (a count: it is all the report needs). */
  readonly existing: number;
  /** On the whitelist and not in the list, sorted; always empty without `prune`. */
  readonly remove: readonly string[];
}

/** Pure: `current` is the whitelist now, `wanted` the parsed list (normalized, no duplicates). */
export function planSync(
  current: readonly string[],
  wanted: readonly string[],
  prune: boolean,
): SyncPlan {
  const onWhitelist = new Set(current);
  const inList = new Set(wanted);
  const add = wanted.filter((email) => !onWhitelist.has(email));
  const remove = prune ? current.filter((email) => !inList.has(email)).sort() : [];
  return { add, existing: wanted.length - add.length, remove };
}

/** A subquery: the ids of the users whose e-mail is one of `emails`. */
function userIdsOf(db: Executor, emails: readonly string[]) {
  return db
    .select({ id: users.id })
    .from(users)
    .where(inArray(users.email, [...emails]));
}

/**
 * Brings the whitelist in line with `wanted` (spec 2.5): inserts what is new (`ON CONFLICT DO
 * NOTHING`, so a second sync is a no-op) and, with `prune`, removes what left the list and deletes
 * the login sessions of those people, so a person taken off cannot keep using an old cookie.
 * Their `users` row stays: it is history, and without the whitelist they cannot log in again.
 *
 * The reads and writes of a real run are ONE transaction: it either all happens or nothing does.
 * `wanted` must not be empty: refusing an empty list (which with `prune` would lock everyone out)
 * is the caller's job.
 */
export async function syncAllowedEmails(
  orm: Orm,
  wanted: readonly string[],
  options: SyncOptions,
): Promise<SyncReport> {
  const readWhitelist = async (db: Executor) =>
    (await db.select({ email: allowedEmails.email }).from(allowedEmails)).map((row) => row.email);

  if (options.dryRun) {
    const current = await readWhitelist(orm);
    const plan = planSync(current, wanted, options.prune);
    const revokedSessions = plan.remove.length === 0 ? 0 : await countSessionsOf(orm, plan.remove);
    return {
      added: plan.add.length,
      existing: plan.existing,
      total: current.length - plan.remove.length + plan.add.length,
      removed: plan.remove.length,
      revokedSessions,
    };
  }

  return await orm.transaction(async (tx) => {
    const current = await readWhitelist(tx);
    const plan = planSync(current, wanted, options.prune);

    const inserted =
      plan.add.length === 0
        ? []
        : await tx
            .insert(allowedEmails)
            .values(plan.add.map((email) => ({ email })))
            .onConflictDoNothing()
            .returning({ email: allowedEmails.email });

    let removed = 0;
    let revokedSessions = 0;
    if (plan.remove.length > 0) {
      // Sessions first: they are found through the users that still have the removed e-mail.
      const revoked = await tx
        .delete(sessions)
        .where(inArray(sessions.userId, userIdsOf(tx, plan.remove)))
        .returning({ id: sessions.id });
      revokedSessions = revoked.length;
      const gone = await tx
        .delete(allowedEmails)
        .where(inArray(allowedEmails.email, [...plan.remove]))
        .returning({ email: allowedEmails.email });
      removed = gone.length;
    }

    return {
      added: inserted.length,
      existing: plan.existing,
      total: current.length - removed + inserted.length,
      removed,
      revokedSessions,
    };
  });
}

async function countSessionsOf(db: Executor, emails: readonly string[]): Promise<number> {
  const [row] = await db
    .select({ sessions: count() })
    .from(sessions)
    .where(inArray(sessions.userId, userIdsOf(db, emails)));
  return row?.sessions ?? 0;
}
