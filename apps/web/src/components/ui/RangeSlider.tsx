import { type ComponentPropsWithRef, type CSSProperties, type ReactNode, useId } from 'react';
import { cx } from './cx';
import './RangeSlider.css';

export interface RangeSliderProps
  extends Omit<
    ComponentPropsWithRef<'input'>,
    'type' | 'value' | 'defaultValue' | 'min' | 'max' | 'step' | 'onChange' | 'className'
  > {
  /** Visible label linked to the range input. */
  label: ReactNode;
  /** Current numeric value. */
  value: number;
  /** Called with the updated numeric value when the user moves the slider. */
  onValueChange: (value: number) => void;
  /** Minimum value. Defaults to `0`. */
  min?: number;
  /** Maximum value. Defaults to `100`. */
  max?: number;
  /** Step increment. Defaults to `1`. */
  step?: number;
  /** Custom formatter for the numeric readout and `aria-valuetext`. Defaults to `${value}%`. */
  formatValue?: (value: number) => string;
  /** Optional hint linked via `aria-describedby`. */
  hint?: ReactNode;
  /** Applied to the outer wrapper (the range input takes every other prop). */
  className?: string;
}

function isPresent(node: ReactNode): boolean {
  return node !== undefined && node !== null && node !== false && node !== '';
}

function clampRatio(value: number, min: number, max: number): { clamped: number; ratio: number } {
  const safeMin = Number.isFinite(min) ? min : 0;
  const safeMax = Number.isFinite(max) && max > safeMin ? max : safeMin + 100;
  const safeValue = Number.isFinite(value) ? value : safeMin;
  const clamped = Math.min(safeMax, Math.max(safeMin, safeValue));
  const ratio = (clamped - safeMin) / (safeMax - safeMin);
  return { clamped, ratio };
}

/**
 * Accessible range slider (S1 spec, 5 / DP-08): native `<input type="range">` over an iron track
 * with an ember fill driven by the `--ui-slider-ratio` custom property (CSP-safe CSSOM) and a
 * `tabular-nums` value readout.
 */
export function RangeSlider({
  label,
  value,
  onValueChange,
  min = 0,
  max = 100,
  step = 1,
  formatValue,
  hint,
  className,
  id,
  disabled,
  style,
  'aria-describedby': describedBy,
  'aria-valuetext': valueText,
  ...rest
}: RangeSliderProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const hintId = `${inputId}-hint`;
  const hasHint = isPresent(hint);
  const described =
    [describedBy, hasHint ? hintId : undefined].filter(Boolean).join(' ') || undefined;

  const safeMin = Number.isFinite(min) ? min : 0;
  const safeMax = Number.isFinite(max) && max > safeMin ? max : safeMin + 100;
  const { clamped, ratio } = clampRatio(value, safeMin, safeMax);
  const displayValue = formatValue ? formatValue(clamped) : `${clamped}%`;

  return (
    <div
      className={cx('ui-range-slider', className)}
      data-disabled={disabled ? 'true' : undefined}
      style={{ ...style, '--ui-slider-ratio': ratio.toFixed(4) } as CSSProperties}
    >
      <div className="ui-range-slider__header">
        <label className="ui-range-slider__label" htmlFor={inputId}>
          {label}
        </label>
        <span className="ui-range-slider__value numeric" aria-hidden="true">
          {displayValue}
        </span>
      </div>
      <div className="ui-range-slider__control">
        <span className="ui-range-slider__track" aria-hidden="true">
          <span className="ui-range-slider__fill" />
        </span>
        <input
          {...rest}
          id={inputId}
          type="range"
          min={safeMin}
          max={safeMax}
          step={step}
          value={clamped}
          disabled={disabled}
          aria-valuetext={valueText ?? displayValue}
          aria-describedby={described}
          className="ui-range-slider__input"
          onChange={(event) => {
            if (!disabled) onValueChange(Number(event.currentTarget.value));
          }}
        />
      </div>
      {hasHint ? (
        <p id={hintId} className="ui-range-slider__hint">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
