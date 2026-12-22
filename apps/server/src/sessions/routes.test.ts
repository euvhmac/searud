import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ApiErrorSchema } from '@searud/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, request, type TestApp } from '../test/app';

const SAMPLE_SESSION_ID = '11111111-1111-4111-8111-111111111111';

describe('GET /api/sessions/:sessionId (unit)', () => {
  let testApp: TestApp;

  beforeEach(async () => {
    testApp = await createTestApp();
  });

  afterEach(async () => {
    await testApp.close();
  });

  it('rejects unauthenticated requests with 401 and Cache-Control: no-store', async () => {
    const response = await request(testApp.app, {
      url: `/api/sessions/${SAMPLE_SESSION_ID}`,
    });

    expect(response.statusCode).toBe(401);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(ApiErrorSchema.parse(response.json())).toEqual({ error: 'unauthenticated' });
  });

  it('enforces append-only invariant: sessions/repo.ts never updates or deletes game_session_events', () => {
    const repoPath = fileURLToPath(new URL('./repo.ts', import.meta.url));
    const source = readFileSync(repoPath, 'utf8');

    expect(source).not.toMatch(/\.update\(\s*gameSessionEvents\s*\)/);
    expect(source).not.toMatch(/\.delete\(\s*gameSessionEvents\s*\)/);
    expect(source).not.toMatch(/\b(update|delete\s+from)\s+game_session_events\b/i);
  });
});
