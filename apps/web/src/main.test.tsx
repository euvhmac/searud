import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

describe('web entry point', () => {
  it('mounts the app into #root', async () => {
    document.body.innerHTML = '<div id="root"></div>';

    await import('./main');

    const heading = await screen.findByText('Searud');
    expect(heading.tagName).toBe('H1');
  });
});
