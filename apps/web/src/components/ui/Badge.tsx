import type { ComponentPropsWithRef } from 'react';
import { cx } from './cx';
import './Badge.css';

export const BADGE_TONES = ['neutral', 'ember', 'success', 'danger'] as const;
export type BadgeTone = (typeof BADGE_TONES)[number];

export interface BadgeProps extends ComponentPropsWithRef<'span'> {
  /** Visual emphasis of the seal: `neutral` (iron), `ember` (active/count), `success` or `danger`. */
  tone?: BadgeTone;
}

/**
 * Compact dark-fantasy iron or ember seal (S1 spec, 5 / DP-08). Used for notification counts,
 * ruleset seals (`SotDL` / `Livre`), campaign roles (`Mestre` / `Jogador`) and session status.
 * Uses only semantic tokens so every tone keeps at least 4.5:1 text contrast.
 */
export function Badge({ tone = 'neutral', className, children, ...rest }: BadgeProps) {
  return (
    <span {...rest} className={cx('ui-badge', className)} data-tone={tone}>
      {children}
    </span>
  );
}
