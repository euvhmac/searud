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
  it('is decoration: hidden from assistive technology, with an image that has no text', () => {
    stubReducedMotion(false);
    const { container } = render(<TitleScene />);

    const scene = container.querySelector('.title-scene');
    expect(scene?.getAttribute('aria-hidden')).toBe('true');
    const image = scene?.querySelector('img');
    expect(image?.getAttribute('alt')).toBe('');
    expect(image?.getAttribute('src')).toMatch(/title-background.*\.webp$/);
    expect(image?.getAttribute('fetchpriority')).toBe('high');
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
    // The rest of the scene is still there: it is the CSS that holds it still.
    expect(container.querySelector('.title-scene__image')).not.toBeNull();
    expect(container.querySelectorAll('.title-scene__fog')).toHaveLength(2);
    expect(container.querySelector('.title-scene__lantern')).not.toBeNull();
  });

  it('draws the same embers on every render', () => {
    stubReducedMotion(false);
    const first = render(<TitleScene />).container.innerHTML;
    const second = render(<TitleScene />).container.innerHTML;

    expect(second).toBe(first);
  });

  it('fades the image in once it has loaded', () => {
    stubReducedMotion(false);
    const { container } = render(<TitleScene />);
    const image = container.querySelector('img') as HTMLImageElement;
    expect(image.getAttribute('data-loaded')).toBe('false');

    act(() => {
      fireEvent.load(image);
    });

    expect(image.getAttribute('data-loaded')).toBe('true');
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

  it('always lets prefers-reduced-motion win over medium and high graphics quality', () => {
    stubReducedMotion(true);
    applyGraphicsQuality('medium');
    const { container } = render(<TitleScene />);

    expect(container.querySelector('.title-scene')?.getAttribute('data-quality')).toBe('medium');
    expect(container.querySelectorAll('.title-scene__ember')).toHaveLength(0);

    act(() => {
      applyGraphicsQuality('high');
    });
    expect(container.querySelector('.title-scene')?.getAttribute('data-quality')).toBe('high');
    expect(container.querySelectorAll('.title-scene__ember')).toHaveLength(0);
  });
});
