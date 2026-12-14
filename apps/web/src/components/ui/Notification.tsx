import type { ComponentPropsWithRef, ReactNode } from 'react';
import { cx } from './cx';
import { Icon, type IconName } from './Icon';
import './nine-slice.css';
import './Notification.css';

export type NotificationTone = 'normal' | 'error';

export interface NotificationProps extends Omit<ComponentPropsWithRef<'div'>, 'children'> {
  /** `normal` is announced politely (`role="status"`); `error` interrupts (`role="alert"`). */
  tone?: NotificationTone;
  /** The icon in the socket. It is decoration: the message says everything. Default: a bell. */
  icon?: IconName;
  /** With it, the notice shows a button "Fechar aviso" that calls it. Without it, no button. */
  onDismiss?: () => void;
  /** Short text: the art holds two lines, and what does not fit ends in an ellipsis. */
  children: ReactNode;
}

/**
 * The notice (I2 spec, 5.2): a socket on the left that holds an icon and a panel on the right that
 * holds the message, in one piece of nine-slice art (ui/notification.webp). The slice is
 * asymmetric, and the height is fixed at 78 CSS px, because the socket is a circle and would turn
 * into an oval at any other height. The caller can pass its own `role` (the design system page
 * does, so its demos do not shout at a screen reader).
 */
export function Notification({
  tone = 'normal',
  icon = 'bell',
  onDismiss,
  className,
  children,
  ...rest
}: NotificationProps) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      {...rest}
      className={cx('ui-notification', 'ui-nine-slice', className)}
      data-tone={tone}
    >
      <Icon name={icon} size={48} className="ui-notification__icon" />
      <div className="ui-notification__body">
        <div className="ui-notification__text">{children}</div>
        {onDismiss ? (
          <button
            type="button"
            className="ui-notification__close"
            aria-label="Fechar aviso"
            onClick={onDismiss}
          >
            <span aria-hidden="true">×</span>
          </button>
        ) : null}
      </div>
    </div>
  );
}
