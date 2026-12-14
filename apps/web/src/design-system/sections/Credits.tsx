import { ALL_FONTS } from '../fonts';

export function Credits() {
  return (
    <>
      <h3>Fontes</h3>
      <p>
        Todas sob a SIL Open Font License 1.1 (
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
            {ALL_FONTS.map((font) => (
              <tr key={font.id}>
                <th scope="row">{font.name}</th>
                <td>{font.role === 'display' ? 'Título' : 'Texto e números'}</td>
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
    </>
  );
}
