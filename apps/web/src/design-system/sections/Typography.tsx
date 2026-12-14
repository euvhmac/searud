import { DISPLAY_FONT, type FontInfo, SERIF_FONT } from '../fonts';
import { namesStartingWith, tokenValue } from '../tokens-data';

const ACCENTS = 'Ação, maçã, coração, pôr do sol';
const NUMBERS = '12/20 · 14–18 · +5%';
const PARAGRAPH =
  'O ferreiro bateu três vezes no ferro em brasa e a runa acendeu. Ninguém na vila se lembrava de ter visto aquilo, mas todos sabiam o que significava.';

/** `0.8125rem` to `13 px`, assuming the 16 px root of the spec. */
function pixelsOf(rem: string): string {
  return `${Math.round(Number.parseFloat(rem) * 16 * 100) / 100} px`;
}

function FontCard({ font }: { font: FontInfo }) {
  const isDisplay = font.role === 'display';
  return (
    <article className="ds-font-card" data-role={font.role}>
      <h4 className="ds-font-name">{font.name}</h4>
      <p className="ds-font-meta">
        {font.use} · {font.weights} · OFL 1.1
      </p>
      <p className="ds-font-title">A forja não perdoa</p>
      {isDisplay ? (
        <p className="ds-font-accents">{ACCENTS}</p>
      ) : (
        <>
          <p>{PARAGRAPH}</p>
          <p>{ACCENTS}</p>
          <p className="numeric ds-font-numbers">{NUMBERS}</p>
        </>
      )}
      <p className="ds-font-note">{font.note}</p>
    </article>
  );
}

const SCALE = namesStartingWith('--text-').filter((name) =>
  /^--text-(xs|sm|md|lg|xl|2xl|3xl)$/.test(name),
);

export function Typography() {
  return (
    <>
      <p>
        Duas famílias: a gótica para títulos curtos e grandes (nunca abaixo de{' '}
        <code>--text-lg</code> nem em texto corrido) e a serifa para texto, rótulos e números. As
        duas têm licença OFL 1.1 e saem do próprio app, sem Google Fonts.
      </p>

      <div className="ds-font-grid">
        <FontCard font={DISPLAY_FONT} />
        <FontCard font={SERIF_FONT} />
      </div>

      <h3>Escala de tipo</h3>
      <p>A gótica só aparece a partir de --text-lg.</p>
      <div className="ds-table-wrap">
        <table className="ds-table">
          <caption className="visually-hidden">Escala de tipo em rem e em pixels</caption>
          <thead>
            <tr>
              <th scope="col">Token</th>
              <th scope="col">Tamanho</th>
              <th scope="col">Amostra</th>
            </tr>
          </thead>
          <tbody>
            {SCALE.map((name) => {
              const size = tokenValue(name);
              const showsDisplay =
                Number.parseFloat(size) >= Number.parseFloat(tokenValue('--text-lg'));
              return (
                <tr key={name}>
                  <td>
                    <code>{name}</code>
                  </td>
                  <td className="numeric">
                    {size} · {pixelsOf(size)}
                  </td>
                  <td>
                    <span style={{ fontSize: `var(${name})` }}>
                      {showsDisplay ? (
                        <span className="font-display">A forja não perdoa</span>
                      ) : (
                        'O ferreiro bateu três vezes no ferro'
                      )}
                    </span>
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
