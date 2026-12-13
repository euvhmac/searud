import { ReadyResponseSchema } from '@searud/shared';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createTestApp, request, type TestApp } from './test/app';
import { describeWithDatabase, useTestDatabase } from './test/db';

describeWithDatabase('the app with a real Postgres', () => {
  const testDb = useTestDatabase();
  let testApp: TestApp;

  beforeAll(async () => {
    testApp = await createTestApp({ database: testDb().database });
  });
  afterAll(async () => {
    await testApp.close();
  });

  it('GET /readyz answers 200 when the database answers select 1', async () => {
    const response = await request(testApp.app, { url: '/readyz' });

    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(ReadyResponseSchema.parse(response.json())).toEqual({ status: 'ready' });
  });

  it('GET /readyz answers 200 on any host, as the Cloud Run startup probe needs', async () => {
    const response = await testApp.app.inject({
      method: 'GET',
      url: '/readyz',
      headers: { host: '169.254.8.129:8080' },
    });

    expect(response.statusCode).toBe(200);
  });

  it('GET /healthz is unaffected by the database', async () => {
    const response = await request(testApp.app, { url: '/healthz' });

    expect(response.statusCode).toBe(200);
  });
});
