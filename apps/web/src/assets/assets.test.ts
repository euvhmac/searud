import { describe, expect, it } from 'vitest';
import provenance from './provenance.json';

// Budget of the optimized images (I2 spec, 2.3). Keep in sync with tools/art/build_ui_assets.py.
const KB = 1024;
const MAX_BYTES: Record<string, number> = {
  ui: 40 * KB,
  icons: 12 * KB,
  brand: 60 * KB,
  scene: 260 * KB,
};
const MAX_BYTES_FILE: Record<string, number> = { 'ui/leather.webp': 60 * KB };
const MAX_SIDE: Record<string, number> = { ui: 768, icons: 128, brand: 1200, scene: 1920 };
const MAX_TOTAL = 1_200_000;

// `?inline` gives every image as a `data:` URL, from which the size in bytes comes out without the
// Node types (the web tsconfig loads only vite/client). The result stays in the test: nothing here
// reaches the build.
const images = import.meta.glob<string>('./**/*.webp', {
  eager: true,
  query: '?inline',
  import: 'default',
});

interface Entry {
  readonly file: string;
  readonly kind: string;
  readonly source?: string;
  readonly sourceSha256?: string;
  readonly prompt?: string;
  readonly model?: string;
  readonly generatedAt?: string;
  readonly approvedAt?: string;
  readonly slice?: {
    top: number;
    right: number;
    bottom: number;
    left: number;
    fill: boolean;
  } | null;
  readonly processing?: { resize?: { width?: number; height?: number } };
}

const entries: readonly Entry[] = provenance.assets;
const fileOf = (path: string) => path.replace(/^\.\//, '');
// An entry for a file that lives in public/ (the favicons) has no file here: it is checked by name.
const isPublic = (entry: Entry) => entry.file.startsWith('../../public/');

function decode(dataUrl: string): Uint8Array {
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
}

const files = Object.entries(images).map(([path, dataUrl]) => {
  const bytes = decode(dataUrl);
  return { file: fileOf(path), bytes };
});

/** The width and height of a lossy, lossless or extended WebP, read from the header. */
function webpSize(bytes: Uint8Array): { width: number; height: number } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = String.fromCharCode(...bytes.slice(12, 16));
  if (tag === 'VP8X') {
    return {
      width: 1 + (bytes[24] ?? 0) + ((bytes[25] ?? 0) << 8) + ((bytes[26] ?? 0) << 16),
      height: 1 + (bytes[27] ?? 0) + ((bytes[28] ?? 0) << 8) + ((bytes[29] ?? 0) << 16),
    };
  }
  if (tag === 'VP8 ') {
    return { width: view.getUint16(26, true) & 0x3fff, height: view.getUint16(28, true) & 0x3fff };
  }
  if (tag === 'VP8L') {
    const bits = view.getUint32(21, true);
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
  }
  throw new Error(`not a WebP: ${tag}`);
}

describe('the optimized images', () => {
  it('finds the images the build is meant to have', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it('has a provenance entry for every image and an image for every entry', () => {
    const onDisk = files.map(({ file }) => file).sort();
    const described = entries
      .filter((entry) => !isPublic(entry))
      .map((entry) => entry.file)
      .sort();
    expect(onDisk).toEqual(described);
    expect(new Set(described).size).toBe(described.length);
  });

  it('keeps each image under the weight of its kind', () => {
    const kinds = new Map(entries.map((entry) => [entry.file, entry.kind]));
    for (const { file, bytes } of files) {
      const kind = kinds.get(file) ?? '';
      const limit = MAX_BYTES_FILE[file] ?? MAX_BYTES[kind];
      expect(limit, `unknown kind for ${file}`).toBeGreaterThan(0);
      expect(bytes.length, file).toBeLessThanOrEqual(limit ?? 0);
    }
  });

  it('keeps the total under 1.2 MB', () => {
    const total = files.reduce((sum, { bytes }) => sum + bytes.length, 0);
    expect(total).toBeLessThanOrEqual(MAX_TOTAL);
  });

  it('keeps each image within the longest side of its kind, as the provenance says', () => {
    const byFile = new Map(entries.map((entry) => [entry.file, entry]));
    for (const { file, bytes } of files) {
      const entry = byFile.get(file);
      const { width, height } = webpSize(bytes);
      expect(Math.max(width, height), file).toBeLessThanOrEqual(MAX_SIDE[entry?.kind ?? ''] ?? 0);
      expect(entry?.processing?.resize?.width, file).toBe(width);
      expect(entry?.processing?.resize?.height, file).toBe(height);
    }
  });
});

describe('the provenance of the images', () => {
  const required = ['source', 'model'] as const;

  it('names the tool and the versions that build the images', () => {
    expect(provenance.pipeline.tool).toBe('tools/art/build_ui_assets.py');
    expect(provenance.pipeline.pillow).toMatch(/^\d+\.\d+\.\d+$/);
    expect(provenance.pipeline.numpy).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it.each(entries.map((entry) => [entry.file, entry] as const))(
    'is complete for %s',
    (_file, entry) => {
      for (const field of required) {
        expect(entry[field], field).toBeTruthy();
      }
      expect(entry.sourceSha256).toMatch(/^[0-9a-f]{64}$/);
      expect(entry.prompt).toMatch(/^docs\/arte\/prompts-i2\/\d{2}-[a-z0-9-]+\.md$/);
      expect(entry.generatedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(entry.approvedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    },
  );

  it('has the four slice values, all positive, on the nine-slice pieces', () => {
    const sliced = entries.filter((entry) => entry.slice != null);
    expect(sliced.length).toBeGreaterThan(0);
    for (const entry of sliced) {
      for (const side of ['top', 'right', 'bottom', 'left'] as const) {
        const value = entry.slice?.[side];
        expect(Number.isInteger(value) && (value ?? 0) > 0, `${entry.file} ${side}`).toBe(true);
      }
    }
  });

  it('never keeps a raw image in the repository', () => {
    for (const { file } of files) {
      expect(file).toMatch(/\.webp$/);
    }
    for (const entry of entries) {
      expect(entry.file).toMatch(/\.webp$/);
    }
  });
});
