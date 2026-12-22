import { z } from '../zod';

/** Closed set of lifecycle and reactive events that can trigger an effect's atomic actions (S3 spec 4.2). */
export const TRIGGER_EVENTS = [
  'on_apply',
  'on_turn_start',
  'on_turn_end',
  'on_hit',
  'on_miss',
  'on_damaged',
  'on_expire',
] as const;

export const TriggerEventSchema = z.enum(TRIGGER_EVENTS).meta({
  title: 'TriggerEvent',
  description:
    'Closed lifecycle or reactive event on which an active effect executes its triggered atomic effects.',
});

export type TriggerEvent = z.infer<typeof TriggerEventSchema>;
