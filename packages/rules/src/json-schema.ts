import { ActionDefinitionSchema, EffectDefinitionSchema } from './primitives';
import { BattlemapDefinitionSchema, CampaignSeedSchema } from './schemas';
import { ItemDefinitionSchema, SotdlClassSchema, SotdlCreatureSchema } from './sheets';
import { z } from './zod';

/** Canonical JSON Schema Draft 2020-12 document names published under `docs/schemas/v1/`. */
export const CONTENT_JSON_SCHEMA_NAMES = [
  'effect',
  'action',
  'item',
  'character-class',
  'creature',
  'battlemap',
  'campaign-seed',
] as const;

export type ContentJsonSchemaName = (typeof CONTENT_JSON_SCHEMA_NAMES)[number];

/** Base `$id` URI for v1 Searud Content JSON Schemas. */
export const CONTENT_JSON_SCHEMA_BASE_ID = 'https://searud.vhmac.com/schemas/v1';

/** Plain JSON Schema Draft 2020-12 document returned by `buildContentJsonSchemas()`. */
export type JsonSchemaDocument = Readonly<Record<string, unknown>>;

const CONTENT_SCHEMA_MAP: Readonly<Record<ContentJsonSchemaName, z.ZodType>> = Object.freeze({
  effect: EffectDefinitionSchema,
  action: ActionDefinitionSchema,
  item: ItemDefinitionSchema,
  'character-class': SotdlClassSchema,
  creature: SotdlCreatureSchema,
  battlemap: BattlemapDefinitionSchema,
  'campaign-seed': CampaignSeedSchema,
});

function buildSingleJsonSchema(name: ContentJsonSchemaName, schema: z.ZodType): JsonSchemaDocument {
  const generated = z.toJSONSchema(schema, {
    target: 'draft-2020-12',
    io: 'input',
    reused: 'ref',
  }) as Record<string, unknown>;
  const { $schema, ...rest } = generated;
  return Object.freeze({
    $schema: typeof $schema === 'string' ? $schema : 'https://json-schema.org/draft/2020-12/schema',
    $id: `${CONTENT_JSON_SCHEMA_BASE_ID}/${name}.schema.json`,
    ...rest,
  });
}

/**
 * Purely generates all seven canonical Draft 2020-12 JSON Schema documents from the jitless Zod 4
 * Content schemas without performing any filesystem I/O (S3 spec 8.2, DP-12).
 */
export function buildContentJsonSchemas(): Readonly<
  Record<ContentJsonSchemaName, JsonSchemaDocument>
> {
  const schemas = {} as Record<ContentJsonSchemaName, JsonSchemaDocument>;
  for (const name of CONTENT_JSON_SCHEMA_NAMES) {
    schemas[name] = buildSingleJsonSchema(name, CONTENT_SCHEMA_MAP[name]);
  }
  return Object.freeze(schemas);
}

/** Deterministic UTF-8 / LF serializer used when writing and comparing `docs/schemas/v1/*.schema.json`. */
export function serializeContentJsonSchema(document: JsonSchemaDocument): string {
  return `${JSON.stringify(document, null, 2)}\n`;
}
