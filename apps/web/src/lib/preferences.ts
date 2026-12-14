import {
  DEFAULT_USER_PREFERENCES,
  type GraphicsQuality,
  GraphicsQualitySchema,
  type UserPreferences,
  UserPreferencesSchema,
} from '@searud/shared';
import { useSyncExternalStore } from 'react';

/** Local cache key for user preferences (S1 spec, 6.3). */
export const PREFERENCES_STORAGE_KEY = 'searud.preferences.v1';

/** Window event dispatched whenever `applyGraphicsQuality` updates the active quality preset. */
export const GRAPHICS_QUALITY_EVENT = 'searud:graphics-quality-change';

/**
 * Reads cached preferences from `localStorage`, validating with `UserPreferencesSchema`.
 * Falls back to `DEFAULT_USER_PREFERENCES` when storage is empty, corrupt, or unavailable.
 */
export function readCachedPreferences(): UserPreferences {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { ...DEFAULT_USER_PREFERENCES };
    }
    const raw = window.localStorage.getItem(PREFERENCES_STORAGE_KEY);
    if (raw === null) {
      return { ...DEFAULT_USER_PREFERENCES };
    }
    const parsed = UserPreferencesSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : { ...DEFAULT_USER_PREFERENCES };
  } catch {
    return { ...DEFAULT_USER_PREFERENCES };
  }
}

/**
 * Persists validated user preferences to `localStorage`. Silently ignores storage errors
 * (e.g. private browsing quota restrictions) so the UI keeps working.
 */
export function writeCachedPreferences(preferences: UserPreferences): void {
  const validated = UserPreferencesSchema.parse(preferences);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(validated));
    }
  } catch {
    // Ignore storage write errors in restricted browser environments.
  }
}

/**
 * Applies the graphics quality preset immediately on `document.documentElement`
 * (`data-graphics-quality`) and notifies active `useGraphicsQuality()` subscribers.
 */
export function applyGraphicsQuality(quality: GraphicsQuality): void {
  const validated = GraphicsQualitySchema.parse(quality);
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.graphicsQuality = validated;
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent<GraphicsQuality>(GRAPHICS_QUALITY_EVENT, { detail: validated }),
    );
  }
}

/** Reads the currently active graphics quality from the DOM attribute or local cache. */
export function getAppliedGraphicsQuality(): GraphicsQuality {
  if (typeof document !== 'undefined') {
    const attr = document.documentElement.dataset.graphicsQuality;
    const parsed = GraphicsQualitySchema.safeParse(attr);
    if (parsed.success) {
      return parsed.data;
    }
  }
  return readCachedPreferences().graphicsQuality;
}

function subscribeGraphicsQuality(onChange: () => void): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }
  const handleQualityEvent = () => {
    onChange();
  };
  const handleStorageEvent = (event: StorageEvent) => {
    if (event.key !== null && event.key !== PREFERENCES_STORAGE_KEY) {
      return;
    }
    const nextQuality = readCachedPreferences().graphicsQuality;
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.graphicsQuality = nextQuality;
    }
    onChange();
  };
  window.addEventListener(GRAPHICS_QUALITY_EVENT, handleQualityEvent);
  window.addEventListener('storage', handleStorageEvent);
  return () => {
    window.removeEventListener(GRAPHICS_QUALITY_EVENT, handleQualityEvent);
    window.removeEventListener('storage', handleStorageEvent);
  };
}

/**
 * Subscribes to the active graphics quality preset (`low` | `medium` | `high`) so `TitleScene`
 * reacts immediately when the user changes it in `/opcoes` without a page reload.
 */
export function useGraphicsQuality(): GraphicsQuality {
  return useSyncExternalStore(
    subscribeGraphicsQuality,
    getAppliedGraphicsQuality,
    () => DEFAULT_USER_PREFERENCES.graphicsQuality,
  );
}
