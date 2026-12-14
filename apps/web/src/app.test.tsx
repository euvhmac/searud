import { AuthErrorCodeSchema } from '@searud/shared';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AUTH_ERROR_MESSAGES } from './lib/auth-errors';
import { createAppRouter } from './router';
import { socketAt, stubWebSocket } from './test/fakes';

const user = {
  id: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
  email: 'baldo@example.com',
  name: 'Baldo',
};

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const noSession = () => jsonResponse(401, { error: 'unauthenticated' });
const loggedIn = () => jsonResponse(200, { user });
const noNotifications = () => jsonResponse(200, { invites: [] });

/** A server double: each handler answers one `METHOD /path`; anything else fails the test. */
function stubServer(handlers: Record<string, () => Response>) {
  const requests: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>(async (input, init) => {
      const request = `${init?.method ?? 'GET'} ${String(input)}`;
      requests.push(request);
      const handler = handlers[request];
      if (handler === undefined) {
        throw new Error(`unexpected request: ${request}`);
      }
      return handler();
    }),
  );
  return requests;
}

function renderApp(path = '/') {
  const router = createAppRouter(createMemoryHistory({ initialEntries: [path] }));
  render(<RouterProvider router={router} />);
  return router;
}

describe('login screen (no session)', () => {
  it('offers "Entrar com Google" as a plain link to /auth/login', async () => {
    const requests = stubServer({ 'GET /api/me': noSession });

    renderApp();

    const link = await screen.findByRole('link', { name: 'Entrar com Google' });
    expect(link.tagName).toBe('A');
    expect(link.getAttribute('href')).toBe('/auth/login');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Searud');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Sair' })).toBeNull();
    expect(requests).toEqual(['GET /api/me']);
  });

  it('links discreetly to the privacy policy', async () => {
    stubServer({ 'GET /api/me': noSession });

    renderApp();

    const link = await screen.findByRole('link', { name: 'Política de privacidade' });
    expect(link.getAttribute('href')).toBe('/privacidade');
  });

  it.each(AuthErrorCodeSchema.options)('explains ?auth_error=%s', async (code) => {
    stubServer({ 'GET /api/me': noSession });

    renderApp(`/?auth_error=${code}`);

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe(AUTH_ERROR_MESSAGES[code]);
    expect(screen.getByRole('link', { name: 'Entrar com Google' })).toBeTruthy();
  });

  it('tells a barred e-mail to ask the owner', async () => {
    stubServer({ 'GET /api/me': noSession });

    renderApp('/?auth_error=not_allowed');

    expect((await screen.findByRole('alert')).textContent).toBe(
      'E-mail sem acesso. Peça ao dono para liberar.',
    );
  });

  it('ignores an auth_error that is not one of the known codes', async () => {
    stubServer({ 'GET /api/me': noSession });

    renderApp('/?auth_error=something_else');

    await screen.findByRole('link', { name: 'Entrar com Google' });
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('privacy policy (public page)', () => {
  it('renders without a session, with no request to the server and no socket', async () => {
    const sockets = stubWebSocket();
    const requests = stubServer({});

    renderApp('/privacidade');

    expect(
      (await screen.findByRole('heading', { level: 2, name: 'Política de privacidade' })).tagName,
    ).toBe('H2');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Searud');
    expect(screen.getByText(/projeto pessoal, sem fins comerciais/)).toBeTruthy();
    expect(screen.getByText('13 de dezembro de 2026').getAttribute('datetime')).toBe('2026-12-13');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Sair' })).toBeNull();
    expect(requests).toEqual([]);
    expect(sockets).toHaveLength(0);
  });

  it('says who may get in and who gets an account, true in both modes of the server', async () => {
    stubServer({});

    renderApp('/privacidade');

    await screen.findByRole('heading', { name: 'O que é o Searud' });
    expect(screen.getByText(/Quem administra a instância decide quem pode entrar/)).toBeTruthy();
    expect(
      screen.getByText(/limitado a uma lista de convidados ou, por um período, liberado/),
    ).toBeTruthy();
    expect(screen.getByText(/Quem entra tem um cadastro criado/)).toBeTruthy();
    expect(screen.getByText(/não chega a ser cadastrado/)).toBeTruthy();
    expect(screen.getByText(/um e-mail que o Google não verificou é recusado/)).toBeTruthy();
    // The account outlives the opening: the page must not suggest it goes away on its own.
    expect(screen.getByText(/O cadastro não\s+expira sozinho/)).toBeTruthy();
    // The old text promised a closed list, which is false while the login is open.
    expect(screen.queryByText(/Só entra quem está numa lista/)).toBeNull();
    expect(screen.queryByText(/grupo fechado/)).toBeNull();
  });

  it('says which Google data it keeps, and for what', async () => {
    stubServer({});

    renderApp('/privacidade');

    await screen.findByRole('heading', { name: 'Login com Google' });
    for (const scope of ['openid', 'email', 'profile']) {
      expect(screen.getByText(scope).tagName).toBe('CODE');
    }
    expect(screen.getByText(/cookie de sessão/)).toBeTruthy();
    expect(screen.getByText(/não são vendidos nem compartilhados/)).toBeTruthy();
    expect(screen.getByText(/cookie temporário de até 10 minutos/)).toBeTruthy();
    expect(screen.getByText(/as do banco depois de 30 dias/)).toBeTruthy();
  });

  it('is reachable from the login screen and links back to it', async () => {
    stubServer({ 'GET /api/me': noSession });
    renderApp();

    fireEvent.click(await screen.findByRole('link', { name: 'Política de privacidade' }));

    await screen.findByRole('heading', { level: 2, name: 'Política de privacidade' });
    fireEvent.click(screen.getByRole('link', { name: 'Voltar ao início' }));
    expect(await screen.findByRole('link', { name: 'Entrar com Google' })).toBeTruthy();
  });
});

describe('greeting (with a session)', () => {
  it('greets the user and shows the full signed-in menu, connection and logout button', async () => {
    const sockets = stubWebSocket();
    stubServer({
      'GET /api/me': loggedIn,
      'GET /api/notifications': noNotifications,
    });

    renderApp();

    expect((await screen.findByText('Olá, Baldo')).tagName).toBe('P');
    expect(screen.getByRole('status').textContent).toBe('Conectando…');
    expect(screen.getByRole('link', { name: 'Minhas campanhas' }).getAttribute('href')).toBe(
      '/campanhas',
    );
    expect(screen.getByRole('link', { name: 'Criar campanha' }).getAttribute('href')).toBe(
      '/campanhas/nova',
    );
    expect(screen.getByRole('link', { name: 'Notificações' }).getAttribute('href')).toBe(
      '/notificacoes',
    );
    expect(screen.getByRole('link', { name: 'Opções' }).getAttribute('href')).toBe('/opcoes');
    expect(screen.getByRole('button', { name: 'Sair' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Entrar com Google' })).toBeNull();
    expect(sockets).toHaveLength(1);
  });

  it('shows an ember badge on Notificações when pending invites exist', async () => {
    stubWebSocket();
    stubServer({
      'GET /api/me': loggedIn,
      'GET /api/notifications': () =>
        jsonResponse(200, {
          invites: [
            {
              id: '11111111-1111-4111-8111-111111111111',
              campaignId: '22222222-2222-4222-8222-222222222222',
              campaignName: 'Sombras de Rûl',
              ruleset: 'sotdl',
              gmDisplayName: 'Mestre',
              createdAt: '2026-12-14T18:00:00.000Z',
            },
          ],
        }),
    });

    renderApp();

    const notifLink = await screen.findByRole('link', { name: /Notificações/ });
    const badge = notifLink.querySelector('.ui-badge');
    expect(badge?.textContent).toBe('1');
    expect(badge?.getAttribute('data-tone')).toBe('ember');
  });

  it('still loads the signed-in title screen when /api/notifications is unavailable', async () => {
    stubWebSocket();
    stubServer({
      'GET /api/me': loggedIn,
      'GET /api/notifications': () => jsonResponse(404, { error: 'not_found' }),
    });

    renderApp();

    expect(await screen.findByText('Olá, Baldo')).toBeTruthy();
    const notifLink = screen.getByRole('link', { name: 'Notificações' });
    expect(notifLink.querySelector('.ui-badge')).toBeNull();
  });

  it('falls back to the e-mail when Google gave no name', async () => {
    stubWebSocket();
    stubServer({
      'GET /api/me': () => jsonResponse(200, { user: { ...user, name: null } }),
      'GET /api/notifications': noNotifications,
    });

    renderApp();

    expect(await screen.findByText('Olá, baldo@example.com')).toBeTruthy();
  });

  it('ignores a stale ?auth_error once there is a session', async () => {
    stubWebSocket();
    stubServer({
      'GET /api/me': loggedIn,
      'GET /api/notifications': noNotifications,
    });

    renderApp('/?auth_error=not_allowed');

    await screen.findByText('Olá, Baldo');
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('logout', () => {
  it('posts to /auth/logout, closes the socket and goes back to the login screen', async () => {
    const sockets = stubWebSocket();
    let session = true;
    const requests = stubServer({
      'GET /api/me': () => (session ? loggedIn() : noSession()),
      'GET /api/notifications': noNotifications,
      'POST /auth/logout': () => {
        session = false;
        return new Response(null, { status: 204 });
      },
    });
    renderApp();
    fireEvent.click(await screen.findByRole('button', { name: 'Sair' }));

    await screen.findByRole('link', { name: 'Entrar com Google' });

    expect(requests).toEqual([
      'GET /api/me',
      'GET /api/notifications',
      'POST /auth/logout',
      'GET /api/me',
    ]);
    expect(socketAt(sockets, 0).closedByClientWith).toBe(1000);
    expect(screen.queryByText('Olá, Baldo')).toBeNull();
  });

  it('keeps the session on screen and says so when the server refuses', async () => {
    stubWebSocket();
    stubServer({
      'GET /api/me': loggedIn,
      'GET /api/notifications': noNotifications,
      'POST /auth/logout': () => jsonResponse(500, { error: 'internal' }),
    });
    renderApp();
    const button = await screen.findByRole('button', { name: 'Sair' });

    fireEvent.click(button);

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Não foi possível sair. Tente de novo.',
    );
    expect(screen.getByText('Olá, Baldo')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Sair' }) as HTMLButtonElement).disabled).toBe(
      false,
    );
  });
});

describe('failures', () => {
  it('says the server did not answer and retries on request', async () => {
    let serverUp = false;
    const requests = stubServer({
      'GET /api/me': () => (serverUp ? noSession() : jsonResponse(500, { error: 'internal' })),
    });
    renderApp();

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Não foi possível falar com o servidor.',
    );
    expect(screen.queryByRole('link', { name: 'Entrar com Google' })).toBeNull();

    serverUp = true;
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));

    await screen.findByRole('link', { name: 'Entrar com Google' });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(requests).toEqual(['GET /api/me', 'GET /api/me']);
  });

  it('says so for a path that is not a page, and links back home', async () => {
    stubServer({ 'GET /api/me': noSession });

    renderApp('/nada-aqui');

    expect(await screen.findByText('Página não encontrada.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Voltar ao início' }).getAttribute('href')).toBe('/');
  });
});
