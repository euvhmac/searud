import {
  DEFAULT_USER_PREFERENCES,
  type UpdatePreferencesRequest,
  type UserPreferences,
  UserPreferencesSchema,
} from '@searud/shared';
import { eq } from 'drizzle-orm';
import type { Executor } from '../db/client';
import { userPreferences } from '../db/schema';

const PREFERENCES_COLUMNS = {
  masterVolume: userPreferences.masterVolume,
  sfxVolume: userPreferences.sfxVolume,
  musicVolume: userPreferences.musicVolume,
  muted: userPreferences.muted,
  graphicsQuality: userPreferences.graphicsQuality,
};

/**
 * Returns the saved preferences of `userId`, or `DEFAULT_USER_PREFERENCES` when no row exists yet
 * (without writing a row to the database; S1 spec 4.1).
 */
export async function getUserPreferences(db: Executor, userId: string): Promise<UserPreferences> {
  const [row] = await db
    .select(PREFERENCES_COLUMNS)
    .from(userPreferences)
    .where(eq(userPreferences.userId, userId))
    .limit(1);
  if (row === undefined) return { ...DEFAULT_USER_PREFERENCES };
  return UserPreferencesSchema.parse(row);
}

/**
 * Inserts or replaces the full preferences of `userId` atomically.
 */
export async function upsertUserPreferences(
  db: Executor,
  userId: string,
  preferences: UpdatePreferencesRequest,
  now: Date,
): Promise<UserPreferences> {
  const values = {
    masterVolume: preferences.masterVolume,
    sfxVolume: preferences.sfxVolume,
    musicVolume: preferences.musicVolume,
    muted: preferences.muted,
    graphicsQuality: preferences.graphicsQuality,
    updatedAt: now,
  };
  const [row] = await db
    .insert(userPreferences)
    .values({ userId, ...values })
    .onConflictDoUpdate({ target: userPreferences.userId, set: values })
    .returning(PREFERENCES_COLUMNS);
  if (row === undefined) throw new Error('the user preferences upsert returned no row');
  return UserPreferencesSchema.parse(row);
}
