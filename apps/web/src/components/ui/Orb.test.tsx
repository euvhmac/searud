import { render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { describe, expect, it } from 'vitest';
import { ORB_SIZES, Orb } from './Orb';

describe('Orb', () => {
  it('is a meter named by its label, with the full ARIA of a value in a range', () => {
    render(<Orb label="Vida de Baldo" value={12} max={20} />);

    const meter = screen.getByRole('meter', { name: 'Vida de Baldo' });
    expect(meter.getAttribute('aria-valuemin')).toBe('0');
    expect(meter.getAttribute('aria-valuemax')).toBe('20');
    expect(meter.getAttribute('aria-valuenow')).toBe('12');
    expect(meter.getAttribute('aria-valuetext')).toBe('12 de 20');
  });

  it('has the level full, low or empty by the share of the maximum', () => {
    const { rerender } = render(<Orb label="Vida" value={0} max={20} />);
    expect(screen.getByRole('meter').getAttribute('data-level')).toBe('empty');

    rerender(<Orb label="Vida" value={5} max={20} />);
    expect(screen.getByRole('meter').getAttribute('data-level')).toBe('low');

    rerender(<Orb label="Vida" value={20} max={20} />);
    expect(screen.getByRole('meter').getAttribute('data-level')).toBe('full');
  });

  it('limits a value outside the range, in the ARIA and in the liquid', () => {
    const { rerender } = render(<Orb label="Vida" value={99} max={20} />);
    let meter = screen.getByRole('meter');
    expect(meter.getAttribute('aria-valuenow')).toBe('20');
    expect(meter.style.getPropertyValue('--ui-fill')).toBe('1.0000');

    rerender(<Orb label="Vida" value={-1} max={20} />);
    meter = screen.getByRole('meter');
    expect(meter.getAttribute('aria-valuenow')).toBe('0');
    expect(meter.style.getPropertyValue('--ui-fill')).toBe('0.0000');
  });

  it('is 128 px by default, can be 96, and says so in the CSS custom property', () => {
    const { rerender } = render(<Orb label="Vida" value={1} max={2} />);
    let meter = screen.getByRole('meter');
    expect(ORB_SIZES).toEqual([96, 128]);
    expect(meter.getAttribute('data-size')).toBe('128');
    expect(meter.style.getPropertyValue('--ui-orb-size')).toBe('128px');

    rerender(<Orb label="Vida" value={1} max={2} size={96} />);
    meter = screen.getByRole('meter');
    expect(meter.getAttribute('data-size')).toBe('96');
    expect(meter.style.getPropertyValue('--ui-orb-size')).toBe('96px');
  });

  it('is life by default and can be the resource', () => {
    const { rerender } = render(<Orb label="Vida" value={1} max={2} />);
    expect(screen.getByRole('meter').getAttribute('data-tone')).toBe('life');

    rerender(<Orb label="Fôlego" value={1} max={2} tone="resource" />);
    expect(screen.getByRole('meter').getAttribute('data-tone')).toBe('resource');
  });

  it('writes no number by default and can write it, hidden from assistive technology', () => {
    const { rerender } = render(<Orb label="Vida" value={12} max={20} />);
    expect(screen.queryByText('12/20')).toBeNull();

    rerender(<Orb label="Vida" value={12} max={20} showValue />);
    expect(screen.getByText('12/20').getAttribute('aria-hidden')).toBe('true');
  });

  it('keeps the class of the caller and hands the ref to the meter', () => {
    const ref = createRef<HTMLDivElement>();
    render(<Orb ref={ref} label="Vida" value={1} max={2} className="mine" />);

    expect(ref.current?.classList.contains('mine')).toBe(true);
    expect(ref.current?.classList.contains('ui-orb')).toBe(true);
  });
});
