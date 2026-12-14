import { useState } from 'react';
import { TextField } from '../../components/ui';
import { type DemoProps, Specimen } from '../specimen';
import { sliceOf } from './slice-of';

export function TextFieldDemo({ backdrop }: DemoProps) {
  const [name, setName] = useState('');
  const tooShort = name.length > 0 && name.length < 3;

  return (
    <>
      <h3>TextField</h3>
      <p>
        Um <code>&lt;input&gt;</code> nativo com um <code>&lt;label&gt;</code> de verdade, na
        moldura de ferro. A arte não tem estado de foco nem de erro: ambos são desenhados em código,
        por cima dela (um anel fino dentro do miolo, com os cantos cortados entre as garras, e o
        contorno de foco por fora). A dica e o erro ficam ligados ao campo por{' '}
        <code>aria-describedby</code>; o erro também liga <code>aria-invalid</code>. A altura é fixa
        (47,5 px). Arte: <code>ui/text-field.webp</code>, slice{' '}
        <span className="numeric">{sliceOf('ui/text-field.webp')}</span>, tamanho mínimo{' '}
        <span className="numeric">84 × 48</span> px.
      </p>

      <h4>Estados</h4>
      <p className="ds-muted">
        Passe o mouse, clique e use o <kbd>Tab</kbd> no primeiro para ver os estados de verdade; os
        demais são forçados, só para a página.
      </p>
      <div className="ds-specimens ds-specimens--stack">
        <Specimen backdrop={backdrop} caption="Normal">
          <TextField className="ds-size-medium" label="Nome do personagem" placeholder="Baldo" />
        </Specimen>
        <Specimen backdrop={backdrop} caption="Hover (forçado)">
          <TextField
            className="ds-size-medium"
            label="Nome do personagem"
            placeholder="Baldo"
            data-state="hover"
          />
        </Specimen>
        <Specimen backdrop={backdrop} caption="Foco (forçado)">
          <TextField
            className="ds-size-medium"
            label="Nome do personagem"
            defaultValue="Baldo"
            data-state="focus"
          />
        </Specimen>
        <Specimen backdrop={backdrop} caption="Com dica">
          <TextField
            className="ds-size-medium"
            label="Nome do personagem"
            hint="Como a mesa vai te chamar."
            placeholder="Baldo"
          />
        </Specimen>
        <Specimen backdrop={backdrop} caption="Erro">
          <TextField
            className="ds-size-medium"
            label="Nome do personagem"
            defaultValue="Ba"
            error="O nome precisa ter pelo menos 3 letras."
          />
        </Specimen>
        <Specimen backdrop={backdrop} caption="Desabilitado">
          <TextField
            className="ds-size-medium"
            label="Nome do personagem"
            defaultValue="Baldo"
            disabled
          />
        </Specimen>
        <Specimen
          backdrop={backdrop}
          caption="De verdade: o erro aparece e some enquanto você digita"
        >
          <TextField
            className="ds-size-medium"
            label="Nome do personagem"
            hint="Pelo menos 3 letras."
            error={tooShort ? 'O nome precisa ter pelo menos 3 letras.' : undefined}
            value={name}
            onChange={(event) => setName(event.currentTarget.value)}
          />
        </Specimen>
      </div>

      <h4>Tamanhos</h4>
      <div className="ds-specimens ds-specimens--stack">
        <Specimen backdrop={backdrop} caption="Mínimo: 84 × 48 px">
          <TextField className="ds-size-min" label="Nome" aria-label="Campo no tamanho mínimo" />
        </Specimen>
        <Specimen backdrop={backdrop} caption="Médio (20 rem)">
          <TextField className="ds-size-medium" label="Nome do personagem" />
        </Specimen>
        <Specimen backdrop={backdrop} caption="Largo (a largura toda)">
          <TextField className="ds-size-wide" label="Nome do personagem" />
        </Specimen>
      </div>
    </>
  );
}
