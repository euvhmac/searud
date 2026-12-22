import { isForbiddenPathSegment } from '../formula';
import { SlugIdSchema } from '../ids';
import { ActiveEffectInstanceSchema } from '../primitives';
import { z } from '../zod';
import { InventoryItemInstanceSchema } from './items';

/** Maximum number of custom numeric stats allowed on a Free (`Livre`) actor sheet. */
export const MAX_FREE_CUSTOM_STATS = 64;

/** Optional HP counter for actors in Free (`Livre`) campaigns (product D8, S3 spec 5.5). */
export const FreeHpSchema = z
  .strictObject({
    current: z.number().int().min(0).max(10000).meta({
      description: 'Current hit points of the actor (0-10000).',
    }),
    max: z.number().int().min(1).max(10000).meta({
      description: 'Maximum hit points of the actor (1-10000).',
    }),
  })
  .superRefine((hp, ctx) => {
    if (hp.current > hp.max) {
      ctx.addIssue({
        code: 'custom',
        path: ['current'],
        message: 'Current HP cannot exceed maximum HP.',
      });
    }
  })
  .meta({
    title: 'FreeHp',
    description: 'Optional current/maximum HP pair for Free (Livre) ruleset actors.',
  });

export type FreeHp = z.infer<typeof FreeHpSchema>;

/** Map of custom numeric stats exposed as `@<stat>` and `@custom.<stat>` in Free (`Livre`) rolls. */
export const FreeCustomStatsSchema = z
  .record(
    SlugIdSchema,
    z.number().finite().min(-100000).max(100000).meta({
      description: 'Finite numeric custom stat value (-100000 to 100000).',
    }),
  )
  .superRefine((stats, ctx) => {
    const keys = Object.keys(stats);
    if (keys.length > MAX_FREE_CUSTOM_STATS) {
      ctx.addIssue({
        code: 'custom',
        message: `customStats cannot exceed ${MAX_FREE_CUSTOM_STATS} entries.`,
      });
    }
    for (const key of keys) {
      if (isForbiddenPathSegment(key) || key === 'custom') {
        ctx.addIssue({
          code: 'custom',
          path: [key],
          message: `Custom stat key "${key}" is reserved and cannot be used.`,
        });
      }
    }
  })
  .meta({
    title: 'FreeCustomStats',
    description:
      'Custom numeric stats keyed by snake_case slug, exposed in formulas as @<stat> and @custom.<stat>.',
  });

export type FreeCustomStats = z.infer<typeof FreeCustomStatsSchema>;

/** Minimal actor sheet for the Free (`Livre`) ruleset without rules automation (product D8, S3 spec 5.5). */
export const FreeActorSheetSchema = z
  .strictObject({
    ruleset: z.literal('free').default('free').meta({
      description: 'Ruleset discriminator fixed to "free".',
    }),
    id: z.string().trim().min(1).max(128).meta({
      description: 'Unique actor identifier within the session or campaign.',
    }),
    name: z.string().trim().min(1).max(80).meta({
      description: 'Human-readable pt-BR actor name displayed in the HUD and log.',
    }),
    kind: z.enum(['character', 'creature']).meta({
      description: 'Whether this actor represents a player character or a creature/NPC.',
    }),
    hp: FreeHpSchema.optional().meta({
      description: 'Optional current/maximum HP pair exposed as @hp and @max_hp when defined.',
    }),
    customStats: FreeCustomStatsSchema.default({}).meta({
      description: 'Free-form numeric stats exposed as @<stat> and @custom.<stat> in formulas.',
    }),
    notes: z.string().trim().max(4000).default('').meta({
      description: 'Free-form notes kept by the player or GM (up to 4000 characters).',
    }),
    inventory: z.array(InventoryItemInstanceSchema).max(100).default([]).meta({
      description: 'Items carried in the actor inventory.',
    }),
    activeEffects: z.array(ActiveEffectInstanceSchema).max(50).default([]).meta({
      description: 'Active effect instances with finite durations tracked on this actor.',
    }),
  })
  .meta({
    title: 'FreeActorSheet',
    description:
      'Minimal actor sheet for the Free (Livre) ruleset supporting custom numeric stats, optional HP, notes, inventory, and effect counters.',
  });

export type FreeActorSheet = z.infer<typeof FreeActorSheetSchema>;
export type FreeActorSheetInput = z.input<typeof FreeActorSheetSchema>;
