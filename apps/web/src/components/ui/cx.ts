/** Joins class names, skipping what is falsy: `cx('ui-panel', isOpen && 'is-open', className)`. */
export function cx(...parts: ReadonlyArray<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}
