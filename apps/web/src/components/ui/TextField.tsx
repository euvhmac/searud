import { type ComponentPropsWithRef, type ReactNode, useId } from 'react';
import { cx } from './cx';
import './nine-slice.css';
import './TextField.css';

export interface TextFieldProps extends Omit<ComponentPropsWithRef<'input'>, 'className'> {
  /** The visible label, tied to the input: it is the name of the field. */
  label: ReactNode;
  /** A line of help under the field, tied to it by `aria-describedby`. */
  hint?: ReactNode;
  /** What is wrong. When present the field is invalid (`aria-invalid`) and the message is read. */
  error?: ReactNode;
  /** On the box that holds label, field and messages (the input takes every other prop). */
  className?: string;
}

function isPresent(node: ReactNode): boolean {
  return node !== undefined && node !== null && node !== false && node !== '';
}

/**
 * The form field (I2 spec, 5.2): a native `<input>` in the nine-slice art of ui/text-field.webp,
 * with a real `<label>`. The art has no focus or error look, so both are drawn in code, over it
 * (TextField.css). The hint and the error are linked with `aria-describedby`, next to any
 * description the caller already gave.
 */
export function TextField({
  label,
  hint,
  error,
  className,
  id,
  disabled,
  'aria-describedby': describedBy,
  ...rest
}: TextFieldProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const hintId = `${inputId}-hint`;
  const errorId = `${inputId}-error`;
  const hasHint = isPresent(hint);
  const hasError = isPresent(error);
  const described =
    [describedBy, hasHint ? hintId : undefined, hasError ? errorId : undefined]
      .filter(Boolean)
      .join(' ') || undefined;

  return (
    <div
      className={cx('ui-text-field', className)}
      data-invalid={hasError ? 'true' : undefined}
      data-disabled={disabled ? 'true' : undefined}
    >
      <label className="ui-text-field__label" htmlFor={inputId}>
        {label}
      </label>
      <div className="ui-text-field__box ui-nine-slice">
        <div className="ui-text-field__well">
          <input
            {...rest}
            id={inputId}
            disabled={disabled}
            className="ui-text-field__input"
            aria-invalid={hasError ? true : rest['aria-invalid']}
            aria-describedby={described}
          />
        </div>
      </div>
      {hasHint ? (
        <p id={hintId} className="ui-text-field__hint">
          {hint}
        </p>
      ) : null}
      {hasError ? (
        <p id={errorId} className="ui-text-field__error">
          {error}
        </p>
      ) : null}
    </div>
  );
}
