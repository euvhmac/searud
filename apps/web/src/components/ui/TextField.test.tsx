import { fireEvent, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { TextField } from './TextField';

describe('TextField', () => {
  it('is a text input named by its label', () => {
    render(<TextField label="Nome do personagem" />);

    const input = screen.getByRole('textbox', { name: 'Nome do personagem' });
    expect(input.tagName).toBe('INPUT');
    expect(input.classList.contains('ui-text-field__input')).toBe(true);
  });

  it('ties the label to the input by id, and the id can come from the caller', () => {
    const { rerender } = render(<TextField label="Nome" />);
    const generated = screen.getByLabelText('Nome');
    expect(generated.id).not.toBe('');

    rerender(<TextField label="Nome" id="nome" />);
    expect(screen.getByLabelText('Nome').id).toBe('nome');
    expect(document.querySelector('label')?.getAttribute('for')).toBe('nome');
  });

  it('gives each field its own id', () => {
    render(
      <>
        <TextField label="Um" />
        <TextField label="Dois" />
      </>,
    );

    expect(screen.getByLabelText('Um').id).not.toBe(screen.getByLabelText('Dois').id);
  });

  it('calls onChange as the player types', () => {
    const onChange = vi.fn();
    render(<TextField label="Nome" onChange={onChange} />);

    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Baldo' } });

    expect(onChange).toHaveBeenCalledTimes(1);
    expect((screen.getByLabelText('Nome') as HTMLInputElement).value).toBe('Baldo');
  });

  it('is valid and has no description when there is no hint and no error', () => {
    render(<TextField label="Nome" />);

    const input = screen.getByLabelText('Nome');
    expect(input.getAttribute('aria-invalid')).toBeNull();
    expect(input.getAttribute('aria-describedby')).toBeNull();
  });

  it('describes the field with the hint', () => {
    render(<TextField label="Nome" hint="Como a mesa vai te chamar." />);

    const input = screen.getByLabelText('Nome');
    const hint = screen.getByText('Como a mesa vai te chamar.');
    expect(input.getAttribute('aria-describedby')).toBe(hint.id);
    expect(input.getAttribute('aria-invalid')).toBeNull();
  });

  it('marks the field invalid and describes it with the error', () => {
    render(<TextField label="Nome" error="Escolha um nome com pelo menos 3 letras." />);

    const input = screen.getByLabelText('Nome');
    const error = screen.getByText('Escolha um nome com pelo menos 3 letras.');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toBe(error.id);
    expect(input.closest('.ui-text-field')?.getAttribute('data-invalid')).toBe('true');
  });

  it('describes the field with the hint, the error and what the caller already linked', () => {
    render(<TextField label="Nome" hint="Dica" error="Erro" aria-describedby="extra" />);

    const input = screen.getByLabelText('Nome');
    const ids = (input.getAttribute('aria-describedby') ?? '').split(' ');
    expect(ids).toHaveLength(3);
    expect(ids[0]).toBe('extra');
    expect(ids[1]).toBe(screen.getByText('Dica').id);
    expect(ids[2]).toBe(screen.getByText('Erro').id);
  });

  it('drops the error and the invalid flag when the error goes away', () => {
    const { rerender } = render(<TextField label="Nome" error="Erro" />);
    expect(screen.getByLabelText('Nome').getAttribute('aria-invalid')).toBe('true');

    rerender(<TextField label="Nome" />);

    const input = screen.getByLabelText('Nome');
    expect(screen.queryByText('Erro')).toBeNull();
    expect(input.getAttribute('aria-invalid')).toBeNull();
    expect(input.getAttribute('aria-describedby')).toBeNull();
  });

  it('can be disabled, and says so on the box', () => {
    const { container } = render(<TextField label="Nome" disabled />);

    expect((screen.getByLabelText('Nome') as HTMLInputElement).disabled).toBe(true);
    expect(container.querySelector('.ui-text-field')?.getAttribute('data-disabled')).toBe('true');
  });

  it('passes the placeholder, the type and the ref to the input, and the class to the box', () => {
    const ref = createRef<HTMLInputElement>();
    const { container } = render(
      <TextField ref={ref} label="Senha" type="password" placeholder="••••" className="mine" />,
    );

    expect(ref.current?.type).toBe('password');
    expect(ref.current?.getAttribute('placeholder')).toBe('••••');
    expect(container.firstElementChild?.classList.contains('mine')).toBe(true);
    expect(container.firstElementChild?.classList.contains('ui-text-field')).toBe(true);
  });

  it('draws the art on the box that holds the input, as a nine-slice piece', () => {
    render(<TextField label="Nome" />);

    const box = screen.getByLabelText('Nome').closest('.ui-text-field__box');
    expect(box?.classList.contains('ui-nine-slice')).toBe(true);
  });
});
