import {
  type ChangeEvent,
  type ComponentPropsWithRef,
  type ReactNode,
  useId,
  useState,
} from 'react';
import { cx } from './cx';
import './TextArea.css';

export interface TextAreaProps extends Omit<ComponentPropsWithRef<'textarea'>, 'className'> {
  /** The visible label, tied to the textarea: it is the name of the field. */
  label: ReactNode;
  /** A line of help under the field, tied to it by `aria-describedby`. */
  hint?: ReactNode;
  /** What is wrong. When present the field is invalid (`aria-invalid`) and the message is read. */
  error?: ReactNode;
  /** Displays a `current/maxLength` counter when `maxLength` is set. Defaults to `true`. */
  showCount?: boolean;
  /** On the box that holds label, textarea and messages (the textarea takes every other prop). */
  className?: string;
}

function isPresent(node: ReactNode): boolean {
  return node !== undefined && node !== null && node !== false && node !== '';
}

function valueLength(value: string | number | readonly string[] | undefined): number {
  if (value === undefined) return 0;
  if (Array.isArray(value)) return value.join('').length;
  return String(value).length;
}

/**
 * Multi-line form field (S1 spec, 5 / DP-08): matches `TextField` accessibility and visual
 * language with a forged iron border, ember focus ring, linked label, `aria-describedby` for hint
 * and error, `aria-invalid`, and an optional character counter when `maxLength` is provided.
 */
export function TextArea({
  label,
  hint,
  error,
  showCount = true,
  className,
  id,
  disabled,
  maxLength,
  rows = 4,
  value,
  defaultValue,
  onChange,
  'aria-describedby': describedBy,
  ...rest
}: TextAreaProps) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const hintId = `${fieldId}-hint`;
  const errorId = `${fieldId}-error`;
  const countId = `${fieldId}-count`;

  const [uncontrolledLength, setUncontrolledLength] = useState(() => valueLength(defaultValue));
  const currentLength = value !== undefined ? valueLength(value) : uncontrolledLength;

  const hasHint = isPresent(hint);
  const hasError = isPresent(error);
  const hasCounter = maxLength !== undefined && showCount;

  const described =
    [
      describedBy,
      hasHint ? hintId : undefined,
      hasError ? errorId : undefined,
      hasCounter ? countId : undefined,
    ]
      .filter(Boolean)
      .join(' ') || undefined;

  function handleChange(event: ChangeEvent<HTMLTextAreaElement>) {
    if (value === undefined) {
      setUncontrolledLength(event.currentTarget.value.length);
    }
    onChange?.(event);
  }

  return (
    <div
      className={cx('ui-text-area', className)}
      data-invalid={hasError ? 'true' : undefined}
      data-disabled={disabled ? 'true' : undefined}
    >
      <label className="ui-text-area__label" htmlFor={fieldId}>
        {label}
      </label>
      <textarea
        {...rest}
        id={fieldId}
        rows={rows}
        maxLength={maxLength}
        value={value}
        defaultValue={defaultValue}
        disabled={disabled}
        onChange={handleChange}
        className="ui-text-area__input"
        aria-invalid={hasError ? true : rest['aria-invalid']}
        aria-describedby={described}
      />
      {hasHint || hasError || hasCounter ? (
        <div className="ui-text-area__footer">
          <div className="ui-text-area__messages">
            {hasHint ? (
              <p id={hintId} className="ui-text-area__hint">
                {hint}
              </p>
            ) : null}
            {hasError ? (
              <p id={errorId} className="ui-text-area__error">
                {error}
              </p>
            ) : null}
          </div>
          {hasCounter ? (
            <span
              id={countId}
              className="ui-text-area__count numeric"
              data-limit={currentLength >= maxLength ? 'true' : undefined}
            >
              <span aria-hidden="true">
                {currentLength}/{maxLength}
              </span>
              <span className="visually-hidden">
                {currentLength} de {maxLength} caracteres
              </span>
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
