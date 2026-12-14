import { Tooltip as BaseTooltip } from '@base-ui/react/tooltip';
import {
  type ComponentPropsWithRef,
  type ReactElement,
  type ReactNode,
  useId,
  useState,
} from 'react';
import { type RarityId, rarityOf } from '../../lib/rarity';
import { cx } from './cx';
import './nine-slice.css';
import './rarity.css';
import './Tooltip.css';

/** Milliseconds before a hover opens the tooltip (I2 spec, 5.2). The keyboard focus opens it at once. */
export const TOOLTIP_HOVER_DELAY = 300;

function isPresent(node: ReactNode): boolean {
  return node !== undefined && node !== null && node !== false;
}

interface TooltipContentProps {
  title: ReactNode;
  rarity?: RarityId | undefined;
  children?: ReactNode;
}

/**
 * What goes inside the art: the name on the band of the top border, then the rarity written out
 * (the second sign for color-blind players, I2 spec 4.3) and the body. Only the name takes the
 * color of the rarity; the band itself stays iron (DP-12).
 */
function TooltipContent({ title, rarity, children }: TooltipContentProps) {
  return (
    <>
      <div className="ui-tooltip__title">
        <span className="ui-tooltip__name">{title}</span>
      </div>
      {rarity === undefined ? null : <p className="ui-tooltip__rarity">{rarityOf(rarity).label}</p>}
      {isPresent(children) ? <div className="ui-tooltip__body">{children}</div> : null}
    </>
  );
}

export interface TooltipCardProps extends Omit<ComponentPropsWithRef<'div'>, 'title'> {
  /** The name, on the band of the top border. */
  title: ReactNode;
  /** Colors the name and writes the rarity under it. */
  rarity?: RarityId;
  /**
   * Paints the band with the color of the rarity. Only for the design system page, so the owner can
   * compare it with the iron band (DP-12); the product uses the iron one.
   */
  bandTint?: boolean;
}

/**
 * The tooltip as a box (I2 spec, 5.2): the same art and layout the floating tooltip uses, with no
 * positioning. The design system page shows it in place; `Tooltip` floats it.
 */
export function TooltipCard({
  title,
  rarity,
  bandTint = false,
  className,
  children,
  ...rest
}: TooltipCardProps) {
  return (
    <div
      {...rest}
      className={cx('ui-tooltip', 'ui-nine-slice', className)}
      data-rarity={rarity}
      data-band-tint={bandTint ? '' : undefined}
    >
      <TooltipContent title={title} rarity={rarity}>
        {children}
      </TooltipContent>
    </div>
  );
}

export interface TooltipProps {
  /**
   * The element the tooltip belongs to. It receives the props of the trigger (and a ref), so it must
   * pass them on to a focusable element: a native element, or a component such as `Button` or
   * `ItemSlot` that spreads its props and takes `ref`. Give it its own accessible name: the tooltip
   * is a visual aid, not the label.
   */
  children: ReactElement;
  /** The name of the item, or the one line of a plain tooltip. */
  title: ReactNode;
  rarity?: RarityId;
  /** The body, under the name and the rarity. */
  content?: ReactNode;
  side?: 'top' | 'right' | 'bottom' | 'left';
  /** Milliseconds before a hover opens it (default 300). */
  delay?: number;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
}

/**
 * A tooltip over Base UI (I2 spec, 5.2): it opens on hover after 300 ms and, at once, on keyboard
 * focus; it closes on `Esc`, on blur and when the pointer leaves it and its trigger (WCAG 1.4.13:
 * dismissible, hoverable, persistent). While open, the trigger points at it with `aria-describedby`.
 *
 * Base UI sets no ARIA of its own on a tooltip, so the role and the description link are ours.
 */
export function Tooltip({
  children,
  title,
  rarity,
  content,
  side = 'top',
  delay = TOOLTIP_HOVER_DELAY,
  open: openProp,
  defaultOpen = false,
  onOpenChange,
}: TooltipProps) {
  const popupId = useId();
  const [openState, setOpenState] = useState(defaultOpen);
  const open = openProp ?? openState;

  return (
    <BaseTooltip.Root
      open={openProp}
      defaultOpen={defaultOpen}
      onOpenChange={(next) => {
        setOpenState(next);
        onOpenChange?.(next);
      }}
    >
      <BaseTooltip.Trigger
        render={children}
        delay={delay}
        aria-describedby={open ? popupId : undefined}
      />
      <BaseTooltip.Portal>
        <BaseTooltip.Positioner side={side} sideOffset={8} className="ui-tooltip-positioner">
          <BaseTooltip.Popup
            id={popupId}
            role="tooltip"
            className="ui-tooltip ui-tooltip--floating ui-nine-slice"
            data-rarity={rarity}
          >
            <TooltipContent title={title} rarity={rarity}>
              {content}
            </TooltipContent>
          </BaseTooltip.Popup>
        </BaseTooltip.Positioner>
      </BaseTooltip.Portal>
    </BaseTooltip.Root>
  );
}

/**
 * Groups the tooltips below it: once one is open, the next one opens at once while the pointer
 * moves between them (a bag of slots, a hotbar).
 */
export function TooltipProvider({ children }: { children: ReactNode }) {
  return <BaseTooltip.Provider>{children}</BaseTooltip.Provider>;
}
