import { act, fireEvent, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { RARITIES } from '../../lib/rarity';
import { ItemSlot, slotLabel } from './ItemSlot';

const SWORD = { name: 'Espada longa', rarity: 'epic' } as const;

describe('ItemSlot', () => {
  it('is a native button, a nine-slice piece, that never submits a form by accident', () => {
    render(<ItemSlot />);

    const slot = screen.getByRole('button');
    expect(slot.tagName).toBe('BUTTON');
    expect(slot.getAttribute('type')).toBe('button');
    expect(slot.classList.contains('ui-item-slot')).toBe(true);
    expect(slot.classList.contains('ui-nine-slice')).toBe(true);
  });

  it('is named "Espaço vazio" when it holds nothing, and has no rarity', () => {
    render(<ItemSlot />);

    const slot = screen.getByRole('button', { name: 'Espaço vazio' });
    expect(slot.dataset.state).toBe('empty');
    expect(slot.hasAttribute('data-rarity')).toBe(false);
    expect(slot.querySelector('.ui-item-slot__marks')).toBeNull();
  });

  it('is named by the item and its rarity when it holds one', () => {
    render(<ItemSlot item={SWORD} />);

    const slot = screen.getByRole('button', { name: 'Espada longa, épico' });
    expect(slot.dataset.state).toBe('filled');
    expect(slot.dataset.rarity).toBe('epic');
  });

  it('writes the name of every rarity in the name of the slot', () => {
    expect(RARITIES.map((rarity) => slotLabel({ name: 'Faca', rarity: rarity.id }))).toEqual([
      'Faca, comum',
      'Faca, incomum',
      'Faca, raro',
      'Faca, épico',
      'Faca, lendário',
      'Faca, mítico',
    ]);
    expect(slotLabel(undefined)).toBe('Espaço vazio');
  });

  it('shows as many marks as the rarity has, from 0 to 5', () => {
    for (const rarity of RARITIES) {
      const { container, unmount } = render(
        <ItemSlot item={{ name: 'Faca', rarity: rarity.id }} />,
      );

      const marks = container.querySelectorAll('.ui-item-slot__marks > span');
      expect(marks, rarity.id).toHaveLength(rarity.marks);
      unmount();
    }
  });

  it('hides the marks from assistive technology: the rarity is already in the name', () => {
    const { container } = render(<ItemSlot item={SWORD} />);

    expect(container.querySelector('.ui-item-slot__marks')?.getAttribute('aria-hidden')).toBe(
      'true',
    );
  });

  it('holds the art of the item', () => {
    render(
      <ItemSlot item={SWORD}>
        <img src="x.webp" alt="" />
      </ItemSlot>,
    );

    expect(screen.getByRole('button').querySelector('.ui-item-slot__art img')).not.toBeNull();
  });

  it('lets the caller name the slot another way', () => {
    render(<ItemSlot item={SWORD} aria-label="Mão principal: espada longa, épico" />);

    expect(screen.getByRole('button', { name: 'Mão principal: espada longa, épico' })).toBeTruthy();
  });

  it('is not selectable, and has no aria-pressed, unless the caller asks', () => {
    render(<ItemSlot item={SWORD} />);
    const slot = screen.getByRole('button');

    fireEvent.click(slot);

    expect(slot.hasAttribute('aria-pressed')).toBe(false);
    expect(slot.dataset.state).toBe('filled');
  });

  it('toggles aria-pressed on click when it starts selectable', () => {
    render(<ItemSlot item={SWORD} defaultSelected={false} />);
    const slot = screen.getByRole('button');
    expect(slot.getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(slot);
    expect(slot.getAttribute('aria-pressed')).toBe('true');
    expect(slot.dataset.state).toBe('selected');

    fireEvent.click(slot);
    expect(slot.getAttribute('aria-pressed')).toBe('false');
    expect(slot.dataset.state).toBe('filled');
  });

  it('follows `selected` when the caller controls it, and reports the click', () => {
    const onSelectedChange = vi.fn();
    render(<ItemSlot item={SWORD} selected={false} onSelectedChange={onSelectedChange} />);
    const slot = screen.getByRole('button');

    fireEvent.click(slot);

    expect(onSelectedChange).toHaveBeenCalledWith(true);
    // The caller did not change `selected`, so the slot stays as it was.
    expect(slot.getAttribute('aria-pressed')).toBe('false');
  });

  it('calls onClick, and an empty slot can be selected too', () => {
    const onClick = vi.fn();
    render(<ItemSlot defaultSelected={false} onClick={onClick} />);
    const slot = screen.getByRole('button', { name: 'Espaço vazio' });

    fireEvent.click(slot);

    expect(onClick).toHaveBeenCalledTimes(1);
    expect(slot.dataset.state).toBe('selected');
    expect(slot.hasAttribute('data-rarity')).toBe(false);
  });

  it('does not click while disabled', () => {
    const onSelectedChange = vi.fn();
    render(<ItemSlot item={SWORD} disabled onSelectedChange={onSelectedChange} />);

    fireEvent.click(screen.getByRole('button'));

    expect(onSelectedChange).not.toHaveBeenCalled();
  });

  it('keeps the class of the caller and hands the ref to the button', () => {
    const ref = createRef<HTMLButtonElement>();
    render(<ItemSlot ref={ref} className="mine" />);

    expect(ref.current?.classList.contains('mine')).toBe(true);
    expect(ref.current?.classList.contains('ui-item-slot')).toBe(true);
  });

  it('opens a tooltip on focus with the name, the rarity and the body', async () => {
    render(<ItemSlot item={SWORD} tooltip={<p>Ferro batido.</p>} />);
    const slot = screen.getByRole('button', { name: 'Espada longa, épico' });

    act(() => slot.focus());

    const tooltip = await screen.findByRole('tooltip');
    expect(tooltip.textContent).toContain('Espada longa');
    expect(tooltip.textContent).toContain('Épico');
    expect(tooltip.textContent).toContain('Ferro batido.');
    expect(tooltip.dataset.rarity).toBe('epic');
    expect(slot.getAttribute('aria-describedby')).toBe(tooltip.id);
  });

  it('shows only the name and the rarity when the tooltip is plain `true`', async () => {
    render(<ItemSlot item={SWORD} tooltip />);

    act(() => screen.getByRole('button').focus());

    const tooltip = await screen.findByRole('tooltip');
    expect(tooltip.querySelector('.ui-tooltip__name')?.textContent).toBe('Espada longa');
    expect(tooltip.querySelector('.ui-tooltip__rarity')?.textContent).toBe('Épico');
    expect(tooltip.querySelector('.ui-tooltip__body')).toBeNull();
  });

  it('has no tooltip without the prop, and none for an empty slot', () => {
    render(
      <>
        <ItemSlot item={SWORD} />
        <ItemSlot tooltip={<p>Nada</p>} />
      </>,
    );

    for (const slot of screen.getAllByRole('button')) act(() => slot.focus());

    expect(screen.queryByRole('tooltip')).toBeNull();
  });
});
