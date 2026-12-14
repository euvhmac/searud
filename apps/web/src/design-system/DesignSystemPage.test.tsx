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
      'marca-title',
      'cores-title',
      'raridade-title',
      'tipografia-title',
      'fundamentos-title',
      'componentes-title',
      'icones-title',
      'tela-inicial-title',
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
      '#marca',
      '#cores',
      '#raridade',
      '#tipografia',
      '#fundamentos',
      '#componentes',
      '#icones',
      '#tela-inicial',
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

    // The table of the colors: the slots and tooltips below it write the same names.
    const rarity = within(screen.getByRole('region', { name: 'Raridade' })).getByRole('table');
    for (const label of ['Comum', 'Incomum', 'Raro', 'Épico', 'Lendário', 'Mítico']) {
      expect(within(rarity).getByText(label)).toBeTruthy();
    }
  });

  it('shows the two chosen fonts, with no selector to swap them', () => {
    const { container } = render(<DesignSystemPage />);

    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.queryByLabelText('Fonte de título')).toBeNull();
    expect(screen.queryByLabelText('Fonte de texto')).toBeNull();
    const typography = screen.getByRole('region', { name: 'Tipografia' });
    const cards = within(typography).getAllByRole('article');
    expect(
      cards.map((card) => within(card).getByRole('heading', { level: 4 }).textContent),
    ).toEqual(['Pirata One', 'Crimson Pro']);
    expect(cards.map((card) => card.getAttribute('data-role'))).toEqual(['display', 'serif']);
    // The page no longer overrides the font tokens: both fonts come from tokens.css.
    const page = container.querySelector('.ds-page') as HTMLElement;
    expect(page.getAttribute('style')).toBeNull();
  });

  it('credits the two chosen fonts, with their authors and the OFL', () => {
    render(<DesignSystemPage />);

    const credits = screen.getByRole('region', { name: 'Créditos' });
    const rows = within(credits).getAllByRole('row');
    expect(rows).toHaveLength(3);
    expect(rows[1]?.textContent).toContain('Pirata One');
    expect(rows[1]?.textContent).toContain('Rodrigo Fuenzalida e Nicolas Massi');
    expect(rows[2]?.textContent).toContain('Crimson Pro');
    expect(rows[2]?.textContent).toContain('Fonthausen');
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

describe('the brand and the image credits', () => {
  it('shows the three brand pieces with a text alternative and the four rules of use', () => {
    render(<DesignSystemPage />);

    const brand = screen.getByRole('region', { name: 'Marca' });
    const images = within(brand).getAllByRole('img');
    expect(images).toHaveLength(3);
    for (const image of images) {
      expect(image.getAttribute('alt')?.length ?? 0).toBeGreaterThan(10);
      expect(image.getAttribute('src')).toMatch(/\.webp$/);
    }
    expect(within(brand).getByRole('heading', { name: 'Regras de uso' })).toBeTruthy();
    expect(within(brand).getAllByRole('listitem')).toHaveLength(4);
    expect(brand.textContent).toContain('160 px');
  });

  it('shows each frame of favicon.ico, 16, 32 and 48 px, and the 180 px apple touch icon', () => {
    render(<DesignSystemPage />);

    const brand = screen.getByRole('region', { name: 'Marca' });
    expect(within(brand).getByRole('heading', { name: 'Favicon e ícone do app' })).toBeTruthy();
    const captions = [...brand.querySelectorAll('.ds-favicon-figure figcaption')].map(
      (caption) => caption.textContent,
    );
    expect(captions).toEqual([
      'favicon.ico · 16 px',
      'favicon.ico · 32 px',
      'favicon.ico · 48 px',
      'apple-touch-icon.png · 180 px',
      '16 px a 800%',
      '32 px a 800%',
      '48 px a 800%',
    ]);
    // The frames come out of the ICO itself, one PNG each, on the dark and on the light tab.
    const frames = [...brand.querySelectorAll<HTMLImageElement>('.ds-favicon-tab img')];
    expect(frames).toHaveLength(12);
    for (const frame of frames) {
      expect(frame.getAttribute('src')).toMatch(/^data:image\/png;base64,/);
    }
    const zoomed = [...brand.querySelectorAll<HTMLImageElement>('.ds-favicon-zoom')];
    expect(zoomed.map((frame) => frame.getAttribute('width'))).toEqual([
      '128',
      '128',
      '256',
      '256',
      '384',
      '384',
    ]);
    expect(brand.querySelector('img[src="/apple-touch-icon.png"]')).toBeTruthy();
  });

  it('credits every raw image with its model and date and links to provenance.json', () => {
    render(<DesignSystemPage />);

    const credits = screen.getByRole('region', { name: 'Créditos' });
    const link = within(credits).getByRole('link', { name: 'provenance.json' });
    expect(link.getAttribute('href')).toBe(
      'https://github.com/euvhmac/searud/blob/main/apps/web/src/assets/provenance.json',
    );
    expect(credits.textContent).toContain('botao-estados.png · Gemini, 2026-12-13');
    expect(credits.textContent).toContain('ui/button-hover.webp');
    expect(credits.textContent).toContain('brand/wordmark.webp');
  });

  it('lists the browser icons by their place in the repository, not by a relative path', () => {
    render(<DesignSystemPage />);

    const credits = screen.getByRole('region', { name: 'Créditos' });
    expect(credits.textContent).toContain('logo-emblema-2.png · Gemini');
    expect(credits.textContent).toContain('public/favicon.ico, public/apple-touch-icon.png');
    expect(credits.textContent).not.toContain('../');
  });
});

describe('the components and the icons', () => {
  it('shows each component under a heading of its own', () => {
    render(<DesignSystemPage />);

    const components = screen.getByRole('region', { name: 'Componentes' });
    const headings = within(components)
      .getAllByRole('heading', { level: 3 })
      .map((heading) => heading.textContent);
    expect(headings).toEqual([
      'Frame',
      'Panel',
      'Button e LinkButton',
      'Divider',
      'Icon',
      'Bar',
      'Orb',
      'TextField',
      'Notification',
      'Tooltip',
      'ItemSlot',
      'Modal',
      'Badge',
      'TextArea',
      'Toggle',
      'RangeSlider',
      'ChoiceCard',
    ]);
  });

  it('shows the frame, the panel and the buttons in three sizes, with the real components', () => {
    const { container } = render(<DesignSystemPage />);

    const components = screen.getByRole('region', { name: 'Componentes' });
    expect(components.querySelectorAll('.ui-frame').length).toBeGreaterThanOrEqual(4);
    expect(components.querySelectorAll('.ui-panel').length).toBeGreaterThanOrEqual(3);
    expect(components.querySelectorAll('.ui-divider').length).toBeGreaterThanOrEqual(2);
    for (const size of ['min', 'medium', 'wide']) {
      expect(container.querySelector(`.ui-frame.ds-size-${size}`), `frame ${size}`).not.toBeNull();
    }
    for (const size of ['min', 'wide']) {
      expect(
        container.querySelector(`.ui-button.ds-size-${size}`),
        `button ${size}`,
      ).not.toBeNull();
    }
  });

  it('shows the four states of the button, three of them forced, and a disabled one', () => {
    render(<DesignSystemPage />);

    const components = screen.getByRole('region', { name: 'Componentes' });
    const forced = [...components.querySelectorAll<HTMLElement>('.ui-button[data-state]')].map(
      (button) => button.dataset.state,
    );
    expect(forced).toEqual(['hover', 'pressed', 'focus']);
    const disabled = within(components)
      .getAllByRole('button')
      .filter((button) => (button as HTMLButtonElement).disabled);
    expect(disabled).toHaveLength(1);
  });

  it('keeps the demo frames out of the landmarks of the page', () => {
    render(<DesignSystemPage />);

    const components = screen.getByRole('region', { name: 'Componentes' });
    expect(within(components).queryAllByRole('region')).toEqual([]);
  });

  it('changes the test background of the Componentes section with the selector', () => {
    render(<DesignSystemPage />);

    const components = screen.getByRole('region', { name: 'Componentes' });
    const stages = () => [...components.querySelectorAll<HTMLElement>('.ds-stage')];
    expect(stages().every((stage) => stage.dataset.backdrop === 'dark')).toBe(true);

    fireEvent.click(within(components).getByRole('radio', { name: 'Claro' }));
    expect(stages().every((stage) => stage.dataset.backdrop === 'light')).toBe(true);

    fireEvent.click(within(components).getByRole('radio', { name: 'Xadrez' }));
    expect(stages().every((stage) => stage.dataset.backdrop === 'checker')).toBe(true);
    // The other section keeps its own choice.
    const icons = screen.getByRole('region', { name: 'Ícones' });
    expect(icons.querySelector<HTMLElement>('.ds-stage')?.dataset.backdrop).toBe('dark');
  });

  it('lists the eight icons by name, each in the three sizes', () => {
    render(<DesignSystemPage />);

    const icons = screen.getByRole('region', { name: 'Ícones' });
    const cards = within(icons).getAllByRole('listitem');
    expect(cards.map((card) => card.querySelector('code')?.textContent)).toEqual([
      'gear',
      'bell',
      'door',
      'books',
      'letter',
      'mask',
      'candle',
      'arrow',
    ]);
    for (const card of cards) {
      const sizes = [...card.querySelectorAll('img')].map((image) => image.getAttribute('width'));
      expect(sizes).toEqual(['24', '32', '48']);
    }
  });
});

describe('the Tela inicial section', () => {
  it('links to the real title screen and shows the signed-in one only on request', () => {
    const sockets = stubWebSocket();
    const fetchSpy = vi.fn<typeof fetch>(async () => {
      throw new Error('the design system page must not call the server');
    });
    vi.stubGlobal('fetch', fetchSpy);
    render(<DesignSystemPage />);

    const section = screen.getByRole('region', { name: 'Tela inicial' });
    expect(within(section).getByRole('link', { name: 'página inicial' }).getAttribute('href')).toBe(
      '/',
    );
    expect(section.querySelector('.title-screen')).toBeNull();
    const toggle = within(section).getByRole('button', { name: 'Mostrar o estado logado' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(toggle);

    const preview = section.querySelector('.title-screen');
    expect(preview?.getAttribute('data-preview')).toBe('');
    expect(preview?.textContent).toContain('Olá, Baldo');
    expect(preview?.textContent).toContain('Conectado');
    expect(preview?.textContent).toContain('Sair');
    // A picture of the screen: nothing in it takes focus or answers a click, and the page keeps
    // its single h1 (the preview has no heading of its own).
    expect(preview?.closest('[inert]')).not.toBeNull();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(
      within(section)
        .getByRole('button', { name: 'Esconder o estado logado' })
        .getAttribute('aria-expanded'),
    ).toBe('true');
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(sockets).toHaveLength(0);

    fireEvent.click(within(section).getByRole('button', { name: 'Esconder o estado logado' }));
    expect(section.querySelector('.title-screen')).toBeNull();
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
