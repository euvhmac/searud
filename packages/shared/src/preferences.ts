import { z } from './zod';

// User preference contracts shared by `/api/preferences` and `/opcoes`.
// Source of truth: .specs/sprint-01/spec.md, section 2.1.

/** Client graphics quality preset (exploration D21). */
export const GraphicsQualitySchema = z.enum(['low', 'medium', 'high']);
export type GraphicsQuality = z.infer<typeof GraphicsQualitySchema>;

/** Integer audio volume percentage in the inclusive range 0..100. */
export const VolumeSchema = z.number().int().min(0).max(100);
export type Volume = z.infer<typeof VolumeSchema>;

/** `GET /api/preferences`: full audio and graphics preferences of the logged-in user. */
export const UserPreferencesSchema = z.object({
  masterVolume: VolumeSchema,
  sfxVolume: VolumeSchema,
  musicVolume: VolumeSchema,
  muted: z.boolean(),
  graphicsQuality: GraphicsQualitySchema,
});
export type UserPreferences = z.infer<typeof UserPreferencesSchema>;

/** Default preferences returned when a user has not saved custom preferences yet. */
export const DEFAULT_USER_PREFERENCES: Readonly<UserPreferences> = Object.freeze({
  masterVolume: 80,
  sfxVolume: 80,
  musicVolume: 60,
  muted: false,
  graphicsQuality: 'high',
});

/** `PUT /api/preferences`: idempotent full replacement of user preferences. */
export const UpdatePreferencesRequestSchema = UserPreferencesSchema;
export type UpdatePreferencesRequest = z.infer<typeof UpdatePreferencesRequestSchema>;
