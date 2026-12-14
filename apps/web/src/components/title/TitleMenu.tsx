import type { AuthErrorCode } from '@searud/shared';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { AUTH_ERROR_MESSAGES } from '../../lib/auth-errors';
// Straight from the files, not from ui/index.ts: the barrel would drag Base UI (Tooltip and Modal)
// into the chunk of the title screen, and the CSS of every component with it.
import { Button, LinkButton } from '../ui/Button';
import { Notification } from '../ui/Notification';

/** The menu of a visitor with no session (I2 spec, 7.3): only items that work (DP-20). */
export function LoginMenu({ authError }: { authError: AuthErrorCode | undefined }) {
  return (
    <>
      {authError === undefined ? null : (
        <Notification tone="error">{AUTH_ERROR_MESSAGES[authError]}</Notification>
      )}
      {/* A plain link on purpose: /auth/login is a server route, not a route of this SPA. */}
      <LinkButton href="/auth/login">Entrar com Google</LinkButton>
      <p className="fine-print">
        <Link to="/privacidade">Política de privacidade</Link>
      </p>
    </>
  );
}

export interface SignedInMenuProps {
  /** The name to greet: the display name, or the e-mail when Google gave none. */
  name: string;
  /**
   * The indicator of the connection. The title screen passes the live `ConnectionIndicator`; the
   * design system page passes a still one, so that page never opens a socket.
   */
  connection: ReactNode;
  /** The server refused the logout: say so and keep the session on screen. */
  logoutFailed?: boolean;
  logoutPending?: boolean;
  onLogout: () => void;
}

/** The menu of a visitor with a session (I2 spec, 7.3). The logout flow itself lives in the route. */
export function SignedInMenu({
  name,
  connection,
  logoutFailed = false,
  logoutPending = false,
  onLogout,
}: SignedInMenuProps) {
  return (
    <>
      <p className="title-menu__greeting">Olá, {name}</p>
      {connection}
      {logoutFailed ? (
        <Notification tone="error">Não foi possível sair. Tente de novo.</Notification>
      ) : null}
      <Button disabled={logoutPending} onClick={onLogout}>
        Sair
      </Button>
    </>
  );
}
