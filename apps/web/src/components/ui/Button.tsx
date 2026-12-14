import type { ComponentPropsWithRef } from 'react';
import { cx } from './cx';
import './nine-slice.css';
import './Button.css';

export type ButtonProps = ComponentPropsWithRef<'button'>;
export type LinkButtonProps = ComponentPropsWithRef<'a'>;

/** The text of the button sits above the layers of art; see Button.css. */
function Label({ children }: { children: ButtonProps['children'] }) {
  return <span className="ui-button__label">{children}</span>;
}

/**
 * The button (I2 spec, 5.2): a native `<button>` dressed with the nine-slice art of the four
 * states. `type` is "button" unless the caller says otherwise, so a button inside a form never
 * submits by accident.
 */
export function Button({ type = 'button', className, children, ...rest }: ButtonProps) {
  return (
    <button {...rest} type={type} className={cx('ui-button', 'ui-nine-slice', className)}>
      <Label>{children}</Label>
    </button>
  );
}

/**
 * The same art on a link: the login is a plain `<a href="/auth/login">` (a server route, not a
 * route of the SPA), and a link that looks like a button is still a link for assistive tech.
 */
export function LinkButton({ className, children, ...rest }: LinkButtonProps) {
  return (
    <a {...rest} className={cx('ui-button', 'ui-nine-slice', className)}>
      <Label>{children}</Label>
    </a>
  );
}
