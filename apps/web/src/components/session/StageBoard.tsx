import type { CampaignRole, GameSessionStatus, StageScene } from '@searud/shared';
import {
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import type { RulerCoords, SessionClient, SessionEphemeralSnapshot } from '../../lib/session-ws';
import { Button } from '../ui/Button';
import { Notification } from '../ui/Notification';
import { Panel } from '../ui/Panel';
import { Toggle } from '../ui/Toggle';

export interface StageBoardProps {
  client: SessionClient | null;
  viewerUserId: string;
  viewerRole: CampaignRole;
  status: GameSessionStatus;
  scene: StageScene;
  isConnected: boolean;
}

const EMPTY_EPHEMERAL: SessionEphemeralSnapshot = {
  cursors: {},
  rulers: {},
};

const NOOP_SUBSCRIBE = () => () => {};
const GET_EMPTY_EPHEMERAL = () => EMPTY_EPHEMERAL;
const KEYBOARD_RULER_STEP = 5;

const DISTANCE_FORMATTER = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

function clampCoord(value: number): number {
  return Math.max(0, Math.min(100, value));
}

function roundCoord(value: number): number {
  return Math.round(clampCoord(value) * 10) / 10;
}

function formatDistance(ruler: RulerCoords): string {
  const distance = Math.hypot(ruler.endX - ruler.startX, ruler.endY - ruler.startY);
  return `${DISTANCE_FORMATTER.format(distance)} u`;
}

function pointerToBoardCoords(
  event: PointerEvent<HTMLDivElement>,
  element: HTMLDivElement,
): { x: number; y: number } {
  const rect = element.getBoundingClientRect();
  if (rect.width > 0 && rect.height > 0) {
    return {
      x: roundCoord(((event.clientX - rect.left) / rect.width) * 100),
      y: roundCoord(((event.clientY - rect.top) / rect.height) * 100),
    };
  }
  return {
    x: roundCoord(event.clientX),
    y: roundCoord(event.clientY),
  };
}

interface RenderedRuler extends RulerCoords {
  key: string;
  label: string;
  role: CampaignRole;
  isLocal: boolean;
}

/**
 * 16:10 live table stage board (S2 spec 6.4, DP-10, R09).
 * Subscribes exclusively to `client.subscribeEphemeral` so 20 Hz cursor/ruler traffic never
 * re-renders the chronicle, header or GM controls. Freezes ephemeral interaction while paused.
 */
export function StageBoard({
  client,
  viewerUserId,
  viewerRole,
  status,
  scene,
  isConnected,
}: StageBoardProps) {
  const ephemeral = useSyncExternalStore(
    client ? client.subscribeEphemeral : NOOP_SUBSCRIBE,
    client ? client.getEphemeralSnapshot : GET_EMPTY_EPHEMERAL,
    GET_EMPTY_EPHEMERAL,
  );

  const isPaused = status === 'paused';
  const isInteractive = status === 'live' && isConnected && client !== null;

  const [rulerMode, setRulerMode] = useState(false);
  const [localRuler, setLocalRuler] = useState<RulerCoords | null>(null);
  const isDraggingRulerRef = useRef(false);
  const rulerOriginRef = useRef<{ x: number; y: number } | null>(null);
  const surfaceRef = useRef<HTMLDivElement | null>(null);

  const clearLocalRuler = useCallback(() => {
    isDraggingRulerRef.current = false;
    rulerOriginRef.current = null;
    setLocalRuler(null);
    client?.sendRulerClear();
  }, [client]);

  // Freeze ephemerals when leaving `live` status (e.g. GM pauses the session).
  useEffect(() => {
    if (status !== 'live') {
      isDraggingRulerRef.current = false;
      rulerOriginRef.current = null;
      setLocalRuler(null);
      setRulerMode(false);
    }
  }, [status]);

  // Global Escape shortcut clears the active ruler (or exits ruler mode).
  useEffect(() => {
    if (!localRuler && !rulerMode) {
      return;
    }
    const handleWindowKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) {
        return;
      }
      if (localRuler !== null) {
        clearLocalRuler();
      } else if (rulerMode) {
        setRulerMode(false);
      }
    };
    window.addEventListener('keydown', handleWindowKeyDown);
    return () => {
      window.removeEventListener('keydown', handleWindowKeyDown);
    };
  }, [localRuler, rulerMode, clearLocalRuler]);

  function handleRulerModeChange(nextChecked: boolean) {
    setRulerMode(nextChecked);
    if (!nextChecked && localRuler !== null) {
      clearLocalRuler();
    }
  }

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (!isInteractive || client === null || surfaceRef.current === null) {
      return;
    }
    if (!rulerMode && !event.shiftKey) {
      return;
    }
    const point = pointerToBoardCoords(event, surfaceRef.current);
    const nextRuler: RulerCoords = {
      startX: point.x,
      startY: point.y,
      endX: point.x,
      endY: point.y,
    };
    isDraggingRulerRef.current = true;
    rulerOriginRef.current = point;
    setLocalRuler(nextRuler);
    client.sendRulerUpdate(nextRuler);
    if (typeof event.currentTarget.setPointerCapture === 'function') {
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // Synthetic pointer events in tests may not map to an active pointerId.
      }
    }
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!isInteractive || client === null || surfaceRef.current === null) {
      return;
    }
    const point = pointerToBoardCoords(event, surfaceRef.current);
    if (isDraggingRulerRef.current && rulerOriginRef.current !== null) {
      const nextRuler: RulerCoords = {
        startX: rulerOriginRef.current.x,
        startY: rulerOriginRef.current.y,
        endX: point.x,
        endY: point.y,
      };
      setLocalRuler(nextRuler);
      client.sendRulerUpdate(nextRuler);
      return;
    }
    client.sendCursorMove(point.x, point.y);
  }

  function handlePointerUp(event: PointerEvent<HTMLDivElement>) {
    if (!isDraggingRulerRef.current) {
      return;
    }
    isDraggingRulerRef.current = false;
    rulerOriginRef.current = null;
    if (typeof event.currentTarget.releasePointerCapture === 'function') {
      try {
        event.currentTarget.releasePointerCapture(event.pointerId);
      } catch {
        // Ignore when capture was not active.
      }
    }
  }

  function handlePointerLeave() {
    if (!isInteractive || client === null) {
      return;
    }
    if (!isDraggingRulerRef.current) {
      client.sendCursorLeave();
    }
  }

  function handleSurfaceKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!isInteractive || client === null) {
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      if (localRuler !== null) {
        clearLocalRuler();
      } else if (rulerMode) {
        setRulerMode(false);
      }
      return;
    }

    if (!rulerMode) {
      return;
    }

    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      const nextRuler: RulerCoords = localRuler ?? {
        startX: 25,
        startY: 50,
        endX: 75,
        endY: 50,
      };
      setLocalRuler(nextRuler);
      client.sendRulerUpdate(nextRuler);
      return;
    }

    if (
      event.key === 'ArrowRight' ||
      event.key === 'ArrowLeft' ||
      event.key === 'ArrowUp' ||
      event.key === 'ArrowDown'
    ) {
      event.preventDefault();
      const base: RulerCoords = localRuler ?? {
        startX: 50,
        startY: 50,
        endX: 50,
        endY: 50,
      };
      const deltaX =
        event.key === 'ArrowRight'
          ? KEYBOARD_RULER_STEP
          : event.key === 'ArrowLeft'
            ? -KEYBOARD_RULER_STEP
            : 0;
      const deltaY =
        event.key === 'ArrowDown'
          ? KEYBOARD_RULER_STEP
          : event.key === 'ArrowUp'
            ? -KEYBOARD_RULER_STEP
            : 0;
      const nextRuler: RulerCoords = {
        startX: base.startX,
        startY: base.startY,
        endX: roundCoord(base.endX + deltaX),
        endY: roundCoord(base.endY + deltaY),
      };
      setLocalRuler(nextRuler);
      client.sendRulerUpdate(nextRuler);
    }
  }

  const remoteCursors = Object.values(ephemeral.cursors).filter(
    (cursor) => cursor.userId !== viewerUserId,
  );

  const renderedRulers: RenderedRuler[] = [];
  for (const remote of Object.values(ephemeral.rulers)) {
    if (remote.userId === viewerUserId) {
      continue;
    }
    renderedRulers.push({
      key: `remote-${remote.userId}`,
      startX: remote.startX,
      startY: remote.startY,
      endX: remote.endX,
      endY: remote.endY,
      label: `${remote.displayName} · ${formatDistance(remote)}`,
      role: remote.role,
      isLocal: false,
    });
  }
  if (localRuler !== null) {
    renderedRulers.push({
      key: 'local-ruler',
      startX: localRuler.startX,
      startY: localRuler.startY,
      endX: localRuler.endX,
      endY: localRuler.endY,
      label: formatDistance(localRuler),
      role: viewerRole,
      isLocal: true,
    });
  }

  const displayTitle = scene.title.trim().length > 0 ? scene.title : 'Quadro da Mesa';

  return (
    <Panel
      as="section"
      aria-labelledby="stage-board-heading"
      className="session-panel session-stage"
    >
      <div className="session-stage__header">
        <div className="session-stage__heading-group">
          <h4 id="stage-board-heading" className="session-panel__heading">
            {displayTitle}
          </h4>
          {scene.subtitle.trim().length > 0 ? (
            <p className="session-stage__subtitle">{scene.subtitle}</p>
          ) : null}
        </div>
      </div>

      {isPaused ? (
        <Notification tone="normal" icon="candle">
          Sessão pausada pelo mestre. Vocês voltarão exatamente deste ponto.
        </Notification>
      ) : null}

      <div className="session-stage__toolbar">
        <Toggle
          checked={rulerMode}
          onCheckedChange={handleRulerModeChange}
          label="Modo régua"
          description="Shift + arrastar ou toque no quadro. Esc limpa."
          disabled={!isInteractive}
        />
        <Button
          disabled={!isInteractive || (localRuler === null && !rulerMode)}
          onClick={() => {
            clearLocalRuler();
            setRulerMode(false);
          }}
        >
          Limpar régua
        </Button>
      </div>

      <div
        ref={surfaceRef}
        role="application"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: focusable tactical board supports keyboard ruler measurement
        tabIndex={0}
        aria-label="Quadro da Mesa"
        aria-disabled={!isInteractive}
        className="session-stage__surface"
        data-paused={isPaused ? 'true' : undefined}
        data-ruler-mode={rulerMode ? 'true' : undefined}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={handlePointerLeave}
        onKeyDown={handleSurfaceKeyDown}
      >
        <div className="session-stage__grid" aria-hidden="true" />

        <svg
          className="session-stage__ruler-svg"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {renderedRulers.map((ruler) => (
            <line
              key={ruler.key}
              className="session-stage__ruler-line"
              data-role={ruler.role}
              data-local={ruler.isLocal ? 'true' : undefined}
              x1={ruler.startX}
              y1={ruler.startY}
              x2={ruler.endX}
              y2={ruler.endY}
              strokeDasharray="6 4"
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </svg>

        <div className="session-stage__overlay" aria-hidden="true">
          {renderedRulers.map((ruler) => {
            const midX = (ruler.startX + ruler.endX) / 2;
            const midY = (ruler.startY + ruler.endY) / 2;
            const startStyle = {
              '--point-x': `${ruler.startX}%`,
              '--point-y': `${ruler.startY}%`,
            } as CSSProperties;
            const endStyle = {
              '--point-x': `${ruler.endX}%`,
              '--point-y': `${ruler.endY}%`,
            } as CSSProperties;
            const labelStyle = {
              '--point-x': `${midX}%`,
              '--point-y': `${midY}%`,
            } as CSSProperties;

            return (
              <div key={ruler.key} className="session-stage__ruler-markers">
                <span
                  className="session-stage__ruler-pin"
                  data-role={ruler.role}
                  style={startStyle}
                />
                <span
                  className="session-stage__ruler-pin"
                  data-role={ruler.role}
                  style={endStyle}
                />
                <span
                  className="session-stage__ruler-label numeric"
                  data-role={ruler.role}
                  style={labelStyle}
                >
                  {ruler.label}
                </span>
              </div>
            );
          })}

          {remoteCursors.map((cursor) => {
            const cursorStyle = {
              '--cursor-x': `${cursor.x}%`,
              '--cursor-y': `${cursor.y}%`,
            } as CSSProperties;

            return (
              <div
                key={cursor.userId}
                className="session-stage__cursor"
                data-role={cursor.role}
                style={cursorStyle}
              >
                <span className="session-stage__cursor-gem" />
                <span className="session-stage__cursor-name">{cursor.displayName}</span>
              </div>
            );
          })}
        </div>
      </div>

      <p className="visually-hidden" aria-live="polite">
        {localRuler !== null ? `Régua medindo ${formatDistance(localRuler)}` : ''}
      </p>
    </Panel>
  );
}
