import { describe, expect, it } from 'vitest';
import { recordingDb } from '../test/recording';
import { isAllowed } from './repo';

// The statement `isAllowed` sends, checked without a database; `repo.int.test.ts` runs it in
// Postgres.

describe('isAllowed', () => {
  it('looks for the normalized address in allowed_emails', async () => {
    const { db, queries } = recordingDb([['dev@example.com']]);

    const allowed = await isAllowed(db, `  ${'dev@example.com'.toUpperCase()} \n`);

    expect(allowed).toBe(true);
    expect(queries).toHaveLength(1);
    expect(queries[0]?.sql).toBe(
      'select "email" from "allowed_emails" where "allowed_emails"."email" = $1 limit $2',
    );
    expect(queries[0]?.params).toEqual(['dev@example.com', 1]);
  });

  it('is false when the table has no such address', async () => {
    const { db } = recordingDb([]);

    expect(await isAllowed(db, 'stranger@example.com')).toBe(false);
  });
});
