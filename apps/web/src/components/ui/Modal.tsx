import { Dialog } from '@base-ui/react/dialog';
import type { ReactElement, ReactNode } from 'react';
import { Button, type ButtonProps } from './Button';
import { Frame, type FrameHeadingLevel } from './Frame';
import './Modal.css';

export interface ModalProps {
  /**
   * What opens the modal: an element that takes the props of a button and a ref, such as `Button`.
   * Leave it out for a modal the page opens by itself (`open` and `onOpenChange`).
   */
  trigger?: ReactElement;
  /** The title on the band of the frame. It names the dialog. */
  title: ReactNode;
  /** Level of the title's heading (default 2): the page decides where the modal sits. */
  headingLevel?: FrameHeadingLevel;
  /** A line under the title that describes the dialog (`aria-describedby`). */
  description?: ReactNode;
  children?: ReactNode;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
}

/**
 * The modal window (I2 spec, 5.2): a Base UI dialog dressed with the Frame. When it opens, the
 * focus goes inside; `Tab` stays inside; `Esc` and a click on the veil close it; and the focus
 * goes back to what opened it. The title of the Frame names the dialog. The page behind is inert
 * while it is open.
 */
export function Modal({
  trigger,
  title,
  headingLevel = 2,
  description,
  children,
  open,
  defaultOpen,
  onOpenChange,
}: ModalProps) {
  return (
    <Dialog.Root
      open={open}
      defaultOpen={defaultOpen}
      onOpenChange={(next) => onOpenChange?.(next)}
    >
      {trigger === undefined ? null : <Dialog.Trigger render={trigger} />}
      <Dialog.Portal>
        <Dialog.Backdrop className="ui-modal__backdrop" />
        <Dialog.Popup
          className="ui-modal"
          render={<Frame title={title} headingLevel={headingLevel} />}
        >
          {description === undefined || description === null ? null : (
            <Dialog.Description className="ui-modal__description">{description}</Dialog.Description>
          )}
          <div className="ui-modal__body">{children}</div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** A `Button` that closes the modal around it. */
export function ModalClose(props: ButtonProps) {
  const { children, ...rest } = props;
  return <Dialog.Close render={<Button {...rest} />}>{children}</Dialog.Close>;
}
