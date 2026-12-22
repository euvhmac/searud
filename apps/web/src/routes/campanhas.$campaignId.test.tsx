import {
  type CampaignDetail,
  DEFAULT_FREE_SETTINGS,
  DEFAULT_SOTDL_SETTINGS,
  type GameSessionSummary,
  type InviteLink,
} from '@searud/shared';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAppRouter } from '../router';
import { stubReducedMotion } from '../test/media';

const gmUser = {
  id: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
  email: 'mestre@example.com',
  name: 'Mestre',
};

const playerUser = {
  id: 'a47ac10b-58cc-4372-a567-0e02b2c3d479',
  email: 'baldo@example.com',
  name: 'Baldo',
};

const campaignId = '22222222-2222-4222-8222-222222222222';
const sessionId = '33333333-3333-4333-8333-333333333333';
const inviteId = '44444444-4444-4444-8444-444444444444';

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function makeGmCampaign(overrides: Partial<CampaignDetail> = {}): CampaignDetail {
  const base: CampaignDetail = {
    id: campaignId,
    name: 'Sombras de Rûl',
    description: 'Uma campanha de fronteira.',
    ruleset: 'sotdl',
    rulesetSettings: { ...DEFAULT_SOTDL_SETTINGS },
    rulesetLocked: false,
    role: 'gm',
    memberCount: 2,
    nextSession: null,
    createdAt: '2026-12-10T18:00:00.000Z',
    members: [
      {
        userId: playerUser.id,
        displayName: 'Baldo',
        role: 'player',
        joinedAt: '2026-12-11T18:00:00.000Z',
        email: 'baldo@example.com',
      },
      {
        userId: gmUser.id,
        displayName: 'Mestre',
        role: 'gm',
        joinedAt: '2026-12-10T18:00:00.000Z',
        email: 'mestre@example.com',
      },
    ],
    completedSessions: [],
    pendingInvites: [
      {
        id: inviteId,
        email: 'convidado@example.com',
        status: 'pending',
        createdAt: '2026-12-12T18:00:00.000Z',
      },
    ],
    activeInviteLink: null,
  };
  return { ...base, ...overrides } as CampaignDetail;
}

function makePlayerCampaign(overrides: Partial<CampaignDetail> = {}): CampaignDetail {
  const base: CampaignDetail = {
    id: campaignId,
    name: 'Sombras de Rûl',
    description: 'Uma campanha de fronteira.',
    ruleset: 'sotdl',
    rulesetSettings: { ...DEFAULT_SOTDL_SETTINGS },
    rulesetLocked: false,
    role: 'player',
    memberCount: 2,
    nextSession: {
      id: sessionId,
      number: 1,
      title: 'A taverna em chamas',
      status: 'prepared',
      scheduledFor: '2026-12-20T22:00:00.000Z',
      entryOpenedAt: null,
    },
    createdAt: '2026-12-10T18:00:00.000Z',
    members: [
      {
        userId: playerUser.id,
        displayName: 'Baldo',
        role: 'player',
        joinedAt: '2026-12-11T18:00:00.000Z',
        email: 'baldo@example.com',
      },
      {
        userId: gmUser.id,
        displayName: 'Mestre',
        role: 'gm',
        joinedAt: '2026-12-10T18:00:00.000Z',
      },
    ],
    completedSessions: [],
  };
  return { ...base, ...overrides } as CampaignDetail;
}

function renderAt(path: string) {
  const router = createAppRouter(createMemoryHistory({ initialEntries: [path] }));
  const result = render(<RouterProvider router={router} />);
  return { router, ...result };
}

describe('/campanhas/$campaignId route', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('redirects unauthenticated visitors to / without requesting campaign detail', async () => {
    stubReducedMotion(false);
    const requests: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input, init) => {
        const key = `${init?.method ?? 'GET'} ${String(input)}`;
        requests.push(key);
        if (key === 'GET /api/me') return jsonResponse(401, { error: 'unauthenticated' });
        throw new Error(`unexpected request: ${key}`);
      }),
    );

    renderAt(`/campanhas/${campaignId}`);

    expect(await screen.findByRole('link', { name: 'Entrar com Google' })).toBeTruthy();
    expect(requests.some((req) => req.includes('/api/campaigns'))).toBe(false);
  });

  it('renders a clean "Campanha não encontrada" state on 404 with a link back to /campanhas', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input, init) => {
        const key = `${init?.method ?? 'GET'} ${String(input)}`;
        if (key === 'GET /api/me') return jsonResponse(200, { user: playerUser });
        if (key === `GET /api/campaigns/${campaignId}`) {
          return jsonResponse(404, { error: 'not_found' });
        }
        if (key === 'GET /api/notifications') return jsonResponse(200, { invites: [] });
        throw new Error(`unexpected request: ${key}`);
      }),
    );

    renderAt(`/campanhas/${campaignId}`);

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Campanha não encontrada' }),
    ).toBeTruthy();
    const backLink = screen.getByRole('link', { name: 'Voltar para Minhas campanhas' });
    expect(backLink.getAttribute('href')).toBe('/campanhas');
  });

  it('renders player view without GM panel, orders GM first in members, and supports leaving via modal', async () => {
    let leftCalled = false;
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input, init) => {
        const key = `${init?.method ?? 'GET'} ${String(input)}`;
        if (key === 'GET /api/me') return jsonResponse(200, { user: playerUser });
        if (key === `GET /api/campaigns/${campaignId}`) {
          return jsonResponse(200, makePlayerCampaign());
        }
        if (key === 'GET /api/notifications') return jsonResponse(200, { invites: [] });
        if (key === `POST /api/campaigns/${campaignId}/leave`) {
          leftCalled = true;
          return new Response(null, { status: 204 });
        }
        throw new Error(`unexpected request: ${key}`);
      }),
    );

    const { router } = renderAt(`/campanhas/${campaignId}?rejoined=true`);

    expect(await screen.findByRole('heading', { level: 2, name: 'Sombras de Rûl' })).toBeTruthy();
    expect(screen.getByText('Você voltou para a campanha.')).toBeTruthy();
    expect(screen.getByText('Uma campanha de fronteira.')).toBeTruthy();
    expect(screen.getByText('SotDL')).toBeTruthy();
    expect(
      screen.getByText(
        'Nenhuma sessão concluída ainda. Quando a primeira terminar, o histórico aparece aqui.',
      ),
    ).toBeTruthy();

    // GM-only panel and controls must not exist for a player.
    expect(screen.queryByRole('heading', { name: 'Painel do Mestre' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Liberar entrada' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Reagendar' })).toBeNull();

    // Members list puts GM first.
    const membersRegion = screen.getByRole('region', { name: 'Participantes' });
    const memberItems = within(membersRegion).getAllByRole('listitem');
    expect(memberItems[0]?.textContent).toContain('Mestre');
    expect(memberItems[1]?.textContent).toContain('Baldo');

    // Player sees "Sair da campanha" and opens confirmation modal.
    fireEvent.click(screen.getByRole('button', { name: 'Sair da campanha' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain(
      'A campanha vai sumir da sua lista, mas o seu personagem continua salvo. Se voltar um dia com um novo convite, você retoma de onde parou.',
    );

    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirmar saída' }));
    await vi.waitFor(() => {
      expect(leftCalled).toBe(true);
      expect(router.state.location.pathname).toBe('/campanhas');
    });
  });

  it('auto-enables "Entrar na sessão" when the 15-second clock reaches scheduledFor and navigates to /sessao/$sessionId', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-12-20T21:59:50.000Z'));

    const campaign = makePlayerCampaign({
      nextSession: {
        id: sessionId,
        number: 1,
        title: 'A taverna em chamas',
        status: 'prepared',
        scheduledFor: '2026-12-20T22:00:00.000Z',
        entryOpenedAt: '2026-12-20T21:50:00.000Z',
      },
    });

    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input, init) => {
        const key = `${init?.method ?? 'GET'} ${String(input)}`;
        if (key === 'GET /api/me') return jsonResponse(200, { user: playerUser });
        if (key === `GET /api/campaigns/${campaignId}`) return jsonResponse(200, campaign);
        if (key === 'GET /api/notifications') return jsonResponse(200, { invites: [] });
        throw new Error(`unexpected request: ${key}`);
      }),
    );

    const { router } = renderAt(`/campanhas/${campaignId}`);

    const enterButton = (await screen.findByRole('button', {
      name: 'Entrar na sessão',
    })) as HTMLButtonElement;
    expect(enterButton.disabled).toBe(true);
    expect(screen.getByText('O mestre já liberou; o botão ativa no horário marcado.')).toBeTruthy();

    // Advance 15 seconds so now becomes 22:00:05Z (>= scheduledFor).
    await act(async () => {
      await vi.advanceTimersByTimeAsync(15_000);
    });

    expect(enterButton.disabled).toBe(false);
    expect(screen.getByText('Entrada liberada! Você já pode entrar na sessão.')).toBeTruthy();

    fireEvent.click(enterButton);
    await vi.waitFor(() => {
      expect(router.state.location.pathname).toBe(`/sessao/${sessionId}`);
    });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('re-evaluates session entry immediately on visibilitychange when returning to the tab', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-12-20T21:59:55.000Z'));

    const campaign = makePlayerCampaign({
      nextSession: {
        id: sessionId,
        number: 1,
        title: 'A taverna em chamas',
        status: 'prepared',
        scheduledFor: '2026-12-20T22:00:00.000Z',
        entryOpenedAt: '2026-12-20T21:50:00.000Z',
      },
    });

    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input, init) => {
        const key = `${init?.method ?? 'GET'} ${String(input)}`;
        if (key === 'GET /api/me') return jsonResponse(200, { user: playerUser });
        if (key === `GET /api/campaigns/${campaignId}`) return jsonResponse(200, campaign);
        if (key === 'GET /api/notifications') return jsonResponse(200, { invites: [] });
        throw new Error(`unexpected request: ${key}`);
      }),
    );

    renderAt(`/campanhas/${campaignId}`);

    const enterButton = (await screen.findByRole('button', {
      name: 'Entrar na sessão',
    })) as HTMLButtonElement;
    expect(enterButton.disabled).toBe(true);

    // Jump system clock forward without triggering the 15s interval and fire visibilitychange.
    vi.setSystemTime(new Date('2026-12-20T22:00:01.000Z'));
    Object.defineProperty(document, 'visibilityState', {
      value: 'visible',
      configurable: true,
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    expect(enterButton.disabled).toBe(false);
  });

  it('lets the GM schedule, open/close entry, reschedule, manage invites/links and edit settings without showing Leave', async () => {
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    let currentSession: GameSessionSummary | null = null;
    let currentLink: InviteLink | null = null;
    let updatedCampaignPayload: unknown = null;

    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input, init) => {
        const key = `${init?.method ?? 'GET'} ${String(input)}`;
        if (key === 'GET /api/me') return jsonResponse(200, { user: gmUser });
        if (key === `GET /api/campaigns/${campaignId}`) {
          return jsonResponse(200, makeGmCampaign());
        }
        if (key === 'GET /api/notifications') return jsonResponse(200, { invites: [] });
        if (key === `POST /api/campaigns/${campaignId}/sessions`) {
          const body = JSON.parse(String(init?.body)) as { title: string; scheduledFor: string };
          currentSession = {
            id: sessionId,
            number: 1,
            title: body.title,
            status: 'prepared',
            scheduledFor: body.scheduledFor,
            entryOpenedAt: null,
          };
          return jsonResponse(201, currentSession);
        }
        if (key === `PATCH /api/campaigns/${campaignId}/sessions/${sessionId}`) {
          const body = JSON.parse(String(init?.body)) as {
            title?: string;
            scheduledFor?: string | null;
            entryOpen?: boolean;
          };
          currentSession = {
            ...(currentSession as GameSessionSummary),
            title: body.title ?? currentSession?.title ?? '',
            scheduledFor:
              body.scheduledFor !== undefined
                ? body.scheduledFor
                : (currentSession?.scheduledFor ?? null),
            entryOpenedAt:
              body.entryOpen === undefined
                ? (currentSession?.entryOpenedAt ?? null)
                : body.entryOpen
                  ? '2026-12-14T21:00:00.000Z'
                  : null,
          };
          return jsonResponse(200, currentSession);
        }
        if (key === `POST /api/campaigns/${campaignId}/invites`) {
          const body = JSON.parse(String(init?.body)) as { email: string };
          return jsonResponse(201, {
            id: '55555555-5555-4555-8555-555555555555',
            email: body.email,
            status: 'pending',
            createdAt: '2026-12-14T21:00:00.000Z',
          });
        }
        if (key === `DELETE /api/campaigns/${campaignId}/invites/${inviteId}`) {
          return new Response(null, { status: 204 });
        }
        if (key === `POST /api/campaigns/${campaignId}/invite-link`) {
          currentLink = {
            code: currentLink === null ? 'FirstCode1234567890123' : 'SecondCode123456789012',
            expiresAt: '2026-12-21T21:00:00.000Z',
            createdAt: '2026-12-14T21:00:00.000Z',
          };
          return jsonResponse(201, currentLink);
        }
        if (key === `DELETE /api/campaigns/${campaignId}/invite-link`) {
          currentLink = null;
          return new Response(null, { status: 204 });
        }
        if (key === `PATCH /api/campaigns/${campaignId}`) {
          updatedCampaignPayload = JSON.parse(String(init?.body));
          const patch = updatedCampaignPayload as {
            name: string;
            description: string;
            rulesetSettings: typeof DEFAULT_SOTDL_SETTINGS;
          };
          return jsonResponse(
            200,
            makeGmCampaign({
              name: patch.name,
              description: patch.description,
              rulesetSettings: patch.rulesetSettings,
            }),
          );
        }
        throw new Error(`unexpected request: ${key}`);
      }),
    );

    renderAt(`/campanhas/${campaignId}`);

    expect(await screen.findByRole('heading', { name: 'Painel do Mestre' })).toBeTruthy();
    // GM cannot leave their own campaign.
    expect(screen.queryByRole('button', { name: 'Sair da campanha' })).toBeNull();

    // 1. Schedule session
    const scheduleForm = screen.getByRole('form', { name: 'Agendar próxima sessão' });
    fireEvent.change(within(scheduleForm).getByLabelText('Título da sessão (opcional)'), {
      target: { value: 'Prólogo' },
    });
    fireEvent.change(within(scheduleForm).getByLabelText('Data e hora'), {
      target: { value: '2026-12-25T20:00' },
    });
    fireEvent.click(within(scheduleForm).getByRole('button', { name: 'Agendar sessão' }));
    expect(await screen.findByText('Próxima sessão agendada.')).toBeTruthy();
    expect(screen.getByText('Sessão #1 · Prólogo')).toBeTruthy();

    // 2. Toggle entry open -> close
    fireEvent.click(screen.getByRole('button', { name: 'Liberar entrada' }));
    expect(await screen.findByText('Entrada liberada pelo mestre.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Fechar entrada' }));
    expect(await screen.findByText('Entrada fechada pelo mestre.')).toBeTruthy();

    // 3. Reschedule session
    fireEvent.click(screen.getByRole('button', { name: 'Reagendar' }));
    const rescheduleForm = screen.getByRole('form', { name: 'Reagendar sessão' });
    fireEvent.change(within(rescheduleForm).getByLabelText('Título da sessão (opcional)'), {
      target: { value: 'Prólogo revisado' },
    });
    fireEvent.click(within(rescheduleForm).getByRole('button', { name: 'Salvar agendamento' }));
    expect(await screen.findByText('Agendamento atualizado.')).toBeTruthy();
    expect(screen.getByText('Sessão #1 · Prólogo revisado')).toBeTruthy();

    // 4. Email invites: send + revoke existing
    const emailSection = screen.getByRole('region', { name: 'Convidar por e-mail' });
    fireEvent.change(within(emailSection).getByLabelText('E-mail do jogador'), {
      target: { value: 'novo@example.com' },
    });
    fireEvent.click(within(emailSection).getByRole('button', { name: 'Enviar convite' }));
    expect(await within(emailSection).findByText('novo@example.com')).toBeTruthy();

    const revokeButtons = within(emailSection).getAllByRole('button', { name: 'Revogar' });
    // Second item is the original inviteId (`convidado@example.com`) since new invite prepends.
    fireEvent.click(revokeButtons[1] as HTMLElement);
    await vi.waitFor(() => {
      expect(within(emailSection).queryByText('convidado@example.com')).toBeNull();
    });

    // 5. Shareable invite link: generate -> copy -> rotate -> revoke
    const linkSection = screen.getByRole('region', { name: 'Link de convite compartilhável' });
    fireEvent.click(within(linkSection).getByRole('button', { name: 'Gerar link de convite' }));
    expect(
      await within(linkSection).findByText(
        `${window.location.origin}/convite/FirstCode1234567890123`,
      ),
    ).toBeTruthy();

    fireEvent.click(within(linkSection).getByRole('button', { name: 'Copiar link' }));
    expect(await within(linkSection).findByText('Link copiado!')).toBeTruthy();
    expect(writeText).toHaveBeenCalledWith(
      `${window.location.origin}/convite/FirstCode1234567890123`,
    );

    fireEvent.click(within(linkSection).getByRole('button', { name: 'Gerar novo' }));
    expect(
      await within(linkSection).findByText(
        `${window.location.origin}/convite/SecondCode123456789012`,
      ),
    ).toBeTruthy();

    fireEvent.click(within(linkSection).getByRole('button', { name: 'Revogar' }));
    expect(
      await within(linkSection).findByRole('button', { name: 'Gerar link de convite' }),
    ).toBeTruthy();

    // 6. Edit campaign settings (SotDL)
    const settingsSection = screen.getByRole('region', { name: 'Ajustes da campanha' });
    fireEvent.change(within(settingsSection).getByLabelText('Nome da campanha'), {
      target: { value: 'Crônicas de Rûl' },
    });
    fireEvent.click(within(settingsSection).getByRole('switch', { name: 'Usar Corrupção' }));
    fireEvent.click(within(settingsSection).getByRole('button', { name: 'Salvar ajustes' }));

    expect(await within(settingsSection).findByText('Ajustes da campanha salvos.')).toBeTruthy();
    expect(updatedCampaignPayload).toEqual({
      name: 'Crônicas de Rûl',
      description: 'Uma campanha de fronteira.',
      rulesetSettings: {
        ...DEFAULT_SOTDL_SETTINGS,
        useCorruption: false,
      },
    });
  });

  it('renders Free ruleset settings controls for a Livre campaign', async () => {
    const freeCampaign: CampaignDetail = {
      id: campaignId,
      name: 'Mesa Livre',
      description: '',
      ruleset: 'free',
      rulesetSettings: { ...DEFAULT_FREE_SETTINGS },
      rulesetLocked: false,
      role: 'gm',
      memberCount: 1,
      nextSession: null,
      createdAt: '2026-12-10T18:00:00.000Z',
      members: [
        {
          userId: gmUser.id,
          displayName: 'Mestre',
          role: 'gm',
          joinedAt: '2026-12-10T18:00:00.000Z',
          email: 'mestre@example.com',
        },
      ],
      completedSessions: [],
      pendingInvites: [],
      activeInviteLink: null,
    };

    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input, init) => {
        const key = `${init?.method ?? 'GET'} ${String(input)}`;
        if (key === 'GET /api/me') return jsonResponse(200, { user: gmUser });
        if (key === `GET /api/campaigns/${campaignId}`) return jsonResponse(200, freeCampaign);
        if (key === 'GET /api/notifications') return jsonResponse(200, { invites: [] });
        throw new Error(`unexpected request: ${key}`);
      }),
    );

    renderAt(`/campanhas/${campaignId}`);

    const settingsSection = await screen.findByRole('region', { name: 'Ajustes da campanha' });
    expect(
      within(settingsSection).getByRole('switch', {
        name: 'Permitir rolagens livres dos jogadores',
      }),
    ).toBeTruthy();
    expect(within(settingsSection).queryByRole('switch', { name: 'Usar Corrupção' })).toBeNull();
  });

  it('preserves unsaved campaign settings edits when invites or invite links change', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input, init) => {
        const key = `${init?.method ?? 'GET'} ${String(input)}`;
        if (key === 'GET /api/me') return jsonResponse(200, { user: gmUser });
        if (key === `GET /api/campaigns/${campaignId}`) {
          return jsonResponse(200, makeGmCampaign());
        }
        if (key === 'GET /api/notifications') return jsonResponse(200, { invites: [] });
        if (key === `POST /api/campaigns/${campaignId}/invite-link`) {
          return jsonResponse(201, {
            code: 'PreserveDraftCode12345',
            expiresAt: '2026-12-21T21:00:00.000Z',
            createdAt: '2026-12-14T21:00:00.000Z',
          });
        }
        throw new Error(`unexpected request: ${key}`);
      }),
    );

    renderAt(`/campanhas/${campaignId}`);

    const settingsSection = await screen.findByRole('region', { name: 'Ajustes da campanha' });
    const nameField = within(settingsSection).getByLabelText(
      'Nome da campanha',
    ) as HTMLInputElement;
    fireEvent.change(nameField, { target: { value: 'Rascunho não salvo' } });
    expect(nameField.value).toBe('Rascunho não salvo');

    const linkSection = screen.getByRole('region', { name: 'Link de convite compartilhável' });
    fireEvent.click(within(linkSection).getByRole('button', { name: 'Gerar link de convite' }));
    expect(
      await within(linkSection).findByText(
        `${window.location.origin}/convite/PreserveDraftCode12345`,
      ),
    ).toBeTruthy();

    expect(nameField.value).toBe('Rascunho não salvo');
  });
});
