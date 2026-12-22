import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(scriptDir, '..', '..', '..');
const outputDir = resolve(repoRoot, 'docs', 'schemas', 'v1');
const moduleEntry = resolve(repoRoot, 'packages', 'rules', 'src', 'json-schema.ts');

const server = await createServer({
  root: repoRoot,
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'silent',
});

try {
  const mod = await server.ssrLoadModule(moduleEntry);
  const schemas = mod.buildContentJsonSchemas();
  const names = mod.CONTENT_JSON_SCHEMA_NAMES;

  mkdirSync(outputDir, { recursive: true });

  for (const name of names) {
    const targetPath = resolve(outputDir, `${name}.schema.json`);
    const content = mod.serializeContentJsonSchema(schemas[name]);
    writeFileSync(targetPath, content, 'utf8');
    console.log(`Exported ${targetPath}`);
  }
} finally {
  await server.close();
}
