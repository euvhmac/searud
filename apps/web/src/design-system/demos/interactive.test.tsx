import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DesignSystemPage } from '../DesignSystemPage';

describe('the rarity samples', () => {
  it('shows one slot and one tooltip per rarity, with the same item', () => {
    render(<DesignSystemPage />);

    const rarity = screen.getByRole('region', { name: 'Raridade' });
    const samples = [...rarity.querySelectorAll<HTMLElement>('.ds-rarity-samples figure')];
    expect(samples).toHaveLength(6);
    expect(
      samples.map((sample) => sample.querySelector<HTMLElement>('.ui-item-slot')?.dataset.rarity),
    ).toEqual(['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic']);
    expect(
      samples.map((sample) => sample.querySelector<HTMLElement>('.ui-tooltip')?.dataset.rarity),
    ).toEqual(['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic']);
  });

  it('writes the rarity twice besides the color: in the tooltip and as marks on the slot', () => {
    render(<DesignSystemPage />);

    const rarity = screen.getByRole('region', { name: 'Raridade' });
    const samples = [...rarity.querySelectorAll<HTMLElement>('.ds-rarity-samples figure')];
    const written = samples.map(
      (sample) => sample.querySelector('.ui-tooltip__rarity')?.textContent,
    );
    expect(written).toEqual(['Comum', 'Incomum', 'Raro', 'Épico', 'Lendário', 'Mítico']);
    const marks = samples.map(
      (sample) => sample.querySelectorAll('.ui-item-slot__marks > span').length,
    );
    expect(marks).toEqual([0, 1, 2, 3, 4, 5]);
    // The slots are real buttons, named by the item and the rarity.
    expect(within(rarity).getByRole('button', { name: 'Espada longa, mítico' })).toBeTruthy();
  });

  it('shows the colored band variant beside the iron band', () => {
    render(<DesignSystemPage />);

    const rarity = screen.getByRole('region', { name: 'Raridade' });
    expect(
      within(rarity).getByRole('heading', { name: 'Variante: a faixa colorida' }),
    ).toBeTruthy();
    expect(rarity.querySelectorAll('.ui-tooltip[data-band-tint]')).toHaveLength(2);
  });
});

describe('the Tooltip, ItemSlot and Modal demos', () => {
  it('opens the tooltip of the live demo on focus', async () => {
    render(<DesignSystemPage />);
    const components = screen.getByRole('region', { name: 'Componentes' });

    act(() => within(components).getByRole('button', { name: 'Opções' }).focus());

    const tooltip = await screen.findByRole('tooltip');
    expect(tooltip.textContent).toContain('Configurações');
  });

  it('shows the three sizes of the tooltip card and of the slot', () => {
    const { container } = render(<DesignSystemPage />);

    expect(container.querySelector('.ui-tooltip.ds-size-min')).not.toBeNull();
    expect(container.querySelector('.ui-tooltip.ds-size-narrow')).not.toBeNull();
    expect(container.querySelector('.ui-tooltip.ds-size-wide')).not.toBeNull();
    for (const size of ['min', '56', '64']) {
      expect(container.querySelector(`.ui-item-slot.ds-slot-${size}`), size).not.toBeNull();
    }
  });

  it('shows the states of the slot: empty, filled, selected and focus', () => {
    render(<DesignSystemPage />);
    const components = screen.getByRole('region', { name: 'Componentes' });

    const slots = [...components.querySelectorAll<HTMLButtonElement>('.ui-item-slot')];
    const states = new Set(slots.map((slot) => slot.dataset.state));
    expect(states).toEqual(new Set(['empty', 'filled', 'selected']));
    expect(slots.some((slot) => slot.hasAttribute('data-focus'))).toBe(true);
  });

  it('selects the live slot with a click', () => {
    render(<DesignSystemPage />);
    const components = screen.getByRole('region', { name: 'Componentes' });
    const slot = within(components).getByRole('button', { name: 'Adaga, raro', pressed: false });

    fireEvent.click(slot);

    expect(slot.getAttribute('aria-pressed')).toBe('true');
  });

  it('opens the modal from the page, named by its title, and closes it with the button', async () => {
    render(<DesignSystemPage />);
    const components = screen.getByRole('region', { name: 'Componentes' });
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(within(components).getByRole('button', { name: 'Abrir diálogo' }));

    const dialog = await screen.findByRole('dialog', { name: 'Sair da sessão?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ficar' }));
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});
