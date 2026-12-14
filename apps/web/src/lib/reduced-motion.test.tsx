import { act, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { usePrefersReducedMotion } from './reduced-motion';

/** A `matchMedia` whose answer the test changes, telling the listeners like the browser does. */
function stubMatchMedia(initial: boolean) {
  let matches = initial;
  const listeners = new Set<() => void>();
  const queries: string[] = [];
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => {
      queries.push(query);
      return {
        get matches() {
          return matches;
        },
        media: query,
        addEventListener: (_type: string, listener: () => void) => void listeners.add(listener),
        removeEventListener: (_type: string, listener: () => void) =>
          void listeners.delete(listener),
      };
    }),
  );
  return {
    queries,
    listeners,
    set(next: boolean) {
      matches = next;
      for (const listener of listeners) listener();
    },
  };
}

function Probe() {
  return <p>{usePrefersReducedMotion() ? 'reduced' : 'full'}</p>;
}

describe('usePrefersReducedMotion', () => {
  it('is false when the system does not ask for reduced motion', () => {
    const media = stubMatchMedia(false);

    render(<Probe />);

    expect(screen.getByText('full')).toBeTruthy();
    expect(media.queries).toContain('(prefers-reduced-motion: reduce)');
  });

  it('is true when the system asks for it', () => {
    stubMatchMedia(true);

    render(<Probe />);

    expect(screen.getByText('reduced')).toBeTruthy();
  });

  it('follows the preference when it changes, and stops listening on unmount', () => {
    const media = stubMatchMedia(false);
    const { unmount } = render(<Probe />);
    expect(screen.getByText('full')).toBeTruthy();

    act(() => media.set(true));
    expect(screen.getByText('reduced')).toBeTruthy();

    act(() => media.set(false));
    expect(screen.getByText('full')).toBeTruthy();

    unmount();
    expect(media.listeners.size).toBe(0);
  });

  it('is false where matchMedia does not exist', () => {
    vi.stubGlobal('matchMedia', undefined);

    render(<Probe />);

    expect(screen.getByText('full')).toBeTruthy();
  });
});
