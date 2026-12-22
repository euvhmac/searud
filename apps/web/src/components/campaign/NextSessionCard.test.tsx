import type { GameSessionSummary } from '@searud/shared';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextSessionCard } from './NextSessionCard';

const CAMPAIGN_ID = '22222222-2222-4222-8222-222222222222';
const SESSION_ID = '33333333-3333-4333-8333-333333333333';

function makeSession(overrides: Partial<GameSessionSummary> = {}): GameSessionSummary {
  return {
    id: SESSION_ID,
    number: 1,
    title: 'A taverna em chamas',
    status: 'prepared',
    scheduledFor: '2026-12-20T22:00:00.000Z',
    entryOpenedAt: null,
    ...overrides,
  };
}

function renderCard(props: {
  isGm: boolean;
  session: GameSessionSummary | null;
  onSessionChange?: (session: GameSessionSummary) => void;
}) {
  const rootRoute = createRootRoute({
    component: () => <Outlet />,
  });
  const campaignRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/campanhas/$campaignId',
    component: () => (
      <NextSessionCard
        campaignId={CAMPAIGN_ID}
        isGm={props.isGm}
        session={props.session}
        onSessionChange={props.onSessionChange ?? (() => undefined)}
      />
    ),
  });
  const sessionStubRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/sessao/$sessionId',
    component: () => <div data-testid="session-route-stub">Sessão destino</div>,
  });

  const routeTree = rootRoute.addChildren([campaignRoute, sessionStubRoute]);
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [`/campanhas/${CAMPAIGN_ID}`] }),
  });

  const result = render(<RouterProvider router={router} />);
  return { router, ...result };
}

describe('NextSessionCard', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('navigates to /sessao/$sessionId when a prepared session is open (without opening S1 modal)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-12-20T22:05:00.000Z'));

    const { router } = renderCard({
      isGm: false,
      session: makeSession({
        status: 'prepared',
        scheduledFor: '2026-12-20T22:00:00.000Z',
        entryOpenedAt: '2026-12-20T21:55:00.000Z',
      }),
    });

    const enterButton = (await screen.findByRole('button', {
      name: 'Entrar na sessão',
    })) as HTMLButtonElement;
    expect(enterButton.disabled).toBe(false);
    expect(screen.getByText('Entrada liberada')).toBeTruthy();

    fireEvent.click(enterButton);

    await vi.waitFor(() => {
      expect(router.state.location.pathname).toBe(`/sessao/${SESSION_ID}`);
    });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows "Ao vivo" badge, enables entry and hides GM schedule/entry controls when status is "live"', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-12-20T18:00:00.000Z'));

    const { router } = renderCard({
      isGm: true,
      session: makeSession({
        status: 'live',
        // Even with a future scheduledFor or null entryOpenedAt, live is always enterable.
        scheduledFor: '2026-12-25T22:00:00.000Z',
        entryOpenedAt: null,
      }),
    });

    const enterButton = (await screen.findByRole('button', {
      name: 'Entrar na sessão',
    })) as HTMLButtonElement;
    expect(enterButton.disabled).toBe(false);
    expect(screen.getByText('Ao vivo')).toBeTruthy();
    expect(screen.getByText('Sessão ao vivo agora. Entre para juntar-se à mesa.')).toBeTruthy();

    // GM controls to close entry or reschedule must be hidden while live.
    expect(screen.queryByRole('button', { name: 'Fechar entrada' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Liberar entrada' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Reagendar' })).toBeNull();

    fireEvent.click(enterButton);
    await vi.waitFor(() => {
      expect(router.state.location.pathname).toBe(`/sessao/${SESSION_ID}`);
    });
  });

  it('handles "paused" sessions with adapted badges, GM controls visible, and scheduledFor + entryOpenedAt gating', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-12-20T22:05:00.000Z'));

    const { router } = renderCard({
      isGm: true,
      session: makeSession({
        status: 'paused',
        scheduledFor: '2026-12-20T20:00:00.000Z',
        entryOpenedAt: '2026-12-20T19:50:00.000Z',
      }),
    });

    const enterButton = (await screen.findByRole('button', {
      name: 'Entrar na sessão',
    })) as HTMLButtonElement;
    expect(enterButton.disabled).toBe(false);
    expect(screen.getByText('Sessão pausada · Entrada liberada')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Fechar entrada' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Reagendar' })).toBeTruthy();

    fireEvent.click(enterButton);
    await vi.waitFor(() => {
      expect(router.state.location.pathname).toBe(`/sessao/${SESSION_ID}`);
    });
  });

  it('disables entry for a "paused" session waiting on GM or rescheduled time', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-12-20T22:05:00.000Z'));

    renderCard({
      isGm: false,
      session: makeSession({
        status: 'paused',
        scheduledFor: '2026-12-27T22:00:00.000Z',
        entryOpenedAt: null,
      }),
    });

    const enterButton = (await screen.findByRole('button', {
      name: 'Entrar na sessão',
    })) as HTMLButtonElement;
    expect(enterButton.disabled).toBe(true);
    expect(screen.getByText('Sessão pausada')).toBeTruthy();
  });
});
