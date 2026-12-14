import { Button, LinkButton } from '../../components/ui';
import { type DemoProps, Specimen } from '../specimen';
import { sliceOf } from './slice-of';

export function ButtonDemo({ backdrop }: DemoProps) {
  return (
    <>
      <h3>Button e LinkButton</h3>
      <p>
        Um <code>&lt;button&gt;</code> nativo (<code>type=&quot;button&quot;</code> por padrão) com
        a arte dos quatro estados. Ao passar o mouse as runas acendem por opacidade; ao pressionar,
        o botão desce 1 px. A altura é fixa (49 px): só a largura varia. <code>LinkButton</code> é o
        mesmo visual num <code>&lt;a&gt;</code>. Arte: <code>ui/button-*.webp</code>, slice{' '}
        <span className="numeric">{sliceOf('ui/button-normal.webp')}</span>, tamanho mínimo{' '}
        <span className="numeric">66 × 49</span> px.
      </p>

      <h4>Estados</h4>
      <p className="ds-muted">
        Passe o mouse, pressione e use o <kbd>Tab</kbd> no primeiro para ver os estados de verdade;
        os demais são forçados, só para a página.
      </p>
      <div className="ds-specimens">
        <Specimen backdrop={backdrop} caption="Normal">
          <Button>Entrar</Button>
        </Specimen>
        <Specimen backdrop={backdrop} caption="Hover (forçado)">
          <Button data-state="hover">Entrar</Button>
        </Specimen>
        <Specimen backdrop={backdrop} caption="Pressionado (forçado)">
          <Button data-state="pressed">Entrar</Button>
        </Specimen>
        <Specimen backdrop={backdrop} caption="Foco (forçado)">
          <Button data-state="focus">Entrar</Button>
        </Specimen>
        <Specimen backdrop={backdrop} caption="Desabilitado">
          <Button disabled>Entrar</Button>
        </Specimen>
      </div>

      <h4>Tamanhos</h4>
      <div className="ds-specimens ds-specimens--stack">
        <Specimen backdrop={backdrop} caption="Mínimo: sem rótulo, 66 × 49 px">
          <Button aria-label="Botão vazio, no tamanho mínimo" className="ds-size-min" />
        </Specimen>
        <Specimen backdrop={backdrop} caption="Médio: o tamanho do rótulo">
          <Button>Entrar com Google</Button>
        </Specimen>
        <Specimen backdrop={backdrop} caption="Largo: a largura toda">
          <Button className="ds-size-wide">Voltar ao início</Button>
        </Specimen>
        <Specimen backdrop={backdrop} caption="LinkButton: um link com a cara de botão">
          <LinkButton href="#componentes">Política de privacidade</LinkButton>
        </Specimen>
      </div>
    </>
  );
}
