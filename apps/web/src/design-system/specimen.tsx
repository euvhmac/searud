import { type ReactNode, useId, useState } from 'react';
import { cx } from '../components/ui/cx';

// Showing a piece of art on a background of test (I2 spec, 6; art bible, section 12, item 6): the
// dark and the light one make a halo or a fringe on the edge of the art show up, and the checker
// shows the transparent parts. Used by the Componentes and Ícones sections.

export type Backdrop = 'dark' | 'light' | 'checker';

const BACKDROPS: ReadonlyArray<{ id: Backdrop; label: string }> = [
  { id: 'dark', label: 'Escuro' },
  { id: 'light', label: 'Claro' },
  { id: 'checker', label: 'Xadrez' },
];

export function useBackdrop() {
  return useState<Backdrop>('dark');
}

/** What a demo of the Componentes section receives: the background the section picked. */
export interface DemoProps {
  backdrop: Backdrop;
}

/** A group of three radio buttons that picks the background of every stage of the section. */
export function BackdropSwitch({
  value,
  onChange,
}: {
  value: Backdrop;
  onChange: (value: Backdrop) => void;
}) {
  const name = useId();
  return (
    <fieldset className="ds-backdrop-switch">
      <legend>Fundo de teste</legend>
      {BACKDROPS.map((backdrop) => (
        <label key={backdrop.id}>
          <input
            type="radio"
            name={name}
            value={backdrop.id}
            checked={value === backdrop.id}
            onChange={() => onChange(backdrop.id)}
          />{' '}
          {backdrop.label}
        </label>
      ))}
    </fieldset>
  );
}

/** The box a piece of art is shown in, over the chosen test background. */
export function Stage({
  backdrop,
  className,
  children,
}: {
  backdrop: Backdrop;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cx('ds-stage', className)} data-backdrop={backdrop}>
      {children}
    </div>
  );
}

/** A piece on its stage, with a caption outside the stage so the text stays readable. */
export function Specimen({
  backdrop,
  caption,
  className,
  children,
}: {
  backdrop: Backdrop;
  caption: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <figure className="ds-specimen">
      <Stage backdrop={backdrop} className={className}>
        {children}
      </Stage>
      <figcaption>{caption}</figcaption>
    </figure>
  );
}
