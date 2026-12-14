import { Frame } from '../../components/ui';
import { type DemoProps, Specimen } from '../specimen';
import { sliceOf } from './slice-of';

export function FrameDemo({ backdrop }: DemoProps) {
  return (
    <>
      <h3>Frame</h3>
      <p>
        A janela de ferro e madeira. Com <code>title</code> ela vira uma região nomeada pelo título,
        que fica na faixa de ferro da borda de cima (<code>h2</code> por padrão;{' '}
        <code>headingLevel</code> ajusta). Sem <code>title</code> é só a moldura. Arte:{' '}
        <code>ui/frame.webp</code>, slice{' '}
        <span className="numeric">{sliceOf('ui/frame.webp')}</span>, tamanho mínimo{' '}
        <span className="numeric">111 × 109</span> px.
      </p>
      <div className="ds-specimens ds-specimens--stack">
        <Specimen backdrop={backdrop} caption="Mínimo: as quatro quinas e um período de rebite">
          <Frame role="group" aria-label="Moldura no tamanho mínimo" className="ds-size-min" />
        </Specimen>
        <Specimen backdrop={backdrop} caption="Médio, com título (20 rem)">
          <Frame role="group" title="Diário do mestre" headingLevel={4} className="ds-size-medium">
            <p>
              Três linhas de texto sobre o miolo escuro, para ver o respiro entre a arte e o texto.
            </p>
          </Frame>
        </Specimen>
        <Specimen backdrop={backdrop} caption="Largo, com título longo (a largura toda)">
          <Frame
            role="group"
            title="Registro da sessão: a descida ao vale das cinzas"
            headingLevel={4}
            className="ds-size-wide"
          >
            <p>
              Numa moldura larga o rebite se repete muitas vezes. Todos precisam ficar redondos, com
              o mesmo espaçamento, e nenhum pode aparecer cortado ao meio na emenda das telhas.
            </p>
          </Frame>
        </Specimen>
        <Specimen backdrop={backdrop} caption="Médio, sem título">
          <Frame role="group" aria-label="Moldura sem título" className="ds-size-medium">
            <p>Sem título, o espaço da faixa continua lá: é parte da arte.</p>
          </Frame>
        </Specimen>
      </div>
    </>
  );
}
