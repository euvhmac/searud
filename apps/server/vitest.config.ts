import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { defineProject } from 'vitest/config';

// The integration tests (`*.int.test.ts`) need Postgres through DATABASE_URL (spec 1.6). CI sets
// it. Locally it comes from the root `.env`, the file the server itself reads, so that
// `pnpm db:up` followed by `pnpm test` runs them. Without either, they are skipped.
function databaseUrlFromEnvFile(): string | undefined {
  const envFile = new URL('../../.env', import.meta.url);
  if (!existsSync(envFile)) return undefined;
  return parseEnv(readFileSync(envFile, 'utf8')).DATABASE_URL;
}

const databaseUrl = process.env.DATABASE_URL || databaseUrlFromEnvFile();

export default defineProject({
  test: {
    name: 'server',
    environment: 'node',
    include: ['src/**/*.test.ts'],
    env: databaseUrl ? { DATABASE_URL: databaseUrl } : {},
  },
});
