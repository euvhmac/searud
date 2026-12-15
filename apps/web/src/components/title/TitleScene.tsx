import { type CSSProperties, useEffect, useRef, useState } from 'react';
import foregroundUrl from '../../assets/scene/title-layer-foreground.webp';
import hillsUrl from '../../assets/scene/title-layer-hills.webp';
import keepUrl from '../../assets/scene/title-layer-keep.webp';
import skyUrl from '../../assets/scene/title-layer-sky.webp';
import { useGraphicsQuality } from '../../lib/preferences';
import { usePrefersReducedMotion } from '../../lib/reduced-motion';
import './TitleScene.css';

/**
 * The layered parallax scene behind the title screen (S1 spec, 7; DP-12, DP-13):
 * 4 hand-painted depth planes (sky, distant hills, keep/village, foreground road & lantern),
 * two interleaved banks of fog, a flickering lantern glow locked to the foreground plane, and
 * up to 14 rising embers — all in pure CSS (`transform`, `translate`, `opacity`), zero canvas.
 *
 * The scene fills its positioned parent and is decoration only, hidden from assistive technology.
 */

/** Lantern flame center on `title-layer-foreground.webp`, in % of the 16:9 frame. */
const LANTERN = { x: 62.1, y: 48.0 } as const;

/** The spec allows at most 16 embers (I2 R11): few elements, no canvas. */
export const MAX_EMBERS = 16;

interface Ember {
  readonly id: number;
  /** Position in % of the 16:9 frame. */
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

type LayerKey = 'sky' | 'hills' | 'keep' | 'foreground';

function clampUnit(value: number): number {
  return Math.max(-1, Math.min(1, value));
}

export function TitleScene() {
  // `prefers-reduced-motion` always takes precedence over `graphicsQuality` (S1 spec, 7.3).
  const reducedMotion = usePrefersReducedMotion();
  const quality = useGraphicsQuality();
  const sceneRef = useRef<HTMLDivElement | null>(null);
  const [loaded, setLoaded] = useState<Record<LayerKey, boolean>>({
    sky: false,
    hills: false,
    keep: false,
    foreground: false,
  });

  const markLoaded = (layer: LayerKey) => {
    setLoaded((current) => (current[layer] ? current : { ...current, [layer]: true }));
  };

  const pointerParallaxActive = !reducedMotion && quality === 'high';

  useEffect(() => {
    const element = sceneRef.current;
    if (!element) {
      return;
    }

    if (!pointerParallaxActive) {
      element.style.removeProperty('--px');
      element.style.removeProperty('--py');
      return;
    }

    const handlePointerMove = (event: PointerEvent) => {
      if (event.pointerType === 'touch') {
        return;
      }
      const width = window.innerWidth || 1;
      const height = window.innerHeight || 1;
      const px = clampUnit((event.clientX / width) * 2 - 1);
      const py = clampUnit((event.clientY / height) * 2 - 1);
      element.style.setProperty('--px', px.toFixed(3));
      element.style.setProperty('--py', py.toFixed(3));
    };

    const resetPointer = () => {
      element.style.setProperty('--px', '0');
      element.style.setProperty('--py', '0');
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('blur', resetPointer);
    document.documentElement.addEventListener('pointerleave', resetPointer);

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('blur', resetPointer);
      document.documentElement.removeEventListener('pointerleave', resetPointer);
      element.style.removeProperty('--px');
      element.style.removeProperty('--py');
    };
  }, [pointerParallaxActive]);

  const visibleEmbers: readonly Ember[] =
    reducedMotion || quality === 'low' ? [] : quality === 'medium' ? MEDIUM_EMBERS : EMBERS;
  const showValleyFog = quality !== 'low';
  const showCastleFog = quality === 'high';

  const imgRef = (layer: LayerKey) => (image: HTMLImageElement | null) => {
    if (image?.complete && image.naturalWidth > 0) {
      markLoaded(layer);
    }
  };

  return (
    <div ref={sceneRef} className="title-scene" aria-hidden="true" data-quality={quality}>
      <div className="title-scene__camera">
        <div className="title-scene__layer title-scene__layer--sky">
          <img
            ref={imgRef('sky')}
            className="title-scene__image"
            src={skyUrl}
            alt=""
            width={1440}
            height={810}
            fetchPriority="high"
            decoding="async"
            draggable={false}
            data-layer="sky"
            data-loaded={loaded.sky}
            onLoad={() => markLoaded('sky')}
          />
        </div>

        <div className="title-scene__layer title-scene__layer--hills">
          <img
            ref={imgRef('hills')}
            className="title-scene__image"
            src={hillsUrl}
            alt=""
            width={1440}
            height={810}
            fetchPriority="high"
            decoding="async"
            draggable={false}
            data-layer="hills"
            data-loaded={loaded.hills}
            onLoad={() => markLoaded('hills')}
          />
        </div>

        {showCastleFog ? <span className="title-scene__fog title-scene__fog--castle" /> : null}

        <div className="title-scene__layer title-scene__layer--keep">
          <img
            ref={imgRef('keep')}
            className="title-scene__image"
            src={keepUrl}
            alt=""
            width={1600}
            height={900}
            fetchPriority="high"
            decoding="async"
            draggable={false}
            data-layer="keep"
            data-loaded={loaded.keep}
            onLoad={() => markLoaded('keep')}
          />
        </div>

        {showValleyFog ? <span className="title-scene__fog title-scene__fog--valley" /> : null}

        <div className="title-scene__layer title-scene__layer--foreground">
          <img
            ref={imgRef('foreground')}
            className="title-scene__image"
            src={foregroundUrl}
            alt=""
            width={1600}
            height={900}
            fetchPriority="high"
            decoding="async"
            draggable={false}
            data-layer="foreground"
            data-loaded={loaded.foreground}
            onLoad={() => markLoaded('foreground')}
          />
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
    </div>
  );
}
