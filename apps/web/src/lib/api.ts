import {
  type AcceptInviteResponse,
  AcceptInviteResponseSchema,
  ApiErrorSchema,
  type CampaignDetail,
  CampaignDetailSchema,
  type CampaignEmailInvite,
  CampaignEmailInviteSchema,
  type CampaignListResponse,
  CampaignListResponseSchema,
  type CreateCampaignRequest,
  type GameSessionSummary,
  GameSessionSummarySchema,
  type InviteLink,
  type InviteLinkPreview,
  InviteLinkPreviewSchema,
  InviteLinkSchema,
  type MeResponse,
  MeResponseSchema,
  type NotificationsResponse,
  NotificationsResponseSchema,
  type ScheduleSessionRequest,
  type SessionBootstrapResponse,
  SessionBootstrapResponseSchema,
  type UpdateCampaignRequest,
  type UpdatePreferencesRequest,
  type UpdateSessionRequest,
  type UserPreferences,
  UserPreferencesSchema,
  type z,
} from '@searud/shared';

/** The logged-in user, as `GET /api/me` describes it. */
export type User = MeResponse['user'];

export interface ApiFetchInit {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  headers?: HeadersInit;
  signal?: AbortSignal;
}

/** Structured error thrown when an API endpoint responds with a non-2xx HTTP status. */
export class ApiRequestError extends Error {
  readonly status: number;
  readonly code: string;
  readonly serverMessage: string | undefined;

  constructor(status: number, code: string, serverMessage?: string) {
    super(serverMessage ?? `API request failed with HTTP ${status} (${code})`);
    this.name = 'ApiRequestError';
    this.status = status;
    this.code = code;
    this.serverMessage = serverMessage;
  }
}

async function parseErrorResponse(response: Response): Promise<ApiRequestError> {
  try {
    const raw: unknown = await response.json();
    const parsed = ApiErrorSchema.safeParse(raw);
    if (parsed.success) {
      return new ApiRequestError(response.status, parsed.data.error, parsed.data.message);
    }
  } catch {
    // Response was not JSON (e.g. proxy error page); fall through to generic code.
  }
  return new ApiRequestError(response.status, 'http_error');
}

function buildRequestInit(init?: ApiFetchInit): RequestInit {
  const headers = new Headers(init?.headers);
  // `Accept` keeps the Vite dev server from answering with index.html if the proxy is missing.
  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json');
  }
  const hasBody = init?.body !== undefined;
  if (hasBody && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  return {
    method: init?.method ?? 'GET',
    headers,
    body: hasBody ? JSON.stringify(init.body) : undefined,
    signal: init?.signal,
  };
}

/**
 * Fetches a JSON API endpoint and validates the response body with a shared Zod schema.
 * Throws `ApiRequestError` on non-2xx responses with the structured server `error` and `message`.
 */
export async function apiFetch<T>(
  path: string,
  schema: z.ZodType<T>,
  init?: ApiFetchInit,
): Promise<T> {
  const response = await fetch(path, buildRequestInit(init));
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  const data: unknown = await response.json();
  return schema.parse(data);
}

/**
 * Fetches a JSON API endpoint and validates the response body with a shared Zod schema.
 * Returns `null` when the server answers with HTTP 404; throws `ApiRequestError` on any other
 * non-2xx status.
 */
async function apiFetchOrNull<T>(
  path: string,
  schema: z.ZodType<T>,
  init?: ApiFetchInit,
): Promise<T | null> {
  const response = await fetch(path, buildRequestInit(init));
  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  const data: unknown = await response.json();
  return schema.parse(data);
}

/**
 * Calls an API endpoint that returns no response body (such as HTTP 204).
 * Throws `ApiRequestError` on non-2xx responses.
 */
export async function apiFetchVoid(path: string, init?: ApiFetchInit): Promise<void> {
  const response = await fetch(path, buildRequestInit(init));
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
}

/**
 * `GET /api/me`. Resolves to the user, or to `null` when there is no session (HTTP 401, the
 * normal state of a visitor who has not logged in). Any other failure throws.
 */
export async function fetchMe(): Promise<User | null> {
  const response = await fetch('/api/me', { headers: { Accept: 'application/json' } });
  if (response.status === 401) {
    return null;
  }
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  return MeResponseSchema.parse(await response.json()).user;
}

/**
 * `POST /auth/logout`: the server deletes the session and the cookie. The browser adds the
 * `Origin` header the server's CSRF check requires. A 401 means the session was already gone,
 * which is what the user asked for.
 */
export async function logout(): Promise<void> {
  const response = await fetch('/auth/logout', { method: 'POST' });
  if (!response.ok && response.status !== 401) {
    throw await parseErrorResponse(response);
  }
}

/** `GET /api/preferences`: loads the logged-in user's audio and graphics preferences. */
export function fetchPreferences(): Promise<UserPreferences> {
  return apiFetch('/api/preferences', UserPreferencesSchema);
}

/** `PUT /api/preferences`: saves the full preference object for the logged-in user. */
export function savePreferences(preferences: UpdatePreferencesRequest): Promise<UserPreferences> {
  return apiFetch('/api/preferences', UserPreferencesSchema, {
    method: 'PUT',
    body: preferences,
  });
}

/** `GET /api/notifications`: lists pending e-mail campaign invites for the logged-in user. */
export function fetchNotifications(): Promise<NotificationsResponse> {
  return apiFetch('/api/notifications', NotificationsResponseSchema);
}

/** `GET /api/campaigns`: lists active campaigns where the logged-in user is a member. */
export function fetchCampaigns(): Promise<CampaignListResponse> {
  return apiFetch('/api/campaigns', CampaignListResponseSchema);
}

/** `POST /api/campaigns`: creates a new campaign with its ruleset and initial settings. */
export function createCampaign(input: CreateCampaignRequest): Promise<CampaignDetail> {
  return apiFetch('/api/campaigns', CampaignDetailSchema, {
    method: 'POST',
    body: input,
  });
}

/**
 * `GET /api/campaigns/:campaignId`: fetches full campaign detail, or returns `null` on HTTP 404
 * (unknown campaign or requester is not an active member).
 */
export function fetchCampaignDetail(campaignId: string): Promise<CampaignDetail | null> {
  return apiFetchOrNull(`/api/campaigns/${encodeURIComponent(campaignId)}`, CampaignDetailSchema);
}

/** `PATCH /api/campaigns/:campaignId`: updates campaign name, description and/or ruleset settings. */
export function updateCampaign(
  campaignId: string,
  input: UpdateCampaignRequest,
): Promise<CampaignDetail> {
  return apiFetch(`/api/campaigns/${encodeURIComponent(campaignId)}`, CampaignDetailSchema, {
    method: 'PATCH',
    body: input,
  });
}

/** `POST /api/campaigns/:campaignId/leave`: marks the active player as having left the campaign. */
export function leaveCampaign(campaignId: string): Promise<void> {
  return apiFetchVoid(`/api/campaigns/${encodeURIComponent(campaignId)}/leave`, {
    method: 'POST',
  });
}

/** `POST /api/campaigns/:campaignId/sessions`: schedules the next `prepared` session. */
export function scheduleSession(
  campaignId: string,
  input: ScheduleSessionRequest,
): Promise<GameSessionSummary> {
  return apiFetch(
    `/api/campaigns/${encodeURIComponent(campaignId)}/sessions`,
    GameSessionSummarySchema,
    {
      method: 'POST',
      body: input,
    },
  );
}

/** `PATCH /api/campaigns/:campaignId/sessions/:sessionId`: edits a `prepared` session or toggles entry. */
export function updateSession(
  campaignId: string,
  sessionId: string,
  input: UpdateSessionRequest,
): Promise<GameSessionSummary> {
  return apiFetch(
    `/api/campaigns/${encodeURIComponent(campaignId)}/sessions/${encodeURIComponent(sessionId)}`,
    GameSessionSummarySchema,
    {
      method: 'PATCH',
      body: input,
    },
  );
}

/** `POST /api/campaigns/:campaignId/invites`: sends a pending e-mail invite to a player. */
export function sendEmailInvite(campaignId: string, email: string): Promise<CampaignEmailInvite> {
  return apiFetch(
    `/api/campaigns/${encodeURIComponent(campaignId)}/invites`,
    CampaignEmailInviteSchema,
    {
      method: 'POST',
      body: { email },
    },
  );
}

/** `DELETE /api/campaigns/:campaignId/invites/:inviteId`: revokes a pending e-mail invite. */
export function revokeEmailInvite(campaignId: string, inviteId: string): Promise<void> {
  return apiFetchVoid(
    `/api/campaigns/${encodeURIComponent(campaignId)}/invites/${encodeURIComponent(inviteId)}`,
    { method: 'DELETE' },
  );
}

/** `POST /api/invites/:inviteId/accept`: accepts a pending e-mail invite for the logged-in user. */
export function acceptEmailInvite(inviteId: string): Promise<AcceptInviteResponse> {
  return apiFetch(
    `/api/invites/${encodeURIComponent(inviteId)}/accept`,
    AcceptInviteResponseSchema,
    { method: 'POST' },
  );
}

/** `POST /api/invites/:inviteId/decline`: declines a pending e-mail invite for the logged-in user. */
export function declineEmailInvite(inviteId: string): Promise<void> {
  return apiFetchVoid(`/api/invites/${encodeURIComponent(inviteId)}/decline`, {
    method: 'POST',
  });
}

/** `POST /api/campaigns/:campaignId/invite-link`: generates (or rotates) the shareable invite link. */
export function createInviteLink(
  campaignId: string,
  expiresInDays?: number | null,
): Promise<InviteLink> {
  const body = expiresInDays === undefined ? {} : { expiresInDays };
  return apiFetch(
    `/api/campaigns/${encodeURIComponent(campaignId)}/invite-link`,
    InviteLinkSchema,
    {
      method: 'POST',
      body,
    },
  );
}

/** `DELETE /api/campaigns/:campaignId/invite-link`: revokes the active shareable invite link. */
export function revokeInviteLink(campaignId: string): Promise<void> {
  return apiFetchVoid(`/api/campaigns/${encodeURIComponent(campaignId)}/invite-link`, {
    method: 'DELETE',
  });
}

/**
 * `GET /api/invite-links/:code`: loads preview details for a shareable invite link, or returns
 * `null` on HTTP 404 (invalid or revoked link).
 */
export function fetchInviteLinkPreview(code: string): Promise<InviteLinkPreview | null> {
  return apiFetchOrNull(`/api/invite-links/${encodeURIComponent(code)}`, InviteLinkPreviewSchema);
}

/** `POST /api/invite-links/:code/accept`: joins the campaign via a shareable invite link. */
export function acceptInviteLink(code: string): Promise<AcceptInviteResponse> {
  return apiFetch(
    `/api/invite-links/${encodeURIComponent(code)}/accept`,
    AcceptInviteResponseSchema,
    { method: 'POST' },
  );
}

/** Structured outcome of `GET /api/sessions/:sessionId` bootstrap fetch (S2 spec 5.1, R10). */
export type FetchSessionBootstrapResult =
  | { status: 'ok'; data: SessionBootstrapResponse }
  | { status: 'not_found' }
  | { status: 'entry_closed'; message: string };

const DEFAULT_ENTRY_CLOSED_MESSAGE = 'A entrada nesta sessão ainda não foi liberada.';

/**
 * `GET /api/sessions/:sessionId`: loads the viewer-projected initial session state and metadata
 * before opening the realtime WebSocket. Maps HTTP 404 to `not_found` and HTTP 403 to
 * `entry_closed` so the route can render dedicated states without opaque WS reconnect loops.
 */
export async function fetchSessionBootstrap(
  sessionId: string,
  init?: Pick<ApiFetchInit, 'signal'>,
): Promise<FetchSessionBootstrapResult> {
  const response = await fetch(
    `/api/sessions/${encodeURIComponent(sessionId)}`,
    buildRequestInit(init),
  );
  if (response.status === 404) {
    return { status: 'not_found' };
  }
  if (response.status === 403) {
    const error = await parseErrorResponse(response);
    return {
      status: 'entry_closed',
      message: error.serverMessage ?? DEFAULT_ENTRY_CLOSED_MESSAGE,
    };
  }
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  const data: unknown = await response.json();
  return {
    status: 'ok',
    data: SessionBootstrapResponseSchema.parse(data),
  };
}
