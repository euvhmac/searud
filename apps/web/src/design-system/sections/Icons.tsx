import { ICON_NAMES, ICON_SIZES, Icon } from '../../components/ui';
import { BackdropSwitch, Stage, useBackdrop } from '../specimen';

export function Icons() {
  const [backdrop, setBackdrop] = useBackdrop();

  return (
    <>
      <p>
        Oito ícones, cada um nos três tamanhos de uso (24, 32 e 48 px). O nome é o do objeto, não o
        da função, porque a função muda de tela para tela: o que o sino ou a porta significam fica
        com a tela. Os arquivos têm 128 px, então até o maior fica nítido em telas de alta
        densidade.
      </p>
      <BackdropSwitch value={backdrop} onChange={setBackdrop} />
      <ul className="ds-icon-grid">
        {ICON_NAMES.map((name) => (
          <li key={name} className="ds-icon-card">
            <Stage backdrop={backdrop} className="ds-icon-stage">
              {ICON_SIZES.map((size) => (
                <Icon key={size} name={name} size={size} />
              ))}
            </Stage>
            <code>{name}</code>
            <span className="ds-muted">
              icons/{name}.webp · <span className="numeric">{ICON_SIZES.join(', ')}</span> px
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}
