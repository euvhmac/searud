import { ConfigError, type Env, loadJobConfig } from './config';
import { createDatabase } from './db/client';
import { runMigrations } from './db/migrate';
import { createBootstrapLogger, createLogger } from './logger';

// Entry point of the Cloud Run Job (and of the local CLI): `node dist/job.mjs <command>`.
// Commands: `migrate` (S0-12). S0-14 adds `whitelist sync|list`.
// Exit codes (spec 2.5): 0 = ok, 1 = the command failed, 2 = bad usage or invalid configuration.

export const EXIT_OK = 0;
export const EXIT_FAILED = 1;
export const EXIT_USAGE = 2;

type JobCommand = (args: readonly string[], env: Env) => Promise<number>;

/** Applies the pending database migrations. Needs only the database variables (no secrets). */
const migrateCommand: JobCommand = async (_args, env) => {
  const config = loadJobConfig(env);
  const logger = createLogger(config.logLevel);
  const database = createDatabase(config.database, logger);
  try {
    const startedAt = Date.now();
    await runMigrations(database, config.migrationsDir);
    logger.info({ durationMs: Date.now() - startedAt }, 'migrations applied');
    return EXIT_OK;
  } catch (error) {
    // A failed migration rolls back (Drizzle uses one transaction), so the schema stays intact.
    logger.error({ err: error }, 'migration failed');
    return EXIT_FAILED;
  } finally {
    await database.close().catch(() => undefined);
  }
};

// A Map, so that a name like 'constructor' is never mistaken for a command.
const COMMANDS: ReadonlyMap<string, JobCommand> = new Map([['migrate', migrateCommand]]);

/** Runs the command in `argv` (what follows the script name) and returns the exit code. */
export async function runJob(argv: readonly string[], env: Env = process.env): Promise<number> {
  const [name, ...args] = argv;
  const command = name === undefined ? undefined : COMMANDS.get(name);
  if (command === undefined) {
    const usage = `Usage: job <${[...COMMANDS.keys()].join('|')}>`;
    createBootstrapLogger(env).error(
      { command: name },
      name === undefined ? `no command given. ${usage}` : `unknown command. ${usage}`,
    );
    return EXIT_USAGE;
  }

  try {
    return await command(args, env);
  } catch (error) {
    if (error instanceof ConfigError) {
      // Names of the missing or invalid variables, never their values.
      createBootstrapLogger(env).fatal(error.message);
      return EXIT_USAGE;
    }
    createBootstrapLogger(env).fatal({ err: error }, 'job crashed');
    return EXIT_FAILED;
  }
}

// Only when this file is the entry point; tests import `runJob` without starting anything.
if (import.meta.main) {
  process.exitCode = await runJob(process.argv.slice(2));
}
