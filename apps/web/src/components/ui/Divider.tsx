import type { ComponentPropsWithRef } from 'react';
import { cx } from './cx';
import './Divider.css';

export type DividerProps = ComponentPropsWithRef<'hr'>;

/**
 * The divider (I2 spec, 5.2): a native `<hr>` drawn with ui/divider.webp, a beam with spear tips
 * and a rune at the center. The image does not repeat, so it stays centered at up to 384 CSS px.
 */
export function Divider({ className, ...rest }: DividerProps) {
  return <hr {...rest} className={cx('ui-divider', className)} />;
}
