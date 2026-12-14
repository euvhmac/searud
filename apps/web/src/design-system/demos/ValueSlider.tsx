import { useId } from 'react';
import './display-demos.css';

/** A range input with a label and the number beside it: what the Bar and Orb demos are moved by. */
export function ValueSlider({
  label,
  value,
  max,
  onChange,
}: {
  label: string;
  value: number;
  max: number;
  onChange: (value: number) => void;
}) {
  const id = useId();
  return (
    <div className="ds-value-slider">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="range"
        min={0}
        max={max}
        step={1}
        value={value}
        onChange={(event) => onChange(Number(event.currentTarget.value))}
      />
      {/* The range input already says its value to a screen reader: this is for the eyes. */}
      <span className="numeric ds-value-slider__number" aria-hidden="true">
        {value}/{max}
      </span>
    </div>
  );
}
