import { describe, expect, it } from 'vitest';
import {
  ApiErrorSchema,
  AuthErrorCodeSchema,
  HealthResponseSchema,
  LiveSessionsResponseSchema,
  MeResponseSchema,
  ReadyResponseSchema,
} from './index';

const validUserId = 'f47ac10b-58cc-4372-a567-0e02b2c3d479';

describe('HealthResponseSchema', () => {
  it('accepts a valid response', () => {
    expect(HealthResponseSchema.safeParse({ status: 'ok', version: 'dev' }).success).toBe(true);
  });

  it.each([
    ['wrong status', { status: 'ready', version: 'dev' }],
    ['missing version', { status: 'ok' }],
    ['empty version', { status: 'ok', version: '' }],
    ['non-string version', { status: 'ok', version: 1 }],
    ['not an object', 'ok'],
  ])('rejects %s', (_label, value) => {
    expect(HealthResponseSchema.safeParse(value).success).toBe(false);
  });
});

describe('ReadyResponseSchema', () => {
  it('accepts a valid response', () => {
    expect(ReadyResponseSchema.safeParse({ status: 'ready' }).success).toBe(true);
  });

  it.each([
    ['wrong status', { status: 'ok' }],
    ['missing status', {}],
    ['null', null],
  ])('rejects %s', (_label, value) => {
    expect(ReadyResponseSchema.safeParse(value).success).toBe(false);
  });
});

describe('MeResponseSchema', () => {
  it('accepts a user with a name', () => {
    const result = MeResponseSchema.safeParse({
      user: { id: validUserId, email: 'user@example.com', name: 'Baldo' },
    });
    expect(result.success).toBe(true);
  });

  it('accepts a user whose name is null', () => {
    const result = MeResponseSchema.safeParse({
      user: { id: validUserId, email: 'user@example.com', name: null },
    });
    expect(result.success).toBe(true);
  });

  it.each([
    ['an id that is not a uuid', { user: { id: '123', email: 'user@example.com', name: null } }],
    ['an invalid e-mail', { user: { id: validUserId, email: 'not-an-email', name: null } }],
    ['a missing name', { user: { id: validUserId, email: 'user@example.com' } }],
    ['a missing user', {}],
    ['a flat user', { id: validUserId, email: 'user@example.com', name: null }],
  ])('rejects %s', (_label, value) => {
    expect(MeResponseSchema.safeParse(value).success).toBe(false);
  });
});

describe('ApiErrorSchema', () => {
  it('accepts an error code alone', () => {
    expect(ApiErrorSchema.safeParse({ error: 'unauthenticated' }).success).toBe(true);
  });

  it('accepts an error code with a message', () => {
    expect(ApiErrorSchema.safeParse({ error: 'not_found', message: 'No such route' }).success).toBe(
      true,
    );
  });

  it.each([
    ['a missing error', { message: 'No such route' }],
    ['an empty error', { error: '' }],
    ['a non-string error', { error: 401 }],
    ['a non-string message', { error: 'not_found', message: 404 }],
  ])('rejects %s', (_label, value) => {
    expect(ApiErrorSchema.safeParse(value).success).toBe(false);
  });
});

describe('AuthErrorCodeSchema', () => {
  it.each(['not_allowed', 'unverified_email', 'invalid_state', 'cancelled', 'oidc_error'])(
    'accepts %s',
    (code) => {
      expect(AuthErrorCodeSchema.safeParse(code).success).toBe(true);
    },
  );

  it.each([
    ['an unknown code', 'access_denied'],
    ['an empty string', ''],
    ['a different case', 'NOT_ALLOWED'],
    ['undefined', undefined],
    ['a number', 42],
  ])('rejects %s', (_label, value) => {
    expect(AuthErrorCodeSchema.safeParse(value).success).toBe(false);
  });
});

describe('LiveSessionsResponseSchema', () => {
  it('accepts no live sessions', () => {
    expect(LiveSessionsResponseSchema.safeParse({ live: [] }).success).toBe(true);
  });

  it('accepts live sessions', () => {
    const result = LiveSessionsResponseSchema.safeParse({ live: [{ id: 'a' }, { id: 'b' }] });
    expect(result.success).toBe(true);
  });

  it.each([
    ['a missing live', {}],
    ['a null live', { live: null }],
    ['a bare array', [{ id: 'a' }]],
    ['an entry without id', { live: [{}] }],
    ['a non-string id', { live: [{ id: 1 }] }],
    ['an empty id', { live: [{ id: '' }] }],
  ])('rejects %s', (_label, value) => {
    expect(LiveSessionsResponseSchema.safeParse(value).success).toBe(false);
  });
});
