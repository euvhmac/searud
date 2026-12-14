import { RARITIES, type RarityId } from '../../lib/rarity';
import { RaritySamples } from '../demos/RaritySamples';
import { Ratio, Swatch } from '../parts';
import { ratioBetween, tokenValue } from '../tokens-data';

/** The notes of the art bible (3.3) on each color. */
const NOTES: Record<RarityId, string> = {
  common: 'cinza quente, o mais neutro',
  uncommon: 'verde de musgo e bile',
  rare: 'azul-aço',
  epic: 'roxo de ameixa machucada',
  legendary: 'ouro velho; conferir que não se confunde com a chama',
  mythic: 'carmesim',
};

export function Rarity() {
  return (
    <>
      <p>
        A raridade tem seis níveis e a cor dela vive só na interface: no nome, na borda do slot e no
        tooltip, nunca na arte do objeto (domínio D17 e D18). A cor nunca é o único sinal: o nome da
        raridade sempre aparece por extenso e o slot cheio mostra de 0 a 5 losangos.
      </p>
      <div className="ds-table-wrap">
        <table className="ds-table">
          <caption className="visually-hidden">As seis raridades e o contraste de cada uma</caption>
          <thead>
            <tr>
              <th scope="col">Amostra</th>
              <th scope="col">Raridade</th>
              <th scope="col">Token</th>
              <th scope="col">Hex</th>
              <th scope="col">Texto sobre o painel (mínimo 4,5:1)</th>
              <th scope="col">Borda sobre o painel elevado (mínimo 3:1)</th>
            </tr>
          </thead>
          <tbody>
            {RARITIES.map((rarity) => {
              const token = rarity.token;
              return (
                <tr key={rarity.id}>
                  <td>
                    <Swatch token={token} />
                  </td>
                  <th scope="row">
                    <span className="ds-rarity-name" style={{ color: `var(${token})` }}>
                      {rarity.label}
                    </span>
                    <br />
                    <span className="ds-muted">{NOTES[rarity.id]}</span>
                  </th>
                  <td>
                    <code>{token}</code>
                  </td>
                  <td>
                    <code>{tokenValue(token)}</code>
                  </td>
                  <td>
                    <Ratio ratio={ratioBetween(token, '--surface-panel')} minimum={4.5} />
                  </td>
                  <td>
                    <Ratio ratio={ratioBetween(token, '--surface-raised')} minimum={3} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <RaritySamples />
    </>
  );
}
