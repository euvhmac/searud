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

  it('keeps every message short enough for the two lines of the notification', () => {
    // The art of the notification holds two lines (I2 spec, 5.2). In the narrowest column of the
    // title screen (20 rem) the text area is about 216 px, so 36 characters of Crimson Pro at
    // 14 px per line: 72, and a few more when the words break well. Measured in the browser.
    const MAX_MESSAGE_LENGTH = 76;
    for (const [code, message] of Object.entries(AUTH_ERROR_MESSAGES)) {
      expect(message.length, code).toBeLessThanOrEqual(MAX_MESSAGE_LENGTH);
    }
  });

  it('says what happened and what to do for an e-mail the Google has not verified', () => {
    expect(AUTH_ERROR_MESSAGES.unverified_email).toBe(
      'E-mail não verificado. Confirme na sua conta Google e tente de novo.',
    );
  });

  it('tells a barred e-mail to ask the owner, as spec 2.12 words it', () => {
    expect(AUTH_ERROR_MESSAGES.not_allowed).toBe(
      'Este e-mail não tem acesso. Peça ao dono do servidor para liberar.',
    );
  });
});
