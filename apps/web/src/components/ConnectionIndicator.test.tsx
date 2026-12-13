import { act, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { describe, expect, it } from 'vitest';
import { socketAt, stubWebSocket } from '../test/fakes';
import { ConnectionIndicator } from './ConnectionIndicator';

describe('ConnectionIndicator', () => {
  it('opens the channel on the origin of the page and follows the connection', () => {
    const sockets = stubWebSocket();
    render(<ConnectionIndicator />);

    expect(screen.getByRole('status').textContent).toBe('Conectando…');
    expect(sockets).toHaveLength(1);
    const socket = socketAt(sockets, 0);
    const url = new URL(socket.url);
    expect(url.protocol).toBe(window.location.protocol === 'https:' ? 'wss:' : 'ws:');
    expect(url.host).toBe(window.location.host);
    expect(url.pathname).toBe('/ws');

    act(() => {
      socket.serverOpens();
      socket.serverSends({ type: 'hello', version: 'test' });
    });
    expect(screen.getByRole('status').textContent).toBe('Conectado');
    expect(screen.getByRole('status').getAttribute('data-status')).toBe('connected');

    act(() => {
      socket.serverCloses();
    });
    expect(screen.getByRole('status').textContent).toBe('Reconectando…');
  });

  it('closes the socket when it leaves the screen', () => {
    const sockets = stubWebSocket();
    const { unmount } = render(<ConnectionIndicator />);
    const socket = socketAt(sockets, 0);
    expect(socket.closedByClientWith).toBeNull();

    unmount();

    expect(socket.closedByClientWith).toBe(1000);
  });

  it('leaves exactly one socket open under StrictMode, which runs the effect twice in development', () => {
    const sockets = stubWebSocket();

    render(
      <StrictMode>
        <ConnectionIndicator />
      </StrictMode>,
    );

    expect(sockets.filter((socket) => socket.closedByClientWith === null)).toHaveLength(1);
  });
});
