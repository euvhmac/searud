import { useState } from 'react';
import { Orb } from '../../components/ui';
import { type DemoProps, Specimen } from '../specimen';
import { ValueSlider } from './ValueSlider';

const MAX = 20;

export function OrbDemo({ backdrop }: DemoProps) {
  const [value, setValue] = useState(14);

  return (
    <>
      <h3>Orb</h3>
      <p>
        O medidor redondo das pontas da hotbar. O anel de ferro é uma imagem só, de tamanho fixo (96
        ou 128 px), e o líquido sobe de baixo para cima em CSS, por baixo do anel. Mesmo medidor da
        Bar: <code>role=&quot;meter&quot;</code>, os mesmos níveis (cheio, baixo, vazio) e o mesmo
        texto. Arte: <code>ui/orb-ring.webp</code> (256 px no arquivo), sem slice.
      </p>

      <h4>Estados</h4>
      <ValueSlider
        label="Valor dos dois orbes controlados"
        value={value}
        max={MAX}
        onChange={setValue}
      />
      <div className="ds-specimens">
        <Specimen backdrop={backdrop} caption="Vida, controlada pelo deslizante">
          <Orb label="Orbe de vida de Baldo" value={value} max={MAX} />
        </Specimen>
        <Specimen backdrop={backdrop} caption="Recurso, controlado pelo deslizante">
          <Orb label="Orbe de fôlego de Baldo" tone="resource" value={value} max={MAX} />
        </Specimen>
        <Specimen backdrop={backdrop} caption="Cheio (20 de 20)">
          <Orb label="Orbe de vida cheio" value={20} max={MAX} />
        </Specimen>
        <Specimen backdrop={backdrop} caption="Baixo (4 de 20): pulsa devagar">
          <Orb label="Orbe de vida baixo" value={4} max={MAX} />
        </Specimen>
        <Specimen backdrop={backdrop} caption="Vazio (0 de 20)">
          <Orb label="Orbe de vida vazio" value={0} max={MAX} />
        </Specimen>
        <Specimen backdrop={backdrop} caption="Com o número no meio (showValue)">
          <Orb label="Orbe de vida com número" value={12} max={MAX} showValue />
        </Specimen>
      </div>

      <h4>Tamanhos</h4>
      <div className="ds-specimens">
        <Specimen backdrop={backdrop} caption="96 px">
          <Orb label="Orbe pequeno" size={96} value={12} max={MAX} />
        </Specimen>
        <Specimen backdrop={backdrop} caption="128 px (padrão)">
          <Orb label="Orbe grande" size={128} value={12} max={MAX} />
        </Specimen>
        <Specimen backdrop={backdrop} caption="96 px, recurso, com número">
          <Orb
            label="Orbe pequeno de recurso"
            size={96}
            tone="resource"
            value={8}
            max={MAX}
            showValue
          />
        </Specimen>
      </div>
    </>
  );
}
