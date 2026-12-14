import { fireEvent, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Button, LinkButton } from './Button';

describe('Button', () => {
  it('is a native button named by its label', () => {
    render(<Button>Sair</Button>);

    const button = screen.getByRole('button', { name: 'Sair' });
    expect(button.tagName).toBe('BUTTON');
    expect(button.classList.contains('ui-button')).toBe(true);
    expect(button.classList.contains('ui-nine-slice')).toBe(true);
  });

  it('has type="button" by default, so it never submits a form by accident', () => {
    render(<Button>Sair</Button>);

    expect(screen.getByRole('button').getAttribute('type')).toBe('button');
  });

  it('lets the caller choose another type', () => {
    render(<Button type="submit">Enviar</Button>);

    expect(screen.getByRole('button').getAttribute('type')).toBe('submit');
  });

  it('calls onClick', () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Sair</Button>);

    fireEvent.click(screen.getByRole('button', { name: 'Sair' }));

    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('does not click while disabled', () => {
    const onClick = vi.fn();
    render(
      <Button disabled onClick={onClick}>
        Sair
      </Button>,
    );

    const button = screen.getByRole('button', { name: 'Sair' });
    fireEvent.click(button);

    expect((button as HTMLButtonElement).disabled).toBe(true);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('keeps the class of the caller and hands the ref to the button', () => {
    const ref = createRef<HTMLButtonElement>();
    render(
      <Button ref={ref} className="mine">
        Sair
      </Button>,
    );

    expect(ref.current?.classList.contains('mine')).toBe(true);
    expect(ref.current?.classList.contains('ui-button')).toBe(true);
  });

  it('can be named without text, by aria-label', () => {
    render(<Button aria-label="Fechar" />);

    expect(screen.getByRole('button', { name: 'Fechar' })).toBeTruthy();
  });
});

describe('LinkButton', () => {
  it('is a link with the href it was given, dressed as a button', () => {
    render(<LinkButton href="/auth/login">Entrar com Google</LinkButton>);

    const link = screen.getByRole('link', { name: 'Entrar com Google' });
    expect(link.tagName).toBe('A');
    expect(link.getAttribute('href')).toBe('/auth/login');
    expect(link.classList.contains('ui-button')).toBe(true);
    expect(screen.queryByRole('button')).toBeNull();
  });
});
