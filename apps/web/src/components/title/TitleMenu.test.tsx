import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ConnectionBadge } from '../ConnectionIndicator';
import { SignedInMenu, type SignedInMenuProps } from './TitleMenu';
import titleMenuSource from './TitleMenu.tsx?raw';

function renderSignedInMenu(props: SignedInMenuProps) {
  const rootRoute = createRootRoute({ component: Outlet });
  const homeRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    component: () => <SignedInMenu {...props} />,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([homeRoute]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  render(<RouterProvider router={router} />);
  return router;
}

describe('SignedInMenu', () => {
  it('renders greeting, connection, all four navigation links and Sair in order', async () => {
    const onLogout = vi.fn();
    renderSignedInMenu({
      name: 'Baldo',
      connection: <ConnectionBadge status="connected" />,
      onLogout,
    });

    expect(await screen.findByText('Olá, Baldo')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('Conectado');

    const links = screen.getAllByRole('link');
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Minhas campanhas', '/campanhas'],
      ['Criar campanha', '/campanhas/nova'],
      ['Notificações', '/notificacoes'],
      ['Opções', '/opcoes'],
    ]);

    const logoutButton = screen.getByRole('button', { name: 'Sair' });
    fireEvent.click(logoutButton);
    expect(onLogout).toHaveBeenCalledTimes(1);
  });

  it('displays an ember badge on Notificações when pendingInvitesCount > 0', async () => {
    renderSignedInMenu({
      name: 'Baldo',
      connection: <ConnectionBadge status="connected" />,
      pendingInvitesCount: 4,
      onLogout: () => {},
    });

    const notifLink = await screen.findByRole('link', { name: /Notificações/ });
    const badge = notifLink.querySelector('.ui-badge');
    expect(badge?.textContent).toBe('4');
    expect(badge?.getAttribute('data-tone')).toBe('ember');
  });

  it('does not render a badge when pendingInvitesCount is 0', async () => {
    renderSignedInMenu({
      name: 'Baldo',
      connection: <ConnectionBadge status="connected" />,
      pendingInvitesCount: 0,
      onLogout: () => {},
    });

    const notifLink = await screen.findByRole('link', { name: 'Notificações' });
    expect(notifLink.querySelector('.ui-badge')).toBeNull();
  });

  it('imports UI primitives directly without pulling ui/index.ts barrel (S1 spec, R07)', () => {
    expect(titleMenuSource).not.toMatch(/from\s+['"]\.\.\/ui(?:\/index(?:\.ts)?)?['"]/);
    expect(titleMenuSource).not.toMatch(/@base-ui/);
  });
});
