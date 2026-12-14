import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ICON_NAMES, ICON_SIZES, Icon } from './Icon';

describe('Icon', () => {
  it('is decoration without a label: no alternative text and hidden from assistive technology', () => {
    const { container } = render(<Icon name="bell" />);

    const image = container.querySelector('img');
    expect(image?.getAttribute('alt')).toBe('');
    expect(image?.getAttribute('aria-hidden')).toBe('true');
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('is an image with a name when it has a label', () => {
    render(<Icon name="door" label="Sair" />);

    const image = screen.getByRole('img', { name: 'Sair' });
    expect(image.getAttribute('alt')).toBe('Sair');
    expect(image.getAttribute('aria-hidden')).toBeNull();
  });

  it('draws the file of the name it was given, at the size it was given', () => {
    render(<Icon name="gear" size={48} label="Opções" />);

    const image = screen.getByRole('img', { name: 'Opções' });
    expect(image.getAttribute('src')).toMatch(/gear.*\.webp$/);
    expect(image.getAttribute('width')).toBe('48');
    expect(image.getAttribute('height')).toBe('48');
  });

  it('is 32 px by default and keeps the class of the caller', () => {
    const { container } = render(<Icon name="mask" className="mine" />);

    const image = container.querySelector('img');
    expect(image?.getAttribute('width')).toBe('32');
    expect(image?.classList.contains('ui-icon')).toBe(true);
    expect(image?.classList.contains('mine')).toBe(true);
  });

  it('has the eight icons, named by the object, each with a file of its own', () => {
    expect([...ICON_NAMES]).toEqual([
      'gear',
      'bell',
      'door',
      'books',
      'letter',
      'mask',
      'candle',
      'arrow',
    ]);
    expect([...ICON_SIZES]).toEqual([24, 32, 48]);
    const sources = ICON_NAMES.map((name) => {
      const { container } = render(<Icon name={name} />);
      return container.querySelector('img')?.getAttribute('src');
    });
    expect(new Set(sources).size).toBe(8);
  });
});
