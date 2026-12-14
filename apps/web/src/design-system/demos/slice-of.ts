import provenance from '../../assets/provenance.json';

/** The `slice` of a piece, as the pipeline measured it: "97 99 80 81" (top right bottom left). */
export function sliceOf(file: string): string {
  const slice = provenance.assets.find((asset) => asset.file === file)?.slice;
  return slice == null ? '' : `${slice.top} ${slice.right} ${slice.bottom} ${slice.left}`;
}
