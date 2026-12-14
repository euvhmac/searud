import { describe, expect, it } from 'vitest';
import {
  DEFAULT_USER_PREFERENCES,
  GraphicsQualitySchema,
  UpdatePreferencesRequestSchema,
  type UserPreferences,
  UserPreferencesSchema,
  VolumeSchema,
  z,
} from './index';

describe('GraphicsQualitySchema', () => {
  it.each(['low', 'medium', 'high'])('accepts %s', (quality) => {
    expect(GraphicsQualitySchema.safeParse(quality).success).toBe(true);
  });

  it.each([
    ['unknown preset', 'ultra'],
    ['uppercase', 'HIGH'],
    ['empty string', ''],
    ['number', 2],
    ['null', null],
  ])('rejects %s', (_label, value) => {
    expect(GraphicsQualitySchema.safeParse(value).success).toBe(false);
  });
});

describe('VolumeSchema', () => {
  it.each([0, 1, 50, 99, 100])('accepts boundary and mid value %d', (volume) => {
    expect(VolumeSchema.safeParse(volume).success).toBe(true);
  });

  it.each([
    ['negative integer', -1],
    ['above 100', 101],
    ['non-integer float', 50.5],
    ['NaN', Number.NaN],
    ['Infinity', Number.POSITIVE_INFINITY],
    ['numeric string', '80'],
    ['null', null],
  ])('rejects %s', (_label, value) => {
    expect(VolumeSchema.safeParse(value).success).toBe(false);
  });
});

describe('UserPreferencesSchema and DEFAULT_USER_PREFERENCES', () => {
  it('keeps Zod jitless mode active', () => {
    expect(z.config().jitless).toBe(true);
  });

  it('validates DEFAULT_USER_PREFERENCES and keeps it immutable', () => {
    const parsed: UserPreferences = UserPreferencesSchema.parse(DEFAULT_USER_PREFERENCES);
    expect(parsed).toEqual({
      masterVolume: 80,
      sfxVolume: 80,
      musicVolume: 60,
      muted: false,
      graphicsQuality: 'high',
    });
    expect(Object.isFrozen(DEFAULT_USER_PREFERENCES)).toBe(true);
  });

  it('accepts boundary values for all fields', () => {
    const minPrefs = {
      masterVolume: 0,
      sfxVolume: 0,
      musicVolume: 0,
      muted: true,
      graphicsQuality: 'low',
    };
    const maxPrefs = {
      masterVolume: 100,
      sfxVolume: 100,
      musicVolume: 100,
      muted: false,
      graphicsQuality: 'medium',
    };

    expect(UserPreferencesSchema.safeParse(minPrefs).success).toBe(true);
    expect(UserPreferencesSchema.safeParse(maxPrefs).success).toBe(true);
    expect(UpdatePreferencesRequestSchema.safeParse(minPrefs).success).toBe(true);
  });

  it.each([
    [
      'missing masterVolume',
      { sfxVolume: 80, musicVolume: 60, muted: false, graphicsQuality: 'high' },
    ],
    ['masterVolume above 100', { ...DEFAULT_USER_PREFERENCES, masterVolume: 101 }],
    ['sfxVolume below 0', { ...DEFAULT_USER_PREFERENCES, sfxVolume: -1 }],
    ['musicVolume float', { ...DEFAULT_USER_PREFERENCES, musicVolume: 60.2 }],
    ['non-boolean muted', { ...DEFAULT_USER_PREFERENCES, muted: 'false' }],
    ['invalid graphicsQuality', { ...DEFAULT_USER_PREFERENCES, graphicsQuality: 'ultra' }],
    ['null payload', null],
  ])('rejects %s', (_label, value) => {
    expect(UserPreferencesSchema.safeParse(value).success).toBe(false);
    expect(UpdatePreferencesRequestSchema.safeParse(value).success).toBe(false);
  });
});
