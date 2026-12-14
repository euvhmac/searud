import {
  ApiErrorSchema,
  type CampaignDetail,
  CampaignDetailSchema,
  type CampaignListResponse,
  CampaignListResponseSchema,
  type CreateCampaignRequest,
  type MeResponse,
  MeResponseSchema,
  type NotificationsResponse,
  NotificationsResponseSchema,
  type UpdatePreferencesRequest,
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
