import { z } from '../zod';

/** Supported area shapes over the square battlemap grid (exploration D24, S3 spec 4.1). */
export const AREA_SHAPES = ['square', 'radius'] as const;

export const AreaShapeSchema = z.enum(AREA_SHAPES).meta({
  title: 'AreaShape',
  description: 'Declarative area geometry measured in square grid cells (square or radius).',
});

export type AreaShape = z.infer<typeof AreaShapeSchema>;

/** Closed list of target selector discriminators. */
export const TARGET_SELECTOR_KINDS = ['self', 'target', 'attacker', 'multiple', 'area'] as const;

export const SelfTargetSelectorSchema = z
  .strictObject({
    kind: z.literal('self').meta({
      description: 'Targets the actor executing the action or carrying the triggering effect.',
    }),
  })
  .meta({
    title: 'SelfTargetSelector',
    description: 'Selects the acting actor or the bearer of the triggering effect.',
  });

export const PrimaryTargetSelectorSchema = z
  .strictObject({
    kind: z.literal('target').meta({
      description: 'Targets the primary actor selected when invoking the action.',
    }),
  })
  .meta({
    title: 'PrimaryTargetSelector',
    description: 'Selects the primary target chosen for the action.',
  });

export const AttackerTargetSelectorSchema = z
  .strictObject({
    kind: z.literal('attacker').meta({
      description: 'Targets the actor that dealt damage in a reactive trigger (e.g. on_damaged).',
    }),
  })
  .meta({
    title: 'AttackerTargetSelector',
    description: 'Selects the attacking actor inside reactive triggers such as on_damaged.',
  });

export const MultipleTargetSelectorSchema = z
  .strictObject({
    kind: z.literal('multiple').meta({
      description: 'Targets up to maxTargets explicitly selected actors.',
    }),
    maxTargets: z.number().int().min(1).max(20).meta({
      description: 'Maximum number of distinct targets accepted by the action (1-20).',
    }),
  })
  .meta({
    title: 'MultipleTargetSelector',
    description: 'Selects up to maxTargets explicit target actors.',
  });

export const AreaTargetSelectorSchema = z
  .strictObject({
    kind: z.literal('area').meta({
      description: 'Targets actors inside a declarative area over the square grid.',
    }),
    shape: AreaShapeSchema.meta({
      description: 'Shape of the area on the square grid (square or radius).',
    }),
    sizeSquares: z.number().int().min(1).max(20).meta({
      description: 'Size or radius of the area measured in square grid cells (1-20).',
    }),
  })
  .meta({
    title: 'AreaTargetSelector',
    description: 'Selects actors inside a square or radius area measured in grid cells.',
  });

/** Closed discriminated union of target selectors supported by actions and atomic effects (S3 spec 4.1). */
export const TargetSelectorSchema = z
  .discriminatedUnion('kind', [
    SelfTargetSelectorSchema,
    PrimaryTargetSelectorSchema,
    AttackerTargetSelectorSchema,
    MultipleTargetSelectorSchema,
    AreaTargetSelectorSchema,
  ])
  .meta({
    title: 'TargetSelector',
    description:
      'Closed selector defining which actor(s) an action or atomic effect applies to (self, target, attacker, multiple, or area).',
  });

export type TargetSelector = z.infer<typeof TargetSelectorSchema>;
