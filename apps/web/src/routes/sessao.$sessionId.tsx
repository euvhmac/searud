import type { EventAudience, SessionBootstrapResponse } from '@searud/shared';
import { type AnyRouter, createFileRoute, redirect } from '@tanstack/react-router';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AppShell } from '../components/AppShell';
import { RouterLinkButton } from '../components/RouterLinkButton';
import { CompletedSessionView } from '../components/session/CompletedSessionView';
import { LiveTableView } from '../components/session/LiveTableView';
import { LobbyView } from '../components/session/LobbyView';
import { OpeningCurtain } from '../components/session/OpeningCurtain';
import { SessionHeader } from '../components/session/SessionHeader';
import { Notification } from '../components/ui/Notification';
import {
  type FetchSessionBootstrapResult,
  fetchMe,
  fetchNotifications,
  fetchSessionBootstrap,
  type User,
} from '../lib/api';
import {
  createSessionClient,
  type SessionClient,
  type SessionClientSnapshot,
  type SessionEphemeralSnapshot,
} from '../lib/session-ws';
import './sessao.$sessionId.css';

interface SessionRouteLoaderData {
  user: User;
  bootstrap: FetchSessionBootstrapResult;
  pendingInvitesCount: number;
}

const EMPTY_EPHEMERAL_SNAPSHOT: SessionEphemeralSnapshot = {
  cursors: {},
  rulers: {},
};

interface SessionClientBridge {
  client: SessionClient;
  attach(real: SessionClient): void;
  detach(): void;
}

/**
 * Stable `SessionClient` facade that lets React 19 subscribe via `useSyncExternalStore` on the
 * very first render without opening a WebSocket during render or calling `setState` in an effect.
 */
function createSessionClientBridge(initialSnapshot: SessionClientSnapshot): SessionClientBridge {
  let current: SessionClient | null = null;
  let unsubMain: (() => void) | null = null;
  let unsubEphemeral: (() => void) | null = null;

  const mainListeners = new Set<() => void>();
  const ephemeralListeners = new Set<() => void>();

  const notifyMain = () => {
    for (const listener of [...mainListeners]) {
      listener();
    }
  };

  const notifyEphemeral = () => {
    for (const listener of [...ephemeralListeners]) {
      listener();
    }
  };

  const detach = () => {
    unsubMain?.();
    unsubMain = null;
    unsubEphemeral?.();
    unsubEphemeral = null;
    const prev = current;
    current = null;
    prev?.stop();
  };

  const client: SessionClient = {
    getSnapshot() {
      return current ? current.getSnapshot() : initialSnapshot;
    },
    subscribe(listener) {
      mainListeners.add(listener);
      return () => {
        mainListeners.delete(listener);
      };
    },
    getEphemeralSnapshot() {
      return current ? current.getEphemeralSnapshot() : EMPTY_EPHEMERAL_SNAPSHOT;
    },
    subscribeEphemeral(listener) {
      ephemeralListeners.add(listener);
      return () => {
        ephemeralListeners.delete(listener);
      };
    },
    sendCommand(draft) {
      return current ? current.sendCommand(draft) : null;
    },
    sendCursorMove(x, y) {
      current?.sendCursorMove(x, y);
    },
    sendCursorLeave() {
      current?.sendCursorLeave();
    },
    sendRulerUpdate(ruler) {
      current?.sendRulerUpdate(ruler);
    },
    sendRulerClear() {
      current?.sendRulerClear();
    },
    clearCommandError() {
      current?.clearCommandError();
    },
    clearJustOpened() {
      current?.clearJustOpened();
    },
    stop() {
      detach();
    },
  };

  return {
    client,
    attach(real) {
      detach();
      current = real;
      unsubMain = real.subscribe(notifyMain);
      unsubEphemeral = real.subscribeEphemeral(notifyEphemeral);
      notifyMain();
      notifyEphemeral();
    },
    detach,
  };
}

export const Route = createFileRoute('/sessao/$sessionId')({
  loader: async ({ params }): Promise<SessionRouteLoaderData> => {
    const user = await fetchMe();
    if (user === null) {
      throw redirect({ to: '/' });
    }
    const [bootstrap, notifications] = await Promise.all([
      fetchSessionBootstrap(params.sessionId),
      fetchNotifications().catch(() => ({ invites: [] })),
    ]);
    return {
      user,
      bootstrap,
      pendingInvitesCount: notifications.invites.length,
    };
  },
  component: SessionRoutePage,
});

function SessionRoutePage() {
  const { bootstrap, pendingInvitesCount } = Route.useLoaderData();

  if (bootstrap.status === 'not_found') {
    return (
      <AppShell title="Sessão não encontrada" pendingInvitesCount={pendingInvitesCount}>
        <div className="session-empty-state">
          <p className="session-empty-state__text">
            Esta sessão não foi encontrada ou você não participa da campanha dela no momento.
          </p>
          <div className="session-empty-state__actions">
            <RouterLinkButton<AnyRouter> to="/campanhas">
              Voltar para Minhas campanhas
            </RouterLinkButton>
          </div>
        </div>
      </AppShell>
    );
  }

  if (bootstrap.status === 'entry_closed') {
    return (
      <AppShell title="Entrada fechada" pendingInvitesCount={pendingInvitesCount}>
        <div className="session-empty-state">
          <Notification tone="normal" icon="door">
            {bootstrap.message}
          </Notification>
          <p className="session-empty-state__text">
            Volte para a página da campanha e aguarde o horário marcado e a liberação do mestre.
          </p>
          <div className="session-empty-state__actions">
            <RouterLinkButton<AnyRouter> to="/campanhas">
              Voltar para Minhas campanhas
            </RouterLinkButton>
          </div>
        </div>
      </AppShell>
    );
  }

  const { data } = bootstrap;

  // Completed sessions are immutable and never open a WebSocket (S2 spec 6.4, 7).
  if (data.state.status === 'completed') {
    return (
      <AppShell title={data.campaign.name} wide pendingInvitesCount={pendingInvitesCount}>
        <div className="session-page">
          <SessionHeader
            campaign={data.campaign}
            sessionNumber={data.state.number}
            sessionTitle={data.state.title}
            status={data.state.status}
            connectionStatus="closed"
            lastSeq={data.state.lastSeq}
          />
          <CompletedSessionView
            campaignId={data.campaign.id}
            state={data.state}
            members={data.members}
            isGm={data.viewer.role === 'gm'}
          />
        </div>
      </AppShell>
    );
  }

  return (
    <LiveSessionRoom key={data.session.id} data={data} pendingInvitesCount={pendingInvitesCount} />
  );
}

interface LiveSessionRoomProps {
  data: SessionBootstrapResponse;
  pendingInvitesCount: number;
}

function LiveSessionRoom({ data, pendingInvitesCount }: LiveSessionRoomProps) {
  const initialDataRef = useRef(data);

  const [bridge] = useState<SessionClientBridge>(() => {
    const initial = initialDataRef.current;
    const initialPresence = initial.members.map((member) => ({
      userId: member.userId,
      displayName: member.displayName,
      role: member.role,
      connected: false,
    }));
    return createSessionClientBridge({
      connectionStatus: 'connecting',
      state: initial.state,
      presence: initialPresence,
      justOpened: false,
      lastCommandError: null,
      terminalClose: null,
      pendingCommandCount: 0,
    });
  });

  useEffect(() => {
    const initial = initialDataRef.current;
    const real = createSessionClient({
      sessionId: initial.session.id,
      viewer: { userId: initial.viewer.userId, role: initial.viewer.role },
      initialState: initial.state,
      initialPresence: initial.members.map((member) => ({
        userId: member.userId,
        displayName: member.displayName,
        role: member.role,
        connected: false,
      })),
    });
    bridge.attach(real);
    return () => {
      bridge.detach();
    };
  }, [bridge]);

  const { client } = bridge;

  const snapshot = useSyncExternalStore(client.subscribe, client.getSnapshot, client.getSnapshot);

  const handleCurtainFinished = useCallback(() => {
    client.clearJustOpened();
  }, [client]);

  const isConnected = snapshot.connectionStatus === 'connected';
  const isGm = data.viewer.role === 'gm';
  const { state } = snapshot;

  const handleToggleReady = useCallback(
    (ready: boolean) => {
      client.sendCommand({ type: 'participant.set_ready', ready });
    },
    [client],
  );

  const handleUpdateScene = useCallback(
    (title: string, subtitle: string) => {
      client.sendCommand({ type: 'stage.set_scene', title, subtitle });
    },
    [client],
  );

  const handleOpenSession = useCallback(() => {
    client.sendCommand({ type: 'session.open' });
  }, [client]);

  const handleUndo = useCallback(() => {
    client.sendCommand({ type: 'session.undo' });
  }, [client]);

  const handlePause = useCallback(() => {
    client.sendCommand({ type: 'session.pause' });
  }, [client]);

  const handleResume = useCallback(() => {
    client.sendCommand({ type: 'session.resume' });
  }, [client]);

  const handleComplete = useCallback(() => {
    client.sendCommand({ type: 'session.complete' });
  }, [client]);

  const handleAddEntry = useCallback(
    (text: string, audience: EventAudience) => {
      client.sendCommand({ type: 'chronicle.add_entry', text, audience });
    },
    [client],
  );

  return (
    <AppShell title={data.campaign.name} wide pendingInvitesCount={pendingInvitesCount}>
      <div className="session-page">
        <SessionHeader
          campaign={data.campaign}
          sessionNumber={state.number}
          sessionTitle={state.title}
          status={state.status}
          connectionStatus={snapshot.connectionStatus}
          lastSeq={state.lastSeq}
        />

        {snapshot.terminalClose !== null && state.status !== 'completed' ? (
          <div className="session-banner">
            <Notification tone="error" icon="door">
              {snapshot.terminalClose.message}
            </Notification>
            <div className="session-banner__actions">
              <RouterLinkButton
                to="/campanhas/$campaignId"
                params={{ campaignId: data.campaign.id }}
              >
                Voltar para a campanha
              </RouterLinkButton>
            </div>
          </div>
        ) : null}

        {snapshot.lastCommandError !== null ? (
          <Notification tone="error" onDismiss={() => client.clearCommandError()}>
            {snapshot.lastCommandError.message}
          </Notification>
        ) : null}

        {state.status === 'prepared' ? (
          <LobbyView
            campaign={data.campaign}
            viewer={data.viewer}
            members={data.members}
            presence={snapshot.presence}
            readyByUserId={state.readyByUserId}
            scene={state.scene}
            isConnected={isConnected}
            onToggleReady={handleToggleReady}
            onUpdateScene={handleUpdateScene}
            onOpenSession={handleOpenSession}
          />
        ) : null}

        {state.status === 'live' || state.status === 'paused' ? (
          <LiveTableView
            client={client}
            viewer={data.viewer}
            members={data.members}
            state={state}
            isConnected={isConnected}
            onUndo={handleUndo}
            onPause={handlePause}
            onResume={handleResume}
            onComplete={handleComplete}
            onAddEntry={handleAddEntry}
            onUpdateScene={handleUpdateScene}
          />
        ) : null}

        {state.status === 'completed' ? (
          <CompletedSessionView
            campaignId={data.campaign.id}
            state={state}
            members={data.members}
            isGm={isGm}
          />
        ) : null}

        <OpeningCurtain
          active={snapshot.justOpened}
          sessionNumber={state.number}
          sceneTitle={state.scene.title}
          onFinished={handleCurtainFinished}
        />
      </div>
    </AppShell>
  );
}
