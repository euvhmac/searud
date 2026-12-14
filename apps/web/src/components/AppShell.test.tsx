import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AppShell, type AppShellProps } from './AppShell';

function renderInRouter(props: Omit<AppShellProps, 'children'>, initialPath = '/opcoes') {
  const rootRoute = createRootRoute({ component: Outlet });
  const homeRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    component: () => <p>Tela inicial</p>,
  });
  const opcoesRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/opcoes',
    component: () => (
      <AppShell {...props}>
        <p>Conteúdo interno</p>
      </AppShell>
    ),
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([homeRoute, opcoesRoute]),
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  });

  render(<RouterProvider router={router} />);
  return router;
}

describe('AppShell', () => {
  it('renders the clickable wordmark, navigation links, Sair button and content inside Frame', async () => {
    renderInRouter({ title: 'Opções', wide: true });

    const banner = await screen.findByRole('banner');
    const brandLink = within(banner).getByRole('link', { name: 'Searud — voltar ao início' });
    expect(brandLink.getAttribute('href')).toBe('/');
    expect(brandLink.querySelector('img')?.getAttribute('alt')).toBe('');

    const nav = within(banner).getByRole('navigation', { name: 'Navegação principal' });
    expect(within(nav).getByRole('link', { name: 'Campanhas' }).getAttribute('href')).toBe(
      '/campanhas',
    );
    expect(within(nav).getByRole('link', { name: 'Notificações' }).getAttribute('href')).toBe(
      '/notificacoes',
    );
    const opcoesLink = within(nav).getByRole('link', { name: 'Opções' });
    expect(opcoesLink.getAttribute('href')).toBe('/opcoes');
    expect(opcoesLink.getAttribute('aria-current')).toBe('page');

    expect(within(banner).getByRole('button', { name: 'Sair' })).toBeTruthy();

    const main = screen.getByRole('main');
    expect(main.getAttribute('data-wide')).toBe('');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Searud');
    expect(screen.getByRole('heading', { level: 2, name: 'Opções' })).toBeTruthy();
    expect(screen.getByText('Conteúdo interno')).toBeTruthy();
  });

  it('shows an ember Badge on Notificações only when pendingInvitesCount > 0', async () => {
    renderInRouter({ title: 'Opções', pendingInvitesCount: 3 });

    const nav = await screen.findByRole('navigation', { name: 'Navegação principal' });
    const notifLink = within(nav).getByRole('link', { name: /Notificações/ });
    const badge = notifLink.querySelector('.ui-badge');
    expect(badge?.textContent).toBe('3');
    expect(badge?.getAttribute('data-tone')).toBe('ember');
  });

  it('calls POST /auth/logout and navigates back to / when Sair is clicked', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);

    renderInRouter({ title: 'Opções' });

    fireEvent.click(await screen.findByRole('button', { name: 'Sair' }));

    expect(await screen.findByText('Tela inicial')).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith('/auth/logout', { method: 'POST' });
  });

  it('shows an error notification if logout fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(
        async () =>
          new Response(JSON.stringify({ error: 'internal' }), {
            status: 500,
            headers: { 'Content-Type': 'application/json' },
          }),
      ),
    );

    renderInRouter({ title: 'Opções' });

    fireEvent.click(await screen.findByRole('button', { name: 'Sair' }));

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Não foi possível sair. Tente de novo.',
    );
  });
});
