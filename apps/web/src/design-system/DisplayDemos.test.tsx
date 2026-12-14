import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DesignSystemPage } from './DesignSystemPage';

// The demos of Bar, Orb, TextField and Notification in the Componentes section (I2-06).

function components(): HTMLElement {
  return screen.getByRole('region', { name: 'Componentes' });
}

describe('the Bar and Orb demos', () => {
  it('shows bars and orbs in every level, as meters with a name', () => {
    render(<DesignSystemPage />);

    const meters = within(components()).getAllByRole('meter');
    const levels = new Set(meters.map((meter) => meter.getAttribute('data-level')));
    expect(levels).toEqual(new Set(['full', 'low', 'empty']));
    for (const meter of meters) {
      expect(meter.getAttribute('aria-label')?.length ?? 0).toBeGreaterThan(3);
    }
    expect(components().querySelectorAll('.ui-bar').length).toBeGreaterThanOrEqual(8);
    expect(components().querySelectorAll('.ui-orb').length).toBeGreaterThanOrEqual(8);
  });

  it('shows the bar at its three sizes and the orb at 96 and 128 px', () => {
    render(<DesignSystemPage />);

    for (const size of ['min', 'medium', 'wide']) {
      expect(components().querySelector(`.ui-bar.ds-size-${size}`), size).not.toBeNull();
    }
    expect(components().querySelector('.ui-orb[data-size="96"]')).not.toBeNull();
    expect(components().querySelector('.ui-orb[data-size="128"]')).not.toBeNull();
  });

  it('moves the controlled bars and orbs with the sliders', () => {
    render(<DesignSystemPage />);

    const barSlider = screen.getByLabelText('Valor das duas barras controladas');
    fireEvent.change(barSlider, { target: { value: '3' } });
    const bar = within(components()).getByRole('meter', { name: 'Vida de Baldo' });
    expect(bar.getAttribute('aria-valuenow')).toBe('3');
    expect(bar.getAttribute('data-level')).toBe('low');
    expect(
      within(components())
        .getByRole('meter', { name: 'Fôlego de Baldo' })
        .getAttribute('aria-valuenow'),
    ).toBe('3');

    fireEvent.change(barSlider, { target: { value: '0' } });
    expect(bar.getAttribute('data-level')).toBe('empty');
  });
});

describe('the TextField demos', () => {
  it('names every field by its label and links the error and the hint to it', () => {
    render(<DesignSystemPage />);

    const fields = within(components()).getAllByLabelText('Nome do personagem');
    expect(fields.length).toBeGreaterThanOrEqual(6);
    const invalid = fields.filter((field) => field.getAttribute('aria-invalid') === 'true');
    expect(invalid).toHaveLength(1);
    expect(invalid[0]?.getAttribute('aria-describedby')).not.toBeNull();
    expect(fields.filter((field) => (field as HTMLInputElement).disabled)).toHaveLength(1);
  });

  it('shows the error of the live field only while the name is too short', () => {
    render(<DesignSystemPage />);

    const hint = within(components()).getByText('Pelo menos 3 letras.');
    const live = within(components())
      .getAllByLabelText('Nome do personagem')
      .find((field) => field.getAttribute('aria-describedby')?.includes(hint.id)) as HTMLElement;
    const message = 'O nome precisa ter pelo menos 3 letras.';
    const errorsBefore = within(components()).getAllByText(message).length;

    fireEvent.change(live, { target: { value: 'Ba' } });
    expect(live.getAttribute('aria-invalid')).toBe('true');
    expect(within(components()).getAllByText(message)).toHaveLength(errorsBefore + 1);

    fireEvent.change(live, { target: { value: 'Baldo' } });
    expect(live.getAttribute('aria-invalid')).toBeNull();
    expect(within(components()).getAllByText(message)).toHaveLength(errorsBefore);
  });
});

describe('the Notification demos', () => {
  it('keeps the demos out of the live regions, so the page announces nothing on opening', () => {
    render(<DesignSystemPage />);

    expect(within(components()).queryAllByRole('alert')).toEqual([]);
    expect(within(components()).queryAllByRole('status')).toEqual([]);
    const notices = components().querySelectorAll('.ui-notification');
    expect(notices.length).toBeGreaterThanOrEqual(8);
    const tones = new Set([...notices].map((notice) => notice.getAttribute('data-tone')));
    expect(tones).toEqual(new Set(['normal', 'error']));
  });

  it('closes a notice with its button and brings it back with the button that replaces it', () => {
    render(<DesignSystemPage />);

    const notice = within(components()).getByRole('group', { name: 'Aviso normal com fechar' });
    fireEvent.click(within(notice).getByRole('button', { name: 'Fechar aviso' }));
    expect(
      within(components()).queryByRole('group', { name: 'Aviso normal com fechar' }),
    ).toBeNull();

    fireEvent.click(within(components()).getByRole('button', { name: 'Mostrar o aviso de novo' }));
    expect(
      within(components()).getByRole('group', { name: 'Aviso normal com fechar' }),
    ).toBeTruthy();
  });
});
