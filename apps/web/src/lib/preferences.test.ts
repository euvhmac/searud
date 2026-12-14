import { DEFAULT_USER_PREFERENCES, type UserPreferences } from '@searud/shared';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  applyGraphicsQuality,
  getAppliedGraphicsQuality,
  PREFERENCES_STORAGE_KEY,
  readCachedPreferences,
  useGraphicsQuality,
  writeCachedPreferences,
} from './preferences';

describe('preferences cache and graphics quality', () => {
  beforeEach(() => {
    window.localStorage.clear();
    delete document.documentElement.dataset.graphicsQuality;
  });

  afterEach(() => {
    window.localStorage.clear();
    delete document.documentElement.dataset.graphicsQuality;
  });

  it('returns DEFAULT_USER_PREFERENCES when localStorage is empty', () => {
    expect(readCachedPreferences()).toEqual(DEFAULT_USER_PREFERENCES);
  });

  it('round-trips valid preferences through localStorage under searud.preferences.v1', () => {
    const prefs: UserPreferences = {
      masterVolume: 55,
      sfxVolume: 75,
      musicVolume: 30,
      muted: true,
      graphicsQuality: 'low',
    };

    writeCachedPreferences(prefs);

    expect(window.localStorage.getItem(PREFERENCES_STORAGE_KEY)).toBe(JSON.stringify(prefs));
    expect(readCachedPreferences()).toEqual(prefs);
  });

  it('falls back to DEFAULT_USER_PREFERENCES when cached JSON is corrupt or fails schema validation', () => {
    window.localStorage.setItem(PREFERENCES_STORAGE_KEY, '{not-json');
    expect(readCachedPreferences()).toEqual(DEFAULT_USER_PREFERENCES);

    window.localStorage.setItem(
      PREFERENCES_STORAGE_KEY,
      JSON.stringify({ ...DEFAULT_USER_PREFERENCES, masterVolume: 999 }),
    );
    expect(readCachedPreferences()).toEqual(DEFAULT_USER_PREFERENCES);

    window.localStorage.setItem(
      PREFERENCES_STORAGE_KEY,
      JSON.stringify({ ...DEFAULT_USER_PREFERENCES, graphicsQuality: 'ultra' }),
    );
    expect(readCachedPreferences()).toEqual(DEFAULT_USER_PREFERENCES);
  });

  it('applies data-graphics-quality on documentElement and updates useGraphicsQuality immediately', () => {
    const { result } = renderHook(() => useGraphicsQuality());
    expect(result.current).toBe('high');

    act(() => {
      applyGraphicsQuality('low');
    });

    expect(document.documentElement.dataset.graphicsQuality).toBe('low');
    expect(getAppliedGraphicsQuality()).toBe('low');
    expect(result.current).toBe('low');

    act(() => {
      applyGraphicsQuality('medium');
    });

    expect(document.documentElement.dataset.graphicsQuality).toBe('medium');
    expect(result.current).toBe('medium');
  });

  it('reacts to cross-tab storage events updating cached graphics quality', () => {
    const { result } = renderHook(() => useGraphicsQuality());
    expect(result.current).toBe('high');

    const updated: UserPreferences = { ...DEFAULT_USER_PREFERENCES, graphicsQuality: 'low' };
    window.localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(updated));

    act(() => {
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: PREFERENCES_STORAGE_KEY,
          newValue: JSON.stringify(updated),
        }),
      );
    });

    expect(document.documentElement.dataset.graphicsQuality).toBe('low');
    expect(result.current).toBe('low');
  });
});
