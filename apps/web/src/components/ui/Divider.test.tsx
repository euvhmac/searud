import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Divider } from './Divider';

describe('Divider', () => {
  it('is a native hr with the class of the piece', () => {
    const { container } = render(<Divider />);

    const divider = container.querySelector('hr');
    expect(divider?.classList.contains('ui-divider')).toBe(true);
  });

  it('keeps the class of the caller', () => {
    const { container } = render(<Divider className="mine" />);

    expect(container.querySelector('hr')?.classList.contains('mine')).toBe(true);
  });
});
