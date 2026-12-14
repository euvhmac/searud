import type { ComponentPropsWithRef } from 'react';
import arrowUrl from '../../assets/icons/arrow.webp';
import bellUrl from '../../assets/icons/bell.webp';
import booksUrl from '../../assets/icons/books.webp';
import candleUrl from '../../assets/icons/candle.webp';
import doorUrl from '../../assets/icons/door.webp';
import gearUrl from '../../assets/icons/gear.webp';
import letterUrl from '../../assets/icons/letter.webp';
import maskUrl from '../../assets/icons/mask.webp';
import { cx } from './cx';
import './Icon.css';

/**
 * Named by the object, not by the function (I2 spec, 5.2): what a bell or a door means changes
 * from screen to screen (bell = notifications, door = leave), and that mapping lives in the
 * screens.
 */
const SOURCES = {
  gear: gearUrl,
  bell: bellUrl,
  door: doorUrl,
  books: booksUrl,
  letter: letterUrl,
  mask: maskUrl,
  candle: candleUrl,
  arrow: arrowUrl,
} as const;

export type IconName = keyof typeof SOURCES;

/** The eight icons, in the order of the spec (5.2). */
export const ICON_NAMES = Object.keys(SOURCES) as readonly IconName[];

/** The sizes of use, in CSS px; the files are 128 px, so even 48 px is sharp at 2x. */
export const ICON_SIZES = [24, 32, 48] as const;
export type IconSize = (typeof ICON_SIZES)[number];

export interface IconProps
  extends Omit<ComponentPropsWithRef<'img'>, 'src' | 'alt' | 'width' | 'height'> {
  name: IconName;
  size?: IconSize;
  /**
   * What the icon says, when it says something alone. Without it the icon is decoration (it sits
   * next to a text that already says it) and is hidden from assistive technology.
   */
  label?: string;
}

export function Icon({ name, size = 32, label, className, ...rest }: IconProps) {
  const decorative = label === undefined;
  return (
    <img
      draggable={false}
      {...rest}
      className={cx('ui-icon', className)}
      src={SOURCES[name]}
      width={size}
      height={size}
      alt={decorative ? '' : label}
      aria-hidden={decorative ? true : undefined}
      data-icon={name}
    />
  );
}
