// `?inline` reads the file of public/ as a data: URL, so the frames show with no request.
import faviconIco from '../../../public/favicon.ico?inline';
import emblemUrl from '../../assets/brand/emblem.webp';
import emblemHexUrl from '../../assets/brand/emblem-hex.webp';
import wordmarkUrl from '../../assets/brand/wordmark.webp';
import provenance from '../../assets/provenance.json';
import { readIcoFrames } from '../../lib/ico';

// The frames of favicon.ico, one by one: an <img> of the ICO itself would show only the largest.
const FAVICON_FRAMES = readIcoFrames(faviconIco);
/** How many times the frames are enlarged to look at the pixels (800%). */
const ZOOM = 8;

/** The size of a brand file, as the build measured it (provenance.json), for width and height. */
function sizeOf(file: string) {
  const resize = provenance.assets.find((asset) => asset.file === file)?.processing.resize;
  return { width: resize?.width, height: resize?.height };
}

const RULES = [
  'Só sobre fundo escuro: de --surface-page a --surface-raised, ou sobre a cena da tela inicial. Nunca sobre fundo claro.',
  'Área de respiro de 1/4 da altura do emblema em todos os lados (a linha tracejada abaixo).',
  'Letreiro com pelo menos 160 px de largura. Emblema com pelo menos 48 px; abaixo disso, usar o emblema hexagonal.',
  'Não recolorir, não esticar e não acrescentar brilho nem sombra: a arte já traz o seu contorno e as suas brasas.',
] as const;

export function Brand() {
  return (
    <>
      <p>
        Três peças, todas escuras e com contorno de tinta: pedra negra, ferro e brasa laranja só na
        runa.
      </p>

      <h3>Emblema principal</h3>
      <p>
        Chifres, coroa e um d20 com a runa acesa. Uso: esta página, telas de carregamento futuras e
        materiais do grupo.
      </p>
      <figure className="ds-brand-figure">
        <div className="ds-brand-stage ds-brand-clear">
          <img
            className="ds-brand-emblem"
            src={emblemUrl}
            alt="Emblema do Searud: um d20 de pedra com uma runa em brasa, coroado por chifres e lanças"
            {...sizeOf('brand/emblem.webp')}
          />
        </div>
        <figcaption>
          <code>brand/emblem.webp</code>
        </figcaption>
      </figure>

      <h3>Emblema hexagonal</h3>
      <p>
        Versão compacta: base do favicon e do ícone do app. O hexágono é forma de marca; o grid do
        mapa continua quadrado.
      </p>
      <figure className="ds-brand-figure">
        <div className="ds-brand-stage">
          <img
            className="ds-brand-emblem"
            src={emblemHexUrl}
            alt="Emblema hexagonal do Searud: o d20 com a runa em brasa dentro de uma moldura de ferro"
            {...sizeOf('brand/emblem-hex.webp')}
          />
        </div>
        <figcaption>
          <code>brand/emblem-hex.webp</code>
        </figcaption>
      </figure>

      <h3>Favicon e ícone do app</h3>
      <p>
        Feitos do emblema hexagonal. Em 16 e 32 px o anel de ferro some e fica só o hexágono do d20,
        com mais contraste, para a runa em brasa se ler na aba; em 48 px e no ícone do iOS (180 px,
        sobre <code>--color-ink</code>) o emblema vai inteiro. O fundo é transparente, para a aba
        clara e a escura do navegador.
      </p>
      <div className="ds-favicon-row">
        {FAVICON_FRAMES.map(({ size, dataUrl }) => (
          <figure key={size} className="ds-favicon-figure">
            <div className="ds-favicon-tabs">
              <span className="ds-favicon-tab" data-theme="dark">
                <img src={dataUrl} alt="" width={size} height={size} />
              </span>
              <span className="ds-favicon-tab" data-theme="light">
                <img src={dataUrl} alt="" width={size} height={size} />
              </span>
            </div>
            <figcaption>
              <code>favicon.ico</code> · {size} px
            </figcaption>
          </figure>
        ))}
        <figure className="ds-favicon-figure">
          <div className="ds-favicon-tabs">
            <img src="/apple-touch-icon.png" alt="" width={180} height={180} />
          </div>
          <figcaption>
            <code>apple-touch-icon.png</code> · 180 px
          </figcaption>
        </figure>
      </div>
      <h4>Ampliado a 800%</h4>
      <p>
        Cada quadro do <code>favicon.ico</code> ampliado oito vezes, pixel por pixel, sobre a aba
        escura e a clara: é onde se confere a leitura em 16 px.
      </p>
      <div className="ds-favicon-row">
        {FAVICON_FRAMES.map(({ size, dataUrl }) => (
          <figure key={size} className="ds-favicon-figure">
            <div className="ds-favicon-tabs">
              {(['dark', 'light'] as const).map((theme) => (
                <span key={theme} className="ds-favicon-tab" data-theme={theme}>
                  <img
                    className="ds-favicon-zoom"
                    src={dataUrl}
                    alt=""
                    width={size * ZOOM}
                    height={size * ZOOM}
                  />
                </span>
              ))}
            </div>
            <figcaption>{size} px a 800%</figcaption>
          </figure>
        ))}
      </div>

      <h3>Letreiro</h3>
      <p>&quot;SEARUD&quot; em letra gótica de pedra rachada: é o título da tela inicial.</p>
      <figure className="ds-brand-figure">
        <div className="ds-brand-stage">
          <img
            className="ds-brand-wordmark"
            src={wordmarkUrl}
            alt="SEARUD, em letras góticas de pedra com rachaduras em brasa, entre duas garras de ferro"
            {...sizeOf('brand/wordmark.webp')}
          />
        </div>
        <figcaption>
          <code>brand/wordmark.webp</code>
        </figcaption>
      </figure>

      <h3>Regras de uso</h3>
      <ul className="ds-brand-rules">
        {RULES.map((rule) => (
          <li key={rule}>{rule}</li>
        ))}
      </ul>
    </>
  );
}
