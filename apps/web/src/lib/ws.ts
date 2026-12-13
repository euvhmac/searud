import { type WsDiagnosticMessage, WsDiagnosticMessageSchema } from '@searud/shared';

// Client of the diagnostic channel `GET /ws` (spec 2.9). It proves the path
// domain -> Cloud Run -> WebSocket and is replaced by the real session protocol in S2.
//
// COST RULE (fundação D21, risk R08). On Cloud Run an open WebSocket keeps the instance busy and
// billed, and a forgotten tab that keeps reconnecting would cost about US$ 45 a month. So a tab
// that stays hidden for HIDDEN_CLOSE_DELAY_MS closes its socket, stops pinging and does not
// reconnect until it is visible again. The rule itself is `shouldHoldSocket`, a pure function;
// `startConnection` only obeys it.

/** The client pings this often; the server closes the socket after 90 s of silence. */
export const HEARTBEAT_INTERVAL_MS = 30_000;
/** A tab hidden for this long gives up its socket. */
export const HIDDEN_CLOSE_DELAY_MS = 5 * 60_000;
export const RECONNECT_MIN_DELAY_MS = 1_000;
export const RECONNECT_MAX_DELAY_MS = 30_000;

export type ConnectionStatus = 'connecting' | 'connected' | 'reconnecting' | 'paused';

/**
 * The cost rule: may this tab hold an open socket? Yes while it is visible and while it has been
 * hidden for less than HIDDEN_CLOSE_DELAY_MS; no once it has been hidden that long.
 */
export function shouldHoldSocket(
  visibility: DocumentVisibilityState,
  hiddenForMs: number,
): boolean {
  return visibility === 'visible' || hiddenForMs < HIDDEN_CLOSE_DELAY_MS;
}

/** Wait before reconnect attempt `attempt` (0 is the first retry): 1 s, 2 s, 4 s ... up to 30 s. */
export function reconnectDelayMs(attempt: number): number {
  return Math.min(RECONNECT_MIN_DELAY_MS * 2 ** Math.max(0, attempt), RECONNECT_MAX_DELAY_MS);
}

/** `ws://` or `wss://` URL of the channel, on the same origin as the page. */
export function diagnosticSocketUrl(location: Pick<Location, 'protocol' | 'host'>): string {
  const scheme = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${scheme}//${location.host}/ws`;
}

/** The part of `WebSocket` this client uses, so tests can fake it. */
export interface SocketLike {
  onopen: ((event: Event) => void) | null;
  onmessage: ((event: MessageEvent) => void) | null;
  onclose: ((event: CloseEvent) => void) | null;
  send(data: string): void;
  close(code?: number): void;
}

/** Where the client learns whether the tab is on screen. */
export interface VisibilitySource {
  state(): DocumentVisibilityState;
  /** Calls `listener` whenever the state may have changed; returns the way to unsubscribe. */
  subscribe(listener: () => void): () => void;
}

export const documentVisibility: VisibilitySource = {
  state: () => document.visibilityState,
  subscribe(listener) {
    document.addEventListener('visibilitychange', listener);
    return () => document.removeEventListener('visibilitychange', listener);
  },
};

export interface ConnectionOptions {
  url: string;
  onStatus(status: ConnectionStatus): void;
  /** Test seams: the defaults are the browser's `WebSocket` and `document`. */
  createSocket?: (url: string) => SocketLike;
  visibility?: VisibilitySource;
}

export interface Connection {
  /** Closes the socket, cancels every timer and stops reporting. */
  stop(): void;
}

const PING: WsDiagnosticMessage = { type: 'ping' };

/** A server message that follows the contract, or `null` for anything else (ignored). */
function parseMessage(data: unknown): WsDiagnosticMessage | null {
  if (typeof data !== 'string') {
    return null;
  }
  try {
    const parsed = WsDiagnosticMessageSchema.safeParse(JSON.parse(data));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/**
 * Keeps the diagnostic socket alive while the cost rule allows it: connects, pings every
 * HEARTBEAT_INTERVAL_MS, reconnects with exponential backoff and gives the socket up for good
 * once the tab has been hidden for HIDDEN_CLOSE_DELAY_MS (until it is visible again).
 *
 * Every event funnels into `reconcile`, which derives what should be happening from the current
 * visibility, so a late or early timer can never leave a socket open in a forgotten tab.
 */
export function startConnection(options: ConnectionOptions): Connection {
  const {
    url,
    onStatus,
    createSocket = (target) => new WebSocket(target),
    visibility = documentVisibility,
  } = options;

  let status: ConnectionStatus = 'connecting';
  let socket: SocketLike | null = null;
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let graceTimer: ReturnType<typeof setTimeout> | undefined;
  let hiddenSince: number | null = null;
  // Consecutive connections that died before proving healthy; drives the backoff.
  let failures = 0;
  let awaitingPong = false;
  let stopped = false;

  const setStatus = (next: ConnectionStatus) => {
    if (next !== status) {
      status = next;
      onStatus(next);
    }
  };

  const hiddenForMs = () => (hiddenSince === null ? 0 : Date.now() - hiddenSince);

  const mayHoldSocket = () => shouldHoldSocket(visibility.state(), hiddenForMs());

  const cancelRetry = () => {
    clearTimeout(retryTimer);
    retryTimer = undefined;
  };

  /** Forgets the current socket (no more events from it) and closes it. */
  const dropSocket = () => {
    clearInterval(heartbeat);
    heartbeat = undefined;
    awaitingPong = false;
    const current = socket;
    socket = null;
    if (current !== null) {
      current.onopen = null;
      current.onmessage = null;
      current.onclose = null;
      current.close(1000);
    }
  };

  const pause = () => {
    dropSocket();
    cancelRetry();
    clearTimeout(graceTimer);
    graceTimer = undefined;
    setStatus('paused');
  };

  const scheduleRetry = () => {
    setStatus('reconnecting');
    retryTimer = setTimeout(() => {
      retryTimer = undefined;
      reconcile();
    }, reconnectDelayMs(failures));
    failures += 1;
  };

  const beat = () => {
    reconcile();
    if (socket === null) {
      return;
    }
    if (awaitingPong) {
      // The last ping went unanswered for a whole interval: the path is dead even though the
      // browser has not noticed yet.
      dropSocket();
      scheduleRetry();
      return;
    }
    awaitingPong = true;
    socket.send(JSON.stringify(PING));
  };

  const connect = () => {
    if (status === 'paused') {
      setStatus('reconnecting');
    }
    let next: SocketLike;
    try {
      next = createSocket(url);
    } catch {
      scheduleRetry();
      return;
    }
    socket = next;
    next.onopen = () => {
      heartbeat = setInterval(beat, HEARTBEAT_INTERVAL_MS);
    };
    next.onmessage = (event) => {
      const message = parseMessage(event.data);
      if (message === null) {
        return;
      }
      // The server said something valid, so the whole path (auth included) works.
      setStatus('connected');
      if (message.type === 'pong') {
        awaitingPong = false;
        failures = 0;
      }
    };
    next.onclose = () => {
      dropSocket();
      scheduleRetry();
    };
  };

  const reconcile = () => {
    if (stopped) {
      return;
    }
    const state = visibility.state();
    if (state === 'visible') {
      hiddenSince = null;
      clearTimeout(graceTimer);
      graceTimer = undefined;
    } else if (hiddenSince === null) {
      hiddenSince = Date.now();
    }

    if (!mayHoldSocket()) {
      pause();
      return;
    }

    if (state === 'hidden' && graceTimer === undefined) {
      // Wake up when the grace period ends. If the timer fires a hair early, this arms it again.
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
    if (visibility.state() === 'visible' && socket === null) {
      // Back on screen without a socket (paused, or waiting out a backoff): do not wait any
      // longer and start the backoff over.
      cancelRetry();
      failures = 0;
    }
    reconcile();
  };

  const unsubscribe = visibility.subscribe(onVisibilityChange);
  reconcile();

  return {
    stop() {
      stopped = true;
      unsubscribe();
      dropSocket();
      cancelRetry();
      clearTimeout(graceTimer);
      graceTimer = undefined;
    },
  };
}
