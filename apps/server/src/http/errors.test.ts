import { ApiErrorSchema } from '@searud/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { createTestApp, request, TEST_PUBLIC_URL, type TestApp } from '../test/app';
import { errorCodeForStatus } from './errors';

let testApp: TestApp | undefined;
afterEach(async () => {
  await testApp?.close();
  testApp = undefined;
});

/** An app with throw-away routes that fail in different ways. */
async function startAppWithBrokenRoutes(): Promise<TestApp> {
  testApp = await createTestApp();
  const { app } = testApp;
  app.get('/boom', async () => {
    throw new Error('SELECT secret FROM users failed at /var/lib/postgres: password=hunter2');
  });
  app.get('/teapot', async () => {
    throw Object.assign(new Error('short and stout'), { statusCode: 418 });
  });
  app.post('/echo', async (req) => req.body);
  return testApp;
}

describe('error answers', () => {
  it('answers an unexpected failure with a generic 500 and logs the details', async () => {
    const { app, logs } = await startAppWithBrokenRoutes();

    const response = await request(app, { url: '/boom' });

    expect(response.statusCode).toBe(500);
    expect(response.headers['content-type']).toContain('application/json');
    expect(ApiErrorSchema.parse(response.json())).toEqual({ error: 'internal_server_error' });
    // Nothing of the real message reaches the client...
    expect(response.body).not.toContain('SELECT');
    expect(response.body).not.toContain('hunter2');
    // ...but it is in the logs, as a Cloud Logging ERROR.
    const failure = logs().find((line) => line.message === 'request failed');
    expect(failure?.severity).toBe('ERROR');
    expect(JSON.stringify(failure?.err)).toContain('SELECT secret FROM users');
  });

  it('keeps the message of a client error (4xx)', async () => {
    const { app } = await startAppWithBrokenRoutes();

    const response = await request(app, { url: '/teapot' });

    expect(response.statusCode).toBe(418);
    expect(ApiErrorSchema.parse(response.json())).toEqual({
      error: 'i_m_a_teapot',
      message: 'short and stout',
    });
  });

  it('answers malformed JSON with 400 and an ApiError body', async () => {
    const { app } = await startAppWithBrokenRoutes();

    const response = await request(app, {
      method: 'POST',
      url: '/echo',
      // A POST from our own page: without this Origin the CSRF check would answer first.
      headers: { 'content-type': 'application/json', origin: TEST_PUBLIC_URL },
      payload: '{"broken":',
    });

    expect(response.statusCode).toBe(400);
    const body = ApiErrorSchema.parse(response.json());
    expect(body.error).toBe('bad_request');
    expect(body.message).toBeTruthy();
  });

  it('answers an unsupported content type with 415', async () => {
    const { app } = await startAppWithBrokenRoutes();

    const response = await request(app, {
      method: 'POST',
      url: '/echo',
      headers: { 'content-type': 'application/x-weird', origin: TEST_PUBLIC_URL },
      payload: 'x',
    });

    expect(response.statusCode).toBe(415);
    expect(ApiErrorSchema.parse(response.json()).error).toBe('unsupported_media_type');
  });

  it('answers a missing route with the JSON 404 of the not-found handler', async () => {
    const { app } = await startAppWithBrokenRoutes();

    const response = await request(app, { url: '/nothing-here' });

    expect(response.statusCode).toBe(404);
    expect(ApiErrorSchema.parse(response.json())).toEqual({ error: 'not_found' });
  });
});

describe('errorCodeForStatus', () => {
  it('turns the status text into a snake_case code', () => {
    expect(errorCodeForStatus(400)).toBe('bad_request');
    expect(errorCodeForStatus(401)).toBe('unauthorized');
    expect(errorCodeForStatus(403)).toBe('forbidden');
    expect(errorCodeForStatus(404)).toBe('not_found');
    expect(errorCodeForStatus(500)).toBe('internal_server_error');
    expect(errorCodeForStatus(503)).toBe('service_unavailable');
    expect(errorCodeForStatus(599)).toBe('error');
  });
});
