import { beforeEach, expect, it } from 'vitest';
import { allowedEmails } from '../db/schema';
import { describeWithDatabase, useTestDatabase } from '../test/db';
import { isAllowed } from './repo';

// `isAllowed` against a real Postgres, with rows written the way the whitelist CLI will write them
// (lowercase: a CHECK constraint refuses anything else).

describeWithDatabase('the whitelist in Postgres', () => {
  const testDb = useTestDatabase();
  const orm = () => testDb().database.orm;

  beforeEach(async () => {
    await testDb().database.pool.query('truncate table allowed_emails');
    await orm()
      .insert(allowedEmails)
      .values([{ email: 'dev@example.com' }, { email: 'friend@example.com' }]);
  });

  it('allows an address that is on the list', async () => {
    expect(await isAllowed(orm(), 'dev@example.com')).toBe(true);
    expect(await isAllowed(orm(), 'friend@example.com')).toBe(true);
  });

  it('compares the normalized form: letter case and spaces do not make another person', async () => {
    expect(await isAllowed(orm(), `  ${'dev@example.com'.toUpperCase()} `)).toBe(true);
  });

  it('turns away everyone else, including the same name at another domain', async () => {
    expect(await isAllowed(orm(), 'stranger@example.com')).toBe(false);
    expect(await isAllowed(orm(), 'dev@example.org')).toBe(false);
    expect(await isAllowed(orm(), 'dev@example.net')).toBe(false);
    expect(await isAllowed(orm(), 'dev+tag@example.com')).toBe(false);
  });

  it('does not treat the address as a pattern', async () => {
    expect(await isAllowed(orm(), '%@example.com')).toBe(false);
    expect(await isAllowed(orm(), "x' or '1'='1")).toBe(false);
    expect(await isAllowed(orm(), '')).toBe(false);
  });

  it('allows nobody when the list is empty', async () => {
    await testDb().database.pool.query('truncate table allowed_emails');

    expect(await isAllowed(orm(), 'dev@example.com')).toBe(false);
  });
});
