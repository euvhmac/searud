import emblemUrl from '../../assets/brand/emblem.webp';
import emblemHexUrl from '../../assets/brand/emblem-hex.webp';
import wordmarkUrl from '../../assets/brand/wordmark.webp';
import provenance from '../../assets/provenance.json';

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
