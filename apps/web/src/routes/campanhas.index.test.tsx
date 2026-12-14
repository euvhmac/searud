import type { CampaignSummary } from '@searud/shared';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createAppRouter } from '../router';
import { stubReducedMotion } from '../test/media';

const user = {
  id: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
  email: 'baldo@example.com',
  name: 'Baldo',
};

const sotdlCampaign: CampaignSummary = {
  id: '22222222-2222-4222-8222-222222222222',
  name: 'Sombras no Vale',
  description: 'Exploração semanal pelos ermos ao norte.',
  ruleset: 'sotdl',
  role: 'gm',
  memberCount: 4,
  nextSession: {
    id: '33333333-3333-4333-8333-333333333333',
    number: 1,
    title: 'A Encruzilhada',
    status: 'prepared',
    scheduledFor: '2026-12-20T22:00:00.000Z',
    entryOpenedAt: null,
  },
  createdAt: '2026-12-14T18:00:00.000Z',
};

const freeCampaign: CampaignSummary = {
  id: '44444444-4444-4444-8444-444444444444',
  name: 'Crônicas do Porto',
  description: '',
  ruleset: 'free',
  role: 'player',
  memberCount: 1,
  nextSession: null,
  createdAt: '2026-12-10T18:00:00.000Z',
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

describe('/campanhas route', () => {
  beforeEach(() => {
    stubReducedMotion(false);
  });

  it('redirects unauthenticated visitors to / without requesting campaigns', async () => {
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

    renderAt('/campanhas');

    expect(await screen.findByRole('link', { name: 'Entrar com Google' })).toBeTruthy();
    expect(requests.some((req) => req.includes('/api/campaigns'))).toBe(false);
  });

  it('renders empty state with create CTA and tolerates notifications failure', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input, init) => {
        const key = `${init?.method ?? 'GET'} ${String(input)}`;
        if (key === 'GET /api/me') return jsonResponse(200, { user });
        if (key === 'GET /api/campaigns') return jsonResponse(200, { campaigns: [] });
        if (key === 'GET /api/notifications') return jsonResponse(500, { error: 'internal' });
        throw new Error(`unexpected request: ${key}`);
      }),
    );

    renderAt('/campanhas');

    expect(await screen.findByRole('heading', { level: 2, name: 'Minhas campanhas' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 3, name: 'Nenhuma campanha ainda.' })).toBeTruthy();
    const createLink = screen.getByRole('link', { name: 'Criar campanha' });
    expect(createLink.getAttribute('href')).toBe('/campanhas/nova');
    expect(screen.queryByRole('link', { name: 'Ver notificações' })).toBeNull();
  });

  it('displays pending invites banner linking to /notificacoes in singular and plural', async () => {
    const invite = {
      id: '11111111-1111-4111-8111-111111111111',
      campaignId: '22222222-2222-4222-8222-222222222222',
      campaignName: 'Sombras no Vale',
      ruleset: 'sotdl' as const,
      gmDisplayName: 'Mestre',
      createdAt: '2026-12-14T18:00:00.000Z',
    };
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input, init) => {
        const key = `${init?.method ?? 'GET'} ${String(input)}`;
        if (key === 'GET /api/me') return jsonResponse(200, { user });
        if (key === 'GET /api/campaigns') return jsonResponse(200, { campaigns: [] });
        if (key === 'GET /api/notifications') return jsonResponse(200, { invites: [invite] });
        throw new Error(`unexpected request: ${key}`);
      }),
    );

    renderAt('/campanhas');

    const banner = await screen.findByRole('status');
    expect(within(banner).getByText('Você tem 1 convite pendente.')).toBeTruthy();
    const notifLink = within(banner).getByRole('link', { name: 'Ver notificações' });
    expect(notifLink.getAttribute('href')).toBe('/notificacoes');
  });

  it('renders active campaign cards with badges, descriptions, member counts, session dates and links', async () => {
    const invites = [
      {
        id: '11111111-1111-4111-8111-111111111111',
        campaignId: '77777777-7777-4777-8777-777777777777',
        campaignName: 'Convite 1',
        ruleset: 'sotdl' as const,
        gmDisplayName: 'Ana',
        createdAt: '2026-12-14T18:00:00.000Z',
      },
      {
        id: '88888888-8888-4888-8888-888888888888',
        campaignId: '99999999-9999-4999-8999-999999999999',
        campaignName: 'Convite 2',
        ruleset: 'free' as const,
        gmDisplayName: 'Bruno',
        createdAt: '2026-12-14T19:00:00.000Z',
      },
    ];
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input, init) => {
        const key = `${init?.method ?? 'GET'} ${String(input)}`;
        if (key === 'GET /api/me') return jsonResponse(200, { user });
        if (key === 'GET /api/campaigns') {
          return jsonResponse(200, { campaigns: [sotdlCampaign, freeCampaign] });
        }
        if (key === 'GET /api/notifications') return jsonResponse(200, { invites });
        throw new Error(`unexpected request: ${key}`);
      }),
    );

    renderAt('/campanhas');

    expect(await screen.findByText('2 campanhas ativas')).toBeTruthy();
    expect(screen.getByText('Você tem 2 convites pendentes.')).toBeTruthy();

    const list = screen.getByRole('list', { name: 'Lista de campanhas' });
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(2);

    const firstCard = items[0];
    expect(firstCard).toBeDefined();
    if (firstCard) {
      const link = within(firstCard).getByRole('link', { name: 'Sombras no Vale' });
      expect(link.getAttribute('href')).toBe(`/campanhas/${sotdlCampaign.id}`);
      expect(within(firstCard).getByText('SotDL')).toBeTruthy();
      const roleBadge = within(firstCard).getByText('Mestre');
      expect(roleBadge.getAttribute('data-tone')).toBe('ember');
      expect(within(firstCard).getByText('Exploração semanal pelos ermos ao norte.')).toBeTruthy();
      expect(within(firstCard).getByText('4 participantes')).toBeTruthy();

      const expectedFormatted = new Intl.DateTimeFormat('pt-BR', {
        dateStyle: 'short',
        timeStyle: 'short',
      }).format(new Date('2026-12-20T22:00:00.000Z'));
      const timeEl = firstCard.querySelector('time');
      expect(timeEl?.getAttribute('dateTime')).toBe('2026-12-20T22:00:00.000Z');
      expect(timeEl?.textContent).toBe(expectedFormatted);
    }

    const secondCard = items[1];
    expect(secondCard).toBeDefined();
    if (secondCard) {
      const link = within(secondCard).getByRole('link', { name: 'Crônicas do Porto' });
      expect(link.getAttribute('href')).toBe(`/campanhas/${freeCampaign.id}`);
      expect(within(secondCard).getByText('Livre')).toBeTruthy();
      const roleBadge = within(secondCard).getByText('Jogador');
      expect(roleBadge.getAttribute('data-tone')).toBe('neutral');
      expect(within(secondCard).getByText('1 participante')).toBeTruthy();
      expect(within(secondCard).getByText('Sem sessão agendada')).toBeTruthy();
    }
  });

  it('navigates to /campanhas/nova when clicking Criar campanha', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input, init) => {
        const key = `${init?.method ?? 'GET'} ${String(input)}`;
        if (key === 'GET /api/me') return jsonResponse(200, { user });
        if (key === 'GET /api/campaigns') return jsonResponse(200, { campaigns: [sotdlCampaign] });
        if (key === 'GET /api/notifications') return jsonResponse(200, { invites: [] });
        throw new Error(`unexpected request: ${key}`);
      }),
    );

    renderAt('/campanhas');

    const cta = await screen.findByRole('link', { name: 'Criar campanha' });
    fireEvent.click(cta);

    expect(await screen.findByRole('heading', { level: 2, name: 'Criar campanha' })).toBeTruthy();
  });
});
