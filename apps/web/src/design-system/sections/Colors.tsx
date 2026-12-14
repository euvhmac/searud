import { CONTRAST_RULES } from '../../lib/tokens';
import { Ratio, Swatch } from '../parts';
import { declarations, formatRatio, ratioBetween, tokenValue } from '../tokens-data';

/** What each semantic color is for (I2 spec, 4.2). */
const SEMANTIC_USE: Record<string, string> = {
  '--surface-page': 'fundo da página',
  '--surface-panel': 'painel e miolo de componente',
  '--surface-raised': 'painel elevado, hover de lista',
  '--surface-window': 'miolo das peças de arte, para o fundo do CSS casar com a arte',
  '--surface-overlay': 'fundo do modal',
  '--text-body': 'texto',
  '--text-muted': 'texto secundário e placeholder',
  '--text-title': 'títulos e rótulo de botão',
  '--text-error': 'mensagem de erro',
  '--accent': 'filetes e estado ativo',
  '--accent-danger': 'filete de aviso (decoração; o texto leva a mensagem)',
  '--focus-ring': 'anel de foco',
  '--glow-ember': 'brilho de runa e de estado ativo',
  '--fill-life': 'preenchimento de vida',
  '--fill-resource': 'segundo recurso (verde doentio)',
  '--scene-fog': 'névoa da cena da tela inicial (camada da cena, nunca texto)',
};

/** The bible bans these two for text (3.3). */
const NEVER_TEXT = new Set(['--color-plaster', '--color-stone']);

const primitives = declarations.filter((token) => token.name.startsWith('--color-'));
const semantics = declarations.filter((token) => token.name in SEMANTIC_USE);
const rules = CONTRAST_RULES.filter((rule) => !rule.foreground.startsWith('--rarity-'));

export function Colors() {
  return (
    <>
      <p>
        Lidas do próprio <code>styles/tokens.css</code>: o que está aqui é o que o CSS diz. As
        primitivas são as cores medidas da bíblia de arte (seção 3.1); componentes e páginas usam só
        as semânticas.
      </p>

      <h3>Primitivas</h3>
      <div className="ds-table-wrap">
        <table className="ds-table">
          <caption className="visually-hidden">Cores primitivas da bíblia de arte</caption>
          <thead>
            <tr>
              <th scope="col">Amostra</th>
              <th scope="col">Token</th>
              <th scope="col">Hex</th>
              <th scope="col">Nome na bíblia</th>
              <th scope="col">Contraste sobre o painel</th>
            </tr>
          </thead>
          <tbody>
            {primitives.map((token) => (
              <tr key={token.name}>
                <td>
                  <Swatch token={token.name} />
                </td>
                <td>
                  <code>{token.name}</code>
                </td>
                <td>
                  <code>{tokenValue(token.name)}</code>
                </td>
                <td>{token.comment}</td>
                <td>
                  <span className="numeric">
                    {formatRatio(ratioBetween(token.name, '--surface-panel'))}
                  </span>
                  {NEVER_TEXT.has(token.name) ? ' · nunca para texto' : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3>Semânticas</h3>
      <div className="ds-table-wrap">
        <table className="ds-table">
          <caption className="visually-hidden">Cores semânticas e para onde apontam</caption>
          <thead>
            <tr>
              <th scope="col">Amostra</th>
              <th scope="col">Token</th>
              <th scope="col">Aponta para</th>
              <th scope="col">Valor</th>
              <th scope="col">Uso</th>
            </tr>
          </thead>
          <tbody>
            {semantics.map((token) => (
              <tr key={token.name}>
                <td>
                  <Swatch token={token.name} />
                </td>
                <td>
                  <code>{token.name}</code>
                </td>
                <td>
                  <code>{token.raw}</code>
                </td>
                <td>
                  <code>{tokenValue(token.name)}</code>
                </td>
                <td>{SEMANTIC_USE[token.name]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3>Contraste exigido</h3>
      <p>
        Texto precisa de 4,5:1 e componente gráfico, de 3:1 (WCAG 2.2). Uma troca de cor que quebre
        um destes pares quebra o <code>pnpm test</code>.
      </p>
      <div className="ds-table-wrap">
        <table className="ds-table">
          <caption className="visually-hidden">Pares de cor e o contraste calculado</caption>
          <thead>
            <tr>
              <th scope="col">Par</th>
              <th scope="col">Amostra</th>
              <th scope="col">Exigido</th>
              <th scope="col">Calculado</th>
            </tr>
          </thead>
          <tbody>
            {rules.map((rule) => (
              <tr key={`${rule.foreground}|${rule.background}`}>
                <td>
                  <code>{rule.foreground}</code> sobre <code>{rule.background}</code>
                </td>
                <td>
                  <span
                    className="ds-pair"
                    style={{
                      color: `var(${rule.foreground})`,
                      background: `var(${rule.background})`,
                    }}
                  >
                    Aa
                  </span>
                </td>
                <td className="numeric">{rule.minimum.toString().replace('.', ',')}:1</td>
                <td>
                  <Ratio
                    ratio={ratioBetween(rule.foreground, rule.background)}
                    minimum={rule.minimum}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
