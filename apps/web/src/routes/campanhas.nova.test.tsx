import { DEFAULT_FREE_SETTINGS, DEFAULT_SOTDL_SETTINGS } from '@searud/shared';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createAppRouter } from '../router';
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

describe('/campanhas/nova route', () => {
  beforeEach(() => {
    stubReducedMotion(false);
  });

  it('redirects unauthenticated visitors to /', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input, init) => {
        const key = `${init?.method ?? 'GET'} ${String(input)}`;
        if (key === 'GET /api/me') {
          return jsonResponse(401, { error: 'unauthenticated' });
        }
        throw new Error(`unexpected request: ${key}`);
      }),
    );

    renderAt('/campanhas/nova');

    expect(await screen.findByRole('link', { name: 'Entrar com Google' })).toBeTruthy();
  });

  it('renders defaults, lock notice and swaps settings when switching between SotDL and Livre', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input, init) => {
        const key = `${init?.method ?? 'GET'} ${String(input)}`;
        if (key === 'GET /api/me') return jsonResponse(200, { user });
        if (key === 'GET /api/notifications') return jsonResponse(200, { invites: [] });
        throw new Error(`unexpected request: ${key}`);
      }),
    );

    renderAt('/campanhas/nova');

    expect(await screen.findByRole('heading', { level: 2, name: 'Criar campanha' })).toBeTruthy();
    expect(
      screen.getByText(
        'As Regras não podem ser trocadas depois da primeira sessão. Os ajustes continuam editáveis.',
      ),
    ).toBeTruthy();
    expect(screen.getByText('0/500')).toBeTruthy();

    // Default ruleset is SotDL with default settings.
    expect(
      (screen.getByRole('radio', { name: 'Shadow of the Demon Lord' }) as HTMLInputElement).checked,
    ).toBe(true);
    expect((screen.getByRole('radio', { name: 'Nível 0' }) as HTMLInputElement).checked).toBe(true);
    expect(
      screen.getByRole('switch', { name: 'Usar Corrupção' }).getAttribute('aria-checked'),
    ).toBe('true');
    expect(
      screen.getByRole('switch', { name: 'Usar Insanidade' }).getAttribute('aria-checked'),
    ).toBe('true');
    expect((screen.getByRole('radio', { name: 'Padrão' }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByRole('radio', { name: '1 casa' }) as HTMLInputElement).checked).toBe(true);
    expect(
      screen.queryByRole('switch', { name: 'Permitir rolagens livres dos jogadores' }),
    ).toBeNull();

    // Customize a SotDL setting, switch to Livre, and verify settings swap cleanly.
    fireEvent.click(screen.getByRole('radio', { name: 'Nível 2' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Livre' }));

    expect(screen.queryByRole('radio', { name: 'Nível 0' })).toBeNull();
    expect(
      screen
        .getByRole('switch', { name: 'Permitir rolagens livres dos jogadores' })
        .getAttribute('aria-checked'),
    ).toBe('true');

    // Switching back to SotDL preserves the previously chosen level.
    fireEvent.click(screen.getByRole('radio', { name: 'Shadow of the Demon Lord' }));
    expect((screen.getByRole('radio', { name: 'Nível 2' }) as HTMLInputElement).checked).toBe(true);
  });

  it('validates campaign name client-side before sending POST /api/campaigns', async () => {
    const postSpy = vi.fn();
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input, init) => {
        const key = `${init?.method ?? 'GET'} ${String(input)}`;
        if (key === 'GET /api/me') return jsonResponse(200, { user });
        if (key === 'GET /api/notifications') return jsonResponse(200, { invites: [] });
        if (key === 'POST /api/campaigns') {
          postSpy();
          return jsonResponse(500, { error: 'should_not_be_called' });
        }
        throw new Error(`unexpected request: ${key}`);
      }),
    );

    renderAt('/campanhas/nova');

    await screen.findByRole('heading', { level: 2, name: 'Criar campanha' });
    const nameInput = screen.getByLabelText('Nome da campanha');

    // Empty name.
    fireEvent.click(screen.getByRole('button', { name: 'Criar campanha' }));
    expect(screen.getByText('Informe o nome da campanha.')).toBeTruthy();
    expect(nameInput.getAttribute('aria-invalid')).toBe('true');
    expect(postSpy).not.toHaveBeenCalled();

    // Too short (1 char after trim).
    fireEvent.change(nameInput, { target: { value: '  A  ' } });
    expect(screen.queryByText('Informe o nome da campanha.')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Criar campanha' }));
    expect(screen.getByText('O nome precisa ter pelo menos 2 caracteres.')).toBeTruthy();
    expect(nameInput.getAttribute('aria-invalid')).toBe('true');
    expect(postSpy).not.toHaveBeenCalled();
  });

  it('creates a SotDL campaign and navigates to /campanhas/$campaignId', async () => {
    let submittedPayload: unknown = null;
    const createdId = '55555555-5555-4555-8555-555555555555';
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input, init) => {
        const key = `${init?.method ?? 'GET'} ${String(input)}`;
        if (key === 'GET /api/me') return jsonResponse(200, { user });
        if (key === 'GET /api/notifications') return jsonResponse(200, { invites: [] });
        if (key === 'POST /api/campaigns') {
          submittedPayload = JSON.parse(String(init?.body));
          return jsonResponse(201, {
            id: createdId,
            name: 'Cinzas da Torre',
            description: 'Uma mesa sombria.',
            ruleset: 'sotdl',
            rulesetSettings: {
              ...DEFAULT_SOTDL_SETTINGS,
              startingLevel: 1,
              useCorruption: false,
              startingEquipment: 'gm_defined',
              diagonalRule: 'alternating_1_2',
            },
            rulesetLocked: false,
            role: 'gm',
            memberCount: 1,
            nextSession: null,
            createdAt: '2026-12-14T20:00:00.000Z',
            members: [
              {
                userId: user.id,
                displayName: 'Baldo',
                role: 'gm',
                joinedAt: '2026-12-14T20:00:00.000Z',
                email: user.email,
              },
            ],
            completedSessions: [],
            pendingInvites: [],
            activeInviteLink: null,
          });
        }
        throw new Error(`unexpected request: ${key}`);
      }),
    );

    const { router } = renderAt('/campanhas/nova');

    await screen.findByRole('heading', { level: 2, name: 'Criar campanha' });

    fireEvent.change(screen.getByLabelText('Nome da campanha'), {
      target: { value: '  Cinzas da Torre  ' },
    });
    fireEvent.change(screen.getByLabelText('Descrição (opcional)'), {
      target: { value: '  Uma mesa sombria.  ' },
    });
    fireEvent.click(screen.getByRole('radio', { name: 'Nível 1' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Usar Corrupção' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Definido pelo mestre' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Alternar 1-2' }));

    fireEvent.click(screen.getByRole('button', { name: 'Criar campanha' }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`/campanhas/${createdId}`);
    });

    expect(submittedPayload).toEqual({
      name: 'Cinzas da Torre',
      description: 'Uma mesa sombria.',
      ruleset: 'sotdl',
      rulesetSettings: {
        startingLevel: 1,
        useCorruption: false,
        useInsanity: true,
        startingEquipment: 'gm_defined',
        diagonalRule: 'alternating_1_2',
      },
    });
  });

  it('creates a Livre campaign with free settings and navigates to /campanhas/$campaignId', async () => {
    let submittedPayload: unknown = null;
    const createdId = '66666666-6666-4666-8666-666666666666';
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input, init) => {
        const key = `${init?.method ?? 'GET'} ${String(input)}`;
        if (key === 'GET /api/me') return jsonResponse(200, { user });
        if (key === 'GET /api/notifications') return jsonResponse(200, { invites: [] });
        if (key === 'POST /api/campaigns') {
          submittedPayload = JSON.parse(String(init?.body));
          return jsonResponse(201, {
            id: createdId,
            name: 'Crônicas Livres',
            description: '',
            ruleset: 'free',
            rulesetSettings: { ...DEFAULT_FREE_SETTINGS, allowPlayerFreeRolls: false },
            rulesetLocked: false,
            role: 'gm',
            memberCount: 1,
            nextSession: null,
            createdAt: '2026-12-14T20:00:00.000Z',
            members: [
              {
                userId: user.id,
                displayName: 'Baldo',
                role: 'gm',
                joinedAt: '2026-12-14T20:00:00.000Z',
              },
            ],
            completedSessions: [],
          });
        }
        throw new Error(`unexpected request: ${key}`);
      }),
    );

    const { router } = renderAt('/campanhas/nova');

    await screen.findByRole('heading', { level: 2, name: 'Criar campanha' });

    fireEvent.change(screen.getByLabelText('Nome da campanha'), {
      target: { value: 'Crônicas Livres' },
    });
    fireEvent.click(screen.getByRole('radio', { name: 'Livre' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Permitir rolagens livres dos jogadores' }));

    fireEvent.click(screen.getByRole('button', { name: 'Criar campanha' }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`/campanhas/${createdId}`);
    });

    expect(submittedPayload).toEqual({
      name: 'Crônicas Livres',
      description: '',
      ruleset: 'free',
      rulesetSettings: {
        allowPlayerFreeRolls: false,
      },
    });
  });

  it('shows an accessible error notification when the server rejects campaign creation', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input, init) => {
        const key = `${init?.method ?? 'GET'} ${String(input)}`;
        if (key === 'GET /api/me') return jsonResponse(200, { user });
        if (key === 'GET /api/notifications') return jsonResponse(200, { invites: [] });
        if (key === 'POST /api/campaigns') {
          return jsonResponse(500, { error: 'internal' });
        }
        throw new Error(`unexpected request: ${key}`);
      }),
    );

    renderAt('/campanhas/nova');

    await screen.findByRole('heading', { level: 2, name: 'Criar campanha' });
    fireEvent.change(screen.getByLabelText('Nome da campanha'), {
      target: { value: 'Campanha Falha' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Criar campanha' }));

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Não foi possível criar a campanha. Tente de novo.',
    );
    expect(
      (screen.getByRole('button', { name: 'Criar campanha' }) as HTMLButtonElement).disabled,
    ).toBe(false);
  });
});
