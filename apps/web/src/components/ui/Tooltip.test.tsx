import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Button } from './Button';
import { Tooltip, TooltipCard } from './Tooltip';

describe('TooltipCard', () => {
  it('writes the name, the rarity and the body', () => {
    render(
      <TooltipCard title="Espada longa" rarity="epic">
        <p>Ferro batido.</p>
      </TooltipCard>,
    );

    expect(screen.getByText('Espada longa')).toBeTruthy();
    expect(screen.getByText('Épico')).toBeTruthy();
    expect(screen.getByText('Ferro batido.')).toBeTruthy();
  });

  it('is a nine-slice piece that carries the rarity in data-rarity', () => {
    const { container } = render(
      <TooltipCard title="Espada longa" rarity="rare" className="mine" />,
    );

    const card = container.firstElementChild as HTMLElement;
    expect(card.classList.contains('ui-tooltip')).toBe(true);
    expect(card.classList.contains('ui-nine-slice')).toBe(true);
    expect(card.classList.contains('mine')).toBe(true);
    expect(card.dataset.rarity).toBe('rare');
  });

  it('puts the name inside the card, where the color of the rarity reaches it', () => {
    const { container } = render(<TooltipCard title="Espada longa" rarity="mythic" />);

    const name = container.querySelector('.ui-tooltip__name') as HTMLElement;
    expect(name.textContent).toBe('Espada longa');
    expect(name.closest('[data-rarity="mythic"]')).not.toBeNull();
    // The rarity line is text, not colored by a rarity of its own.
    expect(container.querySelector('.ui-tooltip__rarity')?.textContent).toBe('Mítico');
  });

  it('has no rarity line and no rarity without a rarity', () => {
    const { container } = render(<TooltipCard title="Configurações" />);

    expect(container.querySelector('.ui-tooltip__rarity')).toBeNull();
    expect(container.querySelector('[data-rarity]')).toBeNull();
    expect(container.querySelector('.ui-tooltip__body')).toBeNull();
  });

  it('marks the band tint for the comparison on the page', () => {
    const { container } = render(<TooltipCard title="x" rarity="epic" bandTint />);

    expect(container.firstElementChild?.hasAttribute('data-band-tint')).toBe(true);
  });
});

describe('Tooltip', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  function renderTooltip(props: { rarity?: 'epic'; onOpenChange?: (open: boolean) => void } = {}) {
    return render(
      <Tooltip title="Espada longa" content={<p>Ferro batido.</p>} {...props}>
        <Button>Inventário</Button>
      </Tooltip>,
    );
  }

  it('is closed until the trigger is focused', () => {
    renderTooltip();

    expect(screen.queryByRole('tooltip')).toBeNull();
    expect(
      screen.getByRole('button', { name: 'Inventário' }).hasAttribute('aria-describedby'),
    ).toBe(false);
  });

  it('opens on the keyboard focus of the trigger and describes it', async () => {
    renderTooltip({ rarity: 'epic' });
    const trigger = screen.getByRole('button', { name: 'Inventário' });

    act(() => trigger.focus());

    const tooltip = await screen.findByRole('tooltip');
    expect(tooltip.textContent).toContain('Espada longa');
    expect(tooltip.textContent).toContain('Épico');
    expect(tooltip.textContent).toContain('Ferro batido.');
    expect(trigger.getAttribute('aria-describedby')).toBe(tooltip.id);
  });

  it('closes with Esc and takes the description away', async () => {
    renderTooltip();
    const trigger = screen.getByRole('button', { name: 'Inventário' });
    act(() => trigger.focus());
    await screen.findByRole('tooltip');

    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });

    await vi.waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull());
    expect(trigger.hasAttribute('aria-describedby')).toBe(false);
  });

  it('closes when the trigger loses the focus', async () => {
    renderTooltip();
    const trigger = screen.getByRole('button', { name: 'Inventário' });
    act(() => trigger.focus());
    await screen.findByRole('tooltip');

    act(() => trigger.blur());

    await vi.waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull());
  });

  it('opens on hover only after 300 ms', () => {
    vi.useFakeTimers();
    renderTooltip();
    const trigger = screen.getByRole('button', { name: 'Inventário' });

    fireEvent.pointerEnter(trigger, { pointerType: 'mouse' });
    fireEvent.mouseEnter(trigger);
    fireEvent.mouseMove(trigger);
    act(() => {
      vi.advanceTimersByTime(299);
    });
    expect(screen.queryByRole('tooltip')).toBeNull();

    act(() => {
      vi.advanceTimersByTime(2);
    });
    expect(screen.queryByRole('tooltip')).not.toBeNull();
  });

  it('colors only the name: the rarity of the floating tooltip is in data-rarity', async () => {
    renderTooltip({ rarity: 'epic' });
    act(() => screen.getByRole('button', { name: 'Inventário' }).focus());

    const tooltip = await screen.findByRole('tooltip');

    expect(tooltip.dataset.rarity).toBe('epic');
    expect(tooltip.classList.contains('ui-nine-slice')).toBe(true);
    expect(tooltip.querySelector('.ui-tooltip__name')?.textContent).toBe('Espada longa');
  });

  it('reports the changes of its state', async () => {
    const onOpenChange = vi.fn();
    renderTooltip({ onOpenChange });

    act(() => screen.getByRole('button', { name: 'Inventário' }).focus());
    await screen.findByRole('tooltip');

    expect(onOpenChange).toHaveBeenCalledWith(true);
  });
});
