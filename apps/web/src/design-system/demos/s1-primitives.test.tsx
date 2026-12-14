import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DesignSystemPage } from '../DesignSystemPage';

function components(): HTMLElement {
  return screen.getByRole('region', { name: 'Componentes' });
}

describe('the S1 primitive demos (Badge, TextArea, Toggle, RangeSlider, ChoiceCard)', () => {
  it('shows all four tones of Badge', () => {
    render(<DesignSystemPage />);

    const badges = [...components().querySelectorAll<HTMLElement>('.ui-badge')];
    const tones = new Set(badges.map((badge) => badge.dataset.tone));
    expect(tones).toEqual(new Set(['neutral', 'ember', 'success', 'danger']));
  });

  it('validates the live TextArea and updates its character count', () => {
    render(<DesignSystemPage />);

    const area = within(components()).getByRole('textbox', { name: 'Descrição da campanha' });
    fireEvent.change(area, { target: { value: 'Curto' } });
    expect(area.getAttribute('aria-invalid')).toBe('true');
    expect(within(components()).getByText('5/500')).toBeTruthy();

    fireEvent.change(area, { target: { value: 'Campanha longa nas terras de ferro.' } });
    expect(area.getAttribute('aria-invalid')).toBeNull();
    expect(within(components()).getByText('35/500')).toBeTruthy();
  });

  it('toggles the live Toggle switches and keeps the disabled switch inactive', () => {
    render(<DesignSystemPage />);

    const corruption = within(components()).getByRole('switch', { name: 'Usar Corrupção' });
    expect(corruption.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(corruption);
    expect(corruption.getAttribute('aria-checked')).toBe('false');

    const disabledSwitch = within(components()).getByRole('switch', { name: 'Rolagens livres' });
    expect((disabledSwitch as HTMLButtonElement).disabled).toBe(true);
  });

  it('updates the live RangeSlider value and ratio', () => {
    render(<DesignSystemPage />);

    const slider = within(components()).getByRole('slider', { name: 'Volume geral' });
    fireEvent.change(slider, { target: { value: '35' } });
    expect(slider.getAttribute('aria-valuetext')).toBe('35%');
    expect(
      slider.closest<HTMLElement>('.ui-range-slider')?.style.getPropertyValue('--ui-slider-ratio'),
    ).toBe('0.3500');
  });

  it('switches the live ChoiceCard groups and disables the locked group', () => {
    render(<DesignSystemPage />);

    const rulesetGroup = within(components()).getByRole('radiogroup', {
      name: 'Regras da campanha',
    });
    const freeOption = within(rulesetGroup).getByRole('radio', {
      name: 'Livre',
    }) as HTMLInputElement;
    expect(freeOption.checked).toBe(false);
    fireEvent.click(freeOption);
    expect(freeOption.checked).toBe(true);

    const lockedGroup = within(components()).getByRole('radiogroup', { name: 'Regras travadas' });
    const lockedRadios = within(lockedGroup).getAllByRole('radio') as HTMLInputElement[];
    expect(lockedRadios.every((radio) => radio.disabled)).toBe(true);
  });
});
