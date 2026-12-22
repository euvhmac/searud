import { z } from '../zod';

/** Allowed origin categories attached to every rule log entry and active effect instance (S3 spec 6.3). */
export const LOG_ORIGIN_KINDS = ['action', 'effect', 'item', 'environment', 'gm'] as const;

export const LogOriginKindSchema = z.enum(LOG_ORIGIN_KINDS).meta({
  title: 'LogOriginKind',
  description:
    'Category of the rule source responsible for an effect or log entry (action, effect, item, environment, or gm).',
});

export type LogOriginKind = z.infer<typeof LogOriginKindSchema>;

/** Structured provenance metadata required on every rule log entry and active effect instance. */
export const LogOriginSchema = z
  .strictObject({
    kind: LogOriginKindSchema.meta({
      description: 'Origin category (action, effect, item, environment, or gm).',
    }),
    id: z.string().trim().min(1).max(128).optional().meta({
      description: 'Optional machine identifier of the originating action, effect, or item.',
    }),
    label: z.string().trim().min(1).max(120).meta({
      description: 'Human-readable pt-BR label cited in the session log (e.g. "sangramento").',
    }),
    sourceActorId: z.string().trim().min(1).max(128).optional().meta({
      description: 'Optional identifier of the actor that caused the action or applied the effect.',
    }),
    sourceActorName: z.string().trim().min(1).max(80).optional().meta({
      description: 'Optional display name of the actor that triggered the origin.',
    }),
  })
  .meta({
    title: 'LogOrigin',
    description:
      'Provenance of a rule effect or log entry so every mechanical change cites its origin in the log.',
  });

export type LogOrigin = z.infer<typeof LogOriginSchema>;
