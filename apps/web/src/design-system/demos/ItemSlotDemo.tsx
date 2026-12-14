import { Icon, ItemSlot, TooltipProvider } from '../../components/ui';
import { type DemoProps, Specimen } from '../specimen';
import './interactive.css';
import { sliceOf } from './slice-of';

/** There is no art of items yet (S4): an icon of the interface stands in for it. */
function StandIn() {
  return <Icon name="candle" size={32} />;
}

export function ItemSlotDemo({ backdrop }: DemoProps) {
  return (
    <>
      <h3>ItemSlot</h3>
      <p>
        O espaço de um item: um <code>&lt;button&gt;</code> nativo sobre a arte do slot. Cheio, ele
        ganha um anel de 2 px na cor da raridade, por dentro da moldura (que continua de ferro), e
        de 0 a 5 losangos no pé, o segundo sinal para quem não distingue as cores. O nome acessível
        inclui a raridade (&ldquo;Espada longa, épico&rdquo;). Com <code>selected</code>,{' '}
        <code>defaultSelected</code> ou <code>onSelectedChange</code> ele vira selecionável (
        <code>aria-pressed</code>). A arte ainda não tem item: um ícone da interface faz o papel.
        Arte: <code>ui/item-slot.webp</code>, slice{' '}
        <span className="numeric">{sliceOf('ui/item-slot.webp')}</span>, tamanho mínimo{' '}
        <span className="numeric">53 × 53</span> px.
      </p>

      <h4>Estados</h4>
      <p className="ds-muted">
        O primeiro slot cheio é de verdade: passe o mouse, use o <kbd>Tab</kbd> e <kbd>Enter</kbd>{' '}
        para selecionar. O foco e o selecionado dos demais são forçados, só para a página.
      </p>
      <TooltipProvider>
        <div className="ds-specimens">
          <Specimen backdrop={backdrop} caption="Vazio">
            <ItemSlot />
          </Specimen>
          <Specimen backdrop={backdrop} caption="Cheio, raro; clique seleciona">
            <ItemSlot
              item={{ name: 'Adaga', rarity: 'rare' }}
              defaultSelected={false}
              tooltip={<p>Lâmina curta, gume cuidado.</p>}
            >
              <StandIn />
            </ItemSlot>
          </Specimen>
          <Specimen backdrop={backdrop} caption="Selecionado (forçado)">
            <ItemSlot item={{ name: 'Adaga', rarity: 'rare' }} selected>
              <StandIn />
            </ItemSlot>
          </Specimen>
          <Specimen backdrop={backdrop} caption="Foco (forçado)">
            <ItemSlot item={{ name: 'Adaga', rarity: 'rare' }} data-focus>
              <StandIn />
            </ItemSlot>
          </Specimen>
          <Specimen backdrop={backdrop} caption="Vazio e selecionado (forçado)">
            <ItemSlot selected />
          </Specimen>
        </div>
      </TooltipProvider>

      <h4>Tamanhos</h4>
      <div className="ds-specimens">
        <Specimen backdrop={backdrop} caption="Mínimo: 53 × 53 px">
          <ItemSlot item={{ name: 'Adaga', rarity: 'epic' }} className="ds-slot-min">
            <StandIn />
          </ItemSlot>
        </Specimen>
        <Specimen backdrop={backdrop} caption="Médio: 56 px">
          <ItemSlot item={{ name: 'Adaga', rarity: 'epic' }} className="ds-slot-56">
            <StandIn />
          </ItemSlot>
        </Specimen>
        <Specimen backdrop={backdrop} caption="Largo: 64 px">
          <ItemSlot item={{ name: 'Adaga', rarity: 'epic' }} className="ds-slot-64">
            <StandIn />
          </ItemSlot>
        </Specimen>
      </div>
      <p>
        Os slots de cada uma das seis raridades, com a dica, estão na seção{' '}
        <a href="#raridade">Raridade</a>.
      </p>
    </>
  );
}
