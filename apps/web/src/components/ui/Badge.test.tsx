import { render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { describe, expect, it } from 'vitest';
import { BADGE_TONES, Badge } from './Badge';

describe('Badge', () => {
  it('renders a span with neutral tone by default', () => {
    render(<Badge>SotDL</Badge>);

    const badge = screen.getByText('SotDL');
    expect(badge.tagName).toBe('SPAN');
    expect(badge.classList.contains('ui-badge')).toBe(true);
    expect(badge.getAttribute('data-tone')).toBe('neutral');
  });

  it.each(BADGE_TONES)('sets data-tone="%s"', (tone) => {
    render(<Badge tone={tone}>{tone}</Badge>);

    expect(screen.getByText(tone).getAttribute('data-tone')).toBe(tone);
  });

  it('merges custom className and forwards ref and aria attributes', () => {
    const ref = createRef<HTMLSpanElement>();
    render(
      <Badge ref={ref} tone="ember" className="custom-seal" aria-label="3 convites pendentes">
        3
      </Badge>,
    );

    expect(ref.current?.classList.contains('ui-badge')).toBe(true);
    expect(ref.current?.classList.contains('custom-seal')).toBe(true);
    expect(ref.current?.getAttribute('aria-label')).toBe('3 convites pendentes');
  });
});
