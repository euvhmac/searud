import { FreeSettingsSchema, SotdlSettingsSchema } from '@searud/shared';
import { SlugIdSchema } from '../ids';
import { ActionDefinitionSchema, EffectDefinitionSchema } from '../primitives';
import { ItemDefinitionSchema, SotdlClassSchema, SotdlCreatureSchema } from '../sheets';
import { z } from '../zod';
import { BattlemapDefinitionSchema } from './battlemap';

const sharedSeedFields = {
  schemaVersion: z.literal(1).meta({
    description: 'Campaign seed format version (currently 1).',
  }),
  id: SlugIdSchema.meta({
    description: 'Unique snake_case slug identifying this campaign seed.',
  }),
  name: z.string().trim().min(2).max(80).meta({
    description: 'Human-readable pt-BR campaign title.',
  }),
  description: z.string().trim().max(600).default('').meta({
    description: 'Human-readable pt-BR campaign premise and summary.',
  }),
  effects: z.array(EffectDefinitionSchema).max(100).default([]).meta({
    description: 'Reusable effect definitions available in this campaign library (0-100).',
  }),
  actions: z.array(ActionDefinitionSchema).max(100).default([]).meta({
    description: 'Reusable standalone action definitions in this campaign library (0-100).',
  }),
  items: z.array(ItemDefinitionSchema).max(200).default([]).meta({
    description: 'Catalog of low-fantasy item definitions available in this campaign (0-200).',
  }),
  classes: z.array(SotdlClassSchema).max(50).default([]).meta({
    description: 'Playable character classes defined for this campaign (0-50).',
  }),
  creatures: z.array(SotdlCreatureSchema).max(100).default([]).meta({
    description: 'Bestiary creature blueprints available in this campaign (0-100).',
  }),
  battlemaps: z.array(BattlemapDefinitionSchema).max(30).default([]).meta({
    description: 'Battlemap metadata, interactions, and locality encounter tables (0-30).',
  }),
};

/** Campaign seed configured for the Shadow of the Demon Lord ruleset. */
export const SotdlCampaignSeedSchema = z
  .strictObject({
    ...sharedSeedFields,
    ruleset: z.literal('sotdl').meta({
      description: 'Ruleset discriminator selecting Shadow of the Demon Lord rules.',
    }),
    rulesetSettings: SotdlSettingsSchema.meta({
      description: 'Campaign settings governing SotDL level, insanity, corruption, and diagonals.',
    }),
  })
  .meta({
    title: 'SotdlCampaignSeed',
    description: 'Complete declarative campaign seed configured for the SotDL ruleset.',
  });

export type SotdlCampaignSeed = z.infer<typeof SotdlCampaignSeedSchema>;

/** Campaign seed configured for the Free (`Livre`) ruleset without rules automation. */
export const FreeCampaignSeedSchema = z
  .strictObject({
    ...sharedSeedFields,
    ruleset: z.literal('free').meta({
      description: 'Ruleset discriminator selecting the Free (Livre) ruleset.',
    }),
    rulesetSettings: FreeSettingsSchema.meta({
      description: 'Campaign settings governing Free (Livre) rolls.',
    }),
  })
  .meta({
    title: 'FreeCampaignSeed',
    description: 'Complete declarative campaign seed configured for the Free (Livre) ruleset.',
  });

export type FreeCampaignSeed = z.infer<typeof FreeCampaignSeedSchema>;

/** Complete portable campaign seed uniting ruleset settings and all Content catalogs (S3 spec 8.2, 9). */
export const CampaignSeedSchema = z
  .discriminatedUnion('ruleset', [SotdlCampaignSeedSchema, FreeCampaignSeedSchema])
  .meta({
    title: 'CampaignSeed',
    description:
      'Portable declarative campaign seed containing ruleset settings, effects, actions, items, classes, creatures, and battlemaps.',
  });

export type CampaignSeed = z.infer<typeof CampaignSeedSchema>;
export type CampaignSeedInput = z.input<typeof CampaignSeedSchema>;
