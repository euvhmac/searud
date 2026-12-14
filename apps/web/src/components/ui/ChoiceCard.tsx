import {
  type ComponentPropsWithRef,
  type KeyboardEvent,
  type ReactNode,
  useId,
  useRef,
} from 'react';
import { Badge, type BadgeTone } from './Badge';
import { cx } from './cx';
import './ChoiceCard.css';

export type ChoiceCardColumns = 2 | 3 | 'auto';

export interface ChoiceCardOption<T extends string = string> {
  /** Unique option value passed to `onValueChange`. */
  value: T;
  /** Short title naming the option. */
  title: ReactNode;
  /** Optional supporting explanation linked to the radio via `aria-describedby`. */
  description?: ReactNode;
  /** Optional compact seal shown next to the title. */
  badge?: ReactNode;
  /** Tone for the optional badge. Defaults to `'ember'` while selected and `'neutral'` otherwise. */
  badgeTone?: BadgeTone;
  /** Disables this individual card. */
  disabled?: boolean;
}

export interface ChoiceCardProps<T extends string = string>
  extends Omit<ComponentPropsWithRef<'div'>, 'onChange' | 'children'> {
  /** Visible label naming the radio group. */
  label: ReactNode;
  /** Currently selected option value. */
  value: T;
  /** Called with the newly selected option value. */
  onValueChange: (value: T) => void;
  /** Iron cards presented for exclusive selection. */
  options: ReadonlyArray<ChoiceCardOption<T>>;
  /** Optional `name` attribute for the underlying native radio inputs. */
  name?: string;
  /** Optional hint below the group, linked via `aria-describedby`. */
  hint?: ReactNode;
  /** Disables every option in the group. */
  disabled?: boolean;
  /** Responsive column target: `'auto'` (default), `2` or `3`. */
  columns?: ChoiceCardColumns;
}

function isPresent(node: ReactNode): boolean {
  return node !== undefined && node !== null && node !== false && node !== '';
}

/**
 * Accessible dark-fantasy radio group rendered as forged iron cards (S1 spec, 5 / DP-08).
 * Uses native visually-hidden `<input type="radio">` controls inside `<label>` cards with full
 * keyboard navigation (`Arrow*`, `Home`, `End`), ember active ring, and semantic tokens only.
 */
export function ChoiceCard<T extends string = string>({
  label,
  value,
  onValueChange,
  options,
  name,
  hint,
  disabled = false,
  columns = 'auto',
  className,
  id,
  'aria-describedby': describedBy,
  ...rest
}: ChoiceCardProps<T>) {
  const generatedId = useId();
  const groupId = id ?? generatedId;
  const radioName = name ?? `${groupId}-radio`;
  const labelId = `${groupId}-label`;
  const hintId = `${groupId}-hint`;
  const hasHint = isPresent(hint);
  const described =
    [describedBy, hasHint ? hintId : undefined].filter(Boolean).join(' ') || undefined;

  const inputRefs = useRef(new Map<T, HTMLInputElement | null>());

  const enabledIndices: number[] = [];
  for (let index = 0; index < options.length; index += 1) {
    const option = options[index];
    if (option && !disabled && !option.disabled) {
      enabledIndices.push(index);
    }
  }

  function selectByIndex(targetIndex: number) {
    const target = options[targetIndex];
    if (!target || disabled || target.disabled) return;
    inputRefs.current.get(target.value)?.focus();
    if (target.value !== value) {
      onValueChange(target.value);
    }
  }

  function handleOptionKeyDown(event: KeyboardEvent<HTMLInputElement>, optionIndex: number) {
    const option = options[optionIndex];
    if (!option || disabled || option.disabled) return;
    if (enabledIndices.length === 0) return;

    const currentPos = enabledIndices.indexOf(optionIndex);
    if (currentPos === -1) return;

    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      event.preventDefault();
      const nextIndex = enabledIndices[(currentPos + 1) % enabledIndices.length];
      if (nextIndex !== undefined) selectByIndex(nextIndex);
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      event.preventDefault();
      const prevIndex =
        enabledIndices[(currentPos - 1 + enabledIndices.length) % enabledIndices.length];
      if (prevIndex !== undefined) selectByIndex(prevIndex);
    } else if (event.key === 'Home') {
      event.preventDefault();
      const firstIndex = enabledIndices[0];
      if (firstIndex !== undefined) selectByIndex(firstIndex);
    } else if (event.key === 'End') {
      event.preventDefault();
      const lastIndex = enabledIndices[enabledIndices.length - 1];
      if (lastIndex !== undefined) selectByIndex(lastIndex);
    }
  }

  return (
    <div
      {...rest}
      id={groupId}
      className={cx('ui-choice-card', className)}
      data-disabled={disabled ? 'true' : undefined}
    >
      <span id={labelId} className="ui-choice-card__label">
        {label}
      </span>
      <div
        role="radiogroup"
        aria-labelledby={labelId}
        aria-describedby={described}
        aria-disabled={disabled ? 'true' : undefined}
        className="ui-choice-card__grid"
        data-columns={String(columns)}
      >
        {options.map((option, index) => {
          const isSelected = option.value === value;
          const isOptionDisabled = disabled || Boolean(option.disabled);
          const inputId = `${groupId}-opt-${index}`;
          const titleId = `${groupId}-opt-${index}-title`;
          const descId = `${groupId}-opt-${index}-desc`;
          const badgeId = `${groupId}-opt-${index}-badge`;
          const hasDesc = isPresent(option.description);
          const hasBadge = isPresent(option.badge);
          const optionDescribed =
            [hasBadge ? badgeId : undefined, hasDesc ? descId : undefined]
              .filter(Boolean)
              .join(' ') || undefined;

          return (
            <label
              key={option.value}
              htmlFor={inputId}
              className="ui-choice-card__option"
              data-selected={isSelected ? 'true' : 'false'}
              data-disabled={isOptionDisabled ? 'true' : undefined}
            >
              <input
                ref={(node) => {
                  if (node) {
                    inputRefs.current.set(option.value, node);
                  } else {
                    inputRefs.current.delete(option.value);
                  }
                }}
                id={inputId}
                type="radio"
                name={radioName}
                value={option.value}
                checked={isSelected}
                disabled={isOptionDisabled}
                aria-labelledby={titleId}
                aria-describedby={optionDescribed}
                className="ui-choice-card__input visually-hidden"
                onChange={() => {
                  if (!isOptionDisabled && option.value !== value) {
                    onValueChange(option.value);
                  }
                }}
                onKeyDown={(event) => handleOptionKeyDown(event, index)}
              />
              <span className="ui-choice-card__header">
                <span className="ui-choice-card__indicator" aria-hidden="true" />
                <span id={titleId} className="ui-choice-card__title">
                  {option.title}
                </span>
                {hasBadge ? (
                  <Badge
                    id={badgeId}
                    tone={option.badgeTone ?? (isSelected ? 'ember' : 'neutral')}
                    className="ui-choice-card__badge"
                  >
                    {option.badge}
                  </Badge>
                ) : null}
              </span>
              {hasDesc ? (
                <span id={descId} className="ui-choice-card__description">
                  {option.description}
                </span>
              ) : null}
            </label>
          );
        })}
      </div>
      {hasHint ? (
        <p id={hintId} className="ui-choice-card__hint">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
