import { useState } from 'react';
import { TextArea } from '../../components/ui';
import { type DemoProps, Specimen } from '../specimen';

export function TextAreaDemo({ backdrop }: DemoProps) {
  const [description, setDescription] = useState(
    'A névoa tomou as estradas de ferro ao norte da fortaleza.',
  );
  const tooShort = description.trim().length > 0 && description.trim().length < 10;

  return (
    <>
      <h3>TextArea</h3>
      <p>
        Campo de múltiplas linhas no mesmo idioma visual e de acessibilidade do{' '}
        <code>TextField</code>: rótulo ligado por <code>id</code>, borda de ferro escuro com foco em{' '}
        <code>--accent</code>, dica e erro ligados por <code>aria-describedby</code>,{' '}
        <code>aria-invalid</code> e contador de caracteres em <code>tabular-nums</code> quando{' '}
        <code>maxLength</code> é informado.
      </p>

      <h4>Estados</h4>
      <div className="ds-specimens ds-specimens--stack">
        <Specimen backdrop={backdrop} caption="Normal com contador e validação ao digitar">
          <TextArea
            className="ds-size-wide"
            label="Descrição da campanha"
            hint="Aparece para todos os participantes na tela da campanha."
            error={tooShort ? 'Escreva pelo menos 10 caracteres.' : undefined}
            maxLength={500}
            value={description}
            onChange={(event) => setDescription(event.currentTarget.value)}
          />
        </Specimen>
        <Specimen backdrop={backdrop} caption="Foco (forçado)">
          <TextArea
            className="ds-size-medium"
            label="Notas da sessão"
            defaultValue="Os sinos tocaram antes do amanhecer."
            data-state="focus"
          />
        </Specimen>
        <Specimen backdrop={backdrop} caption="Erro">
          <TextArea
            className="ds-size-medium"
            label="Notas da sessão"
            defaultValue="Curto"
            error="O texto precisa ter pelo menos 10 caracteres."
          />
        </Specimen>
        <Specimen backdrop={backdrop} caption="Desabilitado">
          <TextArea
            className="ds-size-medium"
            label="Notas da sessão"
            defaultValue="Somente o mestre altera estas anotações."
            disabled
          />
        </Specimen>
      </div>
    </>
  );
}
