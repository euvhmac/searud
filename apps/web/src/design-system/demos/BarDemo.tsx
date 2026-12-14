import { useState } from 'react';
import { Bar } from '../../components/ui';
import { type DemoProps, Specimen } from '../specimen';
import { sliceOf } from './slice-of';
import { ValueSlider } from './ValueSlider';

const MAX = 20;

export function BarDemo({ backdrop }: DemoProps) {
  const [value, setValue] = useState(14);

  return (
    <>
      <h3>Bar</h3>
      <p>
        A barra de vida e do segundo recurso: um medidor (<code>role=&quot;meter&quot;</code>) com
        valor, máximo e nome. A moldura de ferro tem o miolo transparente e o preenchimento é feito
        em CSS por baixo dela. Até 25% a barra está baixa e pulsa devagar; com movimento reduzido
        ela não pulsa, mas o número e o texto lido pelo leitor de tela continuam dizendo. A altura é
        fixa (32,5 px): só a largura varia. Arte: <code>ui/bar-frame.webp</code>, slice{' '}
        <span className="numeric">{sliceOf('ui/bar-frame.webp')}</span> (sem <code>fill</code>),
        tamanho mínimo <span className="numeric">61 × 33</span> px.
      </p>

      <h4>Estados</h4>
      <ValueSlider
        label="Valor das duas barras controladas"
        value={value}
        max={MAX}
        onChange={setValue}
      />
      <div className="ds-specimens ds-specimens--stack">
        <Specimen backdrop={backdrop} caption="Vida, controlada pelo deslizante">
          <Bar className="ds-size-medium" label="Vida de Baldo" value={value} max={MAX} />
        </Specimen>
        <Specimen backdrop={backdrop} caption="Recurso, controlado pelo deslizante">
          <Bar
            className="ds-size-medium"
            label="Fôlego de Baldo"
            tone="resource"
            value={value}
            max={MAX}
          />
        </Specimen>
        <Specimen backdrop={backdrop} caption="Cheio (20 de 20)">
          <Bar className="ds-size-medium" label="Vida cheia" value={20} max={MAX} />
        </Specimen>
        <Specimen backdrop={backdrop} caption="Baixo (4 de 20): pulsa devagar">
          <Bar className="ds-size-medium" label="Vida baixa" value={4} max={MAX} />
        </Specimen>
        <Specimen backdrop={backdrop} caption="Vazio (0 de 20)">
          <Bar className="ds-size-medium" label="Vida vazia" value={0} max={MAX} />
        </Specimen>
        <Specimen backdrop={backdrop} caption="Sem o número na face (showValue desligado)">
          <Bar
            className="ds-size-medium"
            label="Vida sem número"
            value={12}
            max={MAX}
            showValue={false}
          />
        </Specimen>
      </div>

      <h4>Tamanhos</h4>
      <div className="ds-specimens ds-specimens--stack">
        <Specimen backdrop={backdrop} caption="Mínimo: 61 × 33 px, sem número">
          <Bar
            className="ds-size-min"
            label="Barra no tamanho mínimo"
            value={12}
            max={MAX}
            showValue={false}
          />
        </Specimen>
        <Specimen backdrop={backdrop} caption="Médio (20 rem)">
          <Bar className="ds-size-medium" label="Barra média" value={12} max={MAX} />
        </Specimen>
        <Specimen backdrop={backdrop} caption="Largo (a largura toda)">
          <Bar className="ds-size-wide" label="Barra larga" value={12} max={MAX} />
        </Specimen>
      </div>
    </>
  );
}
