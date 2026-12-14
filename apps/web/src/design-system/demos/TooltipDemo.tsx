import { Button, Tooltip, TooltipCard } from '../../components/ui';
import { type DemoProps, Specimen } from '../specimen';
import './interactive.css';
import { sliceOf } from './slice-of';

export function TooltipDemo({ backdrop }: DemoProps) {
  return (
    <>
      <h3>Tooltip</h3>
      <p>
        Uma dica sobre um elemento, com o nome na faixa de cima e, se houver, a raridade escrita
        logo abaixo. Abre ao passar o mouse (depois de 300 ms) e, na hora, ao focar com o teclado;
        fecha com <kbd>Esc</kbd>, ao tirar o foco e ao sair do gatilho e da dica. Só o nome leva a
        cor da raridade: a faixa continua de ferro. A dica não substitui o nome do gatilho, que
        precisa ter o seu. Arte: <code>ui/tooltip.webp</code>, slice{' '}
        <span className="numeric">{sliceOf('ui/tooltip.webp')}</span>, tamanho mínimo{' '}
        <span className="numeric">67 × 78</span> px.
      </p>

      <h4>Ao vivo</h4>
      <div className="ds-specimens">
        <Specimen backdrop={backdrop} caption="Passe o mouse ou chegue aqui com o Tab, depois Esc">
          <Tooltip title="Configurações" content={<p>Abre as opções do grupo.</p>}>
            <Button>Opções</Button>
          </Tooltip>
        </Specimen>
        <Specimen backdrop={backdrop} caption="Com raridade: o nome colorido e a raridade escrita">
          <Tooltip
            title="Espada longa"
            rarity="epic"
            content={<p>Ferro batido, cabo enrolado em corda.</p>}
            side="bottom"
          >
            <Button>Espada longa</Button>
          </Tooltip>
        </Specimen>
      </div>

      <h4>Tamanhos</h4>
      <div className="ds-specimens ds-specimens--stack">
        <Specimen backdrop={backdrop} caption="Mínimo: as quatro quinas e um período de rebite">
          <TooltipCard title="" className="ds-size-min" />
        </Specimen>
        <Specimen backdrop={backdrop} caption="Médio: título curto, uma linha de texto">
          <TooltipCard title="Poção" rarity="common" className="ds-size-narrow">
            <p>Um gole amargo.</p>
          </TooltipCard>
        </Specimen>
        <Specimen backdrop={backdrop} caption="Largo: nome longo e texto em várias linhas">
          <TooltipCard
            title="Lâmina quebrada do vale das cinzas"
            rarity="legendary"
            className="ds-size-wide"
          >
            <p>
              Numa dica larga os rebites se repetem e continuam redondos, e um nome longo fica
              inteiro na faixa, sem corte.
            </p>
          </TooltipCard>
        </Specimen>
      </div>
    </>
  );
}
