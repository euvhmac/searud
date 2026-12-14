import { type AuthErrorCode, AuthErrorCodeSchema } from '@searud/shared';

/**
 * What the login screen says for each `?auth_error=` code (spec 2.12). The `Record` makes the
 * compiler demand a message whenever the shared contract gains a code. They show in the
 * Notification, whose art holds two lines even on a 320 px phone screen (S1 spec, 8 and DP-14):
 * keep each one short (`MAX_MESSAGE_LENGTH` in the test).
 */
export const AUTH_ERROR_MESSAGES: Record<AuthErrorCode, string> = {
  not_allowed: 'E-mail sem acesso. Peça ao dono para liberar.',
  unverified_email: 'E-mail não verificado. Confirme na conta Google.',
  cancelled: 'Login cancelado. Quando quiser, tente de novo.',
  invalid_state: 'A tentativa de login expirou. Tente de novo.',
  oidc_error: 'Não foi possível entrar com o Google. Tente de novo.',
};

/** The `auth_error` search parameter as a known code, or `undefined` for anything else. */
export function parseAuthError(value: unknown): AuthErrorCode | undefined {
  const parsed = AuthErrorCodeSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}
