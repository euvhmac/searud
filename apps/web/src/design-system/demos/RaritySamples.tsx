import { Icon, ItemSlot, TooltipCard, TooltipProvider } from '../../components/ui';
import { RARITIES } from '../../lib/rarity';
import { Stage } from '../specimen';
import './interactive.css';

/** The same item in the six rarities, so the only thing that changes is the rarity. */
const ITEM = 'Espada longa';
const BODY = 'Ferro batido, cabo enrolado em corda.';

function marksText(marks: number): string {
  if (marks === 0) return 'sem marcas';
  return marks === 1 ? '1 marca' : `${marks} marcas`;
}

/**
 * The slot and the tooltip in each rarity (I2 spec, 4.3), on the dark stage, plus the variant with
 * the colored band beside the iron one, for the owner to compare (DP-12). No art of items exists
 * yet (S4): an icon of the interface stands in for it.
 */
export function RaritySamples() {
  return (
    <>
      <h3>Slot e dica em cada raridade</h3>
      <p>
        A cor aparece no anel do slot e no nome da dica; a moldura e a faixa continuam de ferro. O
        segundo sinal vem junto, sempre: a raridade escrita na dica e os losangos no pé do slot (de
        0, no comum, a 5, no mítico). Para conferir sem cor, use no DevTools{' '}
        <em>Rendering &gt; Emulate vision deficiencies</em> (deuteranopia, protanopia, tritanopia).
        Os slots são de verdade: passe o mouse ou use o <kbd>Tab</kbd> para abrir a dica.
      </p>
      <TooltipProvider>
        <ul className="ds-rarity-samples">
          {RARITIES.map((rarity) => (
            <li key={rarity.id}>
              <figure className="ds-rarity-sample">
                <Stage backdrop="dark">
                  <ItemSlot item={{ name: ITEM, rarity: rarity.id }} tooltip={<p>{BODY}</p>}>
                    <Icon name="candle" size={32} />
                  </ItemSlot>
                  <TooltipCard title={ITEM} rarity={rarity.id}>
                    <p>{BODY}</p>
                  </TooltipCard>
                </Stage>
                <figcaption>
                  {rarity.label} · <span className="numeric">{marksText(rarity.marks)}</span>
                </figcaption>
              </figure>
            </li>
          ))}
        </ul>
      </TooltipProvider>

      <h4>Variante: a faixa colorida</h4>
      <p>
        A maquete do HUD pinta a faixa inteira da cor da raridade. A proposta (DP-12) é só o nome
        colorido, porque a faixa colorida puxa a cor para a área da arte e briga com o fogo. Aqui as
        duas lado a lado, só para comparar; trocar é uma linha de CSS.
      </p>
      <div className="ds-rarity-pair">
        {(['epic', 'legendary'] as const).map((id) => (
          <figure key={id} className="ds-rarity-sample">
            <Stage backdrop="dark">
              <TooltipCard title={ITEM} rarity={id}>
                <p>{BODY}</p>
              </TooltipCard>
              <TooltipCard title={ITEM} rarity={id} bandTint>
                <p>{BODY}</p>
              </TooltipCard>
            </Stage>
            <figcaption>Faixa de ferro (proposta) e faixa colorida, na mesma raridade</figcaption>
          </figure>
        ))}
      </div>
    </>
  );
}
