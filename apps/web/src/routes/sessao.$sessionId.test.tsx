import type {
  ProjectedSessionEvent,
  ProjectedSessionState,
  SessionBootstrapResponse,
  SessionPresenceMember,
  WsSessionServerMessage,
} from '@searud/shared';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { StrictMode, useSyncExternalStore } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChroniclePanel } from '../components/session/ChroniclePanel';
import { GmControlsBar } from '../components/session/GmControlsBar';
import { OPENING_CURTAIN_DURATION_MS } from '../components/session/OpeningCurtain';
import { StageBoard } from '../components/session/StageBoard';
import { applyGraphicsQuality } from '../lib/preferences';
import { createSessionClient, type SessionClient } from '../lib/session-ws';
import { createAppRouter } from '../router';
import { type FakeSocket, socketAt, stubWebSocket } from '../test/fakes';
import { stubReducedMotion } from '../test/media';

const gmUser = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'mestre@example.com',
  name: 'Mestre',
};

const playerUser = {
  id: '22222222-2222-4222-8222-222222222222',
  email: 'baldo@example.com',
  name: 'Baldo',
};

const secondPlayerUser = {
  id: '33333333-3333-4333-8333-333333333333',
  email: 'elara@example.com',
  name: 'Elara',
};

const campaignId = '44444444-4444-4444-8444-444444444444';
const sessionId = '55555555-5555-4555-8555-555555555555';
const entryPublicId = '66666666-6666-4666-8666-666666666666';
const entryGmOnlyId = '77777777-7777-4777-8777-777777777777';
const entryWhisperId = '88888888-8888-4888-8888-888888888888';

const allMembers = [
  { userId: playerUser.id, displayName: 'Baldo', role: 'player' as const },
  { userId: gmUser.id, displayName: 'Mestre', role: 'gm' as const },
  { userId: secondPlayerUser.id, displayName: 'Elara', role: 'player' as const },
];

const defaultPresence: SessionPresenceMember[] = [
  { userId: gmUser.id, displayName: 'Mestre', role: 'gm', connected: true },
  { userId: playerUser.id, displayName: 'Baldo', role: 'player', connected: true },
  { userId: secondPlayerUser.id, displayName: 'Elara', role: 'player', connected: false },
];

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function sendServerMessage(socket: FakeSocket, message: WsSessionServerMessage) {
  act(() => {
    socket.serverSendsRaw(JSON.stringify(message));
  });
}

function openWithSnapshot(
  socket: FakeSocket,
  state: ProjectedSessionState,
  presence: SessionPresenceMember[] = defaultPresence,
) {
  act(() => {
    socket.serverOpens();
  });
  sendServerMessage(socket, {
    type: 'welcome',
    protocolVersion: 1,
    mode: 'snapshot',
    seq: state.lastSeq,
    state,
    presence,
  });
}

function makeState(overrides: Partial<ProjectedSessionState> = {}): ProjectedSessionState {
  return {
    sessionId,
    campaignId,
    number: 1,
    title: 'A taverna em chamas',
    status: 'prepared',
    lastSeq: 2,
    startedAt: null,
    pausedAt: null,
    completedAt: null,
    readyByUserId: {},
    scene: {
      title: 'Salão da Forja',
      subtitle: 'O cheiro de cinzas toma o ar.',
      updatedAt: null,
    },
    chronicle: [],
    canUndo: false,
    nextUndoLabel: null,
    ...overrides,
  };
}

function makeBootstrap(options: {
  role: 'gm' | 'player';
  rulesetLocked?: boolean;
  state?: Partial<ProjectedSessionState>;
}): SessionBootstrapResponse {
  const viewer =
    options.role === 'gm'
      ? { userId: gmUser.id, displayName: 'Mestre', role: 'gm' as const }
      : { userId: playerUser.id, displayName: 'Baldo', role: 'player' as const };
  const state = makeState(options.state);

  return {
    session: {
      id: sessionId,
      campaignId,
      number: state.number,
      title: state.title,
      status: state.status,
      scheduledFor: '2026-12-22T22:00:00.000Z',
      entryOpenedAt: '2026-12-22T21:45:00.000Z',
      startedAt: state.startedAt,
      pausedAt: state.pausedAt,
      completedAt: state.completedAt,
      lastSeq: state.lastSeq,
    },
    campaign: {
      id: campaignId,
      name: 'Sombras de Rûl',
      ruleset: 'sotdl',
      rulesetLocked: options.rulesetLocked ?? false,
    },
    viewer,
    members: allMembers,
    state,
  };
}

function renderAt(path: string) {
  const router = createAppRouter(createMemoryHistory({ initialEntries: [path] }));
  const result = render(<RouterProvider router={router} />);
  return { router, ...result };
}

interface RenderCounts {
  main: number;
  controls: number;
  chronicle: number;
}

function TrackedControls({
  canUndo,
  nextUndoLabel,
  counts,
}: {
  canUndo: boolean;
  nextUndoLabel: string | null;
  counts: RenderCounts;
}) {
  counts.controls += 1;
  return (
    <GmControlsBar
      status="live"
      canUndo={canUndo}
      nextUndoLabel={nextUndoLabel}
      disabled={false}
      onUndo={() => {}}
      onPause={() => {}}
      onResume={() => {}}
      onComplete={() => {}}
    />
  );
}

function TrackedChronicle({
  entries,
  counts,
}: {
  entries: ProjectedSessionState['chronicle'];
  counts: RenderCounts;
}) {
  counts.chronicle += 1;
  return <ChroniclePanel entries={entries} members={allMembers} isGm />;
}

function EphemeralIsolationHarness({
  client,
  counts,
}: {
  client: SessionClient;
  counts: RenderCounts;
}) {
  counts.main += 1;
  const snapshot = useSyncExternalStore(client.subscribe, client.getSnapshot, client.getSnapshot);
  return (
    <>
      <TrackedControls
        canUndo={snapshot.state.canUndo}
        nextUndoLabel={snapshot.state.nextUndoLabel}
        counts={counts}
      />
      <TrackedChronicle entries={snapshot.state.chronicle} counts={counts} />
      <StageBoard
        client={client}
        viewerUserId={gmUser.id}
        viewerRole="gm"
        status={snapshot.state.status}
        scene={snapshot.state.scene}
        isConnected={snapshot.connectionStatus === 'connected'}
      />
    </>
  );
}

describe('/sessao/$sessionId route', () => {
  afterEach(() => {
    vi.useRealTimers();
    applyGraphicsQuality('high');
    stubReducedMotion(false);
  });

  it('redirects unauthenticated visitors to / without calling session bootstrap or opening WS', async () => {
    const sockets = stubWebSocket();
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

    renderAt(`/sessao/${sessionId}`);

    expect(await screen.findByRole('link', { name: 'Entrar com Google' })).toBeTruthy();
    expect(requests.some((req) => req.includes('/api/sessions'))).toBe(false);
    expect(sockets).toHaveLength(0);
  });

  it('renders a clean 404 state without opening a WebSocket', async () => {
    const sockets = stubWebSocket();
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input, init) => {
        const key = `${init?.method ?? 'GET'} ${String(input)}`;
        if (key === 'GET /api/me') return jsonResponse(200, { user: playerUser });
        if (key === `GET /api/sessions/${sessionId}`) {
          return jsonResponse(404, { error: 'not_found' });
        }
        if (key === 'GET /api/notifications') return jsonResponse(200, { invites: [] });
        throw new Error(`unexpected request: ${key}`);
      }),
    );

    renderAt(`/sessao/${sessionId}`);

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Sessão não encontrada' }),
    ).toBeTruthy();
    expect(
      screen.getByRole('link', { name: 'Voltar para Minhas campanhas' }).getAttribute('href'),
    ).toBe('/campanhas');
    expect(sockets).toHaveLength(0);
  });

  it('renders the entry_closed (403) state with server message and without opening a WebSocket', async () => {
    const sockets = stubWebSocket();
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input, init) => {
        const key = `${init?.method ?? 'GET'} ${String(input)}`;
        if (key === 'GET /api/me') return jsonResponse(200, { user: playerUser });
        if (key === `GET /api/sessions/${sessionId}`) {
          return jsonResponse(403, {
            error: 'entry_closed',
            message: 'O mestre ainda não liberou a entrada na antessala.',
          });
        }
        if (key === 'GET /api/notifications') return jsonResponse(200, { invites: [] });
        throw new Error(`unexpected request: ${key}`);
      }),
    );

    renderAt(`/sessao/${sessionId}`);

    expect(await screen.findByRole('heading', { level: 2, name: 'Entrada fechada' })).toBeTruthy();
    expect(screen.getByText('O mestre ainda não liberou a entrada na antessala.')).toBeTruthy();
    expect(sockets).toHaveLength(0);
  });

  it('renders the player lobby with live presence, optimistic ready toggle, and no GM controls', async () => {
    const sockets = stubWebSocket();
    const bootstrap = makeBootstrap({ role: 'player' });

    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input, init) => {
        const key = `${init?.method ?? 'GET'} ${String(input)}`;
        if (key === 'GET /api/me') return jsonResponse(200, { user: playerUser });
        if (key === `GET /api/sessions/${sessionId}`) return jsonResponse(200, bootstrap);
        if (key === 'GET /api/notifications') return jsonResponse(200, { invites: [] });
        throw new Error(`unexpected request: ${key}`);
      }),
    );

    renderAt(`/sessao/${sessionId}`);

    expect(await screen.findByRole('heading', { level: 3, name: /Sessão #1/ })).toBeTruthy();
    expect(screen.getByRole('link', { name: '← Voltar à campanha' }).getAttribute('href')).toBe(
      `/campanhas/${campaignId}`,
    );
    expect(screen.getByText('Antessala')).toBeTruthy();
    expect(screen.getByText('Marco #2')).toBeTruthy();

    const socket = socketAt(sockets, 0);
    openWithSnapshot(socket, bootstrap.state);

    expect(screen.getByText('Conectado')).toBeTruthy();
    expect(screen.getByText('2 de 3 na sala · 0 de 2 prontos')).toBeTruthy();

    // Player must not see GM-only controls or ruleset-lock warning.
    expect(screen.queryByRole('button', { name: 'Abrir sessão' })).toBeNull();
    expect(screen.queryByRole('form', { name: 'Editar ambientação inicial' })).toBeNull();

    // Clicking "Estou pronto" sends participant.set_ready and optimistically flips the button.
    const readyButton = screen.getByRole('button', { name: 'Estou pronto' });
    fireEvent.click(readyButton);

    expect(screen.getByRole('button', { name: 'Aguardar' })).toBeTruthy();
    expect(screen.getByText('2 de 3 na sala · 1 de 2 prontos')).toBeTruthy();
    expect(socket.sentMessages.at(-1)).toMatchObject({
      type: 'command',
      command: { type: 'participant.set_ready', ready: true },
    });
  });

  it('renders the GM lobby with ruleset lock notice, scene editor, and Abrir sessão command', async () => {
    const sockets = stubWebSocket();
    const bootstrap = makeBootstrap({ role: 'gm', rulesetLocked: false });

    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input, init) => {
        const key = `${init?.method ?? 'GET'} ${String(input)}`;
        if (key === 'GET /api/me') return jsonResponse(200, { user: gmUser });
        if (key === `GET /api/sessions/${sessionId}`) return jsonResponse(200, bootstrap);
        if (key === 'GET /api/notifications') return jsonResponse(200, { invites: [] });
        throw new Error(`unexpected request: ${key}`);
      }),
    );

    renderAt(`/sessao/${sessionId}`);
    await screen.findByRole('heading', { level: 3, name: /Sessão #1/ });
    const socket = socketAt(sockets, 0);
    openWithSnapshot(socket, bootstrap.state);

    expect(screen.getByText(/as Regras \(Shadow of the Demon Lord\) ficam travadas/)).toBeTruthy();

    const sceneForm = screen.getByRole('form', { name: 'Editar ambientação inicial' });
    fireEvent.change(within(sceneForm).getByLabelText('Título da cena'), {
      target: { value: 'Portões da Cidadela' },
    });
    fireEvent.change(within(sceneForm).getByLabelText('Ambientação inicial'), {
      target: { value: 'A chuva fustiga as muralhas de ferro.' },
    });
    fireEvent.click(within(sceneForm).getByRole('button', { name: 'Salvar cena' }));

    // Inputs keep the submitted draft instead of flashing back to the previous scene before echo.
    expect((within(sceneForm).getByLabelText('Título da cena') as HTMLInputElement).value).toBe(
      'Portões da Cidadela',
    );
    expect(socket.sentMessages.at(-1)).toMatchObject({
      type: 'command',
      command: {
        type: 'stage.set_scene',
        title: 'Portões da Cidadela',
        subtitle: 'A chuva fustiga as muralhas de ferro.',
      },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Abrir sessão' }));
    expect(socket.sentMessages.at(-1)).toMatchObject({
      type: 'command',
      command: { type: 'session.open' },
    });
  });

  it('triggers synchronized opening curtain on session.opened and skips animation under reduced motion', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    stubReducedMotion(false);
    applyGraphicsQuality('high');

    const sockets = stubWebSocket();
    const bootstrap = makeBootstrap({ role: 'player' });

    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input, init) => {
        const key = `${init?.method ?? 'GET'} ${String(input)}`;
        if (key === 'GET /api/me') return jsonResponse(200, { user: playerUser });
        if (key === `GET /api/sessions/${sessionId}`) return jsonResponse(200, bootstrap);
        if (key === 'GET /api/notifications') return jsonResponse(200, { invites: [] });
        throw new Error(`unexpected request: ${key}`);
      }),
    );

    const { unmount } = renderAt(`/sessao/${sessionId}`);
    await vi.waitFor(() => {
      expect(screen.getByText('Antessala')).toBeTruthy();
    });

    const socket = socketAt(sockets, 0);
    openWithSnapshot(socket, bootstrap.state);

    const openedEvent: ProjectedSessionEvent = {
      id: '99999999-9999-4999-8999-999999999999',
      sessionId,
      seq: 3,
      type: 'session.opened',
      actorUserId: gmUser.id,
      actorDisplayName: 'Mestre',
      audience: { scope: 'public' },
      createdAt: '2026-12-22T22:01:00.000Z',
      payload: {
        startedAt: '2026-12-22T22:01:00.000Z',
        rulesetLocked: true,
      },
    };
    sendServerMessage(socket, { type: 'event', event: openedEvent });

    // Curtain is visible right after session.opened.
    expect(document.querySelector('.opening-curtain')).not.toBeNull();
    expect(screen.getByText('Ao vivo')).toBeTruthy();
    expect(screen.getByText('Marco #3')).toBeTruthy();

    // After curtain duration elapses, overlay unmounts cleanly.
    act(() => {
      vi.advanceTimersByTime(OPENING_CURTAIN_DURATION_MS + 50);
    });
    expect(document.querySelector('.opening-curtain')).toBeNull();
    unmount();

    // Repeat with prefers-reduced-motion: reduce -> immediate switch without mounting curtain.
    stubReducedMotion(true);
    renderAt(`/sessao/${sessionId}`);
    await vi.waitFor(() => {
      expect(screen.getByText('Antessala')).toBeTruthy();
    });

    const reducedSocket = socketAt(sockets, 1);
    openWithSnapshot(reducedSocket, bootstrap.state);
    sendServerMessage(reducedSocket, { type: 'event', event: openedEvent });

    expect(screen.getByText('Ao vivo')).toBeTruthy();
    expect(document.querySelector('.opening-curtain')).toBeNull();
  });

  it('skips the opening curtain animation when graphicsQuality is set to low', async () => {
    stubReducedMotion(false);
    applyGraphicsQuality('low');

    const sockets = stubWebSocket();
    const bootstrap = makeBootstrap({ role: 'player' });

    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input, init) => {
        const key = `${init?.method ?? 'GET'} ${String(input)}`;
        if (key === 'GET /api/me') return jsonResponse(200, { user: playerUser });
        if (key === `GET /api/sessions/${sessionId}`) return jsonResponse(200, bootstrap);
        if (key === 'GET /api/notifications') return jsonResponse(200, { invites: [] });
        throw new Error(`unexpected request: ${key}`);
      }),
    );

    renderAt(`/sessao/${sessionId}`);
    await screen.findByText('Antessala');

    const socket = socketAt(sockets, 0);
    openWithSnapshot(socket, bootstrap.state);
    sendServerMessage(socket, {
      type: 'event',
      event: {
        id: '99999999-9999-4999-8999-999999999998',
        sessionId,
        seq: 3,
        type: 'session.opened',
        actorUserId: gmUser.id,
        actorDisplayName: 'Mestre',
        audience: { scope: 'public' },
        createdAt: '2026-12-22T22:01:00.000Z',
        payload: {
          startedAt: '2026-12-22T22:01:00.000Z',
          rulesetLocked: true,
        },
      },
    });

    expect(screen.getByText('Ao vivo')).toBeTruthy();
    expect(document.querySelector('.opening-curtain')).toBeNull();
  });

  it('shows "Só mestre" ember badge and whisper badge in GM chronicle, and lets GM submit entries', async () => {
    const sockets = stubWebSocket();
    const bootstrap = makeBootstrap({
      role: 'gm',
      rulesetLocked: true,
      state: {
        status: 'live',
        startedAt: '2026-12-22T22:00:00.000Z',
        lastSeq: 6,
        canUndo: true,
        nextUndoLabel: 'Desfazer nota na crônica',
        chronicle: [
          {
            entryId: entryPublicId,
            seq: 4,
            actorUserId: gmUser.id,
            actorDisplayName: 'Mestre',
            text: 'Os sinos da torre dobram três vezes.',
            audience: { scope: 'public' },
            createdAt: '2026-12-22T22:05:00.000Z',
            undoneAtSeq: null,
          },
          {
            entryId: entryGmOnlyId,
            seq: 5,
            actorUserId: gmUser.id,
            actorDisplayName: 'Mestre',
            text: 'O cultista aguarda atrás da cortina.',
            audience: { scope: 'gm_only' },
            createdAt: '2026-12-22T22:06:00.000Z',
            undoneAtSeq: null,
          },
          {
            entryId: entryWhisperId,
            seq: 6,
            actorUserId: gmUser.id,
            actorDisplayName: 'Mestre',
            text: 'Você percebe a adaga escondida na manga.',
            audience: { scope: 'participants', userIds: [playerUser.id] },
            createdAt: '2026-12-22T22:07:00.000Z',
            undoneAtSeq: null,
          },
        ],
      },
    });

    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input, init) => {
        const key = `${init?.method ?? 'GET'} ${String(input)}`;
        if (key === 'GET /api/me') return jsonResponse(200, { user: gmUser });
        if (key === `GET /api/sessions/${sessionId}`) return jsonResponse(200, bootstrap);
        if (key === 'GET /api/notifications') return jsonResponse(200, { invites: [] });
        throw new Error(`unexpected request: ${key}`);
      }),
    );

    renderAt(`/sessao/${sessionId}`);
    await screen.findByRole('heading', { name: 'Crônica da sessão' });
    const socket = socketAt(sockets, 0);
    openWithSnapshot(socket, bootstrap.state);

    const chronicleRegion = screen.getByRole('region', { name: 'Crônica da sessão' });
    const gmBadge = within(chronicleRegion).getByText('Só mestre', { selector: '.ui-badge' });
    expect(gmBadge.getAttribute('data-tone')).toBe('ember');
    expect(within(chronicleRegion).getByText('Sussurro · Baldo')).toBeTruthy();

    // GM submits a gm_only chronicle note via ChoiceCard.
    const form = within(chronicleRegion).getByRole('form', { name: 'Registrar na crônica' });
    fireEvent.click(within(form).getByRole('radio', { name: 'Só mestre' }));
    fireEvent.change(within(form).getByLabelText('Registro na crônica'), {
      target: { value: 'Armadilha armada no corredor oeste.' },
    });
    fireEvent.click(within(form).getByRole('button', { name: 'Registrar na crônica' }));

    expect(socket.sentMessages.at(-1)).toMatchObject({
      type: 'command',
      command: {
        type: 'chronicle.add_entry',
        text: 'Armadilha armada no corredor oeste.',
        audience: { scope: 'gm_only' },
      },
    });

    // GM submits a whisper selecting Elara as recipient and edits the live scene.
    fireEvent.click(within(form).getByRole('radio', { name: 'Sussurro' }));
    fireEvent.change(within(form).getByLabelText('Destinatário'), {
      target: { value: secondPlayerUser.id },
    });
    fireEvent.change(within(form).getByLabelText('Registro na crônica'), {
      target: { value: 'Você ouve passos na escadaria.' },
    });
    fireEvent.click(within(form).getByRole('button', { name: 'Registrar na crônica' }));

    expect(socket.sentMessages.at(-1)).toMatchObject({
      type: 'command',
      command: {
        type: 'chronicle.add_entry',
        text: 'Você ouve passos na escadaria.',
        audience: { scope: 'participants', userIds: [secondPlayerUser.id] },
      },
    });

    fireEvent.click(within(form).getByRole('button', { name: 'Editar cena' }));
    const sceneForm = within(chronicleRegion).getByRole('form', {
      name: 'Atualizar cena da mesa',
    });
    fireEvent.change(within(sceneForm).getByLabelText('Título da cena'), {
      target: { value: 'Cripta Submersa' },
    });
    fireEvent.click(within(sceneForm).getByRole('button', { name: 'Atualizar cena' }));

    expect(socket.sentMessages.at(-1)).toMatchObject({
      type: 'command',
      command: {
        type: 'stage.set_scene',
        title: 'Cripta Submersa',
      },
    });
  });

  it('supports ruler mode via Toggle and keyboard, renders remote cursors/rulers, and freezes when paused', async () => {
    const sockets = stubWebSocket();
    const bootstrap = makeBootstrap({
      role: 'player',
      rulesetLocked: true,
      state: {
        status: 'live',
        startedAt: '2026-12-22T22:00:00.000Z',
        lastSeq: 5,
      },
    });

    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input, init) => {
        const key = `${init?.method ?? 'GET'} ${String(input)}`;
        if (key === 'GET /api/me') return jsonResponse(200, { user: playerUser });
        if (key === `GET /api/sessions/${sessionId}`) return jsonResponse(200, bootstrap);
        if (key === 'GET /api/notifications') return jsonResponse(200, { invites: [] });
        throw new Error(`unexpected request: ${key}`);
      }),
    );

    renderAt(`/sessao/${sessionId}`);
    const stageSurface = await screen.findByRole('application', { name: 'Quadro da Mesa' });
    const socket = socketAt(sockets, 0);
    openWithSnapshot(socket, bootstrap.state);

    // Remote cursor & ruler render inside the stage board without mutating main state.
    sendServerMessage(socket, {
      type: 'ephemeral',
      event: {
        kind: 'cursor.move',
        userId: gmUser.id,
        displayName: 'Mestre',
        role: 'gm',
        x: 42,
        y: 64,
      },
    });
    sendServerMessage(socket, {
      type: 'ephemeral',
      event: {
        kind: 'ruler.update',
        userId: gmUser.id,
        displayName: 'Mestre',
        role: 'gm',
        startX: 10,
        startY: 20,
        endX: 40,
        endY: 60,
      },
    });

    expect(screen.getByText('Mestre · 50,0 u')).toBeTruthy();
    expect(document.querySelectorAll('.session-stage__ruler-line')).toHaveLength(1);

    // Enable ruler mode with Toggle and measure via keyboard, then clear with Escape.
    const rulerToggle = screen.getByRole('switch', { name: 'Modo régua' });
    fireEvent.click(rulerToggle);
    expect(rulerToggle.getAttribute('aria-checked')).toBe('true');

    fireEvent.keyDown(stageSurface, { key: 'Enter' });
    expect(socket.sentMessages.at(-1)).toMatchObject({
      type: 'ephemeral',
      payload: { kind: 'ruler.update', startX: 25, startY: 50, endX: 75, endY: 50 },
    });
    expect(document.querySelectorAll('.session-stage__ruler-line')).toHaveLength(2);

    const sentBeforeEscape = socket.sentMessages.length;
    fireEvent.keyDown(stageSurface, { key: 'Escape' });
    expect(socket.sentMessages).toHaveLength(sentBeforeEscape + 1);
    expect(socket.sentMessages.at(-1)).toMatchObject({
      type: 'ephemeral',
      payload: { kind: 'ruler.clear' },
    });
    expect(document.querySelectorAll('.session-stage__ruler-line')).toHaveLength(1);

    // Shift + pointer drag also measures with the ruler and "Limpar régua" clears it.
    fireEvent.click(rulerToggle);
    expect(rulerToggle.getAttribute('aria-checked')).toBe('false');
    fireEvent.pointerDown(stageSurface, { clientX: 10, clientY: 10, shiftKey: true });
    fireEvent.pointerMove(stageSurface, { clientX: 40, clientY: 50, shiftKey: true });
    fireEvent.pointerUp(stageSurface, { clientX: 40, clientY: 50, shiftKey: true });
    expect(document.querySelectorAll('.session-stage__ruler-line')).toHaveLength(2);

    fireEvent.click(screen.getByRole('button', { name: 'Limpar régua' }));
    expect(socket.sentMessages.at(-1)).toMatchObject({
      type: 'ephemeral',
      payload: { kind: 'ruler.clear' },
    });
    expect(document.querySelectorAll('.session-stage__ruler-line')).toHaveLength(1);

    // Pause event freezes the stage board and displays the pause banner.
    sendServerMessage(socket, {
      type: 'event',
      event: {
        id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        sessionId,
        seq: 6,
        type: 'session.paused',
        actorUserId: gmUser.id,
        actorDisplayName: 'Mestre',
        audience: { scope: 'public' },
        createdAt: '2026-12-22T22:20:00.000Z',
        payload: { pausedAt: '2026-12-22T22:20:00.000Z' },
      },
    });

    expect(
      screen.getByText('Sessão pausada pelo mestre. Vocês voltarão exatamente deste ponto.'),
    ).toBeTruthy();
    expect((rulerToggle as HTMLButtonElement).disabled).toBe(true);
  });

  it('executes Undo and Pause directly without modal, and requires Modal confirmation for Complete', async () => {
    const sockets = stubWebSocket();
    const bootstrap = makeBootstrap({
      role: 'gm',
      rulesetLocked: true,
      state: {
        status: 'live',
        startedAt: '2026-12-22T22:00:00.000Z',
        lastSeq: 5,
        canUndo: true,
        nextUndoLabel: 'Desfazer atualização de cena',
      },
    });

    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input, init) => {
        const key = `${init?.method ?? 'GET'} ${String(input)}`;
        if (key === 'GET /api/me') return jsonResponse(200, { user: gmUser });
        if (key === `GET /api/sessions/${sessionId}`) return jsonResponse(200, bootstrap);
        if (key === 'GET /api/notifications') return jsonResponse(200, { invites: [] });
        throw new Error(`unexpected request: ${key}`);
      }),
    );

    renderAt(`/sessao/${sessionId}`);
    const controls = await screen.findByRole('region', { name: 'Controles do mestre' });
    const socket = socketAt(sockets, 0);
    openWithSnapshot(socket, bootstrap.state);

    // Undo executes immediately with no modal.
    const undoButton = within(controls).getByRole('button', {
      name: 'Desfazer atualização de cena',
    });
    expect(within(controls).getByText('Desfazer atualização de cena')).toBeTruthy();
    fireEvent.click(undoButton);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(socket.sentMessages.at(-1)).toMatchObject({
      type: 'command',
      command: { type: 'session.undo' },
    });

    // Pause executes immediately with no modal.
    fireEvent.click(within(controls).getByRole('button', { name: 'Pausar sessão' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(socket.sentMessages.at(-1)).toMatchObject({
      type: 'command',
      command: { type: 'session.pause' },
    });

    // Complete MUST open confirmation modal first.
    const sentBeforeComplete = socket.sentMessages.length;
    fireEvent.click(within(controls).getByRole('button', { name: 'Concluir sessão…' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('Concluir encerra esta noite de jogo em definitivo.');
    expect(socket.sentMessages).toHaveLength(sentBeforeComplete);

    // Cancel closes the modal without sending session.complete.
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    await vi.waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(socket.sentMessages).toHaveLength(sentBeforeComplete);

    // Reopen and confirm inside the modal to dispatch session.complete.
    fireEvent.click(within(controls).getByRole('button', { name: 'Concluir sessão…' }));
    const confirmDialog = await screen.findByRole('dialog');
    fireEvent.click(within(confirmDialog).getByRole('button', { name: 'Concluir em definitivo' }));
    expect(socket.sentMessages.at(-1)).toMatchObject({
      type: 'command',
      command: { type: 'session.complete' },
    });
  });

  it('disables Undo when canUndo is false and lets GM resume a paused session without modal', async () => {
    const sockets = stubWebSocket();
    const bootstrap = makeBootstrap({
      role: 'gm',
      rulesetLocked: true,
      state: {
        status: 'paused',
        startedAt: '2026-12-22T22:00:00.000Z',
        pausedAt: '2026-12-22T22:30:00.000Z',
        lastSeq: 6,
        canUndo: false,
        nextUndoLabel: null,
      },
    });

    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input, init) => {
        const key = `${init?.method ?? 'GET'} ${String(input)}`;
        if (key === 'GET /api/me') return jsonResponse(200, { user: gmUser });
        if (key === `GET /api/sessions/${sessionId}`) return jsonResponse(200, bootstrap);
        if (key === 'GET /api/notifications') return jsonResponse(200, { invites: [] });
        throw new Error(`unexpected request: ${key}`);
      }),
    );

    renderAt(`/sessao/${sessionId}`);
    const controls = await screen.findByRole('region', { name: 'Controles do mestre' });
    const socket = socketAt(sockets, 0);
    openWithSnapshot(socket, bootstrap.state);

    const undoButton = within(controls).getByRole('button', {
      name: 'Desfazer',
    }) as HTMLButtonElement;
    expect(undoButton.disabled).toBe(true);

    fireEvent.click(within(controls).getByRole('button', { name: 'Retomar sessão' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(socket.sentMessages.at(-1)).toMatchObject({
      type: 'command',
      command: { type: 'session.resume' },
    });
  });

  it('renders immutable CompletedSessionView without opening a WebSocket when status is completed', async () => {
    const sockets = stubWebSocket();
    const bootstrap = makeBootstrap({
      role: 'player',
      rulesetLocked: true,
      state: {
        status: 'completed',
        startedAt: '2026-12-22T22:00:00.000Z',
        completedAt: '2026-12-23T01:30:00.000Z',
        lastSeq: 12,
        chronicle: [
          {
            entryId: entryPublicId,
            seq: 11,
            actorUserId: gmUser.id,
            actorDisplayName: 'Mestre',
            text: 'O grupo sobreviveu ao cerco até o amanhecer.',
            audience: { scope: 'public' },
            createdAt: '2026-12-23T01:25:00.000Z',
            undoneAtSeq: null,
          },
        ],
      },
    });

    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input, init) => {
        const key = `${init?.method ?? 'GET'} ${String(input)}`;
        if (key === 'GET /api/me') return jsonResponse(200, { user: playerUser });
        if (key === `GET /api/sessions/${sessionId}`) return jsonResponse(200, bootstrap);
        if (key === 'GET /api/notifications') return jsonResponse(200, { invites: [] });
        throw new Error(`unexpected request: ${key}`);
      }),
    );

    renderAt(`/sessao/${sessionId}`);

    expect(await screen.findByText('Sessão concluída')).toBeTruthy();
    expect(screen.getByText('O grupo sobreviveu ao cerco até o amanhecer.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Voltar para a campanha' }).getAttribute('href')).toBe(
      `/campanhas/${campaignId}`,
    );
    expect(sockets).toHaveLength(0);
  });

  it('survives React 19 StrictMode double mount/unmount cleanly with one active socket', async () => {
    const sockets = stubWebSocket();
    const bootstrap = makeBootstrap({ role: 'player' });

    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input, init) => {
        const key = `${init?.method ?? 'GET'} ${String(input)}`;
        if (key === 'GET /api/me') return jsonResponse(200, { user: playerUser });
        if (key === `GET /api/sessions/${sessionId}`) return jsonResponse(200, bootstrap);
        if (key === 'GET /api/notifications') return jsonResponse(200, { invites: [] });
        throw new Error(`unexpected request: ${key}`);
      }),
    );

    const router = createAppRouter(
      createMemoryHistory({ initialEntries: [`/sessao/${sessionId}`] }),
    );
    render(
      <StrictMode>
        <RouterProvider router={router} />
      </StrictMode>,
    );

    await screen.findByText('Antessala');
    expect(sockets).toHaveLength(2);
    expect(socketAt(sockets, 0).closedByClientWith).toBe(1000);

    const activeSocket = socketAt(sockets, 1);
    openWithSnapshot(activeSocket, bootstrap.state);
    expect(screen.getByText('Conectado')).toBeTruthy();

    sendServerMessage(activeSocket, {
      type: 'event',
      event: {
        id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        sessionId,
        seq: 3,
        type: 'participant.ready_changed',
        actorUserId: playerUser.id,
        actorDisplayName: 'Baldo',
        audience: { scope: 'public' },
        createdAt: '2026-12-22T22:02:00.000Z',
        payload: { userId: playerUser.id, displayName: 'Baldo', ready: true },
      },
    });
    expect(screen.getByText('2 de 3 na sala · 1 de 2 prontos')).toBeTruthy();
  });

  it('isolates high-frequency ephemeral cursor/ruler traffic to StageBoard without re-rendering siblings (R09)', () => {
    const sockets = stubWebSocket();
    const state = makeState({
      status: 'live',
      startedAt: '2026-12-22T22:00:00.000Z',
      lastSeq: 5,
      canUndo: true,
      nextUndoLabel: 'Desfazer nota na crônica',
    });
    const client = createSessionClient({
      sessionId,
      viewer: { userId: gmUser.id, role: 'gm' },
      initialState: state,
      initialPresence: defaultPresence,
      location: { protocol: 'https:', host: 'searud.example.com' },
    });
    const socket = socketAt(sockets, 0);
    openWithSnapshot(socket, state);

    const counts: RenderCounts = { main: 0, controls: 0, chronicle: 0 };
    const { unmount } = render(<EphemeralIsolationHarness client={client} counts={counts} />);
    expect(counts).toEqual({ main: 1, controls: 1, chronicle: 1 });

    for (let i = 0; i < 5; i += 1) {
      sendServerMessage(socket, {
        type: 'ephemeral',
        event: {
          kind: 'cursor.move',
          userId: playerUser.id,
          displayName: 'Baldo',
          role: 'player',
          x: 10 + i * 5,
          y: 20 + i * 5,
        },
      });
    }

    const cursorEl = document.querySelector('.session-stage__cursor') as HTMLElement | null;
    expect(cursorEl).not.toBeNull();
    expect(cursorEl?.style.getPropertyValue('--cursor-x')).toBe('30%');
    expect(cursorEl?.style.getPropertyValue('--cursor-y')).toBe('40%');
    expect(counts).toEqual({ main: 1, controls: 1, chronicle: 1 });

    unmount();
    client.stop();
  });
});
