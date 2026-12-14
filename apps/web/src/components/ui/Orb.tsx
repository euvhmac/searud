import type { ComponentPropsWithRef, CSSProperties } from 'react';
import { cx } from './cx';
import { type MeterTone, readMeter } from './meter';
import './meter.css';
import './Orb.css';

/** The two sizes of use, in CSS px; the ring is a 256 px file, so even 128 is sharp at 2x. */
export const ORB_SIZES = [96, 128] as const;
export type OrbSize = (typeof ORB_SIZES)[number];

export interface OrbProps extends Omit<ComponentPropsWithRef<'div'>, 'children'> {
  /** The current value. Outside 0 to `max` it is limited to the range. */
  value: number;
  max: number;
  /** What the orb measures ("Vida de Baldo"): the accessible name, since the art has no text. */
  label: string;
  /** The color of the liquid: `life` (red, the default) or `resource` (green). */
  tone?: MeterTone;
  size?: OrbSize;
  /** Writes "12/20" in the middle of the orb. Default false: the orb is a gauge to look at. */
  showValue?: boolean;
}

/**
 * The round gauge (I2 spec, 5.2), for the two ends of the hotbar: a fixed-size iron ring
 * (ui/orb-ring.webp, a single image, never stretched) over a circle of liquid drawn in CSS that
 * rises from the bottom. Same meter as the Bar: `role="meter"`, the same levels and the same text.
 */
export function Orb({
  value,
  max,
  label,
  tone = 'life',
  size = 128,
  showValue = false,
  className,
  style,
  ...rest
}: OrbProps) {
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
      className={cx('ui-orb', className)}
      data-tone={tone}
      data-level={reading.level}
      data-size={size}
      style={
        {
          ...style,
          '--ui-fill': reading.ratio.toFixed(4),
          '--ui-orb-size': `${size}px`,
        } as CSSProperties
      }
    >
      <span className="ui-orb__well" aria-hidden="true">
        <span className="ui-orb__fill" />
      </span>
      <span className="ui-orb__ring" aria-hidden="true" />
      {showValue ? (
        <span className="ui-orb__value numeric" aria-hidden="true">
          {reading.face}
        </span>
      ) : null}
    </div>
  );
}
