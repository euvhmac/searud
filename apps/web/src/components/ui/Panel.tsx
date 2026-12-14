import { type ComponentPropsWithRef, createElement } from 'react';
import { cx } from './cx';
import './Panel.css';

export interface PanelProps extends ComponentPropsWithRef<'div'> {
  /** The element to render. A `section` needs an accessible name from the caller. */
  as?: 'div' | 'section';
}

/**
 * A leather panel (I2 spec, 5.2): the leather texture repeated, a dark veil that keeps the text
 * readable and an inset shadow. Not a nine-slice piece: it has no border art.
 */
export function Panel({ as = 'div', className, ...rest }: PanelProps) {
  return createElement(as, { ...rest, className: cx('ui-panel', className) });
}
