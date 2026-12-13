import { defineConfig } from 'drizzle-kit';

// Only used by `drizzle-kit generate`, which reads the schema and needs no database. Migrations
// are applied by the code (`src/db/migrate.ts`), never by `drizzle-kit migrate`.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
});
