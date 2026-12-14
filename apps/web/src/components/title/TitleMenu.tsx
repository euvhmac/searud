import type { AuthErrorCode } from '@searud/shared';
import { type AnyRouter, Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { AUTH_ERROR_MESSAGES } from '../../lib/auth-errors';
import { RouterLinkButton } from '../RouterLinkButton';
// Straight from the files, not from ui/index.ts: the barrel would drag Base UI (Tooltip and Modal)
// into the chunk of the title screen, and the CSS of every component with it (S1 spec, R07).
import { Badge } from '../ui/Badge';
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
  /** Number of pending e-mail campaign invites; renders an ember Badge on Notificações when > 0. */
  pendingInvitesCount?: number;
  /** The server refused the logout: say so and keep the session on screen. */
  logoutFailed?: boolean;
  logoutPending?: boolean;
  /**
   * Preview mode for `/design-system`: renders plain `LinkButton` anchors so the static preview
   * does not require a live router context.
   */
  preview?: boolean;
  onLogout: () => void;
}

/** The menu of a visitor with a session (S1 spec, 6.2). The logout flow itself lives in the route. */
export function SignedInMenu({
  name,
  connection,
  pendingInvitesCount = 0,
  logoutFailed = false,
  logoutPending = false,
  preview = false,
  onLogout,
}: SignedInMenuProps) {
  const notificationsContent = (
    <span className="title-menu__item-label">
      <span>Notificações</span>
      {pendingInvitesCount > 0 ? (
        <Badge tone="ember" className="title-menu__badge">
          {pendingInvitesCount}
        </Badge>
      ) : null}
    </span>
  );

  return (
    <>
      <p className="title-menu__greeting">Olá, {name}</p>
      {connection}
      {logoutFailed ? (
        <Notification tone="error">Não foi possível sair. Tente de novo.</Notification>
      ) : null}
      {preview ? (
        <>
          <LinkButton href="/campanhas">Minhas campanhas</LinkButton>
          <LinkButton href="/campanhas/nova">Criar campanha</LinkButton>
          <LinkButton href="/notificacoes">{notificationsContent}</LinkButton>
          <LinkButton href="/opcoes">Opções</LinkButton>
        </>
      ) : (
        <>
          <RouterLinkButton<AnyRouter> to="/campanhas">Minhas campanhas</RouterLinkButton>
          <RouterLinkButton<AnyRouter> to="/campanhas/nova">Criar campanha</RouterLinkButton>
          <RouterLinkButton<AnyRouter> to="/notificacoes">{notificationsContent}</RouterLinkButton>
          <RouterLinkButton to="/opcoes">Opções</RouterLinkButton>
        </>
      )}
      <Button disabled={logoutPending} onClick={onLogout}>
        Sair
      </Button>
    </>
  );
}
