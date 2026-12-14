import { useState } from 'react';
import { Toggle } from '../../components/ui';
import { type DemoProps, Specimen } from '../specimen';

export function ToggleDemo({ backdrop }: DemoProps) {
  const [useCorruption, setUseCorruption] = useState(true);
  const [muted, setMuted] = useState(false);

  return (
    <>
      <h3>Toggle</h3>
      <p>
        Interruptor em <code>&lt;button type=&quot;button&quot; role=&quot;switch&quot;&gt;</code>{' '}
        com <code>aria-checked</code>, rótulo ligado e descrição opcional. Responde ao clique,{' '}
        <kbd>Espaço</kbd> e <kbd>Enter</kbd>, acende em brasa quando ligado e respeita{' '}
        <code>prefers-reduced-motion</code>.
      </p>

      <h4>Estados</h4>
      <div className="ds-specimens ds-specimens--stack">
        <Specimen backdrop={backdrop} caption="Interativo (ligado por padrão)">
          <Toggle
            className="ds-size-wide"
            label="Usar Corrupção"
            description="Aplica pontos e marcas de corrupção nas rolagens da campanha."
            checked={useCorruption}
            onCheckedChange={setUseCorruption}
          />
        </Specimen>
        <Specimen backdrop={backdrop} caption="Interativo (desligado por padrão)">
          <Toggle
            className="ds-size-wide"
            label="Silenciar tudo"
            description="Corta música e efeitos sonoros na sua conta."
            checked={muted}
            onCheckedChange={setMuted}
          />
        </Specimen>
        <Specimen backdrop={backdrop} caption="Foco (forçado)">
          <Toggle
            className="ds-size-medium"
            label="Usar Insanidade"
            checked
            data-state="focus"
            onCheckedChange={() => {}}
          />
        </Specimen>
        <Specimen backdrop={backdrop} caption="Desabilitado">
          <Toggle
            className="ds-size-medium"
            label="Rolagens livres"
            description="Ajuste travado para jogadores."
            checked={false}
            disabled
            onCheckedChange={() => {}}
          />
        </Specimen>
      </div>
    </>
  );
}
