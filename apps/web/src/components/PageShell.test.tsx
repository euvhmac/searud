import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createAppRouter } from '../router';
import { PageShell } from './PageShell';

describe('PageShell', () => {
  it('keeps a single h1 that says "Searud", with the wordmark as decoration', () => {
    const { container } = render(
      <PageShell>
        <p>Texto</p>
      </PageShell>,
    );

    const heading = screen.getByRole('heading', { level: 1 });
    expect(heading.textContent).toBe('Searud');
    expect(heading.querySelector('img')?.getAttribute('alt')).toBe('');
    expect(screen.getByRole('main')).toBeTruthy();
    expect(container.querySelector('.ui-frame')?.textContent).toBe('Texto');
  });

  it('names the frame by its title, and has no heading in it without one', () => {
    const { rerender } = render(
      <PageShell title="Política de privacidade">
        <p>Texto</p>
      </PageShell>,
    );
    expect(screen.getByRole('heading', { level: 2, name: 'Política de privacidade' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Política de privacidade' })).toBeTruthy();

    rerender(
      <PageShell>
        <p>Texto</p>
      </PageShell>,
    );
    expect(screen.queryByRole('heading', { level: 2 })).toBeNull();
  });
});

describe('the pages that wear the PageShell', () => {
  it('keeps the h1 on /privacidade', async () => {
    const router = createAppRouter(createMemoryHistory({ initialEntries: ['/privacidade'] }));

    render(<RouterProvider router={router} />);

    await screen.findByRole('heading', { level: 2, name: 'Política de privacidade' });
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Searud');
  });

  it('keeps the h1 on "Página não encontrada", and the link goes back to the title screen', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async () => new Response('{}', { status: 401 })),
    );
    const router = createAppRouter(createMemoryHistory({ initialEntries: ['/nada-aqui'] }));

    render(<RouterProvider router={router} />);

    await screen.findByText('Página não encontrada.');
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Searud');
    const link = screen.getByRole('link', { name: 'Voltar ao início' });
    expect(link.getAttribute('href')).toBe('/');
    // A route link: the router navigates, the page is not loaded again.
    fireEvent.click(link);
    expect(await screen.findByRole('link', { name: 'Entrar com Google' })).toBeTruthy();
  });
});
