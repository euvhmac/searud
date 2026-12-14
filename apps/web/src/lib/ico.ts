export interface IcoFrame {
  /** Side of the square frame, in px. */
  readonly size: number;
  /** The frame as a PNG `data:` URL, ready for an `<img>`. */
  readonly dataUrl: string;
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47];

/**
 * The frames of an ICO file whose frames are PNGs (what tools/art/build_ui_assets.py writes), from
 * the file as a `data:` URL (an `?inline` import: no request). The design system page uses it to
 * show each size of favicon.ico as it is, since an `<img>` would show only the largest frame.
 * Throws when the bytes are not an ICO or a frame is not a PNG. Sorted by size.
 */
export function readIcoFrames(dataUrl: string): IcoFrame[] {
  const bytes = Uint8Array.from(atob(dataUrl.slice(dataUrl.indexOf(',') + 1)), (char) =>
    char.charCodeAt(0),
  );
  const view = new DataView(bytes.buffer);
  // ICONDIR: reserved (0), type (1 = icon), count. Then 16 bytes per frame (ICONDIRENTRY).
  if (bytes.length < 6 || view.getUint16(0, true) !== 0 || view.getUint16(2, true) !== 1) {
    throw new Error('not an ICO file');
  }
  const frames: IcoFrame[] = [];
  for (let index = 0; index < view.getUint16(4, true); index += 1) {
    const entry = 6 + index * 16;
    const length = view.getUint32(entry + 8, true);
    const offset = view.getUint32(entry + 12, true);
    const png = bytes.subarray(offset, offset + length);
    if (png.length !== length || !PNG_SIGNATURE.every((byte, at) => png[at] === byte)) {
      throw new Error(`frame ${index} of the ICO is not a PNG`);
    }
    frames.push({
      // A width byte of 0 means 256.
      size: view.getUint8(entry) || 256,
      dataUrl: `data:image/png;base64,${btoa(String.fromCharCode(...png))}`,
    });
  }
  return frames.sort((a, b) => a.size - b.size);
}
