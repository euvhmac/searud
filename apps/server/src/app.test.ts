import { afterEach, describe, expect, it } from 'vitest';
import { createTestApp, request, TEST_VERSION, type TestApp } from './test/app';

let testApp: TestApp | undefined;
afterEach(async () => {
  await testApp?.close();
  testApp = undefined;
});

describe('request logging', () => {
  it('logs each request as Cloud Logging JSON, with the response status and time', async () => {
    testApp = await createTestApp();

    await request(testApp.app, { url: '/healthz' });

    const logs = testApp.logs();
    const incoming = logs.find((line) => line.message === 'incoming request');
    const completed = logs.find((line) => line.message === 'request completed');
    expect(incoming).toMatchObject({
      severity: 'INFO',
      req: { method: 'GET', url: '/healthz', host: 'searud.example.com' },
    });
    expect(completed).toMatchObject({ severity: 'INFO', res: { statusCode: 200 } });
    expect(typeof completed?.responseTime).toBe('number');
  });

  it('never logs the code and state that Google puts in the /auth/callback query', async () => {
    testApp = await createTestApp();

    await request(testApp.app, {
      url: '/auth/callback?code=4%2F0AVeryRealAuthCode&state=a-real-state-value&scope=openid',
    });

    const logged = testApp.logLines.join('');
    expect(logged).toContain('/auth/callback');
    expect(logged).not.toContain('VeryRealAuthCode');
    expect(logged).not.toContain('a-real-state-value');
    expect(logged).not.toContain('state=');
  });

  it('never logs cookies or the authorization header', async () => {
    testApp = await createTestApp();

    await request(testApp.app, {
      url: '/healthz',
      headers: { cookie: '__Host-searud_sid=a-session-token', authorization: 'Bearer a-jwt' },
    });

    const logged = testApp.logLines.join('');
    expect(logged).not.toContain('a-session-token');
    expect(logged).not.toContain('a-jwt');
  });
});

describe('the app as a whole', () => {
  it('answers the health check of a bare app (no SPA, database down)', async () => {
    testApp = await createTestApp();

    const response = await request(testApp.app, { url: '/healthz' });

    expect(response.json()).toEqual({ status: 'ok', version: TEST_VERSION });
  });
});
