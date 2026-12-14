import { Ratio, Swatch } from '../parts';
import { ratioBetween, tokenValue } from '../tokens-data';

const RARITIES = [
  { id: 'common', label: 'Comum', note: 'cinza quente, o mais neutro' },
  { id: 'uncommon', label: 'Incomum', note: 'verde de musgo e bile' },
  { id: 'rare', label: 'Raro', note: 'azul-aço' },
  { id: 'epic', label: 'Épico', note: 'roxo de ameixa machucada' },
  {
    id: 'legendary',
    label: 'Lendário',
    note: 'ouro velho; conferir que não se confunde com a chama',
  },
  { id: 'mythic', label: 'Mítico', note: 'carmesim' },
] as const;

export function Rarity() {
  return (
    <>
      <p>
        A raridade tem seis níveis e a cor dela vive só na interface: no nome, na borda do slot e no
        tooltip, nunca na arte do objeto (domínio D17 e D18). A cor nunca é o único sinal: o nome da
        raridade sempre aparece por extenso.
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
              const token = `--rarity-${rarity.id}`;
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
                    <span className="ds-muted">{rarity.note}</span>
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
    </>
  );
}
