import provenance from '../../assets/provenance.json';
import { FONTS } from '../fonts';

const PROVENANCE_URL =
  'https://github.com/euvhmac/searud/blob/main/apps/web/src/assets/provenance.json';

interface RawImage {
  readonly source: string;
  readonly model: string;
  readonly generatedAt: string;
  readonly files: string[];
}

/** `../../public/favicon.ico` (relative to src/assets, as the provenance writes it) is `public/favicon.ico`. */
const shown = (file: string) => file.replace('../../', '');

/** The raw images, one line each, with what came out of them: the single source is provenance.json. */
const SOURCES = provenance.assets.reduce<RawImage[]>((sources, asset) => {
  const known = sources.find((item) => item.source === asset.source);
  if (known) {
    known.files.push(asset.file);
  } else {
    sources.push({
      source: asset.source,
      model: asset.model,
      generatedAt: asset.generatedAt,
      files: [asset.file],
    });
  }
  return sources;
}, []);

export function Credits() {
  return (
    <>
      <h3>Fontes</h3>
      <p>
        Ambas sob a SIL Open Font License 1.1 (
        <a href="https://openfontlicense.org/open-font-license-official-text/" rel="noreferrer">
          texto oficial
        </a>
        ), empacotadas pelo projeto Fontsource e servidas pelo próprio Searud: nenhuma chamada a
        terceiros. O arquivo de licença de cada uma vem dentro do pacote.
      </p>
      <div className="ds-table-wrap">
        <table className="ds-table">
          <caption className="visually-hidden">Fontes, autores e pacotes</caption>
          <thead>
            <tr>
              <th scope="col">Fonte</th>
              <th scope="col">Uso</th>
              <th scope="col">Autoria</th>
              <th scope="col">Pacote</th>
            </tr>
          </thead>
          <tbody>
            {FONTS.map((font) => (
              <tr key={font.id}>
                <th scope="row">{font.name}</th>
                <td>{font.use}</td>
                <td>{font.authors}</td>
                <td>
                  <code>
                    {font.package}@{font.version}
                  </code>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3>Imagens</h3>
      <p>
        Todas as imagens do app foram geradas com um modelo de imagem a partir dos prompts de{' '}
        <code>docs/arte/prompts-i2/</code>, sem alteração do texto, e passaram pelo pipeline do
        projeto (recorte, limpeza da borda, redução e WebP). Modelo, data, prompt, hash do original
        e parâmetros de cada arquivo estão no{' '}
        <a href={PROVENANCE_URL} rel="noreferrer">
          provenance.json
        </a>
        .
      </p>
      <ul className="ds-list ds-credit-images">
        {SOURCES.map(({ source, model, generatedAt, files }) => (
          <li key={source}>
            <code>{source}</code> · {model}, <span className="numeric">{generatedAt}</span>
            <span className="ds-muted"> → {files.map(shown).join(', ')}</span>
          </li>
        ))}
      </ul>
    </>
  );
}
