import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createAppRouter } from '../router';
import { stubWebSocket } from '../test/fakes';
import { DesignSystemPage } from './DesignSystemPage';

describe('DesignSystemPage', () => {
  it('has one h1 and one region per section, each named by its heading', () => {
    render(<DesignSystemPage />);

    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Design system');
    const regions = screen.getAllByRole('region');
    expect(regions.map((region) => region.getAttribute('aria-labelledby'))).toEqual([
      'cores-title',
      'raridade-title',
      'tipografia-title',
      'fundamentos-title',
      'voz-title',
      'creditos-title',
    ]);
    for (const region of regions) {
      const heading = within(region).getAllByRole('heading', { level: 2 })[0];
      expect(heading?.id).toBe(region.getAttribute('aria-labelledby'));
    }
  });

  it('has an index that links to every section', () => {
    render(<DesignSystemPage />);

    const nav = screen.getByRole('navigation', { name: 'Seções do design system' });
    const hrefs = within(nav)
      .getAllByRole('link')
      .map((link) => link.getAttribute('href'));
    expect(hrefs).toEqual([
      '#cores',
      '#raridade',
      '#tipografia',
      '#fundamentos',
      '#voz',
      '#creditos',
    ]);
    for (const href of hrefs) {
      expect(document.querySelector(href ?? '#none')?.tagName).toBe('SECTION');
    }
  });

  it('shows the hex of --color-ink, read from tokens.css', () => {
    render(<DesignSystemPage />);

    const table = screen.getByRole('table', { name: 'Cores primitivas da bíblia de arte' });
    const row = within(table).getByText('--color-ink').closest('tr') as HTMLElement;
    expect(within(row).getByText('#0e0a08')).toBeTruthy();
    expect(within(row).getByText('tinta')).toBeTruthy();
  });

  it('shows the calculated contrast of each pair, with a seal in text', () => {
    render(<DesignSystemPage />);

    const row = screen
      .getAllByText('--text-body')
      .map((cell) => cell.closest('tr'))
      .find((tr) => tr?.textContent?.includes('--surface-panel') === true);
    expect(row?.textContent).toContain('8,37:1');
    expect(row?.textContent).toContain('passa');
    expect(screen.queryByText('não passa')).toBeNull();
  });

  it('lists the six rarities with their contrast', () => {
    render(<DesignSystemPage />);

    const rarity = screen.getByRole('region', { name: 'Raridade' });
    for (const label of ['Comum', 'Incomum', 'Raro', 'Épico', 'Lendário', 'Mítico']) {
      expect(within(rarity).getByText(label)).toBeTruthy();
    }
  });

  it('starts on the default fonts and swaps them through the selectors', () => {
    const { container } = render(<DesignSystemPage />);
    const page = container.querySelector('.ds-page') as HTMLElement;
    expect(page.dataset.fontDisplay).toBe('grenze-gotisch');
    expect(page.dataset.fontSerif).toBe('alegreya');

    fireEvent.change(screen.getByLabelText('Fonte de título'), { target: { value: 'pirata-one' } });
    fireEvent.change(screen.getByLabelText('Fonte de texto'), { target: { value: 'crimson-pro' } });

    expect(page.dataset.fontDisplay).toBe('pirata-one');
    expect(page.dataset.fontSerif).toBe('crimson-pro');
    expect(page.style.getPropertyValue('--font-display')).toContain('Pirata One');
    expect(page.style.getPropertyValue('--font-serif')).toContain('Crimson Pro Variable');
  });

  it('offers the three candidates of each family and credits the six fonts', () => {
    render(<DesignSystemPage />);

    const title = screen.getByLabelText('Fonte de título');
    expect(
      within(title)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Grenze Gotisch', 'Pirata One', 'UnifrakturCook']);
    const text = screen.getByLabelText('Fonte de texto');
    expect(
      within(text)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Alegreya', 'EB Garamond', 'Crimson Pro']);
    const credits = screen.getByRole('region', { name: 'Créditos' });
    expect(within(credits).getAllByRole('row')).toHaveLength(7);
    expect(credits.textContent).toContain('Open Font License 1.1');
  });

  it('writes the six rules of voice and tone with the right and the wrong example', () => {
    render(<DesignSystemPage />);

    const voice = screen.getByRole('region', { name: 'Voz e tom' });
    expect(within(voice).getAllByRole('heading', { level: 3 })).toHaveLength(6);
    expect(within(voice).getAllByRole('heading', { name: 'Assim' })).toHaveLength(6);
    expect(within(voice).getAllByRole('heading', { name: 'Não assim' })).toHaveLength(6);
  });

  it('warns when the system asks for reduced motion', () => {
    const listeners = new Set<() => void>();
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: true,
      media: query,
      addEventListener: (_type: string, listener: () => void) => void listeners.add(listener),
      removeEventListener: (_type: string, listener: () => void) => void listeners.delete(listener),
    }));

    render(<DesignSystemPage />);

    expect(screen.getByRole('note').textContent).toContain('movimento reduzido');
  });

  it('flips the motion demo with the Animar button', () => {
    const { container } = render(<DesignSystemPage />);
    const balls = container.querySelectorAll<HTMLElement>('.ds-motion-ball');
    expect(balls.length).toBeGreaterThan(0);
    expect([...balls].every((ball) => ball.dataset.on === 'false')).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Animar' }));

    expect([...balls].every((ball) => ball.dataset.on === 'true')).toBe(true);
  });
});

describe('the /design-system route', () => {
  it('renders with no request and no socket, outside the shell of the S0', async () => {
    const sockets = stubWebSocket();
    const fetchSpy = vi.fn<typeof fetch>(async () => {
      throw new Error('the design system page must not call the server');
    });
    vi.stubGlobal('fetch', fetchSpy);
    const router = createAppRouter(createMemoryHistory({ initialEntries: ['/design-system'] }));

    render(<RouterProvider router={router} />);

    expect((await screen.findByRole('heading', { level: 1, name: 'Design system' })).tagName).toBe(
      'H1',
    );
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.queryByText('Searud')).toBeNull();
    expect(document.querySelector('.shell')).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(sockets).toHaveLength(0);
  });
});
