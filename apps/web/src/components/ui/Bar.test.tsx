import { render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { describe, expect, it } from 'vitest';
import { Bar } from './Bar';

describe('Bar', () => {
  it('is a meter named by its label, with the full ARIA of a value in a range', () => {
    render(<Bar label="Vida de Baldo" value={12} max={20} />);

    const meter = screen.getByRole('meter', { name: 'Vida de Baldo' });
    expect(meter.getAttribute('aria-valuemin')).toBe('0');
    expect(meter.getAttribute('aria-valuemax')).toBe('20');
    expect(meter.getAttribute('aria-valuenow')).toBe('12');
    expect(meter.getAttribute('aria-valuetext')).toBe('12 de 20');
  });

  it('has the level full, low or empty by the share of the maximum', () => {
    const { rerender } = render(<Bar label="Vida" value={0} max={20} />);
    expect(screen.getByRole('meter').getAttribute('data-level')).toBe('empty');

    rerender(<Bar label="Vida" value={5} max={20} />);
    expect(screen.getByRole('meter').getAttribute('data-level')).toBe('low');

    rerender(<Bar label="Vida" value={20} max={20} />);
    expect(screen.getByRole('meter').getAttribute('data-level')).toBe('full');
  });

  it('limits a value outside the range, in the ARIA and in the fill', () => {
    const { rerender } = render(<Bar label="Vida" value={35} max={20} />);
    let meter = screen.getByRole('meter');
    expect(meter.getAttribute('aria-valuenow')).toBe('20');
    expect(meter.getAttribute('aria-valuetext')).toBe('20 de 20');
    expect(meter.style.getPropertyValue('--ui-fill')).toBe('1.0000');

    rerender(<Bar label="Vida" value={-4} max={20} />);
    meter = screen.getByRole('meter');
    expect(meter.getAttribute('aria-valuenow')).toBe('0');
    expect(meter.style.getPropertyValue('--ui-fill')).toBe('0.0000');
    expect(meter.getAttribute('data-level')).toBe('empty');
  });

  it('hands the share to the CSS as a custom property, not as a width', () => {
    render(<Bar label="Vida" value={5} max={20} />);

    const meter = screen.getByRole('meter');
    expect(meter.style.getPropertyValue('--ui-fill')).toBe('0.2500');
    expect(meter.style.width).toBe('');
  });

  it('is life by default and can be the resource', () => {
    const { rerender } = render(<Bar label="Vida" value={1} max={2} />);
    expect(screen.getByRole('meter').getAttribute('data-tone')).toBe('life');

    rerender(<Bar label="Fôlego" value={1} max={2} tone="resource" />);
    expect(screen.getByRole('meter').getAttribute('data-tone')).toBe('resource');
  });

  it('writes the value on its face, hidden from assistive technology, unless told not to', () => {
    const { rerender } = render(<Bar label="Vida" value={12} max={20} />);

    const face = screen.getByText('12/20');
    expect(face.getAttribute('aria-hidden')).toBe('true');
    expect(face.classList.contains('numeric')).toBe(true);

    rerender(<Bar label="Vida" value={12} max={20} showValue={false} />);
    expect(screen.queryByText('12/20')).toBeNull();
  });

  it('keeps the style and the class of the caller and hands the ref to the meter', () => {
    const ref = createRef<HTMLDivElement>();
    render(<Bar ref={ref} label="Vida" value={1} max={2} className="mine" style={{ margin: 3 }} />);

    expect(ref.current?.classList.contains('mine')).toBe(true);
    expect(ref.current?.classList.contains('ui-bar')).toBe(true);
    expect(ref.current?.style.margin).toBe('3px');
    expect(ref.current?.style.getPropertyValue('--ui-fill')).toBe('0.5000');
  });

  it('draws the frame as a nine-slice piece on top, taking no pointer', () => {
    const { container } = render(<Bar label="Vida" value={1} max={2} />);

    const frame = container.querySelector('.ui-bar__frame');
    expect(frame?.classList.contains('ui-nine-slice')).toBe(true);
    expect(frame?.getAttribute('aria-hidden')).toBe('true');
  });
});
