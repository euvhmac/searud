import { AuthErrorCodeSchema } from '@searud/shared';
import { describe, expect, it } from 'vitest';
import { AUTH_ERROR_MESSAGES, parseAuthError } from './auth-errors';

describe('parseAuthError', () => {
  it.each(AuthErrorCodeSchema.options)('accepts the code %s', (code) => {
    expect(parseAuthError(code)).toBe(code);
  });

  it.each([
    ['an unknown code', 'something_else'],
    ['an empty string', ''],
    ['the right word in capitals', 'NOT_ALLOWED'],
    ['a number', 123],
    ['null', null],
    ['nothing', undefined],
    ['a list', ['not_allowed']],
  ])('ignores %s', (_label, value) => {
    expect(parseAuthError(value)).toBeUndefined();
  });
});

describe('AUTH_ERROR_MESSAGES', () => {
  it('has a distinct, non-empty message for every code of the contract', () => {
    expect(Object.keys(AUTH_ERROR_MESSAGES).sort()).toEqual(
      [...AuthErrorCodeSchema.options].sort(),
    );
    const messages = Object.values(AUTH_ERROR_MESSAGES);
    for (const message of messages) {
      expect(message.trim()).not.toBe('');
    }
    expect(new Set(messages).size).toBe(messages.length);
  });

  it('tells a barred e-mail to ask the owner, as spec 2.12 words it', () => {
    expect(AUTH_ERROR_MESSAGES.not_allowed).toBe(
      'Este e-mail não tem acesso. Peça ao dono do servidor para liberar.',
    );
  });
});
