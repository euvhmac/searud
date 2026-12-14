import type { ComponentPropsWithRef, CSSProperties } from 'react';
import { cx } from './cx';
import { type MeterTone, readMeter } from './meter';
import './nine-slice.css';
import './meter.css';
import './Bar.css';

export interface BarProps extends Omit<ComponentPropsWithRef<'div'>, 'children'> {
  /** The current value. Outside 0 to `max` it is limited to the range. */
  value: number;
  max: number;
  /** What the bar measures ("Vida de Baldo"): the accessible name, since the art has no text. */
  label: string;
  /** The color of the fill: `life` (red, the default) or `resource` (green). */
  tone?: MeterTone;
  /** Writes "12/20" on the bar. Default true; the meter already says it to a screen reader. */
  showValue?: boolean;
}

/**
 * The bar of life and of the second resource (I2 spec, 5.2): the iron frame with an empty middle
 * (ui/bar-frame.webp, no `fill`) over a fill drawn in CSS. The value is a custom property, so the
 * fill is a `transform: scaleX()` that transitions; the CSP allows it (the style goes through the
 * CSSOM). A meter, not a progress bar: it is a value inside a range that goes up and down.
 */
export function Bar({
  value,
  max,
  label,
  tone = 'life',
  showValue = true,
  className,
  style,
  ...rest
}: BarProps) {
  const reading = readMeter(value, max);
  return (
    // biome-ignore lint/a11y/useSemanticElements: a native <meter> does not render its children, and the art needs layers
    <div
      {...rest}
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={reading.max}
      aria-valuenow={reading.now}
      aria-valuetext={reading.text}
      className={cx('ui-bar', className)}
      data-tone={tone}
      data-level={reading.level}
      style={{ ...style, '--ui-fill': reading.ratio.toFixed(4) } as CSSProperties}
    >
      <span className="ui-bar__well" aria-hidden="true">
        <span className="ui-bar__fill" />
      </span>
      <span className="ui-bar__frame ui-nine-slice" aria-hidden="true" />
      {showValue ? (
        <span className="ui-bar__value numeric" aria-hidden="true">
          {reading.face}
        </span>
      ) : null}
    </div>
  );
}
