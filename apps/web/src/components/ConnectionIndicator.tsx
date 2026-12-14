import { useEffect, useState } from 'react';
import { type ConnectionStatus, diagnosticSocketUrl, startConnection } from '../lib/ws';
import './ConnectionIndicator.css';

const STATUS_LABELS: Record<ConnectionStatus, string> = {
  connecting: 'Conectando…',
  connected: 'Conectado',
  reconnecting: 'Reconectando…',
  // Only the moment between a hidden tab giving up its socket and the tab coming back.
  paused: 'Em pausa',
};

/** What the indicator looks like for a status. It knows nothing of the connection itself. */
export function ConnectionBadge({ status }: { status: ConnectionStatus }) {
  return (
    <output className="connection" data-status={status}>
      <span className="connection__dot" aria-hidden="true" />
      {STATUS_LABELS[status]}
    </output>
  );
}

/**
 * Whether the diagnostic WebSocket is up (spec 2.12). The connection lives and dies with this
 * component, and the cost rule (closing the socket in a forgotten tab) is in `lib/ws.ts`.
 */
export function ConnectionIndicator() {
  const [status, setStatus] = useState<ConnectionStatus>('connecting');

  useEffect(() => {
    const connection = startConnection({
      url: diagnosticSocketUrl(window.location),
      onStatus: setStatus,
    });
    return () => connection.stop();
  }, []);

  return <ConnectionBadge status={status} />;
}
