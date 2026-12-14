import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createAppRouter } from '../../router';
import { stubReducedMotion } from '../../test/media';
import { TitleScreen } from './TitleScreen';

describe('TitleScreen', () => {
  it('has one h1 that says "Searud", and the wordmark beside it is decoration', () => {
    stubReducedMotion(true);
    render(<TitleScreen />);

    const heading = screen.getByRole('heading', { level: 1 });
    expect(heading.textContent).toBe('Searud');
    expect(heading.querySelector('.visually-hidden')?.textContent).toBe('Searud');
    const wordmark = heading.querySelector('img');
    expect(wordmark?.getAttribute('alt')).toBe('');
    expect(wordmark?.getAttribute('src')).toMatch(/wordmark.*\.webp$/);
    // Decorative images are out of the accessibility tree: no "img" is left to announce.
    expect(screen.queryAllByRole('img')).toHaveLength(0);
  });

  it('is the main landmark of the page and holds the menu it is given', () => {
    stubReducedMotion(true);
    render(
      <TitleScreen>
        <button type="button">Entrar</button>
      </TitleScreen>,
    );

    const main = screen.getByRole('main');
    expect(main.querySelector('.title-scene')).not.toBeNull();
    expect(main.querySelector('.title-menu')?.textContent).toBe('Entrar');
  });

  it('is only a picture in the preview: no main, no heading, nothing else to read', () => {
    stubReducedMotion(true);
    const { container } = render(<TitleScreen preview />);

    expect(screen.queryByRole('main')).toBeNull();
    expect(screen.queryByRole('heading')).toBeNull();
    expect(container.textContent).toBe('');
    expect(container.querySelector('.title-screen')?.getAttribute('data-preview')).toBe('');
  });
});

describe('the title screen while the loader fails', () => {
  it('shows the scene, the way out and the retry, never a blank screen', async () => {
    stubReducedMotion(true);
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async () => new Response('{}', { status: 500 })),
    );
    const router = createAppRouter(createMemoryHistory({ initialEntries: ['/'] }));

    const { container } = render(<RouterProvider router={router} />);

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Não foi possível falar com o servidor.',
    );
    expect(container.querySelector('.title-scene')).not.toBeNull();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Searud');
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeTruthy();
    // Retrying runs the loader again and, in this test, it fails again.
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(container.querySelector('.title-scene')).not.toBeNull();
  });
});
