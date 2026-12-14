import { fireEvent, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { RangeSlider } from './RangeSlider';

describe('RangeSlider', () => {
  it('renders a native range input linked to its label with tabular-nums percentage readout', () => {
    const { container } = render(
      <RangeSlider label="Volume geral" value={80} onValueChange={vi.fn()} />,
    );

    const slider = screen.getByRole('slider', { name: 'Volume geral' }) as HTMLInputElement;
    expect(slider.type).toBe('range');
    expect(slider.min).toBe('0');
    expect(slider.max).toBe('100');
    expect(slider.step).toBe('1');
    expect(slider.value).toBe('80');
    expect(slider.getAttribute('aria-valuetext')).toBe('80%');

    const readout = screen.getByText('80%');
    expect(readout.classList.contains('numeric')).toBe(true);
    expect(readout.getAttribute('aria-hidden')).toBe('true');

    const root = container.firstElementChild as HTMLElement;
    expect(root.style.getPropertyValue('--ui-slider-ratio')).toBe('0.8000');
  });

  it('calls onValueChange with the numeric value and supports custom min/max/step/formatValue', () => {
    const onValueChange = vi.fn();
    const { container } = render(
      <RangeSlider
        label="Nível inicial"
        min={0}
        max={3}
        step={1}
        value={1}
        formatValue={(v) => `Nível ${v}`}
        onValueChange={onValueChange}
      />,
    );

    const slider = screen.getByRole('slider', { name: 'Nível inicial' });
    expect(screen.getByText('Nível 1')).toBeTruthy();
    expect(slider.getAttribute('aria-valuetext')).toBe('Nível 1');
    expect(
      (container.firstElementChild as HTMLElement).style.getPropertyValue('--ui-slider-ratio'),
    ).toBe('0.3333');

    fireEvent.change(slider, { target: { value: '2' } });
    expect(onValueChange).toHaveBeenCalledWith(2);
  });

  it('clamps out-of-range values for the ratio and readout', () => {
    const { container } = render(
      <RangeSlider label="Música" min={0} max={100} value={150} onValueChange={vi.fn()} />,
    );

    expect(screen.getByText('100%')).toBeTruthy();
    expect(
      (container.firstElementChild as HTMLElement).style.getPropertyValue('--ui-slider-ratio'),
    ).toBe('1.0000');
  });

  it('links optional hint via aria-describedby, supports disabled, and forwards ref/className/style', () => {
    const ref = createRef<HTMLInputElement>();
    const onValueChange = vi.fn();
    const { container } = render(
      <RangeSlider
        ref={ref}
        label="Efeitos sonoros"
        hint="Silenciado no momento."
        value={40}
        disabled
        className="custom-slider"
        style={{ marginTop: 4 }}
        onValueChange={onValueChange}
      />,
    );

    const slider = screen.getByRole('slider', { name: 'Efeitos sonoros' });
    const hint = screen.getByText('Silenciado no momento.');
    expect(slider.getAttribute('aria-describedby')).toBe(hint.id);
    expect(ref.current).toBe(slider);
    expect(ref.current?.disabled).toBe(true);

    fireEvent.change(slider, { target: { value: '75' } });
    expect(onValueChange).not.toHaveBeenCalled();

    const root = container.firstElementChild as HTMLElement;
    expect(root.classList.contains('custom-slider')).toBe(true);
    expect(root.getAttribute('data-disabled')).toBe('true');
    expect(root.style.marginTop).toBe('4px');
    expect(root.style.getPropertyValue('--ui-slider-ratio')).toBe('0.4000');
  });
});
