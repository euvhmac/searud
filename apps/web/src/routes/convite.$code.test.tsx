import {
  type CampaignDetail,
  DEFAULT_SOTDL_SETTINGS,
  type InviteLinkPreview,
} from '@searud/shared';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createAppRouter } from '../router';

const user = {
  id: 'a47ac10b-58cc-4372-a567-0e02b2c3d479',
  email: 'baldo@example.com',
  name: 'Baldo',
};

const campaignId = '22222222-2222-4222-8222-222222222222';
const code = 'AbCdEfGhIjKlMnOpQrStUv';

const validPreview: InviteLinkPreview = {
  code,
  campaignId,
  campaignName: 'Sombras de Rûl',
  ruleset: 'sotdl',
  gmDisplayName: 'Mestre',
  alreadyMember: false,
  expired: false,
};

const campaignDetail: CampaignDetail = {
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

describe('/convite/$code route', () => {
  it('renders Google login with returnTo=/convite/$code when logged out without calling invite-links API', async () => {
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

    renderAt(`/convite/${code}`);

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Convite de campanha' }),
    ).toBeTruthy();
    const loginLink = screen.getByRole('link', { name: 'Entrar com Google' });
    expect(loginLink.getAttribute('href')).toBe(
      `/auth/login?returnTo=${encodeURIComponent(`/convite/${code}`)}`,
    );
    expect(requests.some((req) => req.includes('/api/invite-links'))).toBe(false);
    expect(requests.some((req) => req.includes('/api/notifications'))).toBe(false);
  });

  it('shows invalid/revoked message when preview returns 404', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input, init) => {
        const key = `${init?.method ?? 'GET'} ${String(input)}`;
        if (key === 'GET /api/me') return jsonResponse(200, { user });
        if (key === `GET /api/invite-links/${code}`) {
          return jsonResponse(404, { error: 'not_found' });
        }
        if (key === 'GET /api/notifications') return jsonResponse(200, { invites: [] });
        throw new Error(`unexpected request: ${key}`);
      }),
    );

    renderAt(`/convite/${code}`);

    expect(
      await screen.findByText('Este link de convite é inválido ou foi revogado pelo mestre.'),
    ).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Voltar ao início' }).getAttribute('href')).toBe('/');
  });

  it('shows expired message when preview.expired is true', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input, init) => {
        const key = `${init?.method ?? 'GET'} ${String(input)}`;
        if (key === 'GET /api/me') return jsonResponse(200, { user });
        if (key === `GET /api/invite-links/${code}`) {
          return jsonResponse(200, { ...validPreview, expired: true });
        }
        if (key === 'GET /api/notifications') return jsonResponse(200, { invites: [] });
        throw new Error(`unexpected request: ${key}`);
      }),
    );

    renderAt(`/convite/${code}`);

    expect(
      await screen.findByText('Este link de convite expirou. Peça um novo ao mestre.'),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Aceitar convite' })).toBeNull();
  });

  it('shows "Você já participa desta campanha." with Abrir campanha link when alreadyMember is true', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input, init) => {
        const key = `${init?.method ?? 'GET'} ${String(input)}`;
        if (key === 'GET /api/me') return jsonResponse(200, { user });
        if (key === `GET /api/invite-links/${code}`) {
          return jsonResponse(200, { ...validPreview, alreadyMember: true });
        }
        if (key === 'GET /api/notifications') return jsonResponse(200, { invites: [] });
        throw new Error(`unexpected request: ${key}`);
      }),
    );

    renderAt(`/convite/${code}`);

    expect(await screen.findByText('Você já participa desta campanha.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Abrir campanha' }).getAttribute('href')).toBe(
      `/campanhas/${campaignId}`,
    );
  });

  it('accepts a valid invite link and navigates to the campaign detail page', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input, init) => {
        const key = `${init?.method ?? 'GET'} ${String(input)}`;
        if (key === 'GET /api/me') return jsonResponse(200, { user });
        if (key === `GET /api/invite-links/${code}`) return jsonResponse(200, validPreview);
        if (key === 'GET /api/notifications') return jsonResponse(200, { invites: [] });
        if (key === `POST /api/invite-links/${code}/accept`) {
          return jsonResponse(200, { campaignId, rejoined: false });
        }
        if (key === `GET /api/campaigns/${campaignId}`) return jsonResponse(200, campaignDetail);
        throw new Error(`unexpected request: ${key}`);
      }),
    );

    const { router } = renderAt(`/convite/${code}`);

    expect(await screen.findByText('Sombras de Rûl')).toBeTruthy();
    expect(screen.getByText('Mestre: Mestre')).toBeTruthy();
    expect(screen.getByText('SotDL')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Aceitar convite' }));

    expect(await screen.findByRole('heading', { level: 2, name: 'Sombras de Rûl' })).toBeTruthy();
    expect(router.state.location.pathname).toBe(`/campanhas/${campaignId}`);
  });

  it('handles HTTP 410 invite_expired cleanly when the link expires before clicking accept', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input, init) => {
        const key = `${init?.method ?? 'GET'} ${String(input)}`;
        if (key === 'GET /api/me') return jsonResponse(200, { user });
        if (key === `GET /api/invite-links/${code}`) return jsonResponse(200, validPreview);
        if (key === 'GET /api/notifications') return jsonResponse(200, { invites: [] });
        if (key === `POST /api/invite-links/${code}/accept`) {
          return jsonResponse(410, { error: 'invite_expired', message: 'Expired' });
        }
        throw new Error(`unexpected request: ${key}`);
      }),
    );

    renderAt(`/convite/${code}`);

    fireEvent.click(await screen.findByRole('button', { name: 'Aceitar convite' }));

    expect(
      await screen.findByText('Este link de convite expirou. Peça um novo ao mestre.'),
    ).toBeTruthy();
  });
});
