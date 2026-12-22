import { describe, expect, it } from 'vitest';
import { z } from '../zod';
import { FreeActorSheetSchema, FreeHpSchema, MAX_FREE_CUSTOM_STATS } from './free';

describe('FreeActorSheetSchema', () => {
  it('validates minimal Free (Livre) character and creature sheets with customStats', () => {
    const sheet = FreeActorSheetSchema.parse({
      id: 'free-hero-1',
      name: 'Lira',
      kind: 'character',
      hp: { current: 18, max: 20 },
      customStats: {
        courage: 3,
        stealth: 2,
        luck: -1,
      },
      notes: 'Carrega uma lanterna de latão e um mapa rasgado.',
    });

    expect(sheet.ruleset).toBe('free');
    expect(sheet.hp).toEqual({ current: 18, max: 20 });
    expect(sheet.customStats).toEqual({ courage: 3, stealth: 2, luck: -1 });
    expect(sheet.inventory).toEqual([]);
    expect(sheet.activeEffects).toEqual([]);

    const minimalCreature = FreeActorSheetSchema.parse({
      id: 'free-npc-1',
      name: 'Guarda da Ponte',
      kind: 'creature',
    });
    expect(minimalCreature.hp).toBeUndefined();
    expect(minimalCreature.customStats).toEqual({});
    expect(minimalCreature.notes).toBe('');
  });

  it('rejects current HP above max, forbidden/reserved customStat keys, too many stats, and extra keys', () => {
    expect(FreeHpSchema.safeParse({ current: 21, max: 20 }).success).toBe(false);

    expect(
      FreeActorSheetSchema.safeParse({
        id: 'bad-proto',
        name: 'Inválido',
        kind: 'character',
        customStats: { prototype: 5 },
      }).success,
    ).toBe(false);

    expect(
      FreeActorSheetSchema.safeParse({
        id: 'bad-constructor',
        name: 'Inválido',
        kind: 'character',
        customStats: { constructor: 1 },
      }).success,
    ).toBe(false);

    expect(
      FreeActorSheetSchema.safeParse({
        id: 'bad-custom',
        name: 'Inválido',
        kind: 'character',
        customStats: { custom: 2 },
      }).success,
    ).toBe(false);

    const tooManyStats: Record<string, number> = {};
    for (let i = 0; i <= MAX_FREE_CUSTOM_STATS; i += 1) {
      tooManyStats[`stat_${i}`] = i;
    }
    expect(
      FreeActorSheetSchema.safeParse({
        id: 'too-many',
        name: 'Excesso',
        kind: 'character',
        customStats: tooManyStats,
      }).success,
    ).toBe(false);

    expect(
      FreeActorSheetSchema.safeParse({
        id: 'extra-field',
        name: 'Extra',
        kind: 'character',
        unexpected: true,
      }).success,
    ).toBe(false);
  });

  it('exports a valid Draft 2020-12 JSON Schema', () => {
    const jsonSchema = z.toJSONSchema(FreeActorSheetSchema, { target: 'draft-2020-12' });
    expect(jsonSchema.$schema).toBe('https://json-schema.org/draft/2020-12/schema');
    expect(jsonSchema.title).toBe('FreeActorSheet');
    expect(jsonSchema.additionalProperties).toBe(false);
  });
});
