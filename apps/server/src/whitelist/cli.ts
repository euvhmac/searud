import type { Database } from '../db/client';
import { EXIT_FAILED, EXIT_OK, EXIT_USAGE } from '../exit-codes';
import type { AppLogger } from '../logger';
import { maskEmail, parseAllowedEmails } from './parse';
import { listAllowedEmails, syncAllowedEmails } from './repo';

// The whitelist commands of the job (spec 2.5), run by the owner on the Cloud Run Job or locally:
//   job whitelist sync [--prune] [--dry-run]   brings the table in line with ALLOWED_EMAILS
//   job whitelist list                         counts the addresses and shows them masked
//
// What they print goes to the logs (JSON lines with a Cloud Logging severity, like every other
// line of the job) and is only ever COUNTS and MASKED addresses. A bad entry of ALLOWED_EMAILS is
// reported by its line number, never by its text: the text is somebody's address.

export const WHITELIST_USAGE = 'Usage: job whitelist <sync [--prune] [--dry-run] | list>';

export type WhitelistRequest =
  | { readonly command: 'sync'; readonly prune: boolean; readonly dryRun: boolean }
  | { readonly command: 'list' };

const SYNC_FLAGS: ReadonlySet<string> = new Set(['--prune', '--dry-run']);

/**
 * Reads what follows `job whitelist`. Strict on purpose: an unknown word or flag is a usage error
 * (undefined), so `--prunee` can never be mistaken for "no prune" and quietly do less than asked,
 * or worse, the opposite.
 */
export function parseWhitelistArgs(args: readonly string[]): WhitelistRequest | undefined {
  const [command, ...flags] = args;
  if (command === 'list') return flags.length === 0 ? { command } : undefined;
  if (command !== 'sync' || !flags.every((flag) => SYNC_FLAGS.has(flag))) return undefined;
  return { command, prune: flags.includes('--prune'), dryRun: flags.includes('--dry-run') };
}

export interface WhitelistDeps {
  readonly database: Database;
  readonly logger: AppLogger;
  /** The raw text of `ALLOWED_EMAILS`; only `sync` reads it. */
  readonly allowedEmails: string | undefined;
}

/** Runs the request and returns the exit code (see `exit-codes.ts`). */
export async function runWhitelist(
  request: WhitelistRequest,
  deps: WhitelistDeps,
): Promise<number> {
  try {
    return request.command === 'list' ? await list(deps) : await sync(request, deps);
  } catch (error) {
    // The logger's error serializer cuts the values of a failed query and masks any e-mail left.
    deps.logger.error({ err: error }, `whitelist ${request.command} failed`);
    return EXIT_FAILED;
  }
}

async function list({ database, logger }: WhitelistDeps): Promise<number> {
  const emails = await listAllowedEmails(database.orm);
  logger.info({ count: emails.length, emails: emails.map(maskEmail) }, 'whitelist listed');
  return EXIT_OK;
}

async function sync(
  request: Extract<WhitelistRequest, { command: 'sync' }>,
  { database, logger, allowedEmails }: WhitelistDeps,
): Promise<number> {
  const { prune, dryRun } = request;
  if (allowedEmails === undefined) {
    // `loadJobConfig` already requires it; this is only here so the type is honest.
    logger.error('ALLOWED_EMAILS is not set');
    return EXIT_USAGE;
  }

  const parsed = parseAllowedEmails(allowedEmails);
  if (!parsed.ok) {
    logger.error(
      { lines: parsed.invalidLines },
      'ALLOWED_EMAILS has invalid entries (line numbers only); nothing was changed',
    );
    return EXIT_USAGE;
  }
  // An empty list is almost certainly a mistake (a wrong secret version, an editor that saved an
  // empty file), and with --prune it would lock everyone out. Nothing legitimate syncs it.
  if (parsed.emails.length === 0) {
    logger.error('ALLOWED_EMAILS has no addresses (empty or only comments); nothing was changed');
    return EXIT_USAGE;
  }

  const report = await syncAllowedEmails(database.orm, parsed.emails, { prune, dryRun });
  logger.info(
    { ...report, prune, dryRun },
    dryRun ? 'whitelist sync (dry run: nothing was written)' : 'whitelist synced',
  );
  return EXIT_OK;
}
