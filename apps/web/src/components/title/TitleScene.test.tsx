import { act, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { applyGraphicsQuality } from '../../lib/preferences';
import { stubReducedMotion } from '../../test/media';
import { MAX_EMBERS, TitleScene } from './TitleScene';

describe('TitleScene', () => {
  beforeEach(() => {
    window.localStorage.clear();
    delete document.documentElement.dataset.graphicsQuality;
  });

  afterEach(() => {
    window.localStorage.clear();
    delete document.documentElement.dataset.graphicsQuality;
  });

  it('is decoration: hidden from assistive technology, with 4 parallax layers that have no alt text', () => {
    stubReducedMotion(false);
    const { container } = render(<TitleScene />);

    const scene = container.querySelector('.title-scene');
    expect(scene?.getAttribute('aria-hidden')).toBe('true');

    const images = Array.from(scene?.querySelectorAll('img') ?? []);
    expect(images).toHaveLength(4);
    expect(images.map((img) => img.getAttribute('data-layer'))).toEqual([
      'sky',
      'hills',
      'keep',
      'foreground',
    ]);
    for (const image of images) {
      expect(image.getAttribute('alt')).toBe('');
      expect(image.getAttribute('src')).toMatch(/title-layer-(sky|hills|keep|foreground).*\.webp$/);
      expect(image.getAttribute('fetchpriority')).toBe('high');
    }
  });

  it('mounts the embers, no more than 16, when motion is allowed', () => {
    stubReducedMotion(false);
    const { container } = render(<TitleScene />);

    const embers = container.querySelectorAll<HTMLElement>('.title-scene__ember');
    expect(embers.length).toBeGreaterThan(0);
    expect(embers.length).toBeLessThanOrEqual(MAX_EMBERS);
    expect(MAX_EMBERS).toBe(16);
    // Each one carries its own motion in custom properties (CSSOM, which the CSP allows).
    for (const ember of embers) {
      expect(ember.style.getPropertyValue('--ember-duration')).toMatch(/^\d+(\.\d+)?s$/);
      expect(ember.style.getPropertyValue('--ember-rise')).toMatch(/cqh$/);
      // Only custom properties: the CSS file decides what they move (no inline left or width).
      const inline = Array.from({ length: ember.style.length }, (_, index) =>
        ember.style.item(index),
      );
      expect(inline.length).toBeGreaterThan(0);
      expect(inline.filter((name) => !name.startsWith('--'))).toEqual([]);
    }
  });

  it('does not even mount the embers when the system asks for reduced motion', () => {
    stubReducedMotion(true);
    const { container } = render(<TitleScene />);

    expect(container.querySelectorAll('.title-scene__ember')).toHaveLength(0);
    // All 4 layers remain visible as a still frame: CSS holds them still.
    expect(container.querySelectorAll('.title-scene__image')).toHaveLength(4);
    expect(container.querySelectorAll('.title-scene__fog')).toHaveLength(2);
    expect(container.querySelector('.title-scene__lantern')).not.toBeNull();
  });

  it('draws the same scene markup on every render', () => {
    stubReducedMotion(false);
    const first = render(<TitleScene />).container.innerHTML;
    const second = render(<TitleScene />).container.innerHTML;

    expect(second).toBe(first);
  });

  it('fades each layer image in once it has loaded', () => {
    stubReducedMotion(false);
    const { container } = render(<TitleScene />);
    const images = Array.from(container.querySelectorAll('img'));
    expect(images).toHaveLength(4);

    for (const image of images) {
      expect(image.getAttribute('data-loaded')).toBe('false');
      act(() => {
        fireEvent.load(image);
      });
      expect(image.getAttribute('data-loaded')).toBe('true');
    }
  });

  it('adapts fog and embers immediately when graphics quality changes (low / medium / high)', () => {
    stubReducedMotion(false);
    const { container } = render(<TitleScene />);

    const scene = container.querySelector('.title-scene');
    expect(scene?.getAttribute('data-quality')).toBe('high');
    expect(container.querySelectorAll('.title-scene__fog')).toHaveLength(2);
    expect(container.querySelectorAll('.title-scene__ember')).toHaveLength(14);

    act(() => {
      applyGraphicsQuality('medium');
    });
    expect(scene?.getAttribute('data-quality')).toBe('medium');
    expect(container.querySelectorAll('.title-scene__fog')).toHaveLength(1);
    expect(container.querySelectorAll('.title-scene__ember')).toHaveLength(6);

    act(() => {
      applyGraphicsQuality('low');
    });
    expect(scene?.getAttribute('data-quality')).toBe('low');
    expect(container.querySelectorAll('.title-scene__fog')).toHaveLength(0);
    expect(container.querySelectorAll('.title-scene__ember')).toHaveLength(0);
  });

  it('updates --px and --py on pointer move only in high quality without reduced motion (S1 DP-13)', () => {
    stubReducedMotion(false);
    const { container } = render(<TitleScene />);
    const scene = container.querySelector<HTMLElement>('.title-scene');
    expect(scene).not.toBeNull();

    act(() => {
      window.dispatchEvent(
        new PointerEvent('pointermove', {
          clientX: window.innerWidth,
          clientY: 0,
          pointerType: 'mouse',
        }),
      );
    });
    expect(scene?.style.getPropertyValue('--px')).toBe('1.000');
    expect(scene?.style.getPropertyValue('--py')).toBe('-1.000');

    // Touch events are ignored so mobile taps never jerk the scene.
    act(() => {
      window.dispatchEvent(
        new PointerEvent('pointermove', {
          clientX: 0,
          clientY: window.innerHeight,
          pointerType: 'touch',
        }),
      );
    });
    expect(scene?.style.getPropertyValue('--px')).toBe('1.000');

    // Dropping to medium clears the pointer offset and stops listening.
    act(() => {
      applyGraphicsQuality('medium');
    });
    expect(scene?.style.getPropertyValue('--px')).toBe('');
    act(() => {
      window.dispatchEvent(
        new PointerEvent('pointermove', {
          clientX: 0,
          clientY: 0,
          pointerType: 'mouse',
        }),
      );
    });
    expect(scene?.style.getPropertyValue('--px')).toBe('');
  });

  it('always lets prefers-reduced-motion win over medium and high graphics quality', () => {
    stubReducedMotion(true);
    applyGraphicsQuality('medium');
    const { container } = render(<TitleScene />);

    const scene = container.querySelector<HTMLElement>('.title-scene');
    expect(scene?.getAttribute('data-quality')).toBe('medium');
    expect(container.querySelectorAll('.title-scene__ember')).toHaveLength(0);

    act(() => {
      applyGraphicsQuality('high');
    });
    expect(scene?.getAttribute('data-quality')).toBe('high');
    expect(container.querySelectorAll('.title-scene__ember')).toHaveLength(0);
    act(() => {
      window.dispatchEvent(
        new PointerEvent('pointermove', {
          clientX: window.innerWidth,
          clientY: 0,
          pointerType: 'mouse',
        }),
      );
    });
    expect(scene?.style.getPropertyValue('--px')).toBe('');
  });
});
