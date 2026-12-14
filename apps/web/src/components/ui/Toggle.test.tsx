import { fireEvent, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Toggle } from './Toggle';

describe('Toggle', () => {
  it('renders a button with role="switch", aria-checked, and linked label', () => {
    render(<Toggle label="Usar Corrupção" checked={false} onCheckedChange={vi.fn()} />);

    const sw = screen.getByRole('switch', { name: 'Usar Corrupção' });
    expect(sw.tagName).toBe('BUTTON');
    expect(sw.getAttribute('type')).toBe('button');
    expect(sw.getAttribute('aria-checked')).toBe('false');
    expect(screen.getByLabelText('Usar Corrupção')).toBe(sw);
  });

  it('toggles on click, Space, and Enter', () => {
    const onCheckedChange = vi.fn();
    const { rerender } = render(
      <Toggle label="Silenciar tudo" checked={false} onCheckedChange={onCheckedChange} />,
    );

    const sw = screen.getByRole('switch', { name: 'Silenciar tudo' });
    fireEvent.click(sw);
    expect(onCheckedChange).toHaveBeenLastCalledWith(true);

    rerender(<Toggle label="Silenciar tudo" checked onCheckedChange={onCheckedChange} />);
    expect(sw.getAttribute('aria-checked')).toBe('true');

    fireEvent.keyDown(sw, { key: ' ' });
    expect(onCheckedChange).toHaveBeenLastCalledWith(false);

    fireEvent.keyDown(sw, { key: 'Enter' });
    expect(onCheckedChange).toHaveBeenLastCalledWith(false);
    expect(onCheckedChange).toHaveBeenCalledTimes(3);

    fireEvent.keyDown(sw, { key: ' ', repeat: true });
    fireEvent.keyDown(sw, { key: 'Enter', repeat: true });
    expect(onCheckedChange).toHaveBeenCalledTimes(3);

    fireEvent.click(screen.getByText('Silenciar tudo'));
    expect(onCheckedChange).toHaveBeenCalledTimes(4);
  });

  it('links optional description via aria-describedby', () => {
    render(
      <Toggle
        label="Usar Insanidade"
        description="Acumula pontos de insanidade em cenas de horror."
        checked
        onCheckedChange={vi.fn()}
      />,
    );

    const sw = screen.getByRole('switch', { name: 'Usar Insanidade' });
    const desc = screen.getByText('Acumula pontos de insanidade em cenas de horror.');
    expect(sw.getAttribute('aria-describedby')).toBe(desc.id);
  });

  it('does not toggle when disabled and forwards ref and className', () => {
    const ref = createRef<HTMLButtonElement>();
    const onCheckedChange = vi.fn();
    const { container } = render(
      <Toggle
        ref={ref}
        label="Rolagens livres"
        checked={false}
        disabled
        className="custom-toggle"
        onCheckedChange={onCheckedChange}
      />,
    );

    const sw = screen.getByRole('switch', { name: 'Rolagens livres' });
    fireEvent.click(sw);
    fireEvent.keyDown(sw, { key: ' ' });
    fireEvent.keyDown(sw, { key: 'Enter' });

    expect(onCheckedChange).not.toHaveBeenCalled();
    expect(ref.current).toBe(sw);
    expect((sw as HTMLButtonElement).disabled).toBe(true);
    expect(container.firstElementChild?.classList.contains('custom-toggle')).toBe(true);
    expect(container.firstElementChild?.getAttribute('data-disabled')).toBe('true');
  });
});
