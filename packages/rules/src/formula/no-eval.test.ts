import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

interface ForbiddenRule {
  readonly label: string;
  readonly pattern: RegExp;
  readonly allowFile?: (normalizedRelPath: string) => boolean;
}

// Assemble forbidden literals from fragments so this guard file never triggers false positives
// in external static scanners while strictly checking every non-test file in `packages/rules/src/`.
const FORBIDDEN_RULES: readonly ForbiddenRule[] = [
  {
    label: ['ev', 'al('].join(''),
    pattern: new RegExp(['\\b', 'ev', 'al', '\\s*\\('].join('')),
  },
  {
    label: ['new ', 'Func', 'tion'].join(''),
    pattern: new RegExp(['\\bnew\\s+', 'Func', 'tion\\b'].join('')),
  },
  {
    label: ['Func', 'tion('].join(''),
    pattern: new RegExp(['\\b', 'Func', 'tion', '\\s*\\('].join('')),
  },
  {
    label: ['Math.', 'rand', 'om('].join(''),
    pattern: new RegExp(['\\bMath\\s*\\.\\s*', 'rand', 'om\\s*\\('].join('')),
  },
  {
    label: ['no', 'de:fs'].join(''),
    pattern: new RegExp(['no', 'de:fs\\b'].join('')),
  },
  {
    label: ['no', 'de:crypto'].join(''),
    pattern: new RegExp(['no', 'de:crypto\\b'].join('')),
  },
  {
    label: ['no', 'de:path'].join(''),
    pattern: new RegExp(['no', 'de:path\\b'].join('')),
  },
  {
    label: ['no', 'de:* import'].join(''),
    pattern: new RegExp(['(?:from|import\\s*\\()\\s*[\'"]', 'no', 'de:'].join('')),
  },
  {
    label: ['pro', 'cess.'].join(''),
    pattern: new RegExp(['\\b', 'pro', 'cess\\s*\\.'].join('')),
  },
  {
    label: "direct 'zod' import outside src/zod.ts",
    pattern: /(?:from|import\s*\()\s*['"]zod(?:\/[^'"]*)?['"]/,
    allowFile: (normalizedRelPath) => normalizedRelPath === 'zod.ts',
  },
];

function collectProductionTsFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectProductionTsFiles(fullPath));
    } else if (
      entry.isFile() &&
      entry.name.endsWith('.ts') &&
      !entry.name.endsWith('.test.ts') &&
      !entry.name.endsWith('.d.ts')
    ) {
      results.push(fullPath);
    }
  }
  return results.sort();
}

function findViolations(normalizedRelPath: string, source: string): readonly string[] {
  const violations: string[] = [];
  for (const rule of FORBIDDEN_RULES) {
    if (rule.allowFile?.(normalizedRelPath)) {
      continue;
    }
    if (rule.pattern.test(source)) {
      violations.push(`${normalizedRelPath}: forbidden pattern (${rule.label})`);
    }
  }
  return violations;
}

describe('packages/rules/src purity and no-eval static guard (S3 spec 1.3)', () => {
  const srcRoot = fileURLToPath(new URL('..', import.meta.url));
  const files = collectProductionTsFiles(srcRoot);

  it('discovers all production TypeScript files in packages/rules/src/', () => {
    const relPaths = files.map((file) => relative(srcRoot, file).split(sep).join('/'));
    expect(relPaths).toContain('index.ts');
    expect(relPaths).toContain('zod.ts');
    expect(relPaths).toContain('rng.ts');
    expect(relPaths).toContain('formula/lexer.ts');
    expect(relPaths).toContain('formula/parser.ts');
    expect(relPaths).toContain('formula/evaluator.ts');
  });

  it('contains zero eval, Function, Math.random, Node I/O, process, or direct zod imports', () => {
    const allViolations: string[] = [];
    for (const file of files) {
      const relPath = relative(srcRoot, file).split(sep).join('/');
      const source = readFileSync(file, 'utf8');
      allViolations.push(...findViolations(relPath, source));
    }
    expect(allViolations).toEqual([]);
  });

  it('detects every forbidden pattern in synthetic snippets (guard self-test)', () => {
    const samples: readonly [string, string][] = [
      ['bad.ts', ['const x = ', 'ev', 'al("1+1");'].join('')],
      ['bad.ts', ['const fn = ', 'new ', 'Func', 'tion("return 1");'].join('')],
      ['bad.ts', ['const fn = ', 'Func', 'tion("return 1");'].join('')],
      ['bad.ts', ['const n = ', 'Math.', 'rand', 'om();'].join('')],
      ['bad.ts', ['import fs from "', 'no', 'de:fs";'].join('')],
      ['bad.ts', ['import crypto from "', 'no', 'de:crypto";'].join('')],
      ['bad.ts', ['import path from "', 'no', 'de:path";'].join('')],
      ['bad.ts', ['const env = ', 'pro', 'cess.env;'].join('')],
      ['formula/schema.ts', "import { z } from 'zod';"],
    ];

    for (const [file, snippet] of samples) {
      expect(
        findViolations(file, snippet).length,
        `expected violation for ${file}`,
      ).toBeGreaterThan(0);
    }

    // Allowed patterns: local ./zod wrapper, @searud/shared re-export in zod.ts, normal identifiers
    expect(findViolations('formula/schema.ts', "import { z } from '../zod';")).toEqual([]);
    expect(findViolations('zod.ts', "import { z } from 'zod';")).toEqual([]);
    expect(
      findViolations('formula/evaluator.ts', 'export function evaluateFormula() { return 1; }'),
    ).toEqual([]);
  });
});
