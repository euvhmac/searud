import type { Executor } from '../db/client';
import { users } from '../db/schema';
import type { SessionUser } from './session';

/** What the identity provider says about the person who just logged in. */
export interface LoginIdentity {
  /** The stable Google account id (`sub`): the e-mail may change, this does not. */
  readonly googleSub: string;
  /** Already normalized (trimmed, lowercase). */
  readonly email: string;
  readonly name: string | null;
}

/**
 * Creates the user, or updates the one that has this Google account (spec 2.4, step 4): the
 * e-mail and the name follow Google, `last_login_at` is now. One statement, so two logins of the
 * same new person at once cannot create two rows.
 */
export async function upsertUser(
  db: Executor,
  identity: LoginIdentity,
  now: Date,
): Promise<SessionUser> {
  const { googleSub, email, name } = identity;
  const [user] = await db
    .insert(users)
    .values({ googleSub, email, name, lastLoginAt: now })
    .onConflictDoUpdate({ target: users.googleSub, set: { email, name, lastLoginAt: now } })
    .returning({ id: users.id, email: users.email, name: users.name });
  if (user === undefined) throw new Error('the user upsert returned no row');
  return user;
}
