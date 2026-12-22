import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  buildContentJsonSchemas,
  CONTENT_JSON_SCHEMA_BASE_ID,
  CONTENT_JSON_SCHEMA_NAMES,
  serializeContentJsonSchema,
} from './json-schema';

const currentDir = dirname(fileURLToPath(import.meta.url));
const schemasDir = resolve(currentDir, '..', '..', '..', 'docs', 'schemas', 'v1');

describe('Content JSON Schemas Draft 2020-12 (S3 spec 8.2, A11, DP-12)', () => {
  const generatedSchemas = buildContentJsonSchemas();

  it('generates all 7 canonical Draft 2020-12 JSON Schemas', () => {
    expect(Object.keys(generatedSchemas)).toEqual([...CONTENT_JSON_SCHEMA_NAMES]);
    for (const name of CONTENT_JSON_SCHEMA_NAMES) {
      const schema = generatedSchemas[name];
      expect(schema.$schema).toBe('https://json-schema.org/draft/2020-12/schema');
      expect(schema.$id).toBe(`${CONTENT_JSON_SCHEMA_BASE_ID}/${name}.schema.json`);
      expect(typeof schema.title).toBe('string');
      expect(typeof schema.description).toBe('string');
    }
  });

  it('keeps docs/schemas/v1/*.schema.json synchronized byte-for-byte with buildContentJsonSchemas()', () => {
    for (const name of CONTENT_JSON_SCHEMA_NAMES) {
      const filePath = resolve(schemasDir, `${name}.schema.json`);
      expect(existsSync(filePath), `Expected schema file at ${filePath}`).toBe(true);

      const rawOnDisk = readFileSync(filePath, 'utf8').replace(/\r\n/g, '\n');
      const parsedOnDisk = JSON.parse(rawOnDisk) as Record<string, unknown>;

      // Semantic equality guarantees structure matches even across formatting checks.
      expect(parsedOnDisk).toEqual(generatedSchemas[name]);
      // Exact serialized equality guarantees the committed file matches `export-json-schemas.mjs`.
      expect(rawOnDisk).toBe(serializeContentJsonSchema(generatedSchemas[name]));
    }
  });
});
