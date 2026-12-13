import { eq } from 'drizzle-orm';
import type { Executor } from '../db/client';
import { allowedEmails } from '../db/schema';
import { normalizeEmail } from './parse';

// Reads of the whitelist (`allowed_emails`). The CLI that fills the table (`sync`, `list`,
// `--prune`) comes with S0-14 and adds its functions here.

/**
 * Is this address on the whitelist? The comparison is exact on the normalized form (trimmed,
 * lowercase): the table only stores that form (a CHECK constraint enforces it), so `Dev@X.com`
 * and `dev@x.com` are the same person, while `googlemail.com` and `gmail.com` are not (R19).
 */
export async function isAllowed(db: Executor, email: string): Promise<boolean> {
  const rows = await db
    .select({ email: allowedEmails.email })
    .from(allowedEmails)
    .where(eq(allowedEmails.email, normalizeEmail(email)))
    .limit(1);
  return rows.length > 0;
}
