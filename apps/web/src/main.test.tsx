import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

describe('web entry point', () => {
  it('mounts the app into #root', async () => {
    document.body.innerHTML = '<div id="root"></div>';
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async () => new Response('{"error":"unauthenticated"}', { status: 401 })),
    );

    await import('./main');

    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('Searud');
    expect(await screen.findByRole('link', { name: 'Entrar com Google' })).toBeTruthy();
  });
});
