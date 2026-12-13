import { createRemoteJWKSet } from 'jose';
import { buildApp } from './app';
import { createGoogleOidcClient } from './auth/oidc';
import { ConfigError, loadServerConfig, type ServerConfig } from './config';
import { createDatabase } from './db/client';
import { GOOGLE_JWKS_URL } from './internal/live-sessions';
import { createBootstrapLogger, createLogger } from './logger';
import { installShutdownHandlers } from './shutdown';

// Entry point of the service: validate the configuration, connect, listen. It does not apply
// migrations: the deploy runs the Cloud Run Job (`node dist/job.mjs migrate`) before it switches
// revisions, and locally `pnpm --filter @searud/server job migrate` does the same.

async function main(): Promise<void> {
  let config: ServerConfig;
  try {
    config = loadServerConfig();
  } catch (error) {
    if (error instanceof ConfigError) {
      // Names of the missing or invalid variables, never their values.
      createBootstrapLogger(process.env).fatal(error.message);
      process.exitCode = 1;
      return;
    }
    throw error;
  }

  const logger = createLogger(config.logLevel);
  const database = createDatabase(config.database, logger);
  try {
    // Makes no request yet: Google's discovery document is read at the first login.
    const oidc = createGoogleOidcClient({
      clientId: config.google.clientId,
      clientSecret: config.google.clientSecret,
      redirectUri: `${config.publicUrl}/auth/callback`,
    });
    // Makes no request either: Google's keys are fetched (and cached) the first time a deploy
    // asks /internal/live-sessions.
    const jwks = createRemoteJWKSet(new URL(GOOGLE_JWKS_URL));
    const app = await buildApp({ config, database, logger, oidc, jwks });
    installShutdownHandlers({ app, database, logger });
    // 0.0.0.0, not localhost: inside Cloud Run the container is reached from outside.
    await app.listen({ host: '0.0.0.0', port: config.port });
  } catch (error) {
    logger.fatal({ err: error }, 'failed to start');
    await database.close().catch(() => undefined);
    process.exitCode = 1;
  }
}

await main();
