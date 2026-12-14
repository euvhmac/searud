// What the Bar and the Orb share (I2 spec, 5.2): reading a value against a maximum, the level of
// the gauge and the text a screen reader hears. Pure functions, so both components agree.

/** At or below this share of the maximum the gauge is "low" and pulses slowly. */
export const LOW_LEVEL = 0.25;

/** `full` is anything above the low mark, `empty` is zero: the three states of the spec (5.2). */
export type MeterLevel = 'full' | 'low' | 'empty';

/** Which resource the gauge shows; it only picks the color of the fill (`--fill-*` tokens). */
export type MeterTone = 'life' | 'resource';

export interface MeterReading {
  /** The value kept inside 0 to `max`. */
  readonly now: number;
  /** The maximum, never negative. Zero means "nothing to show": the gauge is empty. */
  readonly max: number;
  /** `now / max`, from 0 to 1. */
  readonly ratio: number;
  readonly level: MeterLevel;
  /** "12 de 20": the `aria-valuetext`, so the number is read as it is written. */
  readonly text: string;
  /** "12/20": what the gauge writes on its face. */
  readonly face: string;
}

/**
 * Reads `value` out of `max`. A value outside the range is limited to it, and a maximum that is
 * not a positive number is read as 0, so a bad number from the server never draws a broken gauge.
 */
export function readMeter(value: number, max: number): MeterReading {
  const safeMax = Number.isFinite(max) && max > 0 ? max : 0;
  const safeValue = Number.isFinite(value) ? value : 0;
  const now = Math.min(Math.max(safeValue, 0), safeMax);
  const ratio = safeMax === 0 ? 0 : now / safeMax;
  const level: MeterLevel = ratio === 0 ? 'empty' : ratio <= LOW_LEVEL ? 'low' : 'full';
  return {
    now,
    max: safeMax,
    ratio,
    level,
    text: `${now} de ${safeMax}`,
    face: `${now}/${safeMax}`,
  };
}
