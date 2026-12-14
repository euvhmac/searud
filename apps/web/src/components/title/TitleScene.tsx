import { type CSSProperties, useState } from 'react';
import backgroundUrl from '../../assets/scene/title-background.webp';
import { useGraphicsQuality } from '../../lib/preferences';
import { usePrefersReducedMotion } from '../../lib/reduced-motion';
import './TitleScene.css';

/**
 * The scene behind the title screen (I2 spec, 7.1 and 7.2): one image, a slow camera, two banks of
 * fog, a flickering lantern and a handful of embers, all in CSS and all `transform` and `opacity`.
 * The layers of the art itself (sky, hills, castle, foreground with parallax) wait for the S1.
 *
 * The scene fills its positioned parent and is decoration only, hidden from assistive technology.
 */

/** Where the lantern is on the image, in % of the image (measured on the 1920 x 1080 file). */
const LANTERN = { x: 62.3, y: 61.8 } as const;

/** The spec allows at most 16 embers (R11): few elements, no canvas. */
export const MAX_EMBERS = 16;

interface Ember {
  readonly id: number;
  /** Position in % of the image. */
  readonly x: number;
  readonly y: number;
  /** Side in CSS px (2 to 4). */
  readonly size: number;
  /** How far it climbs, in % of the height of the scene, and how far it drifts sideways. */
  readonly rise: number;
  readonly drift: number;
  /** Seconds. The delay is negative, so the embers are already in the air at the first frame. */
  readonly duration: number;
  readonly delay: number;
  readonly tone: 'ember' | 'orange';
}

/** A small seeded generator: the same embers on every render, so StrictMode and tests are stable. */
function mulberry32(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function between(random: () => number, min: number, max: number): number {
  return min + random() * (max - min);
}

/** Six rise from the lantern and eight from the foreground; the sizes and times are irregular. */
function makeEmbers(): readonly Ember[] {
  const random = mulberry32(20261213);
  const embers: Ember[] = [];
  for (let index = 0; index < 6; index += 1) {
    const duration = between(random, 6, 10);
    embers.push({
      id: embers.length,
      x: LANTERN.x + between(random, -1.2, 1.2),
      y: LANTERN.y + between(random, -1.5, 1),
      size: Math.round(between(random, 2, 3.6)),
      rise: between(random, 14, 26),
      drift: between(random, -2, 2),
      duration,
      delay: -random() * duration,
      tone: index % 2 === 0 ? 'orange' : 'ember',
    });
  }
  for (let index = 0; index < 8; index += 1) {
    const duration = between(random, 8, 12);
    embers.push({
      id: embers.length,
      x: between(random, 4, 96),
      y: between(random, 90, 99),
      size: Math.round(between(random, 2, 4)),
      rise: between(random, 24, 40),
      drift: between(random, -3, 3),
      duration,
      delay: -random() * duration,
      tone: index % 3 === 0 ? 'orange' : 'ember',
    });
  }
  return embers;
}

const EMBERS = makeEmbers();

/** Balanced subset of 6 embers (3 lantern + 3 foreground) used in `medium` quality (S1 spec, 7.3). */
const MEDIUM_EMBERS: readonly Ember[] = [...EMBERS.slice(0, 3), ...EMBERS.slice(6, 9)];

/**
 * The place and the motion of one ember go in custom properties, read by TitleScene.css; the prop
 * `style` is CSSOM, which the CSP allows (I2 spec, 1.3).
 */
function emberStyle(ember: Ember): CSSProperties {
  return {
    '--ember-x': `${ember.x.toFixed(2)}%`,
    '--ember-y': `${ember.y.toFixed(2)}%`,
    '--ember-size': `${ember.size}px`,
    '--ember-rise': `${(-ember.rise).toFixed(1)}cqh`,
    '--ember-drift': `${ember.drift.toFixed(1)}cqw`,
    '--ember-duration': `${ember.duration.toFixed(1)}s`,
    '--ember-delay': `${ember.delay.toFixed(1)}s`,
  } as CSSProperties;
}

export function TitleScene() {
  // `prefers-reduced-motion` always takes precedence over `graphicsQuality` (S1 spec, 7.3).
  const reducedMotion = usePrefersReducedMotion();
  const quality = useGraphicsQuality();
  // Until the image arrives the stage shows the average color of the scene, then the image fades
  // in. The ref covers an image that is already in the cache when React attaches `onLoad`.
  const [loaded, setLoaded] = useState(false);

  const visibleEmbers: readonly Ember[] =
    reducedMotion || quality === 'low' ? [] : quality === 'medium' ? MEDIUM_EMBERS : EMBERS;
  const showValleyFog = quality !== 'low';
  const showCastleFog = quality === 'high';

  return (
    <div className="title-scene" aria-hidden="true" data-quality={quality}>
      <div className="title-scene__camera">
        <img
          ref={(image) => {
            if (image?.complete && image.naturalWidth > 0) {
              setLoaded(true);
            }
          }}
          className="title-scene__image"
          src={backgroundUrl}
          alt=""
          width={1920}
          height={1080}
          // Not a `loading="lazy"` candidate: it is the largest thing on the screen.
          fetchPriority="high"
          decoding="async"
          draggable={false}
          data-loaded={loaded}
          onLoad={() => setLoaded(true)}
        />
        {showValleyFog ? <span className="title-scene__fog title-scene__fog--valley" /> : null}
        {showCastleFog ? <span className="title-scene__fog title-scene__fog--castle" /> : null}
        <span
          className="title-scene__lantern"
          style={
            { '--lantern-x': `${LANTERN.x}%`, '--lantern-y': `${LANTERN.y}%` } as CSSProperties
          }
        />
        {visibleEmbers.map((ember) => (
          <span
            key={ember.id}
            className="title-scene__ember"
            data-tone={ember.tone}
            style={emberStyle(ember)}
          />
        ))}
      </div>
    </div>
  );
}
