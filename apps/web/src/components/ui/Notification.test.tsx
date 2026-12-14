import { fireEvent, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Notification } from './Notification';

describe('Notification', () => {
  it('shows its message', () => {
    render(<Notification>Conectado ao servidor.</Notification>);

    expect(screen.getByText('Conectado ao servidor.')).toBeTruthy();
  });

  it('is a status by default: announced politely', () => {
    render(<Notification>Conectado.</Notification>);

    const notice = screen.getByRole('status');
    expect(notice.textContent).toContain('Conectado.');
    expect(notice.getAttribute('data-tone')).toBe('normal');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('is an alert when the tone is error: announced at once', () => {
    render(<Notification tone="error">Não foi possível falar com o servidor.</Notification>);

    const notice = screen.getByRole('alert');
    expect(notice.textContent).toContain('Não foi possível falar com o servidor.');
    expect(notice.getAttribute('data-tone')).toBe('error');
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('lets the caller choose another role, so a demo does not shout', () => {
    render(
      <Notification tone="error" role="group" aria-label="Aviso de exemplo">
        Exemplo
      </Notification>,
    );

    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('group', { name: 'Aviso de exemplo' })).toBeTruthy();
  });

  it('has no button without onDismiss', () => {
    render(<Notification>Sem fechar.</Notification>);

    expect(screen.queryByRole('button')).toBeNull();
  });

  it('has a button "Fechar aviso" that calls onDismiss', () => {
    const onDismiss = vi.fn();
    render(<Notification onDismiss={onDismiss}>Com fechar.</Notification>);

    fireEvent.click(screen.getByRole('button', { name: 'Fechar aviso' }));

    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Fechar aviso' }).getAttribute('type')).toBe(
      'button',
    );
  });

  it('puts an icon in the socket that is decoration: the message says everything', () => {
    const { container } = render(<Notification>Aviso.</Notification>);

    const icon = container.querySelector('img.ui-notification__icon');
    expect(icon?.getAttribute('data-icon')).toBe('bell');
    expect(icon?.getAttribute('alt')).toBe('');
    expect(icon?.getAttribute('aria-hidden')).toBe('true');
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('can have another icon in the socket', () => {
    const { container } = render(<Notification icon="candle">Aviso.</Notification>);

    expect(container.querySelector('img.ui-notification__icon')?.getAttribute('data-icon')).toBe(
      'candle',
    );
  });

  it('is a nine-slice piece, keeps the class of the caller and hands the ref to the box', () => {
    const ref = createRef<HTMLDivElement>();
    render(
      <Notification ref={ref} className="mine">
        Aviso.
      </Notification>,
    );

    expect(ref.current?.classList.contains('ui-notification')).toBe(true);
    expect(ref.current?.classList.contains('ui-nine-slice')).toBe(true);
    expect(ref.current?.classList.contains('mine')).toBe(true);
  });
});
