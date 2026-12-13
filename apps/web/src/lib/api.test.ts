import { describe, expect, it, vi } from 'vitest';
import { fetchMe, logout } from './api';

const user = {
  id: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
  email: 'baldo@example.com',
  name: 'Baldo',
};

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function stubFetch(outcome: Response | Error) {
  const fetchMock = vi.fn<typeof fetch>(async () => {
    if (outcome instanceof Error) {
      throw outcome;
    }
    return outcome;
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('fetchMe', () => {
  it('returns the user the server describes', async () => {
    const fetchMock = stubFetch(jsonResponse(200, { user }));

    await expect(fetchMe()).resolves.toEqual(user);

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/me');
  });

  it('accepts a user without a name', async () => {
    stubFetch(jsonResponse(200, { user: { ...user, name: null } }));

    await expect(fetchMe()).resolves.toEqual({ ...user, name: null });
  });

  it('maps 401 to "no session" (null)', async () => {
    stubFetch(jsonResponse(401, { error: 'unauthenticated' }));

    await expect(fetchMe()).resolves.toBeNull();
  });

  it('throws on any other failure status', async () => {
    stubFetch(jsonResponse(500, { error: 'internal' }));

    await expect(fetchMe()).rejects.toThrow('HTTP 500');
  });

  it('throws when the body is outside the contract', async () => {
    stubFetch(jsonResponse(200, { user: { id: 'not-a-uuid', email: 'not-an-email', name: 1 } }));

    await expect(fetchMe()).rejects.toThrow();
  });

  it('throws when the body is not JSON (a proxy answering with a page)', async () => {
    stubFetch(new Response('<!doctype html>', { status: 200 }));

    await expect(fetchMe()).rejects.toThrow();
  });

  it('lets a network failure through', async () => {
    stubFetch(new TypeError('Failed to fetch'));

    await expect(fetchMe()).rejects.toThrow('Failed to fetch');
  });
});

describe('logout', () => {
  it('posts to /auth/logout and accepts 204', async () => {
    const fetchMock = stubFetch(new Response(null, { status: 204 }));

    await expect(logout()).resolves.toBeUndefined();

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('/auth/logout');
    expect(init?.method).toBe('POST');
  });

  it('treats 401 as done: the session was already gone', async () => {
    stubFetch(jsonResponse(401, { error: 'unauthenticated' }));

    await expect(logout()).resolves.toBeUndefined();
  });

  it.each([403, 500])('throws on HTTP %i', async (status) => {
    stubFetch(jsonResponse(status, { error: 'nope' }));

    await expect(logout()).rejects.toThrow(`HTTP ${status}`);
  });
});
