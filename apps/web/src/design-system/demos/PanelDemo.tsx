import { Panel } from '../../components/ui';
import { type DemoProps, Specimen } from '../specimen';

export function PanelDemo({ backdrop }: DemoProps) {
  return (
    <>
      <h3>Panel</h3>
      <p>
        Couro repetido (256 px de uso) com um véu escuro de 45% por cima e a sombra interna do
        painel. O véu garante o contraste de <code>--text-body</code>: 6,8:1 sobre o pixel mais
        claro da textura. Não é uma peça 9-slice: não tem moldura.
      </p>
      <div className="ds-specimens ds-specimens--stack">
        <Specimen backdrop={backdrop} caption="Pequeno (8 rem)">
          <Panel className="ds-size-small">Couro</Panel>
        </Specimen>
        <Specimen backdrop={backdrop} caption="Médio (20 rem), com texto secundário">
          <Panel className="ds-size-medium">
            <p>
              O painel agrupa informação sem a pompa da moldura: listas, fichas, o interior de uma
              janela. O texto aqui é <code>--text-body</code>.
            </p>
            <p className="ds-muted">E este é o texto secundário, em --text-muted.</p>
          </Panel>
        </Specimen>
        <Specimen backdrop={backdrop} caption="Largo (a largura toda)">
          <Panel className="ds-size-wide">
            <p>
              A textura se repete sem emenda visível: o couro foi deslocado e misturado no pipeline
              para o ladrilho fechar. Em um painel largo não deve aparecer linha nem grade.
            </p>
          </Panel>
        </Specimen>
      </div>
    </>
  );
}
