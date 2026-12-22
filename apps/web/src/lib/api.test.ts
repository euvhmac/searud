import {
  type CampaignDetail,
  DEFAULT_FREE_SETTINGS,
  DEFAULT_SOTDL_SETTINGS,
  DEFAULT_USER_PREFERENCES,
  type GameSessionSummary,
  type InviteLink,
  type InviteLinkPreview,
  type SessionBootstrapResponse,
} from '@searud/shared';
import { describe, expect, it, vi } from 'vitest';
import {
  ApiRequestError,
  acceptEmailInvite,
  acceptInviteLink,
  apiFetchVoid,
  createCampaign,
  createInviteLink,
  declineEmailInvite,
  fetchCampaignDetail,
  fetchCampaigns,
  fetchInviteLinkPreview,
  fetchMe,
  fetchNotifications,
  fetchPreferences,
  fetchSessionBootstrap,
  leaveCampaign,
  logout,
  revokeEmailInvite,
  revokeInviteLink,
  savePreferences,
  scheduleSession,
  sendEmailInvite,
  updateCampaign,
  updateSession,
} from './api';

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

describe('S1 API helpers (preferences, notifications and ApiRequestError)', () => {
  it('fetches and parses user preferences via GET /api/preferences', async () => {
    const fetchMock = stubFetch(
      jsonResponse(200, {
        masterVolume: 70,
        sfxVolume: 65,
        musicVolume: 40,
        muted: true,
        graphicsQuality: 'medium',
      }),
    );

    const prefs = await fetchPreferences();

    expect(prefs).toEqual({
      masterVolume: 70,
      sfxVolume: 65,
      musicVolume: 40,
      muted: true,
      graphicsQuality: 'medium',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('/api/preferences');
    expect(init?.method).toBe('GET');
    expect(new Headers(init?.headers).get('Accept')).toBe('application/json');
  });

  it('sends JSON body via PUT /api/preferences and returns validated preferences', async () => {
    const payload = { ...DEFAULT_USER_PREFERENCES, graphicsQuality: 'low' as const, muted: true };
    const fetchMock = stubFetch(jsonResponse(200, payload));

    const saved = await savePreferences(payload);

    expect(saved).toEqual(payload);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('/api/preferences');
    expect(init?.method).toBe('PUT');
    expect(new Headers(init?.headers).get('Content-Type')).toBe('application/json');
    expect(init?.body).toBe(JSON.stringify(payload));
  });

  it('fetches and validates pending notifications via GET /api/notifications', async () => {
    const invite = {
      id: '11111111-1111-4111-8111-111111111111',
      campaignId: '22222222-2222-4222-8222-222222222222',
      campaignName: 'Sombras de Rûl',
      ruleset: 'sotdl' as const,
      gmDisplayName: 'Mestre',
      createdAt: '2026-12-14T18:00:00.000Z',
    };
    stubFetch(jsonResponse(200, { invites: [invite] }));

    const result = await fetchNotifications();

    expect(result.invites).toEqual([invite]);
  });

  it('throws ApiRequestError with server error code and message when response follows ApiErrorSchema', async () => {
    stubFetch(jsonResponse(400, { error: 'bad_request', message: 'Invalid preferences payload' }));

    await expect(savePreferences(DEFAULT_USER_PREFERENCES)).rejects.toMatchObject({
      name: 'ApiRequestError',
      status: 400,
      code: 'bad_request',
      serverMessage: 'Invalid preferences payload',
      message: 'Invalid preferences payload',
    });
  });

  it('throws ApiRequestError with http_error fallback when error response is non-JSON', async () => {
    stubFetch(new Response('Bad Gateway', { status: 502 }));

    try {
      await fetchPreferences();
      expect.unreachable('should have thrown');
    } catch (error) {
      expect(error).toBeInstanceOf(ApiRequestError);
      const apiError = error as ApiRequestError;
      expect(apiError.status).toBe(502);
      expect(apiError.code).toBe('http_error');
      expect(apiError.serverMessage).toBeUndefined();
    }
  });

  it('supports void 204 responses via apiFetchVoid and throws structured errors on failure', async () => {
    stubFetch(new Response(null, { status: 204 }));
    await expect(apiFetchVoid('/api/test', { method: 'DELETE' })).resolves.toBeUndefined();

    stubFetch(jsonResponse(404, { error: 'not_found' }));
    await expect(apiFetchVoid('/api/test', { method: 'DELETE' })).rejects.toMatchObject({
      status: 404,
      code: 'not_found',
    });
  });

  it('fetches and validates active campaigns via GET /api/campaigns', async () => {
    const payload = {
      campaigns: [
        {
          id: '22222222-2222-4222-8222-222222222222',
          name: 'Sombras no Vale',
          description: 'Mesa semanal de exploração.',
          ruleset: 'sotdl' as const,
          role: 'gm' as const,
          memberCount: 4,
          nextSession: {
            id: '33333333-3333-4333-8333-333333333333',
            number: 1,
            title: 'A Encruzilhada',
            status: 'prepared' as const,
            scheduledFor: '2026-12-20T22:00:00.000Z',
            entryOpenedAt: null,
          },
          createdAt: '2026-12-14T18:00:00.000Z',
        },
        {
          id: '44444444-4444-4444-8444-444444444444',
          name: 'Crônicas do Porto',
          description: '',
          ruleset: 'free' as const,
          role: 'player' as const,
          memberCount: 2,
          nextSession: null,
          createdAt: '2026-12-10T18:00:00.000Z',
        },
      ],
    };
    const fetchMock = stubFetch(jsonResponse(200, payload));

    const result = await fetchCampaigns();

    expect(result).toEqual(payload);
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('/api/campaigns');
    expect(init?.method).toBe('GET');
    expect(new Headers(init?.headers).get('Accept')).toBe('application/json');
  });

  it('throws when GET /api/campaigns returns an invalid contract payload', async () => {
    stubFetch(jsonResponse(200, { campaigns: [{ id: 'not-a-uuid' }] }));

    await expect(fetchCampaigns()).rejects.toThrow();
  });

  it('creates a SotDL campaign via POST /api/campaigns and returns validated detail', async () => {
    const input = {
      name: 'Cinzas da Torre',
      description: 'Campanha inicial.',
      ruleset: 'sotdl' as const,
      rulesetSettings: { ...DEFAULT_SOTDL_SETTINGS, startingLevel: 1 },
    };
    const created = {
      id: '55555555-5555-4555-8555-555555555555',
      name: input.name,
      description: input.description,
      ruleset: 'sotdl' as const,
      rulesetSettings: input.rulesetSettings,
      rulesetLocked: false,
      role: 'gm' as const,
      memberCount: 1,
      nextSession: null,
      createdAt: '2026-12-14T19:00:00.000Z',
      members: [
        {
          userId: user.id,
          displayName: 'Baldo',
          role: 'gm' as const,
          joinedAt: '2026-12-14T19:00:00.000Z',
          email: user.email,
        },
      ],
      completedSessions: [],
      pendingInvites: [],
      activeInviteLink: null,
    };
    const fetchMock = stubFetch(jsonResponse(201, created));

    const detail = await createCampaign(input);

    expect(detail).toEqual(created);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('/api/campaigns');
    expect(init?.method).toBe('POST');
    expect(new Headers(init?.headers).get('Content-Type')).toBe('application/json');
    expect(init?.body).toBe(JSON.stringify(input));
  });

  it('creates a Free campaign via POST /api/campaigns and throws ApiRequestError on 400', async () => {
    const input = {
      name: 'Mesa Livre',
      description: '',
      ruleset: 'free' as const,
      rulesetSettings: { ...DEFAULT_FREE_SETTINGS, allowPlayerFreeRolls: false },
    };
    const created = {
      id: '66666666-6666-4666-8666-666666666666',
      name: input.name,
      description: '',
      ruleset: 'free' as const,
      rulesetSettings: input.rulesetSettings,
      rulesetLocked: false,
      role: 'gm' as const,
      memberCount: 1,
      nextSession: null,
      createdAt: '2026-12-14T19:00:00.000Z',
      members: [
        {
          userId: user.id,
          displayName: 'Baldo',
          role: 'gm' as const,
          joinedAt: '2026-12-14T19:00:00.000Z',
        },
      ],
      completedSessions: [],
    };
    stubFetch(jsonResponse(201, created));

    await expect(createCampaign(input)).resolves.toEqual(created);

    stubFetch(jsonResponse(400, { error: 'bad_request', message: 'Invalid campaign payload' }));
    await expect(createCampaign(input)).rejects.toMatchObject({
      name: 'ApiRequestError',
      status: 400,
      code: 'bad_request',
    });
  });
});

describe('S1-09 API helpers (campaign detail, sessions, invites and invite links)', () => {
  const campaignId = '22222222-2222-4222-8222-222222222222';
  const sessionId = '33333333-3333-4333-8333-333333333333';
  const inviteId = '44444444-4444-4444-8444-444444444444';
  const linkCode = 'AbCdEfGhIjKlMnOpQrStUv';

  const sampleSession: GameSessionSummary = {
    id: sessionId,
    number: 1,
    title: 'Sessão 1',
    status: 'prepared',
    scheduledFor: '2026-12-20T22:00:00.000Z',
    entryOpenedAt: null,
  };

  const sampleCampaign: CampaignDetail = {
    id: campaignId,
    name: 'Sombras de Rûl',
    description: 'Crônicas na fronteira.',
    ruleset: 'sotdl',
    rulesetSettings: { ...DEFAULT_SOTDL_SETTINGS },
    rulesetLocked: false,
    role: 'gm',
    memberCount: 2,
    nextSession: sampleSession,
    createdAt: '2026-12-10T18:00:00.000Z',
    members: [
      {
        userId: user.id,
        displayName: 'Baldo',
        role: 'gm',
        joinedAt: '2026-12-10T18:00:00.000Z',
        email: 'baldo@example.com',
      },
    ],
    completedSessions: [],
    pendingInvites: [],
    activeInviteLink: null,
  };

  it('fetchCampaignDetail returns parsed campaign or null on 404', async () => {
    const fetchMock = stubFetch(jsonResponse(200, sampleCampaign));
    await expect(fetchCampaignDetail(campaignId)).resolves.toEqual(sampleCampaign);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(`/api/campaigns/${campaignId}`);

    stubFetch(jsonResponse(404, { error: 'not_found' }));
    await expect(fetchCampaignDetail(campaignId)).resolves.toBeNull();

    stubFetch(jsonResponse(500, { error: 'internal' }));
    await expect(fetchCampaignDetail(campaignId)).rejects.toMatchObject({ status: 500 });
  });

  it('updateCampaign sends PATCH with payload and parses updated detail', async () => {
    const updated = { ...sampleCampaign, name: 'Crônicas do Norte' };
    const fetchMock = stubFetch(jsonResponse(200, updated));

    await expect(updateCampaign(campaignId, { name: 'Crônicas do Norte' })).resolves.toEqual(
      updated,
    );
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe(`/api/campaigns/${campaignId}`);
    expect(init?.method).toBe('PATCH');
    expect(init?.body).toBe(JSON.stringify({ name: 'Crônicas do Norte' }));
  });

  it('leaveCampaign posts to /leave and accepts 204', async () => {
    const fetchMock = stubFetch(new Response(null, { status: 204 }));
    await expect(leaveCampaign(campaignId)).resolves.toBeUndefined();
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe(`/api/campaigns/${campaignId}/leave`);
    expect(init?.method).toBe('POST');
  });

  it('scheduleSession and updateSession send expected HTTP verbs and validate responses', async () => {
    const postMock = stubFetch(jsonResponse(201, sampleSession));
    await expect(
      scheduleSession(campaignId, {
        title: 'Sessão 1',
        scheduledFor: '2026-12-20T22:00:00.000Z',
      }),
    ).resolves.toEqual(sampleSession);
    expect(postMock.mock.calls[0]?.[0]).toBe(`/api/campaigns/${campaignId}/sessions`);
    expect(postMock.mock.calls[0]?.[1]?.method).toBe('POST');

    const openedSession: GameSessionSummary = {
      ...sampleSession,
      entryOpenedAt: '2026-12-20T21:55:00.000Z',
    };
    const patchMock = stubFetch(jsonResponse(200, openedSession));
    await expect(updateSession(campaignId, sessionId, { entryOpen: true })).resolves.toEqual(
      openedSession,
    );
    expect(patchMock.mock.calls[0]?.[0]).toBe(`/api/campaigns/${campaignId}/sessions/${sessionId}`);
    expect(patchMock.mock.calls[0]?.[1]?.method).toBe('PATCH');
    expect(patchMock.mock.calls[0]?.[1]?.body).toBe(JSON.stringify({ entryOpen: true }));
  });

  it('sendEmailInvite, revokeEmailInvite, acceptEmailInvite and declineEmailInvite hit expected routes', async () => {
    const createdInvite = {
      id: inviteId,
      email: 'amigo@example.com',
      status: 'pending' as const,
      createdAt: '2026-12-14T20:00:00.000Z',
    };
    const sendMock = stubFetch(jsonResponse(201, createdInvite));
    await expect(sendEmailInvite(campaignId, 'amigo@example.com')).resolves.toEqual(createdInvite);
    expect(sendMock.mock.calls[0]?.[0]).toBe(`/api/campaigns/${campaignId}/invites`);
    expect(sendMock.mock.calls[0]?.[1]?.method).toBe('POST');
    expect(sendMock.mock.calls[0]?.[1]?.body).toBe(JSON.stringify({ email: 'amigo@example.com' }));

    const revokeMock = stubFetch(new Response(null, { status: 204 }));
    await expect(revokeEmailInvite(campaignId, inviteId)).resolves.toBeUndefined();
    expect(revokeMock.mock.calls[0]?.[0]).toBe(`/api/campaigns/${campaignId}/invites/${inviteId}`);
    expect(revokeMock.mock.calls[0]?.[1]?.method).toBe('DELETE');

    const acceptMock = stubFetch(jsonResponse(200, { campaignId, rejoined: true }));
    await expect(acceptEmailInvite(inviteId)).resolves.toEqual({ campaignId, rejoined: true });
    expect(acceptMock.mock.calls[0]?.[0]).toBe(`/api/invites/${inviteId}/accept`);
    expect(acceptMock.mock.calls[0]?.[1]?.method).toBe('POST');

    const declineMock = stubFetch(new Response(null, { status: 204 }));
    await expect(declineEmailInvite(inviteId)).resolves.toBeUndefined();
    expect(declineMock.mock.calls[0]?.[0]).toBe(`/api/invites/${inviteId}/decline`);
    expect(declineMock.mock.calls[0]?.[1]?.method).toBe('POST');
  });

  it('createInviteLink, revokeInviteLink, fetchInviteLinkPreview and acceptInviteLink work end to end', async () => {
    const link: InviteLink = {
      code: linkCode,
      expiresAt: '2026-12-21T20:00:00.000Z',
      createdAt: '2026-12-14T20:00:00.000Z',
    };
    const createDefaultMock = stubFetch(jsonResponse(201, link));
    await expect(createInviteLink(campaignId)).resolves.toEqual(link);
    expect(createDefaultMock.mock.calls[0]?.[0]).toBe(`/api/campaigns/${campaignId}/invite-link`);
    expect(createDefaultMock.mock.calls[0]?.[1]?.body).toBe('{}');

    const createNoExpiryMock = stubFetch(jsonResponse(201, { ...link, expiresAt: null }));
    await expect(createInviteLink(campaignId, null)).resolves.toEqual({ ...link, expiresAt: null });
    expect(createNoExpiryMock.mock.calls[0]?.[1]?.body).toBe(
      JSON.stringify({ expiresInDays: null }),
    );

    const revokeMock = stubFetch(new Response(null, { status: 204 }));
    await expect(revokeInviteLink(campaignId)).resolves.toBeUndefined();
    expect(revokeMock.mock.calls[0]?.[0]).toBe(`/api/campaigns/${campaignId}/invite-link`);
    expect(revokeMock.mock.calls[0]?.[1]?.method).toBe('DELETE');

    const preview: InviteLinkPreview = {
      code: linkCode,
      campaignId,
      campaignName: 'Sombras de Rûl',
      ruleset: 'sotdl',
      gmDisplayName: 'Baldo',
      alreadyMember: false,
      expired: false,
    };
    const previewMock = stubFetch(jsonResponse(200, preview));
    await expect(fetchInviteLinkPreview(linkCode)).resolves.toEqual(preview);
    expect(previewMock.mock.calls[0]?.[0]).toBe(`/api/invite-links/${linkCode}`);

    stubFetch(jsonResponse(404, { error: 'not_found' }));
    await expect(fetchInviteLinkPreview(linkCode)).resolves.toBeNull();

    const acceptMock = stubFetch(jsonResponse(200, { campaignId, rejoined: false }));
    await expect(acceptInviteLink(linkCode)).resolves.toEqual({ campaignId, rejoined: false });
    expect(acceptMock.mock.calls[0]?.[0]).toBe(`/api/invite-links/${linkCode}/accept`);
    expect(acceptMock.mock.calls[0]?.[1]?.method).toBe('POST');

    stubFetch(jsonResponse(410, { error: 'invite_expired', message: 'Expired' }));
    await expect(acceptInviteLink(linkCode)).rejects.toMatchObject({
      status: 410,
      code: 'invite_expired',
    });
  });
});

describe('S2-06 fetchSessionBootstrap', () => {
  const campaignId = '22222222-2222-4222-8222-222222222222';
  const sessionId = '33333333-3333-4333-8333-333333333333';
  const gmId = '44444444-4444-4444-8444-444444444444';

  const sampleBootstrap: SessionBootstrapResponse = {
    session: {
      id: sessionId,
      campaignId,
      number: 1,
      title: 'A taverna em chamas',
      status: 'prepared',
      scheduledFor: '2026-12-20T22:00:00.000Z',
      entryOpenedAt: '2026-12-20T21:55:00.000Z',
      startedAt: null,
      pausedAt: null,
      completedAt: null,
      lastSeq: 2,
    },
    campaign: {
      id: campaignId,
      name: 'Sombras de Rûl',
      ruleset: 'sotdl',
      rulesetLocked: false,
    },
    viewer: {
      userId: user.id,
      displayName: 'Baldo',
      role: 'player',
    },
    members: [
      { userId: gmId, displayName: 'Mestre', role: 'gm' },
      { userId: user.id, displayName: 'Baldo', role: 'player' },
    ],
    state: {
      sessionId,
      campaignId,
      number: 1,
      title: 'A taverna em chamas',
      status: 'prepared',
      lastSeq: 2,
      startedAt: null,
      pausedAt: null,
      completedAt: null,
      readyByUserId: { [user.id]: false },
      scene: {
        title: 'A taverna em chamas',
        subtitle: 'Fumaça sobe pelo telhado.',
        updatedAt: '2026-12-20T21:56:00.000Z',
      },
      chronicle: [],
      canUndo: false,
      nextUndoLabel: null,
    },
  };

  it('returns status "ok" with validated SessionBootstrapResponse on HTTP 200', async () => {
    const fetchMock = stubFetch(jsonResponse(200, sampleBootstrap));

    const result = await fetchSessionBootstrap(sessionId);

    expect(result).toEqual({ status: 'ok', data: sampleBootstrap });
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe(`/api/sessions/${sessionId}`);
    expect(init?.method).toBe('GET');
    expect(new Headers(init?.headers).get('Accept')).toBe('application/json');
  });

  it('returns status "not_found" on HTTP 404', async () => {
    stubFetch(jsonResponse(404, { error: 'not_found' }));

    await expect(fetchSessionBootstrap(sessionId)).resolves.toEqual({ status: 'not_found' });
  });

  it('returns status "entry_closed" with server message or default pt-BR fallback on HTTP 403', async () => {
    stubFetch(
      jsonResponse(403, {
        error: 'entry_closed',
        message: 'A entrada só abre quando o mestre liberar.',
      }),
    );

    await expect(fetchSessionBootstrap(sessionId)).resolves.toEqual({
      status: 'entry_closed',
      message: 'A entrada só abre quando o mestre liberar.',
    });

    stubFetch(jsonResponse(403, { error: 'entry_closed' }));
    await expect(fetchSessionBootstrap(sessionId)).resolves.toEqual({
      status: 'entry_closed',
      message: 'A entrada nesta sessão ainda não foi liberada.',
    });
  });

  it('throws ApiRequestError on HTTP 401 or 500 and throws Zod error on invalid contract payload', async () => {
    stubFetch(jsonResponse(401, { error: 'unauthenticated' }));
    await expect(fetchSessionBootstrap(sessionId)).rejects.toMatchObject({
      name: 'ApiRequestError',
      status: 401,
      code: 'unauthenticated',
    });

    stubFetch(jsonResponse(500, { error: 'internal' }));
    await expect(fetchSessionBootstrap(sessionId)).rejects.toMatchObject({
      name: 'ApiRequestError',
      status: 500,
      code: 'internal',
    });

    stubFetch(jsonResponse(200, { session: { id: 'not-a-uuid' } }));
    await expect(fetchSessionBootstrap(sessionId)).rejects.toThrow();
  });
});
