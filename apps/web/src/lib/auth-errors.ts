import { type AuthErrorCode, AuthErrorCodeSchema } from '@searud/shared';

/**
 * What the login screen says for each `?auth_error=` code (spec 2.12). The `Record` makes the
 * compiler demand a message whenever the shared contract gains a code. They show in the
 * Notification, whose art holds two lines of about 36 characters at the narrowest column
 * (I2 spec, 5.2 and 7.3): keep each one short (`MAX_MESSAGE_LENGTH` in the test).
 */
export const AUTH_ERROR_MESSAGES: Record<AuthErrorCode, string> = {
  not_allowed: 'Este e-mail não tem acesso. Peça ao dono do servidor para liberar.',
  unverified_email: 'E-mail não verificado. Confirme na sua conta Google e tente de novo.',
  cancelled: 'O login foi cancelado. Quando quiser, é só tentar de novo.',
  invalid_state: 'A tentativa de login expirou ou não foi reconhecida. Tente de novo.',
  oidc_error: 'Não foi possível concluir o login com o Google. Tente de novo em instantes.',
};

/** The `auth_error` search parameter as a known code, or `undefined` for anything else. */
export function parseAuthError(value: unknown): AuthErrorCode | undefined {
  const parsed = AuthErrorCodeSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}
