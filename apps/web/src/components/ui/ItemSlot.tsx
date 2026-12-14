import { type ComponentPropsWithRef, type MouseEvent, type ReactNode, useState } from 'react';
import { type RarityId, rarityOf } from '../../lib/rarity';
import { cx } from './cx';
import './nine-slice.css';
import './rarity.css';
import './ItemSlot.css';
import { Tooltip } from './Tooltip';

/** The item a slot holds: its name and rarity name the slot and color its ring. */
export interface ItemSlotItem {
  name: string;
  rarity: RarityId;
}

export interface ItemSlotProps extends Omit<ComponentPropsWithRef<'button'>, 'children'> {
  /** The item in the slot. Without it the slot is empty. */
  item?: ItemSlotItem;
  /** The art of the item: anything that fills the well of the slot, usually an `<img>`. */
  children?: ReactNode;
  /**
   * Opens a tooltip with the name and the rarity of the item. A node becomes its body; plain `true`
   * is the name and the rarity alone. Has no effect on an empty slot.
   */
  tooltip?: ReactNode;
  /** Makes the slot selectable (`aria-pressed`) and sets whether it is selected. */
  selected?: boolean;
  /** Makes the slot selectable and sets where it starts, when the caller does not control it. */
  defaultSelected?: boolean;
  onSelectedChange?: (selected: boolean) => void;
}

/** One key per diamond, never an index. */
const MARK_KEYS = ['first', 'second', 'third', 'fourth', 'fifth'] as const;

/**
 * The name a screen reader reads: the item and its rarity ("Espada longa, épico"), or "Espaço
 * vazio". The rarity is in the name because the ring and the diamonds are marked `aria-hidden`.
 */
export function slotLabel(item: ItemSlotItem | undefined): string {
  if (item === undefined) return 'Espaço vazio';
  return `${item.name}, ${rarityOf(item.rarity).label.toLocaleLowerCase('pt-BR')}`;
}

/**
 * The item slot (I2 spec, 5.2): a native `<button>` on the art of ui/item-slot.webp. A filled slot
 * paints a 2 px ring in the color of the rarity inside the art, and writes the rarity a second
 * time as 0 to 5 diamonds (I2 spec, 4.3), so the color is never the only sign. The iron frame
 * itself does not change color. Empty, filled, selected and focus are states in code, over the art.
 */
export function ItemSlot({
  item,
  children,
  tooltip,
  selected: selectedProp,
  defaultSelected,
  onSelectedChange,
  className,
  onClick,
  ...rest
}: ItemSlotProps) {
  const [selectedState, setSelectedState] = useState(defaultSelected ?? false);
  const selectable =
    selectedProp !== undefined || defaultSelected !== undefined || onSelectedChange !== undefined;
  const selected = selectedProp ?? selectedState;
  const marks = item === undefined ? 0 : rarityOf(item.rarity).marks;

  function handleClick(event: MouseEvent<HTMLButtonElement>) {
    onClick?.(event);
    if (event.defaultPrevented || !selectable) return;
    if (selectedProp === undefined) setSelectedState(!selected);
    onSelectedChange?.(!selected);
  }

  const slot = (
    <button
      aria-label={slotLabel(item)}
      type="button"
      {...rest}
      className={cx('ui-item-slot', 'ui-nine-slice', className)}
      aria-pressed={selectable ? selected : undefined}
      data-state={selected ? 'selected' : item === undefined ? 'empty' : 'filled'}
      data-rarity={item?.rarity}
      onClick={handleClick}
    >
      <span className="ui-item-slot__well">
        {children === undefined || children === null ? null : (
          <span className="ui-item-slot__art">{children}</span>
        )}
        {marks === 0 ? null : (
          <span className="ui-item-slot__marks" aria-hidden="true">
            {MARK_KEYS.slice(0, marks).map((key) => (
              <span key={key} />
            ))}
          </span>
        )}
      </span>
    </button>
  );

  if (item === undefined || tooltip === undefined || tooltip === false) return slot;
  return (
    <Tooltip
      title={item.name}
      rarity={item.rarity}
      content={tooltip === true ? undefined : tooltip}
    >
      {slot}
    </Tooltip>
  );
}
