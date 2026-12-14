import { useState } from 'react';
import { RangeSlider } from '../../components/ui';
import { type DemoProps, Specimen } from '../specimen';

export function RangeSliderDemo({ backdrop }: DemoProps) {
  const [masterVolume, setMasterVolume] = useState(80);
  const [startingLevel, setStartingLevel] = useState(0);

  return (
    <>
      <h3>RangeSlider</h3>
      <p>
        Deslizante sobre <code>&lt;input type=&quot;range&quot;&gt;</code> nativo, com rótulo
        ligado, valor em <code>tabular-nums</code> e preenchimento em brasa controlado pela custom
        property <code>--ui-slider-ratio</code> (via CSSOM, sem injeção de{' '}
        <code>&lt;style&gt;</code>).
      </p>

      <h4>Estados</h4>
      <div className="ds-specimens ds-specimens--stack">
        <Specimen backdrop={backdrop} caption="Porcentagem (0% a 100%)">
          <RangeSlider
            className="ds-size-wide"
            label="Volume geral"
            value={masterVolume}
            onValueChange={setMasterVolume}
          />
        </Specimen>
        <Specimen backdrop={backdrop} caption="Faixa discreta com formatação própria (0 a 3)">
          <RangeSlider
            className="ds-size-medium"
            label="Nível inicial"
            min={0}
            max={3}
            step={1}
            value={startingLevel}
            formatValue={(level) => `Nível ${level}`}
            onValueChange={setStartingLevel}
          />
        </Specimen>
        <Specimen backdrop={backdrop} caption="Foco (forçado)">
          <RangeSlider
            className="ds-size-medium"
            label="Música"
            value={60}
            data-state="focus"
            onValueChange={() => {}}
          />
        </Specimen>
        <Specimen backdrop={backdrop} caption="Desabilitado (com dica)">
          <RangeSlider
            className="ds-size-medium"
            label="Efeitos sonoros"
            hint="Silenciado enquanto o mudo geral estiver ligado."
            value={45}
            disabled
            onValueChange={() => {}}
          />
        </Specimen>
      </div>
    </>
  );
}
