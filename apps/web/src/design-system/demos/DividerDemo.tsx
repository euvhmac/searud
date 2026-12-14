import { Divider } from '../../components/ui';
import { type DemoProps, Specimen } from '../specimen';

export function DividerDemo({ backdrop }: DemoProps) {
  return (
    <>
      <h3>Divider</h3>
      <p>
        Um <code>&lt;hr&gt;</code> nativo, decorativo. A viga tem ponta de lança e uma runa no meio,
        que não se repetem: é uma imagem só, centrada, de até 384 px. Num espaço mais estreito ela
        encolhe sem esticar.
      </p>
      <div className="ds-specimens ds-specimens--stack">
        <Specimen backdrop={backdrop} caption="Estreito (12 rem)">
          <div className="ds-size-narrow">
            <Divider />
          </div>
        </Specimen>
        <Specimen
          backdrop={backdrop}
          caption="Largo (a largura toda): continua com 384 px, centrado"
        >
          <Divider />
        </Specimen>
      </div>
    </>
  );
}
