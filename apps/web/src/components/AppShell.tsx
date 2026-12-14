import { type AnyRouter, Link, useRouter } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import wordmarkUrl from '../assets/brand/wordmark.webp';
import { logout } from '../lib/api';
import { Badge } from './ui/Badge';
import { Frame } from './ui/Frame';
import { Notification } from './ui/Notification';
import './AppShell.css';

export interface AppShellProps {
  /** The title on the iron band of the frame (rendered as `h2`). */
  title?: string;
  /** Uses a wider frame for dense inner screens (options, campaign lists, campaign detail). */
  wide?: boolean;
  /** Pending campaign invites count shown as an ember badge on Notificações when > 0. */
  pendingInvitesCount?: number;
  /** Optional custom logout handler; defaults to `POST /auth/logout` and navigation to `/`. */
  onLogout?: () => void | Promise<void>;
  children: ReactNode;
}

/**
 * Compact dark-fantasy navigation shell for authenticated inner screens (S1 spec, 6.1 / DP-09).
 * Keeps the title screen (`/`) full-bleed while giving inner routes a small clickable wordmark,
 * direct links to Campanhas, Notificações (with optional ember badge) and Opções, and Sair.
 */
export function AppShell({
  title,
  wide = false,
  pendingInvitesCount = 0,
  onLogout,
  children,
}: AppShellProps) {
  const router = useRouter();
  const [logoutState, setLogoutState] = useState<'idle' | 'pending' | 'failed'>('idle');

  async function handleLogout() {
    setLogoutState('pending');
    try {
      if (onLogout) {
        await onLogout();
      } else {
        await logout();
        router.clearCache();
        await router.navigate({ to: '/' });
      }
      setLogoutState('idle');
    } catch {
      setLogoutState('failed');
    }
  }

  return (
    <div className="app-shell">
      <header className="app-shell__header">
        <div className="app-shell__bar" data-wide={wide ? '' : undefined}>
          <Link to="/" className="app-shell__brand" aria-label="Searud — voltar ao início">
            <img
              className="app-shell__wordmark"
              src={wordmarkUrl}
              alt=""
              width={1000}
              height={246}
              draggable={false}
            />
          </Link>

          <nav className="app-shell__nav" aria-label="Navegação principal">
            <Link<AnyRouter>
              to="/campanhas"
              className="app-shell__link"
              activeProps={{ 'aria-current': 'page', 'data-active': 'true' }}
            >
              Campanhas
            </Link>
            <Link<AnyRouter>
              to="/notificacoes"
              className="app-shell__link"
              activeProps={{ 'aria-current': 'page', 'data-active': 'true' }}
            >
              <span>Notificações</span>
              {pendingInvitesCount > 0 ? (
                <Badge tone="ember" className="app-shell__badge">
                  {pendingInvitesCount}
                </Badge>
              ) : null}
            </Link>
            <Link
              to="/opcoes"
              className="app-shell__link"
              activeProps={{ 'aria-current': 'page', 'data-active': 'true' }}
            >
              Opções
            </Link>
          </nav>

          <button
            type="button"
            className="app-shell__logout"
            disabled={logoutState === 'pending'}
            onClick={() => void handleLogout()}
          >
            Sair
          </button>
        </div>
      </header>

      <main className="app-shell__main" data-wide={wide ? '' : undefined}>
        <h1 className="visually-hidden">Searud</h1>
        {logoutState === 'failed' ? (
          <Notification tone="error">Não foi possível sair. Tente de novo.</Notification>
        ) : null}
        <Frame title={title} className="app-shell__frame">
          {children}
        </Frame>
      </main>
    </div>
  );
}
