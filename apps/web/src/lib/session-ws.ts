import {
  applyProjectedSessionEvent,
  type CampaignRole,
  CLOSE_ENTRY_CLOSED,
  CLOSE_FORBIDDEN,
  CLOSE_SESSION_COMPLETED,
  CLOSE_TOO_MANY_SOCKETS,
  EPHEMERAL_MIN_INTERVAL_MS,
  type EphemeralClientPayload,
  EphemeralClientPayloadSchema,
  type EphemeralServerEvent,
  type EventAudience,
  type ProjectedSessionEvent,
  type ProjectedSessionState,
  type SessionCommand,
  type SessionCommandErrorCode,
  SessionCommandSchema,
  type SessionPresenceMember,
  type SessionViewer,
  type WsSessionClientMessage,
  type WsSessionServerMessage,
  WsSessionServerMessageSchema,
} from '@searud/shared';
import {
  type ConnectionStatus,
  documentVisibility,
  HEARTBEAT_INTERVAL_MS,
  HIDDEN_CLOSE_DELAY_MS,
  reconnectDelayMs,
  type SocketLike,
  shouldHoldSocket,
  type VisibilitySource,
} from './ws';

// Pure realtime session WebSocket client (S2 spec 6.1, 7, DP-01, DP-03, DP-10, DP-12, R09, R10).
// Framework-free controller exposed to React 19 via `useSyncExternalStore` on two separate
// subscriptions: main authoritative/projected state and high-frequency ephemeral cursors/rulers.

export type SessionConnectionStatus = ConnectionStatus | 'closed';

export type SessionTerminalCloseReason =
  'too_many_sockets' | 'forbidden' | 'entry_closed' | 'session_completed';

export interface SessionTerminalClose {
  code: number;
  reason: SessionTerminalCloseReason;
  message: string;
}

export interface SessionCommandError {
  commandId: string | null;
  code: SessionCommandErrorCode;
  message: string;
}

export interface RemoteCursor {
  userId: string;
  displayName: string;
  role: CampaignRole;
  x: number;
  y: number;
}

export interface RemoteRuler {
  userId: string;
  displayName: string;
  role: CampaignRole;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
}

export interface RulerCoords {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
}

export interface SessionClientSnapshot {
  connectionStatus: SessionConnectionStatus;
  /** Projected session state merged with any pending optimistic `participant.set_ready`. */
  state: ProjectedSessionState;
  /** Live presence list reported by the room. */
  presence: readonly SessionPresenceMember[];
  /** `true` right after a live transition from `prepared` to `live` (`session.opened`). */
  justOpened: boolean;
  /** Latest rejected command error (cleared on the next command or via `clearCommandError`). */
  lastCommandError: SessionCommandError | null;
  /** Present when the server closed the socket with a terminal close code (`4002..4005`). */
  terminalClose: SessionTerminalClose | null;
  /** Number of commands currently awaiting `command_ack` or `command_error`. */
  pendingCommandCount: number;
}

export interface SessionEphemeralSnapshot {
  cursors: Readonly<Record<string, RemoteCursor>>;
  rulers: Readonly<Record<string, RemoteRuler>>;
}

export type SessionCommandDraft =
  | { type: 'participant.set_ready'; commandId?: string; ready: boolean }
  | { type: 'stage.set_scene'; commandId?: string; title: string; subtitle?: string }
  | { type: 'chronicle.add_entry'; commandId?: string; text: string; audience: EventAudience }
  | { type: 'session.open'; commandId?: string }
  | { type: 'session.pause'; commandId?: string }
  | { type: 'session.resume'; commandId?: string }
  | { type: 'session.complete'; commandId?: string }
  | { type: 'session.undo'; commandId?: string };

export interface SessionClientOptions {
  sessionId: string;
  viewer: SessionViewer;
  initialState: ProjectedSessionState;
  initialPresence?: readonly SessionPresenceMember[];
  /** Defaults to `window.location`; used with `sessionSocketUrl` on every connect/reconnect. */
  location?: Pick<Location, 'protocol' | 'host'>;
  /** Test seams matching `startConnection` in `lib/ws.ts`. */
  createSocket?: (url: string) => SocketLike;
  visibility?: VisibilitySource;
  createCommandId?: () => string;
  /** Optional hook fired for each newly applied projected event. */
  onEvent?: (event: ProjectedSessionEvent) => void;
}

export interface SessionClient {
  getSnapshot(): SessionClientSnapshot;
  subscribe(listener: () => void): () => void;
  getEphemeralSnapshot(): SessionEphemeralSnapshot;
  subscribeEphemeral(listener: () => void): () => void;
  /** Validates and sends a command. Returns its `commandId` when dispatched, or `null`. */
  sendCommand(draft: SessionCommandDraft): string | null;
  /** Sends a throttled (`50 ms`) `cursor.move` ephemeral frame. */
  sendCursorMove(x: number, y: number): void;
  /** Cancels any queued cursor move and immediately sends `cursor.leave`. */
  sendCursorLeave(): void;
  /** Sends a throttled (`50 ms`) `ruler.update` ephemeral frame. */
  sendRulerUpdate(ruler: RulerCoords): void;
  /** Cancels any queued ruler update and immediately sends `ruler.clear`. */
  sendRulerClear(): void;
  /** Clears `lastCommandError` from the snapshot (e.g. after dismissing an error notification). */
  clearCommandError(): void;
  /** Clears `justOpened` after the synchronized opening curtain finishes. */
  clearJustOpened(): void;
  /** Closes the socket, cancels every timer and stops notifying listeners. */
  stop(): void;
}

interface OptimisticReadyEntry {
  commandId: string;
  ready: boolean;
  ackedSeq: number | null;
}

const PING_FRAME: WsSessionClientMessage = { type: 'ping' };

const TERMINAL_CLOSE_INFO: Readonly<Record<number, Omit<SessionTerminalClose, 'code'>>> = {
  [CLOSE_TOO_MANY_SOCKETS]: {
    reason: 'too_many_sockets',
    message: 'Você atingiu o limite de abas abertas nesta sessão. Feche outra aba para continuar.',
  },
  [CLOSE_FORBIDDEN]: {
    reason: 'forbidden',
    message: 'Seu acesso a esta campanha foi encerrado.',
  },
  [CLOSE_ENTRY_CLOSED]: {
    reason: 'entry_closed',
    message: 'O mestre fechou a entrada da sessão no momento. Volte para a tela da campanha.',
  },
  [CLOSE_SESSION_COMPLETED]: {
    reason: 'session_completed',
    message: 'Esta sessão foi concluída pelo mestre.',
  },
};

/**
 * `ws://` or `wss://` URL for `GET /ws/sessions/:sessionId?afterSeq=<n>` on the same origin
 * as the page (S2 DP-01, DP-03).
 */
export function sessionSocketUrl(
  location: Pick<Location, 'protocol' | 'host'>,
  sessionId: string,
  afterSeq = 0,
): string {
  const scheme = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const normalizedSeq = Number.isInteger(afterSeq) && afterSeq > 0 ? afterSeq : 0;
  return `${scheme}//${location.host}/ws/sessions/${encodeURIComponent(sessionId)}?afterSeq=${normalizedSeq}`;
}

function parseServerMessage(data: unknown): WsSessionServerMessage | null {
  if (typeof data !== 'string') {
    return null;
  }
  try {
    const parsed = WsSessionServerMessageSchema.safeParse(JSON.parse(data));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function defaultCommandId(): string {
  return crypto.randomUUID();
}

function defaultLocation(): Pick<Location, 'protocol' | 'host'> {
  return window.location;
}

/**
 * Creates a realtime session client managing the WebSocket lifecycle, `?afterSeq=` replay,
 * 5-minute hidden-tab cost rule (fundação D21), optimistic `participant.set_ready`, terminal
 * close handling (`4002..4005`) and an isolated ephemeral cursor/ruler store.
 */
export function createSessionClient(options: SessionClientOptions): SessionClient {
  const {
    sessionId,
    viewer,
    initialState,
    initialPresence = [],
    location = defaultLocation(),
    createSocket = (target) => new WebSocket(target),
    visibility = documentVisibility,
    createCommandId = defaultCommandId,
    onEvent,
  } = options;

  const initiallyCompleted = initialState.status === 'completed';

  let baseState: ProjectedSessionState = initialState;
  let lastServerSeq = initialState.lastSeq;
  let presence: readonly SessionPresenceMember[] = [...initialPresence];
  let connectionStatus: SessionConnectionStatus = initiallyCompleted ? 'closed' : 'connecting';
  let justOpened = false;
  let lastCommandError: SessionCommandError | null = null;
  let terminalClose: SessionTerminalClose | null = initiallyCompleted
    ? {
        code: CLOSE_SESSION_COMPLETED,
        reason: 'session_completed',
        message: 'Esta sessão foi concluída pelo mestre.',
      }
    : null;

  const pendingCommands = new Map<string, SessionCommand>();
  const optimisticReadyQueue: OptimisticReadyEntry[] = [];

  let cursors: Record<string, RemoteCursor> = {};
  let rulers: Record<string, RemoteRuler> = {};

  let socket: SocketLike | null = null;
  let socketOpen = false;
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let graceTimer: ReturnType<typeof setTimeout> | undefined;
  let hiddenSince: number | null = null;
  let failures = 0;
  let awaitingPong = false;
  let stopped = false;
  let unsubscribeVisibility: (() => void) | null = null;

  // Independent 50 ms throttles (leading + trailing) for cursor moves and ruler updates.
  let lastCursorSentAt = -Infinity;
  let cursorThrottleTimer: ReturnType<typeof setTimeout> | undefined;
  let pendingCursorMove: Extract<EphemeralClientPayload, { kind: 'cursor.move' }> | null = null;

  let lastRulerSentAt = -Infinity;
  let rulerThrottleTimer: ReturnType<typeof setTimeout> | undefined;
  let pendingRulerUpdate: Extract<EphemeralClientPayload, { kind: 'ruler.update' }> | null = null;

  const listeners = new Set<() => void>();
  const ephemeralListeners = new Set<() => void>();

  const buildViewState = (): ProjectedSessionState => {
    const latestOptimistic = optimisticReadyQueue.at(-1);
    if (latestOptimistic === undefined) {
      return baseState;
    }
    if (baseState.readyByUserId[viewer.userId] === latestOptimistic.ready) {
      return baseState;
    }
    return {
      ...baseState,
      readyByUserId: {
        ...baseState.readyByUserId,
        [viewer.userId]: latestOptimistic.ready,
      },
    };
  };

  let snapshot: SessionClientSnapshot = {
    connectionStatus,
    state: buildViewState(),
    presence,
    justOpened,
    lastCommandError,
    terminalClose,
    pendingCommandCount: pendingCommands.size,
  };

  let ephemeralSnapshot: SessionEphemeralSnapshot = {
    cursors,
    rulers,
  };

  const emitSnapshot = () => {
    snapshot = {
      connectionStatus,
      state: buildViewState(),
      presence,
      justOpened,
      lastCommandError,
      terminalClose,
      pendingCommandCount: pendingCommands.size,
    };
    if (stopped) {
      return;
    }
    for (const listener of [...listeners]) {
      listener();
    }
  };

  const emitEphemeral = () => {
    ephemeralSnapshot = {
      cursors,
      rulers,
    };
    if (stopped) {
      return;
    }
    for (const listener of [...ephemeralListeners]) {
      listener();
    }
  };

  const clearEphemeralThrottles = () => {
    clearTimeout(cursorThrottleTimer);
    cursorThrottleTimer = undefined;
    pendingCursorMove = null;
    clearTimeout(rulerThrottleTimer);
    rulerThrottleTimer = undefined;
    pendingRulerUpdate = null;
  };

  const clearRemoteEphemerals = () => {
    const hadCursors = Object.keys(cursors).length > 0;
    const hadRulers = Object.keys(rulers).length > 0;
    if (!hadCursors && !hadRulers) {
      return;
    }
    cursors = {};
    rulers = {};
    emitEphemeral();
  };

  const pruneDisconnectedEphemerals = (nextPresence: readonly SessionPresenceMember[]) => {
    const connectedIds = new Set<string>();
    for (const member of nextPresence) {
      if (member.connected) {
        connectedIds.add(member.userId);
      }
    }
    let changed = false;
    let nextCursors = cursors;
    for (const userId of Object.keys(cursors)) {
      if (!connectedIds.has(userId)) {
        if (nextCursors === cursors) {
          nextCursors = { ...cursors };
        }
        delete nextCursors[userId];
        changed = true;
      }
    }
    let nextRulers = rulers;
    for (const userId of Object.keys(rulers)) {
      if (!connectedIds.has(userId)) {
        if (nextRulers === rulers) {
          nextRulers = { ...rulers };
        }
        delete nextRulers[userId];
        changed = true;
      }
    }
    if (changed) {
      cursors = nextCursors;
      rulers = nextRulers;
      emitEphemeral();
    }
  };

  const pruneAckedOptimisticReady = (): boolean => {
    let pruned = false;
    for (let i = optimisticReadyQueue.length - 1; i >= 0; i -= 1) {
      const entry = optimisticReadyQueue[i];
      if (entry !== undefined && entry.ackedSeq !== null && entry.ackedSeq <= baseState.lastSeq) {
        optimisticReadyQueue.splice(i, 1);
        pruned = true;
      }
    }
    return pruned;
  };

  const hiddenForMs = () => (hiddenSince === null ? 0 : Date.now() - hiddenSince);

  const mayHoldSocket = () => shouldHoldSocket(visibility.state(), hiddenForMs());

  const cancelRetry = () => {
    clearTimeout(retryTimer);
    retryTimer = undefined;
  };

  const clearGraceTimer = () => {
    clearTimeout(graceTimer);
    graceTimer = undefined;
  };

  const dropSocket = (sendCloseFrame: boolean) => {
    clearInterval(heartbeat);
    heartbeat = undefined;
    clearEphemeralThrottles();
    awaitingPong = false;
    socketOpen = false;
    const hadInflight = pendingCommands.size > 0 || optimisticReadyQueue.length > 0;
    pendingCommands.clear();
    optimisticReadyQueue.length = 0;

    const current = socket;
    socket = null;
    if (current !== null) {
      current.onopen = null;
      current.onmessage = null;
      current.onclose = null;
      if (sendCloseFrame) {
        current.close(1000);
      }
    }
    return hadInflight;
  };

  const setConnectionStatus = (next: SessionConnectionStatus, forceEmit = false) => {
    if (next !== connectionStatus || forceEmit) {
      connectionStatus = next;
      emitSnapshot();
    }
  };

  const pause = () => {
    const hadInflight = dropSocket(true);
    cancelRetry();
    clearGraceTimer();
    clearRemoteEphemerals();
    setConnectionStatus('paused', hadInflight);
  };

  const scheduleRetry = (forceEmit = false) => {
    if (terminalClose !== null || stopped) {
      return;
    }
    setConnectionStatus('reconnecting', forceEmit);
    retryTimer = setTimeout(() => {
      retryTimer = undefined;
      reconcile();
    }, reconnectDelayMs(failures));
    failures += 1;
  };

  const sendRawFrame = (frame: WsSessionClientMessage): boolean => {
    if (socket === null || !socketOpen || terminalClose !== null || stopped) {
      return false;
    }
    socket.send(JSON.stringify(frame));
    return true;
  };

  const beat = () => {
    reconcile();
    if (socket === null || !socketOpen) {
      return;
    }
    if (awaitingPong) {
      const hadInflight = dropSocket(true);
      clearRemoteEphemerals();
      scheduleRetry(hadInflight);
      return;
    }
    awaitingPong = true;
    socket.send(JSON.stringify(PING_FRAME));
  };

  const applyEphemeralServerEvent = (event: EphemeralServerEvent) => {
    switch (event.kind) {
      case 'cursor.move': {
        cursors = {
          ...cursors,
          [event.userId]: {
            userId: event.userId,
            displayName: event.displayName,
            role: event.role,
            x: event.x,
            y: event.y,
          },
        };
        emitEphemeral();
        break;
      }
      case 'cursor.leave': {
        if (event.userId in cursors) {
          const next = { ...cursors };
          delete next[event.userId];
          cursors = next;
          emitEphemeral();
        }
        break;
      }
      case 'ruler.update': {
        rulers = {
          ...rulers,
          [event.userId]: {
            userId: event.userId,
            displayName: event.displayName,
            role: event.role,
            startX: event.startX,
            startY: event.startY,
            endX: event.endX,
            endY: event.endY,
          },
        };
        emitEphemeral();
        break;
      }
      case 'ruler.clear': {
        if (event.userId in rulers) {
          const next = { ...rulers };
          delete next[event.userId];
          rulers = next;
          emitEphemeral();
        }
        break;
      }
    }
  };

  const handleServerMessage = (message: WsSessionServerMessage) => {
    switch (message.type) {
      case 'welcome': {
        const previousStatus = baseState.status;
        const appliedEvents: ProjectedSessionEvent[] = [];
        if (message.mode === 'snapshot') {
          baseState = message.state;
          lastServerSeq = Math.max(message.seq, message.state.lastSeq);
        } else {
          for (const ev of message.events) {
            const prevSeq = baseState.lastSeq;
            baseState = applyProjectedSessionEvent(baseState, ev, viewer);
            if (baseState.lastSeq > prevSeq) {
              appliedEvents.push(ev);
            }
          }
          lastServerSeq = Math.max(lastServerSeq, baseState.lastSeq, message.seq);
        }
        pruneAckedOptimisticReady();
        presence = message.presence;
        pruneDisconnectedEphemerals(presence);
        if (previousStatus === 'prepared' && baseState.status === 'live') {
          justOpened = true;
        }
        connectionStatus = 'connected';
        emitSnapshot();
        for (const ev of appliedEvents) {
          onEvent?.(ev);
        }
        break;
      }

      case 'pong': {
        awaitingPong = false;
        failures = 0;
        break;
      }

      case 'event': {
        const previousStatus = baseState.status;
        const prevSeq = baseState.lastSeq;
        const nextState = applyProjectedSessionEvent(baseState, message.event, viewer);
        baseState = nextState;
        lastServerSeq = Math.max(lastServerSeq, baseState.lastSeq);
        const pruned = pruneAckedOptimisticReady();
        if (baseState.lastSeq === prevSeq && !pruned) {
          break;
        }
        if (previousStatus === 'prepared' && baseState.status === 'live') {
          justOpened = true;
        }
        emitSnapshot();
        if (baseState.lastSeq > prevSeq) {
          onEvent?.(message.event);
        }
        break;
      }

      case 'command_ack': {
        pendingCommands.delete(message.commandId);
        for (const entry of optimisticReadyQueue) {
          if (entry.commandId === message.commandId) {
            entry.ackedSeq = message.seq;
          }
        }
        pruneAckedOptimisticReady();
        emitSnapshot();
        break;
      }

      case 'command_error': {
        if (message.commandId !== undefined) {
          pendingCommands.delete(message.commandId);
          for (let i = optimisticReadyQueue.length - 1; i >= 0; i -= 1) {
            if (optimisticReadyQueue[i]?.commandId === message.commandId) {
              optimisticReadyQueue.splice(i, 1);
            }
          }
        } else {
          optimisticReadyQueue.length = 0;
        }
        lastCommandError = {
          commandId: message.commandId ?? null,
          code: message.code,
          message: message.message,
        };
        emitSnapshot();
        break;
      }

      case 'presence': {
        presence = message.presence;
        pruneDisconnectedEphemerals(presence);
        emitSnapshot();
        break;
      }

      case 'ephemeral': {
        applyEphemeralServerEvent(message.event);
        break;
      }
    }
  };

  const connect = () => {
    if (terminalClose !== null || stopped) {
      return;
    }
    if (connectionStatus === 'paused') {
      setConnectionStatus('reconnecting');
    }

    const url = sessionSocketUrl(location, sessionId, lastServerSeq);
    let next: SocketLike;
    try {
      next = createSocket(url);
    } catch {
      scheduleRetry();
      return;
    }

    socket = next;
    socketOpen = false;

    next.onopen = () => {
      if (socket !== next) {
        return;
      }
      socketOpen = true;
      heartbeat = setInterval(beat, HEARTBEAT_INTERVAL_MS);
    };

    next.onmessage = (event) => {
      if (socket !== next) {
        return;
      }
      const message = parseServerMessage(event.data);
      if (message === null) {
        return;
      }
      handleServerMessage(message);
    };

    next.onclose = (event) => {
      if (socket !== next) {
        return;
      }
      const hadInflight = dropSocket(false);
      clearRemoteEphemerals();

      const terminalCode =
        TERMINAL_CLOSE_INFO[event.code] !== undefined
          ? event.code
          : baseState.status === 'completed'
            ? CLOSE_SESSION_COMPLETED
            : undefined;
      const terminalInfo =
        terminalCode !== undefined ? TERMINAL_CLOSE_INFO[terminalCode] : undefined;
      if (terminalCode !== undefined && terminalInfo !== undefined) {
        unsubscribeVisibility?.();
        unsubscribeVisibility = null;
        cancelRetry();
        clearGraceTimer();
        terminalClose = {
          code: terminalCode,
          reason: terminalInfo.reason,
          message: terminalInfo.message,
        };
        setConnectionStatus('closed', true);
        return;
      }

      if (!mayHoldSocket()) {
        pause();
        return;
      }
      scheduleRetry(hadInflight);
    };
  };

  const reconcile = () => {
    if (stopped || terminalClose !== null) {
      return;
    }

    const state = visibility.state();
    if (state === 'visible') {
      hiddenSince = null;
      clearGraceTimer();
    } else if (hiddenSince === null) {
      hiddenSince = Date.now();
    }

    if (!mayHoldSocket()) {
      pause();
      return;
    }

    if (state === 'hidden' && graceTimer === undefined) {
      graceTimer = setTimeout(
        () => {
          graceTimer = undefined;
          reconcile();
        },
        Math.max(HIDDEN_CLOSE_DELAY_MS - hiddenForMs(), 1),
      );
    }

    if (socket === null && retryTimer === undefined) {
      connect();
    }
  };

  const onVisibilityChange = () => {
    if (stopped || terminalClose !== null) {
      return;
    }
    if (visibility.state() === 'visible' && socket === null) {
      cancelRetry();
      failures = 0;
    }
    reconcile();
  };

  if (!initiallyCompleted) {
    unsubscribeVisibility = visibility.subscribe(onVisibilityChange);
    reconcile();
  }

  const sendValidatedEphemeral = (payload: EphemeralClientPayload) => {
    if (connectionStatus !== 'connected') {
      return;
    }
    sendRawFrame({ type: 'ephemeral', payload });
  };

  return {
    getSnapshot() {
      return snapshot;
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    getEphemeralSnapshot() {
      return ephemeralSnapshot;
    },

    subscribeEphemeral(listener) {
      ephemeralListeners.add(listener);
      return () => {
        ephemeralListeners.delete(listener);
      };
    },

    sendCommand(draft) {
      if (
        stopped ||
        terminalClose !== null ||
        socket === null ||
        !socketOpen ||
        connectionStatus !== 'connected'
      ) {
        return null;
      }

      const commandId = draft.commandId ?? createCommandId();
      const parsed = SessionCommandSchema.safeParse({ ...draft, commandId });
      if (!parsed.success) {
        return null;
      }

      const command = parsed.data;
      pendingCommands.set(command.commandId, command);
      lastCommandError = null;
      if (command.type === 'participant.set_ready') {
        optimisticReadyQueue.push({
          commandId: command.commandId,
          ready: command.ready,
          ackedSeq: null,
        });
      }
      emitSnapshot();

      sendRawFrame({ type: 'command', command });
      return command.commandId;
    },

    sendCursorMove(x, y) {
      if (stopped || terminalClose !== null || connectionStatus !== 'connected') {
        return;
      }
      const parsed = EphemeralClientPayloadSchema.safeParse({ kind: 'cursor.move', x, y });
      if (!parsed.success || parsed.data.kind !== 'cursor.move') {
        return;
      }

      const now = Date.now();
      const elapsed = now - lastCursorSentAt;
      if (elapsed >= EPHEMERAL_MIN_INTERVAL_MS && cursorThrottleTimer === undefined) {
        lastCursorSentAt = now;
        pendingCursorMove = null;
        sendValidatedEphemeral(parsed.data);
        return;
      }

      pendingCursorMove = parsed.data;
      if (cursorThrottleTimer === undefined) {
        const delay = Math.max(EPHEMERAL_MIN_INTERVAL_MS - elapsed, 1);
        cursorThrottleTimer = setTimeout(() => {
          cursorThrottleTimer = undefined;
          const queued = pendingCursorMove;
          pendingCursorMove = null;
          if (queued !== null && connectionStatus === 'connected') {
            lastCursorSentAt = Date.now();
            sendValidatedEphemeral(queued);
          }
        }, delay);
      }
    },

    sendCursorLeave() {
      clearTimeout(cursorThrottleTimer);
      cursorThrottleTimer = undefined;
      pendingCursorMove = null;
      if (stopped || terminalClose !== null || connectionStatus !== 'connected') {
        return;
      }
      sendValidatedEphemeral({ kind: 'cursor.leave' });
    },

    sendRulerUpdate(ruler) {
      if (stopped || terminalClose !== null || connectionStatus !== 'connected') {
        return;
      }
      const parsed = EphemeralClientPayloadSchema.safeParse({
        kind: 'ruler.update',
        startX: ruler.startX,
        startY: ruler.startY,
        endX: ruler.endX,
        endY: ruler.endY,
      });
      if (!parsed.success || parsed.data.kind !== 'ruler.update') {
        return;
      }

      const now = Date.now();
      const elapsed = now - lastRulerSentAt;
      if (elapsed >= EPHEMERAL_MIN_INTERVAL_MS && rulerThrottleTimer === undefined) {
        lastRulerSentAt = now;
        pendingRulerUpdate = null;
        sendValidatedEphemeral(parsed.data);
        return;
      }

      pendingRulerUpdate = parsed.data;
      if (rulerThrottleTimer === undefined) {
        const delay = Math.max(EPHEMERAL_MIN_INTERVAL_MS - elapsed, 1);
        rulerThrottleTimer = setTimeout(() => {
          rulerThrottleTimer = undefined;
          const queued = pendingRulerUpdate;
          pendingRulerUpdate = null;
          if (queued !== null && connectionStatus === 'connected') {
            lastRulerSentAt = Date.now();
            sendValidatedEphemeral(queued);
          }
        }, delay);
      }
    },

    sendRulerClear() {
      clearTimeout(rulerThrottleTimer);
      rulerThrottleTimer = undefined;
      pendingRulerUpdate = null;
      if (stopped || terminalClose !== null || connectionStatus !== 'connected') {
        return;
      }
      sendValidatedEphemeral({ kind: 'ruler.clear' });
    },

    clearCommandError() {
      if (lastCommandError === null) {
        return;
      }
      lastCommandError = null;
      emitSnapshot();
    },

    clearJustOpened() {
      if (!justOpened) {
        return;
      }
      justOpened = false;
      emitSnapshot();
    },

    stop() {
      stopped = true;
      unsubscribeVisibility?.();
      unsubscribeVisibility = null;
      dropSocket(true);
      cancelRetry();
      clearGraceTimer();
    },
  };
}
