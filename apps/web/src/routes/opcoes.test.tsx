import { DEFAULT_USER_PREFERENCES, type UserPreferences } from '@searud/shared';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PREFERENCES_STORAGE_KEY } from '../lib/preferences';
import { createAppRouter } from '../router';
import { stubWebSocket } from '../test/fakes';
import { stubReducedMotion } from '../test/media';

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

function renderAt(path: string) {
  const router = createAppRouter(createMemoryHistory({ initialEntries: [path] }));
  const result = render(<RouterProvider router={router} />);
  return { router, ...result };
}

describe('/opcoes route', () => {
  beforeEach(() => {
    window.localStorage.clear();
    delete document.documentElement.dataset.graphicsQuality;
    stubReducedMotion(false);
  });

  afterEach(() => {
    window.localStorage.clear();
    delete document.documentElement.dataset.graphicsQuality;
  });

  it('redirects unauthenticated visitors to / without requesting preferences', async () => {
    const requests: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input, init) => {
        const key = `${init?.method ?? 'GET'} ${String(input)}`;
        requests.push(key);
        if (key === 'GET /api/me') {
          return jsonResponse(401, { error: 'unauthenticated' });
        }
        throw new Error(`unexpected request: ${key}`);
      }),
    );

    renderAt('/opcoes');

    expect(await screen.findByRole('link', { name: 'Entrar com Google' })).toBeTruthy();
    expect(requests.some((req) => req.includes('/api/preferences'))).toBe(false);
  });

  it('loads preferences, renders Audio/Graphics/Account sections and tolerates notifications 404', async () => {
    const serverPrefs: UserPreferences = {
      masterVolume: 75,
      sfxVolume: 60,
      musicVolume: 45,
      muted: true,
      graphicsQuality: 'medium',
    };
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input, init) => {
        const key = `${init?.method ?? 'GET'} ${String(input)}`;
        if (key === 'GET /api/me') return jsonResponse(200, { user });
        if (key === 'GET /api/preferences') return jsonResponse(200, serverPrefs);
        if (key === 'GET /api/notifications') return jsonResponse(404, { error: 'not_found' });
        throw new Error(`unexpected request: ${key}`);
      }),
    );

    renderAt('/opcoes');

    expect(await screen.findByRole('heading', { level: 2, name: 'Opções' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 3, name: 'Áudio' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 3, name: 'Qualidade gráfica' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 3, name: 'Conta' })).toBeTruthy();

    const muteSwitch = screen.getByRole('switch', { name: 'Silenciar tudo' });
    expect(muteSwitch.getAttribute('aria-checked')).toBe('true');

    expect((screen.getByLabelText('Volume geral') as HTMLInputElement).value).toBe('75');
    expect((screen.getByLabelText('Música') as HTMLInputElement).value).toBe('45');
    expect((screen.getByLabelText('Efeitos sonoros') as HTMLInputElement).value).toBe('60');

    expect((screen.getByRole('radio', { name: 'Média' }) as HTMLInputElement).checked).toBe(true);
    expect(document.documentElement.dataset.graphicsQuality).toBe('medium');

    expect(screen.getByText('Baldo')).toBeTruthy();
    expect(screen.getByText('baldo@example.com')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Política de privacidade' }).getAttribute('href')).toBe(
      '/privacidade',
    );
  });

  it('applies graphics quality immediately (live preview + local cache) and saves via PUT /api/preferences', async () => {
    let savedPayload: unknown = null;
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input, init) => {
        const key = `${init?.method ?? 'GET'} ${String(input)}`;
        if (key === 'GET /api/me') return jsonResponse(200, { user });
        if (key === 'GET /api/preferences') return jsonResponse(200, DEFAULT_USER_PREFERENCES);
        if (key === 'GET /api/notifications') return jsonResponse(200, { invites: [] });
        if (key === 'PUT /api/preferences') {
          savedPayload = JSON.parse(String(init?.body));
          return jsonResponse(200, savedPayload);
        }
        throw new Error(`unexpected request: ${key}`);
      }),
    );

    renderAt('/opcoes');

    await screen.findByRole('heading', { level: 2, name: 'Opções' });
    expect(document.documentElement.dataset.graphicsQuality).toBe('high');

    // Immediate preview + cache update before clicking save.
    fireEvent.click(screen.getByRole('radio', { name: 'Baixa' }));
    expect(document.documentElement.dataset.graphicsQuality).toBe('low');
    expect(
      JSON.parse(window.localStorage.getItem(PREFERENCES_STORAGE_KEY) ?? '{}').graphicsQuality,
    ).toBe('low');

    // Adjust audio settings.
    fireEvent.click(screen.getByRole('switch', { name: 'Silenciar tudo' }));
    fireEvent.change(screen.getByLabelText('Volume geral'), { target: { value: '50' } });
    fireEvent.change(screen.getByLabelText('Música'), { target: { value: '25' } });
    fireEvent.change(screen.getByLabelText('Efeitos sonoros'), { target: { value: '90' } });

    fireEvent.click(screen.getByRole('button', { name: 'Salvar opções' }));

    expect(await screen.findByText('Opções salvas.')).toBeTruthy();
    expect(savedPayload).toEqual({
      masterVolume: 50,
      musicVolume: 25,
      sfxVolume: 90,
      muted: true,
      graphicsQuality: 'low',
    });
  });

  it('shows a clear error notification when saving preferences fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input, init) => {
        const key = `${init?.method ?? 'GET'} ${String(input)}`;
        if (key === 'GET /api/me') return jsonResponse(200, { user });
        if (key === 'GET /api/preferences') return jsonResponse(200, DEFAULT_USER_PREFERENCES);
        if (key === 'GET /api/notifications') return jsonResponse(200, { invites: [] });
        if (key === 'PUT /api/preferences') return jsonResponse(500, { error: 'internal' });
        throw new Error(`unexpected request: ${key}`);
      }),
    );

    renderAt('/opcoes');

    await screen.findByRole('heading', { level: 2, name: 'Opções' });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar opções' }));

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Não foi possível salvar as opções. Tente de novo.',
    );
  });

  it('carries the live graphics quality choice back to TitleScene when navigating to /', async () => {
    stubWebSocket();
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input, init) => {
        const key = `${init?.method ?? 'GET'} ${String(input)}`;
        if (key === 'GET /api/me') return jsonResponse(200, { user });
        if (key === 'GET /api/preferences') return jsonResponse(200, DEFAULT_USER_PREFERENCES);
        if (key === 'GET /api/notifications') return jsonResponse(200, { invites: [] });
        throw new Error(`unexpected request: ${key}`);
      }),
    );

    const { container } = renderAt('/opcoes');

    await screen.findByRole('heading', { level: 2, name: 'Opções' });
    fireEvent.click(screen.getByRole('radio', { name: 'Baixa' }));

    fireEvent.click(screen.getByRole('link', { name: 'Searud — voltar ao início' }));

    await screen.findByText('Olá, Baldo');
    const scene = container.querySelector('.title-scene');
    expect(scene?.getAttribute('data-quality')).toBe('low');
    expect(container.querySelectorAll('.title-scene__fog')).toHaveLength(0);
    expect(container.querySelectorAll('.title-scene__ember')).toHaveLength(0);
  });

  it('logs out from the Conta section and returns to the login screen', async () => {
    let signedIn = true;
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input, init) => {
        const key = `${init?.method ?? 'GET'} ${String(input)}`;
        if (key === 'GET /api/me') {
          return signedIn
            ? jsonResponse(200, { user })
            : jsonResponse(401, { error: 'unauthenticated' });
        }
        if (key === 'GET /api/preferences') return jsonResponse(200, DEFAULT_USER_PREFERENCES);
        if (key === 'GET /api/notifications') return jsonResponse(200, { invites: [] });
        if (key === 'POST /auth/logout') {
          signedIn = false;
          return new Response(null, { status: 204 });
        }
        throw new Error(`unexpected request: ${key}`);
      }),
    );

    renderAt('/opcoes');

    const accountSection = await screen.findByRole('region', { name: 'Conta' });
    fireEvent.click(within(accountSection).getByRole('button', { name: 'Sair' }));

    expect(await screen.findByRole('link', { name: 'Entrar com Google' })).toBeTruthy();
  });

  it('clears cached home data on logout from /opcoes so returning to / never flashes the old session', async () => {
    const sockets = stubWebSocket();
    let signedIn = true;
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input, init) => {
        const key = `${init?.method ?? 'GET'} ${String(input)}`;
        if (key === 'GET /api/me') {
          return signedIn
            ? jsonResponse(200, { user })
            : jsonResponse(401, { error: 'unauthenticated' });
        }
        if (key === 'GET /api/preferences') return jsonResponse(200, DEFAULT_USER_PREFERENCES);
        if (key === 'GET /api/notifications') return jsonResponse(200, { invites: [] });
        if (key === 'POST /auth/logout') {
          signedIn = false;
          return new Response(null, { status: 204 });
        }
        throw new Error(`unexpected request: ${key}`);
      }),
    );

    renderAt('/');
    await screen.findByText('Olá, Baldo');
    expect(sockets).toHaveLength(1);

    fireEvent.click(screen.getByRole('link', { name: 'Opções' }));
    await screen.findByRole('heading', { level: 2, name: 'Opções' });

    const banner = screen.getByRole('banner');
    fireEvent.click(within(banner).getByRole('button', { name: 'Sair' }));

    expect(await screen.findByRole('link', { name: 'Entrar com Google' })).toBeTruthy();
    expect(screen.queryByText('Olá, Baldo')).toBeNull();
    // Returning to / must not reopen a WebSocket with stale cached HomeLoaderData.
    expect(sockets).toHaveLength(1);
  });
});
