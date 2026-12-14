import { Icon } from '../../components/ui';
import { type DemoProps, Specimen } from '../specimen';

export function IconDemo({ backdrop }: DemoProps) {
  return (
    <>
      <h3>Icon</h3>
      <p>
        Sem <code>label</code> o ícone é decoração e some para o leitor de tela (
        <code>alt=&quot;&quot;</code> e <code>aria-hidden</code>); com <code>label</code> ele é uma
        imagem com nome. Os oito ícones, nos três tamanhos, estão na seção{' '}
        <a href="#icones">Ícones</a>.
      </p>
      <div className="ds-specimens">
        <Specimen backdrop={backdrop} caption="Decorativo, ao lado de um texto que já diz tudo">
          <span className="ds-inline">
            <Icon name="bell" size={32} /> Avisos
          </span>
        </Specimen>
        <Specimen backdrop={backdrop} caption="Com label: uma imagem com nome (“Sair”)">
          <Icon name="door" size={48} label="Sair" />
        </Specimen>
      </div>
    </>
  );
}
