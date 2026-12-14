import { fireEvent, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { TextArea } from './TextArea';

describe('TextArea', () => {
  it('renders a textarea named by its linked label', () => {
    render(<TextArea label="Descrição da campanha" />);

    const input = screen.getByRole('textbox', { name: 'Descrição da campanha' });
    expect(input.tagName).toBe('TEXTAREA');
    expect(input.classList.contains('ui-text-area__input')).toBe(true);
  });

  it('links label by generated or caller-supplied id', () => {
    const { rerender } = render(<TextArea label="Descrição" />);
    const generated = screen.getByLabelText('Descrição');
    expect(generated.id).not.toBe('');

    rerender(<TextArea label="Descrição" id="camp-desc" />);
    expect(screen.getByLabelText('Descrição').id).toBe('camp-desc');
    expect(document.querySelector('label')?.getAttribute('for')).toBe('camp-desc');
  });

  it('links hint, error and caller aria-describedby and sets aria-invalid on error', () => {
    render(
      <TextArea
        label="Descrição"
        hint="Resumo da mesa."
        error="Texto longo demais."
        aria-describedby="extra"
      />,
    );

    const textarea = screen.getByLabelText('Descrição');
    const hint = screen.getByText('Resumo da mesa.');
    const error = screen.getByText('Texto longo demais.');
    expect(textarea.getAttribute('aria-invalid')).toBe('true');
    expect(textarea.closest('.ui-text-area')?.getAttribute('data-invalid')).toBe('true');
    expect((textarea.getAttribute('aria-describedby') ?? '').split(' ')).toEqual([
      'extra',
      hint.id,
      error.id,
    ]);
  });

  it('tracks character count for both uncontrolled and controlled values when maxLength is set', () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <TextArea label="Descrição" maxLength={500} defaultValue="Abismo" onChange={onChange} />,
    );

    expect(screen.getByText('6/500')).toBeTruthy();
    const textarea = screen.getByLabelText('Descrição');
    fireEvent.change(textarea, { target: { value: 'Abismo de ferro' } });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(screen.getByText('15/500')).toBeTruthy();

    rerender(<TextArea label="Descrição" maxLength={10} value="0123456789" onChange={onChange} />);
    const counter = screen.getByText('10/10').closest('.ui-text-area__count');
    expect(counter?.getAttribute('data-limit')).toBe('true');
  });

  it('can hide the character counter even when maxLength is set', () => {
    render(<TextArea label="Descrição" maxLength={500} showCount={false} />);

    expect(screen.queryByText('0/500')).toBeNull();
    expect(screen.getByLabelText('Descrição').getAttribute('aria-describedby')).toBeNull();
  });

  it('marks disabled state on textarea and wrapper and forwards ref and className', () => {
    const ref = createRef<HTMLTextAreaElement>();
    const { container } = render(
      <TextArea ref={ref} label="Notas" disabled className="mine" placeholder="Escreva..." />,
    );

    expect(ref.current?.disabled).toBe(true);
    expect(ref.current?.getAttribute('placeholder')).toBe('Escreva...');
    expect(container.firstElementChild?.classList.contains('mine')).toBe(true);
    expect(container.firstElementChild?.getAttribute('data-disabled')).toBe('true');
  });
});
