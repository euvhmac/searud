import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { contrastRatio, parseHex } from '../../lib/contrast';
import { parseTokens } from '../../lib/tokens';
import tokensCss from '../../styles/tokens.css?raw';
import { Panel } from './Panel';
import panelCss from './Panel.css?raw';

describe('Panel', () => {
  it('renders its children', () => {
    render(<Panel>couro</Panel>);

    expect(screen.getByText('couro').classList.contains('ui-panel')).toBe(true);
  });

  it('keeps the class of the caller', () => {
    render(<Panel className="mine">couro</Panel>);

    const panel = screen.getByText('couro');
    expect(panel.classList.contains('ui-panel')).toBe(true);
    expect(panel.classList.contains('mine')).toBe(true);
  });

  it('is a div, or a section when the caller asks for one', () => {
    const { rerender } = render(<Panel>couro</Panel>);
    expect(screen.getByText('couro').tagName).toBe('DIV');

    rerender(
      <Panel as="section" aria-label="Painel">
        couro
      </Panel>,
    );
    expect(screen.getByRole('region', { name: 'Painel' }).tagName).toBe('SECTION');
  });
});

describe('the veil of the Panel', () => {
  // The brightest pixel of ui/leather.webp, measured on the file (relative luminance 0.0598); the
  // 95th percentile the pipeline recorded in provenance.json (0.0416) is darker, so this is the
  // worst case. The veil is the token Panel.css mixes in, at `--ui-panel-veil`, over the texture;
  // both are read from the CSS, so a lighter veil or a lighter token breaks the test.
  const BRIGHTEST_LEATHER_PIXEL = '#4f433a';

  function veiledBrightestPixel(): string {
    const share = /--ui-panel-veil:\s*(\d+(?:\.\d+)?)%/.exec(panelCss)?.[1];
    if (share === undefined) throw new Error('--ui-panel-veil is missing from Panel.css');
    const token = /--ui-panel-veil-color:\s*color-mix\(in srgb,\s*var\((--[\w-]+)\)/.exec(
      panelCss,
    )?.[1];
    if (token === undefined) throw new Error('--ui-panel-veil-color is missing from Panel.css');
    const veil = Number(share) / 100;
    const ink = parseHex(parseTokens(tokensCss).get(token) ?? '');
    const pixel = parseHex(BRIGHTEST_LEATHER_PIXEL);
    const mixed = pixel.map((channel, index) =>
      Math.round(channel * (1 - veil) + (ink[index] ?? 0) * veil),
    );
    return `#${mixed.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
  }

  it('keeps --text-body at 4.5:1 or more over the brightest pixel of the leather', () => {
    const tokens = parseTokens(tokensCss);
    const ratio = contrastRatio(tokens.get('--text-body') ?? '', veiledBrightestPixel());

    expect(ratio).toBeGreaterThanOrEqual(4.5);
  });

  it('keeps --text-muted at 4.5:1 or more as well, for the quieter text of a panel', () => {
    const tokens = parseTokens(tokensCss);
    const ratio = contrastRatio(tokens.get('--text-muted') ?? '', veiledBrightestPixel());

    expect(ratio).toBeGreaterThanOrEqual(4.5);
  });
});
