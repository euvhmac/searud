import { ALL_FONTS, DISPLAY_FONTS, type FontCandidate, SERIF_FONTS, stackOf } from '../fonts';
import type { SectionProps } from '../section-props';
import { namesStartingWith, tokenValue } from '../tokens-data';

const ACCENTS = 'Ação, maçã, coração, pôr do sol';
const NUMBERS = '12/20 · 14–18 · +5%';
const PARAGRAPH =
  'O ferreiro bateu três vezes no ferro em brasa e a runa acendeu. Ninguém na vila se lembrava de ter visto aquilo, mas todos sabiam o que significava.';

/** `0.8125rem` to `13 px`, assuming the 16 px root of the spec. */
function pixelsOf(rem: string): string {
  return `${Math.round(Number.parseFloat(rem) * 16 * 100) / 100} px`;
}

function FontCard({ font }: { font: FontCandidate }) {
  const isDisplay = font.role === 'display';
  return (
    <article className="ds-font-card" style={{ fontFamily: stackOf(font) }}>
      <h4 className="ds-font-name">{font.name}</h4>
      <p className="ds-font-meta">
        {isDisplay ? 'Título' : 'Texto e números'} · {font.weights} · OFL 1.1
      </p>
      <p className="ds-font-title">A forja não perdoa</p>
      {isDisplay ? (
        <p className="ds-font-accents">{ACCENTS}</p>
      ) : (
        <>
          <p>{PARAGRAPH}</p>
          <p>{ACCENTS}</p>
        </>
      )}
      <p className="numeric ds-font-numbers">{NUMBERS}</p>
      <p className="ds-font-note">{font.note}</p>
    </article>
  );
}

const SCALE = namesStartingWith('--text-').filter((name) =>
  /^--text-(xs|sm|md|lg|xl|2xl|3xl)$/.test(name),
);

export function Typography({ fonts, onFontsChange }: SectionProps) {
  return (
    <>
      <p>
        Duas famílias: a gótica para títulos curtos e grandes (nunca abaixo de{' '}
        <code>--text-lg</code> nem em texto corrido) e a serifa para texto, rótulos e números. Todas
        têm licença OFL 1.1 e saem do próprio app, sem Google Fonts. Escolha o par nos seletores: a
        página inteira muda e a escolha vale só aqui.
      </p>

      <div className="ds-controls">
        <label className="ds-field">
          <span>Fonte de título</span>
          <select
            value={fonts.display}
            onChange={(event) => onFontsChange({ ...fonts, display: event.target.value })}
          >
            {DISPLAY_FONTS.map((font) => (
              <option key={font.id} value={font.id}>
                {font.name}
              </option>
            ))}
          </select>
        </label>
        <label className="ds-field">
          <span>Fonte de texto</span>
          <select
            value={fonts.serif}
            onChange={(event) => onFontsChange({ ...fonts, serif: event.target.value })}
          >
            {SERIF_FONTS.map((font) => (
              <option key={font.id} value={font.id}>
                {font.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      <h3>Candidatas de título</h3>
      <div className="ds-font-grid">
        {ALL_FONTS.filter((font) => font.role === 'display').map((font) => (
          <FontCard key={font.id} font={font} />
        ))}
      </div>

      <h3>Candidatas de texto e números</h3>
      <div className="ds-font-grid">
        {ALL_FONTS.filter((font) => font.role === 'serif').map((font) => (
          <FontCard key={font.id} font={font} />
        ))}
      </div>

      <h3>Escala de tipo</h3>
      <p>Com o par escolhido nos seletores. A gótica só aparece a partir de --text-lg.</p>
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
