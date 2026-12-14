import { fireEvent, render, screen } from '@testing-library/react';
import { createRef, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { ChoiceCard, type ChoiceCardOption } from './ChoiceCard';

type Quality = 'low' | 'medium' | 'high';

const QUALITY_OPTIONS: ReadonlyArray<ChoiceCardOption<Quality>> = [
  { value: 'low', title: 'Baixa', description: 'Sem névoa, sem brasas e sem parallax.' },
  { value: 'medium', title: 'Média', description: 'Parallax suave e menos brasas.' },
  {
    value: 'high',
    title: 'Alta',
    description: 'Efeito completo.',
    badge: 'Recomendado',
    badgeTone: 'ember',
  },
];

function ControlledChoiceCard({
  options,
  onChange,
}: {
  options: ReadonlyArray<ChoiceCardOption<Quality>>;
  onChange: (value: Quality) => void;
}) {
  const [current, setCurrent] = useState<Quality>('low');
  return (
    <ChoiceCard
      label="Qualidade gráfica"
      value={current}
      onValueChange={(next) => {
        setCurrent(next);
        onChange(next);
      }}
      options={options}
    />
  );
}

describe('ChoiceCard', () => {
  it('renders a named radiogroup with native radio cards, descriptions, and optional badge', () => {
    render(
      <ChoiceCard
        label="Qualidade gráfica"
        hint="Aplica na hora na cena inicial."
        value="high"
        onValueChange={vi.fn()}
        options={QUALITY_OPTIONS}
      />,
    );

    const group = screen.getByRole('radiogroup', { name: 'Qualidade gráfica' });
    const hint = screen.getByText('Aplica na hora na cena inicial.');
    expect(group.getAttribute('aria-describedby')).toBe(hint.id);

    const low = screen.getByRole('radio', { name: 'Baixa' }) as HTMLInputElement;
    const high = screen.getByRole('radio', { name: 'Alta' }) as HTMLInputElement;
    expect(low.type).toBe('radio');
    expect(low.checked).toBe(false);
    expect(high.checked).toBe(true);
    expect(low.name).toBe(high.name);
    expect(screen.getByText('Recomendado').classList.contains('ui-badge')).toBe(true);
    expect(high.getAttribute('aria-describedby')).toContain(
      screen.getByText('Efeito completo.').id,
    );
  });

  it('selects an option on click and ignores clicking the already selected option', () => {
    const onValueChange = vi.fn();
    render(
      <ChoiceCard
        label="Qualidade gráfica"
        value="medium"
        onValueChange={onValueChange}
        options={QUALITY_OPTIONS}
      />,
    );

    fireEvent.click(screen.getByRole('radio', { name: 'Média' }));
    expect(onValueChange).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('radio', { name: 'Baixa' }));
    expect(onValueChange).toHaveBeenCalledWith('low');
  });

  it('supports arrow keys, Home, and End with wrapping and skips disabled options', () => {
    const onValueChange = vi.fn();
    const options: ReadonlyArray<ChoiceCardOption<Quality>> = [
      { value: 'low', title: 'Baixa' },
      { value: 'medium', title: 'Média', disabled: true },
      { value: 'high', title: 'Alta' },
    ];

    render(<ControlledChoiceCard options={options} onChange={onValueChange} />);

    const low = screen.getByRole('radio', { name: 'Baixa' }) as HTMLInputElement;
    const high = screen.getByRole('radio', { name: 'Alta' }) as HTMLInputElement;

    low.focus();
    fireEvent.keyDown(low, { key: 'ArrowRight' });
    expect(onValueChange).toHaveBeenLastCalledWith('high');
    expect(high.checked).toBe(true);
    expect(document.activeElement).toBe(high);

    fireEvent.keyDown(high, { key: 'ArrowDown' });
    expect(onValueChange).toHaveBeenLastCalledWith('low');
    expect(low.checked).toBe(true);
    expect(document.activeElement).toBe(low);

    fireEvent.keyDown(low, { key: 'ArrowLeft' });
    expect(onValueChange).toHaveBeenLastCalledWith('high');
    expect(high.checked).toBe(true);
    expect(document.activeElement).toBe(high);

    fireEvent.keyDown(high, { key: 'ArrowUp' });
    expect(onValueChange).toHaveBeenLastCalledWith('low');
    expect(low.checked).toBe(true);
    expect(document.activeElement).toBe(low);

    fireEvent.keyDown(low, { key: 'End' });
    expect(onValueChange).toHaveBeenLastCalledWith('high');
    expect(high.checked).toBe(true);

    fireEvent.keyDown(high, { key: 'Home' });
    expect(onValueChange).toHaveBeenLastCalledWith('low');
    expect(low.checked).toBe(true);
  });

  it('disables the whole group when disabled is true and forwards ref and className', () => {
    const ref = createRef<HTMLDivElement>();
    const onValueChange = vi.fn();
    render(
      <ChoiceCard
        ref={ref}
        label="Regras"
        value="low"
        disabled
        columns={2}
        className="custom-choice"
        onValueChange={onValueChange}
        options={QUALITY_OPTIONS}
      />,
    );

    expect(ref.current?.classList.contains('custom-choice')).toBe(true);
    expect(ref.current?.getAttribute('data-disabled')).toBe('true');

    const radios = screen.getAllByRole('radio') as HTMLInputElement[];
    expect(radios.every((radio) => radio.disabled)).toBe(true);

    fireEvent.click(screen.getByRole('radio', { name: 'Alta' }));
    fireEvent.keyDown(screen.getByRole('radio', { name: 'Baixa' }), { key: 'ArrowRight' });
    expect(onValueChange).not.toHaveBeenCalled();
  });
});
