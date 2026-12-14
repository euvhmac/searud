import { describe, expect, it } from 'vitest';
import { readIcoFrames } from './ico';

const PNG_HEADER = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** An ICO with one frame per `sizes` item; each frame is the PNG signature plus one marker byte. */
function makeIco(sizes: number[], header = PNG_HEADER): string {
  const frameLength = header.length + 1;
  const bytes: number[] = [0, 0, 1, 0, sizes.length, 0];
  sizes.forEach((size, index) => {
    const offset = 6 + sizes.length * 16 + index * frameLength;
    bytes.push(size === 256 ? 0 : size, size === 256 ? 0 : size, 0, 0, 0, 0, 32, 0);
    bytes.push(frameLength, 0, 0, 0, offset & 0xff, offset >> 8, 0, 0);
  });
  sizes.forEach((size) => {
    bytes.push(...header, size === 256 ? 0 : size);
  });
  return `data:image/x-icon;base64,${btoa(String.fromCharCode(...bytes))}`;
}

describe('readIcoFrames', () => {
  it('returns every frame as a PNG data URL, sorted by size', () => {
    const frames = readIcoFrames(makeIco([48, 16, 32]));

    expect(frames.map((frame) => frame.size)).toEqual([16, 32, 48]);
    for (const frame of frames) {
      expect(frame.dataUrl).toMatch(/^data:image\/png;base64,iVBORw0KGgo/);
    }
  });

  it('keeps the bytes of each frame: the marker byte of the frame of 32 px comes back', () => {
    const [, frame32] = readIcoFrames(makeIco([16, 32, 48]));
    const bytes = atob(frame32?.dataUrl.split(',')[1] ?? '');

    expect(bytes.length).toBe(PNG_HEADER.length + 1);
    expect(bytes.charCodeAt(PNG_HEADER.length)).toBe(32);
  });

  it('reads a width byte of 0 as 256 px', () => {
    expect(readIcoFrames(makeIco([256])).map((frame) => frame.size)).toEqual([256]);
  });

  it('refuses what is not an ICO and frames that are not PNG', () => {
    expect(() => readIcoFrames('data:image/png;base64,iVBORw0KGgo=')).toThrow(/not an ICO/);
    expect(() => readIcoFrames(makeIco([16], [0x28, 0, 0, 0, 0, 0, 0, 0]))).toThrow(/not a PNG/);
  });
});
