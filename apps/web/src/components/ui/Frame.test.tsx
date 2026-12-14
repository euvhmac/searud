import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Frame } from './Frame';

describe('Frame', () => {
  it('renders its children inside the frame', () => {
    render(
      <Frame>
        <p>Dentro da moldura</p>
      </Frame>,
    );

    expect(screen.getByText('Dentro da moldura').closest('.ui-frame')).not.toBeNull();
  });

  it('is a nine-slice piece and keeps the class of the caller', () => {
    const { container } = render(<Frame className="mine">x</Frame>);

    const frame = container.firstElementChild;
    expect(frame?.classList.contains('ui-frame')).toBe(true);
    expect(frame?.classList.contains('ui-nine-slice')).toBe(true);
    expect(frame?.classList.contains('mine')).toBe(true);
  });

  it('names the region by its title, in an h2 by default', () => {
    render(<Frame title="Diário do mestre">texto</Frame>);

    const region = screen.getByRole('region', { name: 'Diário do mestre' });
    const heading = screen.getByRole('heading', { level: 2, name: 'Diário do mestre' });
    expect(region.getAttribute('aria-labelledby')).toBe(heading.id);
    expect(region.contains(heading)).toBe(true);
  });

  it('lets the page choose the level of the heading', () => {
    render(
      <Frame title="Sub" headingLevel={4}>
        texto
      </Frame>,
    );

    expect(screen.getByRole('heading', { level: 4, name: 'Sub' })).toBeTruthy();
    expect(screen.queryByRole('heading', { level: 2 })).toBeNull();
  });

  it('has no heading and no region without a title', () => {
    render(<Frame>só a moldura</Frame>);

    expect(screen.queryByRole('heading')).toBeNull();
    expect(screen.queryByRole('region')).toBeNull();
  });

  it('gives each frame its own heading id', () => {
    render(
      <>
        <Frame title="Um">a</Frame>
        <Frame title="Dois">b</Frame>
      </>,
    );

    const ids = screen.getAllByRole('heading').map((heading) => heading.id);
    expect(new Set(ids).size).toBe(2);
  });

  it('accepts a role from the caller, so a demo does not become a landmark', () => {
    render(
      <Frame role="group" title="Demo">
        x
      </Frame>,
    );

    expect(screen.queryByRole('region')).toBeNull();
    expect(screen.getByRole('group', { name: 'Demo' })).toBeTruthy();
  });
});
