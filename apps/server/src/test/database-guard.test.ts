import { describe, expect, it } from 'vitest';

// Spec 1.6: integration tests are skipped locally when there is no database, but in CI that would
// turn a missing Postgres into a green build. So in CI the missing variable is a failure.
describe('integration database', () => {
  it('is configured when running in CI', () => {
    if (!process.env.CI) return;

    expect(
      process.env.DATABASE_URL,
      'DATABASE_URL must be set in CI: the integration tests need a real Postgres',
    ).toBeTruthy();
  });
});
