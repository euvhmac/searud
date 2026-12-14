import {
  type CampaignDetail,
  DEFAULT_SOTDL_SETTINGS,
  type NotificationInvite,
} from '@searud/shared';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createAppRouter } from '../router';
import { stubReducedMotion } from '../test/media';

const user = {
  id: 'a47ac10b-58cc-4372-a567-0e02b2c3d479',
  email: 'baldo@example.com',
  name: 'Baldo',
};

const campaignId = '22222222-2222-4222-8222-222222222222';
const inviteId = '44444444-4444-4444-8444-444444444444';

const sampleInvite: NotificationInvite = {
  id: inviteId,
  campaignId,
  campaignName: 'Sombras de Rûl',
  ruleset: 'sotdl',
  gmDisplayName: 'Mestre',
  createdAt: '2026-12-14T18:00:00.000Z',
};

const joinedCampaign: CampaignDetail = {
  id: campaignId,
  name: 'Sombras de Rûl',
  description: 'Aventura sombria.',
  ruleset: 'sotdl',
  rulesetSettings: { ...DEFAULT_SOTDL_SETTINGS },
  rulesetLocked: false,
  role: 'player',
  memberCount: 2,
  nextSession: null,
  createdAt: '2026-12-10T18:00:00.000Z',
  members: [
    {
      userId: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
      displayName: 'Mestre',
      role: 'gm',
      joinedAt: '2026-12-10T18:00:00.000Z',
    },
    {
      userId: user.id,
      displayName: 'Baldo',
      role: 'player',
      joinedAt: '2026-12-14T18:05:00.000Z',
      email: user.email,
    },
  ],
  completedSessions: [],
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

describe('/notificacoes route', () => {
  it('redirects unauthenticated visitors to / without calling /api/notifications', async () => {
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

    renderAt('/notificacoes');

    expect(await screen.findByRole('link', { name: 'Entrar com Google' })).toBeTruthy();
    expect(requests.some((req) => req.includes('/api/notifications'))).toBe(false);
  });

  it('renders empty state when there are no pending notifications', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input, init) => {
        const key = `${init?.method ?? 'GET'} ${String(input)}`;
        if (key === 'GET /api/me') return jsonResponse(200, { user });
        if (key === 'GET /api/notifications') return jsonResponse(200, { invites: [] });
        throw new Error(`unexpected request: ${key}`);
      }),
    );

    renderAt('/notificacoes');

    expect(await screen.findByRole('heading', { level: 2, name: 'Notificações' })).toBeTruthy();
    expect(screen.getByText('Nenhuma notificação pendente.')).toBeTruthy();
  });

  it('lists pending invites and removes one after declining', async () => {
    let declined = false;
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input, init) => {
        const key = `${init?.method ?? 'GET'} ${String(input)}`;
        if (key === 'GET /api/me') return jsonResponse(200, { user });
        if (key === 'GET /api/notifications') {
          return jsonResponse(200, { invites: declined ? [] : [sampleInvite] });
        }
        if (key === `POST /api/invites/${inviteId}/decline`) {
          declined = true;
          return new Response(null, { status: 204 });
        }
        throw new Error(`unexpected request: ${key}`);
      }),
    );

    renderAt('/notificacoes');

    expect(await screen.findByText('Sombras de Rûl')).toBeTruthy();
    expect(screen.getByText('Mestre: Mestre')).toBeTruthy();
    expect(screen.getByText('SotDL')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Recusar' }));

    expect(await screen.findByText('Convite recusado.')).toBeTruthy();
    expect(screen.getByText('Nenhuma notificação pendente.')).toBeTruthy();
    expect(declined).toBe(true);
  });

  it('accepts a pending invite, navigates to the campaign and shows rejoined feedback', async () => {
    let accepted = false;
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input, init) => {
        const key = `${init?.method ?? 'GET'} ${String(input)}`;
        if (key === 'GET /api/me') return jsonResponse(200, { user });
        if (key === 'GET /api/notifications') {
          return jsonResponse(200, { invites: accepted ? [] : [sampleInvite] });
        }
        if (key === `POST /api/invites/${inviteId}/accept`) {
          accepted = true;
          return jsonResponse(200, { campaignId, rejoined: true });
        }
        if (key === `GET /api/campaigns/${campaignId}`) {
          return jsonResponse(200, joinedCampaign);
        }
        throw new Error(`unexpected request: ${key}`);
      }),
    );

    const { router } = renderAt('/notificacoes');

    await screen.findByText('Sombras de Rûl');
    fireEvent.click(screen.getByRole('button', { name: 'Aceitar' }));

    expect(await screen.findByText('Você voltou para a campanha.')).toBeTruthy();
    expect(router.state.location.pathname).toBe(`/campanhas/${campaignId}`);
    expect(accepted).toBe(true);
  });

  it('displays an error alert when accepting fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input, init) => {
        const key = `${init?.method ?? 'GET'} ${String(input)}`;
        if (key === 'GET /api/me') return jsonResponse(200, { user });
        if (key === 'GET /api/notifications') return jsonResponse(200, { invites: [sampleInvite] });
        if (key === `POST /api/invites/${inviteId}/accept`) {
          return jsonResponse(500, { error: 'internal' });
        }
        throw new Error(`unexpected request: ${key}`);
      }),
    );

    renderAt('/notificacoes');

    await screen.findByText('Sombras de Rûl');
    fireEvent.click(screen.getByRole('button', { name: 'Aceitar' }));

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Não foi possível aceitar o convite. Tente de novo.',
    );
  });
});
