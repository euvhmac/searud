import { describe, expect, it } from 'vitest';
import indexHtml from '../index.html?raw';
import { parseTokens } from './lib/tokens';
import tokensCss from './styles/tokens.css?raw';

// The files of public/, by name: Vite copies them to the root of the build as they are.
const publicFiles = Object.keys(import.meta.glob('../public/*')).map((path) =>
  path.replace('../public/', ''),
);

const page = new DOMParser().parseFromString(indexHtml, 'text/html');

describe('the head of index.html (I2 spec, 8)', () => {
  it('links the favicon, for any size, and the apple touch icon', () => {
    const icon = page.querySelector('link[rel="icon"]');
    const touch = page.querySelector('link[rel="apple-touch-icon"]');

    expect(icon?.getAttribute('href')).toBe('/favicon.ico');
    expect(icon?.getAttribute('sizes')).toBe('any');
    expect(touch?.getAttribute('href')).toBe('/apple-touch-icon.png');
  });

  it('has no other icon, in particular not the empty data: icon of the S0', () => {
    const hrefs = [...page.querySelectorAll('link[rel~="icon"], link[rel="apple-touch-icon"]')].map(
      (link) => link.getAttribute('href'),
    );

    expect(hrefs).toEqual(['/favicon.ico', '/apple-touch-icon.png']);
    expect(indexHtml).not.toContain('data:,');
  });

  it('points at files that exist in public/', () => {
    for (const link of page.querySelectorAll('link[rel~="icon"], link[rel="apple-touch-icon"]')) {
      const name = link.getAttribute('href')?.replace(/^\//, '') ?? '';
      expect(publicFiles, name).toContain(name);
    }
  });

  it('sets the theme color to the ink of the page, --color-ink', () => {
    const themeColor = page.querySelector('meta[name="theme-color"]');

    expect(themeColor?.getAttribute('content')).toBe(parseTokens(tokensCss).get('--color-ink'));
  });
});
