import { useEffect } from 'react';
import { useGraphicsQuality } from '../../lib/preferences';
import { usePrefersReducedMotion } from '../../lib/reduced-motion';

/** Duration of the synchronized chapter-opening curtain in milliseconds (S2 spec 6.3). */
export const OPENING_CURTAIN_DURATION_MS = 1050;

export interface OpeningCurtainProps {
  active: boolean;
  sessionNumber: number;
  sceneTitle: string;
  onFinished: () => void;
}

/**
 * Pure-CSS synchronized opening curtain triggered when `session.opened` arrives over WebSocket
 * (S2 spec 6.3). Animates only `transform` and `opacity`, and resolves immediately when
 * `prefers-reduced-motion: reduce` or `graphicsQuality === 'low'` is active.
 */
export function OpeningCurtain({
  active,
  sessionNumber,
  sceneTitle,
  onFinished,
}: OpeningCurtainProps) {
  const prefersReducedMotion = usePrefersReducedMotion();
  const graphicsQuality = useGraphicsQuality();
  const skipMotion = prefersReducedMotion || graphicsQuality === 'low';

  useEffect(() => {
    if (!active) {
      return;
    }
    if (skipMotion) {
      onFinished();
      return;
    }
    const timer = window.setTimeout(() => {
      onFinished();
    }, OPENING_CURTAIN_DURATION_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [active, skipMotion, onFinished]);

  if (!active || skipMotion) {
    return null;
  }

  const displayTitle = sceneTitle.trim().length > 0 ? sceneTitle : 'Mesa aberta';

  return (
    <div
      className="opening-curtain"
      role="status"
      aria-live="polite"
      data-graphics-quality={graphicsQuality}
    >
      <div className="opening-curtain__card">
        <span className="opening-curtain__eyebrow numeric">Sessão #{sessionNumber}</span>
        <p className="opening-curtain__title">{displayTitle}</p>
        <span className="opening-curtain__rune" aria-hidden="true" />
      </div>
    </div>
  );
}
