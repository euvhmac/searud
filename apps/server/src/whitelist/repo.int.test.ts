import { beforeEach, describe, expect, it } from 'vitest';
import { createSession } from '../auth/session';
import { upsertUser } from '../auth/users';
import { allowedEmails, sessions, users } from '../db/schema';
import { describeWithDatabase, useTestDatabase } from '../test/db';
import { isAllowed, listAllowedEmails, syncAllowedEmails } from './repo';

// The whitelist functions against a real Postgres, with rows written the way the whitelist CLI
// writes them (lowercase: a CHECK constraint refuses anything else).

const NOW = new Date('2026-12-13T12:00:00.000Z');

describeWithDatabase('the whitelist in Postgres', () => {
  const testDb = useTestDatabase();
  const orm = () => testDb().database.orm;

  beforeEach(async () => {
    await testDb().database.pool.query('truncate table users, allowed_emails cascade');
  });

  const allow = async (...emails: string[]) => {
    await orm()
      .insert(allowedEmails)
      .values(emails.map((email) => ({ email })));
  };

  describe('isAllowed', () => {
    beforeEach(async () => {
      await allow('dev@example.com', 'friend@example.com');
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

  describe('listAllowedEmails', () => {
    it('lists the addresses in alphabetical order', async () => {
      await allow('z@example.com', 'a@example.com', 'm@example.com');

      expect(await listAllowedEmails(orm())).toEqual([
        'a@example.com',
        'm@example.com',
        'z@example.com',
      ]);
    });

    it('lists nothing for an empty whitelist', async () => {
      expect(await listAllowedEmails(orm())).toEqual([]);
    });
  });

  describe('syncAllowedEmails', () => {
    /** A person who logged in once and has `sessionCount` live sessions. */
    const personWithSessions = async (email: string, sessionCount: number) => {
      const user = await upsertUser(
        orm(),
        { googleSub: `sub-of-${email}`, email, name: null },
        NOW,
      );
      for (let index = 0; index < sessionCount; index += 1) {
        await createSession(orm(), user.id, NOW);
      }
      return user;
    };
    const sessionOwners = async () =>
      (await orm().select({ userId: sessions.userId }).from(sessions)).map((row) => row.userId);
    const userEmails = async () =>
      (await orm().select({ email: users.email }).from(users)).map((row) => row.email).sort();

    const sync = (wanted: string[], options: { prune?: boolean; dryRun?: boolean } = {}) =>
      syncAllowedEmails(orm(), wanted, { prune: false, dryRun: false, ...options });

    it('adds the addresses that are new and counts the ones that were already there', async () => {
      await allow('dev@example.com');

      const report = await sync(['dev@example.com', 'new@example.com']);

      expect(report).toEqual({ added: 1, existing: 1, total: 2, removed: 0, revokedSessions: 0 });
      expect(await listAllowedEmails(orm())).toEqual(['dev@example.com', 'new@example.com']);
    });

    it('fills an empty whitelist', async () => {
      const report = await sync(['dev@example.com', 'friend@example.com']);

      expect(report).toEqual({ added: 2, existing: 0, total: 2, removed: 0, revokedSessions: 0 });
    });

    it('is a no-op the second time', async () => {
      await sync(['dev@example.com', 'friend@example.com']);

      const again = await sync(['dev@example.com', 'friend@example.com']);

      expect(again).toEqual({ added: 0, existing: 2, total: 2, removed: 0, revokedSessions: 0 });
      expect(await listAllowedEmails(orm())).toHaveLength(2);
    });

    it('takes nobody off the whitelist without prune', async () => {
      await allow('dev@example.com', 'old@example.com');
      const old = await personWithSessions('old@example.com', 1);

      const report = await sync(['dev@example.com']);

      expect(report).toEqual({ added: 0, existing: 1, total: 2, removed: 0, revokedSessions: 0 });
      expect(await listAllowedEmails(orm())).toEqual(['dev@example.com', 'old@example.com']);
      expect(await sessionOwners()).toEqual([old.id]);
    });

    it('with prune, takes off who left the list and ends only their sessions', async () => {
      await allow('dev@example.com', 'gone@example.com', 'also.gone@example.com');
      const dev = await personWithSessions('dev@example.com', 2);
      await personWithSessions('gone@example.com', 2);
      await personWithSessions('also.gone@example.com', 1);

      const report = await sync(['dev@example.com', 'new@example.com'], { prune: true });

      expect(report).toEqual({ added: 1, existing: 1, total: 2, removed: 2, revokedSessions: 3 });
      expect(await listAllowedEmails(orm())).toEqual(['dev@example.com', 'new@example.com']);
      expect(await sessionOwners()).toEqual([dev.id, dev.id]);
      // The people stay as history; without the whitelist they just cannot log in again.
      expect(await userEmails()).toEqual([
        'also.gone@example.com',
        'dev@example.com',
        'gone@example.com',
      ]);
    });

    it('with prune, a removed address that never logged in has no sessions to end', async () => {
      await allow('dev@example.com', 'never.came@example.com');

      const report = await sync(['dev@example.com'], { prune: true });

      expect(report).toEqual({ added: 0, existing: 1, total: 1, removed: 1, revokedSessions: 0 });
    });

    it('a dry run reports what a real run would do and writes nothing', async () => {
      await allow('dev@example.com', 'gone@example.com');
      await personWithSessions('dev@example.com', 1);
      await personWithSessions('gone@example.com', 2);
      const wanted = ['dev@example.com', 'new@example.com'];

      const dry = await sync(wanted, { prune: true, dryRun: true });

      expect(dry).toEqual({ added: 1, existing: 1, total: 2, removed: 1, revokedSessions: 2 });
      expect(await listAllowedEmails(orm())).toEqual(['dev@example.com', 'gone@example.com']);
      expect(await sessionOwners()).toHaveLength(3);

      const real = await sync(wanted, { prune: true });
      expect(real).toEqual(dry);
    });
  });
});
