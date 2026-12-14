import { vi } from 'vitest';

/**
 * Replaces `matchMedia` with one that answers `matches` for every query, which is enough for the
 * one query the code asks (`prefers-reduced-motion`). Undone by `vi.unstubAllGlobals()`, which
 * test/setup.ts runs after every test.
 */
export function stubReducedMotion(matches: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}
