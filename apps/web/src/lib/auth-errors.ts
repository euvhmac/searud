import { type AuthErrorCode, AuthErrorCodeSchema } from '@searud/shared';

/**
 * What the login screen says for each `?auth_error=` code (spec 2.12). The `Record` makes the
 * compiler demand a message whenever the shared contract gains a code.
 */
export const AUTH_ERROR_MESSAGES: Record<AuthErrorCode, string> = {
  not_allowed: 'Este e-mail não tem acesso. Peça ao dono do servidor para liberar.',
  unverified_email:
    'O Google informou que este e-mail ainda não foi verificado. Confirme o e-mail na sua conta Google e tente de novo.',
  cancelled: 'O login foi cancelado. Quando quiser, é só tentar de novo.',
  invalid_state: 'A tentativa de login expirou ou não foi reconhecida. Tente de novo.',
  oidc_error: 'Não foi possível concluir o login com o Google. Tente de novo em instantes.',
};

/** The `auth_error` search parameter as a known code, or `undefined` for anything else. */
export function parseAuthError(value: unknown): AuthErrorCode | undefined {
  const parsed = AuthErrorCodeSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}
