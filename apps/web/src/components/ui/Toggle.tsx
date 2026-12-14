import {
  type ComponentPropsWithRef,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  useId,
} from 'react';
import { cx } from './cx';
import './Toggle.css';

export interface ToggleProps
  extends Omit<
    ComponentPropsWithRef<'button'>,
    'type' | 'role' | 'aria-checked' | 'onChange' | 'className'
  > {
  /** Whether the switch is currently on. */
  checked: boolean;
  /** Called with the next boolean state when toggled. */
  onCheckedChange: (checked: boolean) => void;
  /** Visible label naming the switch. */
  label: ReactNode;
  /** Optional supporting explanation linked via `aria-describedby`. */
  description?: ReactNode;
  /** Applied to the outer row wrapper (the button takes every other prop). */
  className?: string;
}

function isPresent(node: ReactNode): boolean {
  return node !== undefined && node !== null && node !== false && node !== '';
}

/**
 * Boolean switch primitive (S1 spec, 5 / DP-08): native `<button type="button" role="switch">`
 * with a linked `<label>`, optional description, full keyboard (`Space` / `Enter`) handling, and
 * an ember active state drawn only with semantic tokens.
 */
export function Toggle({
  checked,
  onCheckedChange,
  label,
  description,
  className,
  id,
  disabled,
  onClick,
  onKeyDown,
  'aria-describedby': describedBy,
  ...rest
}: ToggleProps) {
  const generatedId = useId();
  const switchId = id ?? generatedId;
  const labelId = `${switchId}-label`;
  const descriptionId = `${switchId}-description`;
  const hasDescription = isPresent(description);
  const described =
    [describedBy, hasDescription ? descriptionId : undefined].filter(Boolean).join(' ') ||
    undefined;

  function handleClick(event: MouseEvent<HTMLButtonElement>) {
    onClick?.(event);
    if (event.defaultPrevented || disabled) return;
    onCheckedChange(!checked);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    onKeyDown?.(event);
    if (event.defaultPrevented || disabled || event.repeat) return;
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      onCheckedChange(!checked);
    }
  }

  return (
    <div
      className={cx('ui-toggle', className)}
      data-checked={checked ? 'true' : 'false'}
      data-disabled={disabled ? 'true' : undefined}
    >
      <div className="ui-toggle__copy">
        <label id={labelId} className="ui-toggle__label" htmlFor={switchId}>
          {label}
        </label>
        {hasDescription ? (
          <p id={descriptionId} className="ui-toggle__description">
            {description}
          </p>
        ) : null}
      </div>
      <button
        {...rest}
        id={switchId}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={labelId}
        aria-describedby={described}
        disabled={disabled}
        className="ui-toggle__control"
        onClick={handleClick}
        onKeyDown={handleKeyDown}
      >
        <span className="ui-toggle__thumb" aria-hidden="true" />
      </button>
    </div>
  );
}
