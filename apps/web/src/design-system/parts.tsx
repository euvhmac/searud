import type { CSSProperties } from 'react';
import { formatRatio } from './tokens-data';

/** A square of a token's color. The token is applied through CSSOM, which the CSP allows. */
export function Swatch({ token }: { token: string }) {
  return <span className="ds-swatch" aria-hidden="true" style={{ background: `var(${token})` }} />;
}

/** "passa" or "não passa", always as text: the result never depends on color alone. */
export function Seal({ passes }: { passes: boolean }) {
  return (
    <span className="ds-seal" data-passes={passes}>
      {passes ? 'passa' : 'não passa'}
    </span>
  );
}

/** A ratio with its seal against a minimum: `8,37:1 passa`. */
export function Ratio({ ratio, minimum }: { ratio: number; minimum: number }) {
  return (
    <>
      <span className="numeric">{formatRatio(ratio)}</span> <Seal passes={ratio >= minimum} />
    </>
  );
}

/** Sets custom properties (`--x`) through the `style` prop; CSSOM, so the CSP lets it through. */
export function cssVars(vars: Record<`--${string}`, string>): CSSProperties {
  return vars as CSSProperties;
}
