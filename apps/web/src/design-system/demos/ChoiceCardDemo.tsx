import { useState } from 'react';
import { ChoiceCard, type ChoiceCardOption } from '../../components/ui';
import { type DemoProps, Specimen } from '../specimen';

type RulesetChoice = 'sotdl' | 'free';
type QualityChoice = 'low' | 'medium' | 'high';

const RULESET_OPTIONS: ReadonlyArray<ChoiceCardOption<RulesetChoice>> = [
  {
    value: 'sotdl',
    title: 'Shadow of the Demon Lord',
    description: 'Automação de regras, efeitos e rolagens a partir da S3.',
    badge: 'SotDL',
    badgeTone: 'ember',
  },
  {
    value: 'free',
    title: 'Livre',
    description: 'Sem automação de regras; o mestre decide os resultados na mão.',
    badge: 'Livre',
    badgeTone: 'neutral',
  },
];

const QUALITY_OPTIONS: ReadonlyArray<ChoiceCardOption<QualityChoice>> = [
  {
    value: 'low',
    title: 'Baixa',
    description: 'Sem névoa, sem brasas e sem parallax.',
  },
  {
    value: 'medium',
    title: 'Média',
    description: 'Parallax suave e menos brasas.',
  },
  {
    value: 'high',
    title: 'Alta',
    description: 'Efeito completo da cena.',
    badge: 'Padrão',
  },
];

export function ChoiceCardDemo({ backdrop }: DemoProps) {
  const [ruleset, setRuleset] = useState<RulesetChoice>('sotdl');
  const [quality, setQuality] = useState<QualityChoice>('high');

  return (
    <>
      <h3>ChoiceCard</h3>
      <p>
        Grupo de escolha exclusiva (<code>role=&quot;radiogroup&quot;</code> com{' '}
        <code>&lt;input type=&quot;radio&quot;&gt;</code> nativos) em placas de ferro escuro com
        anel em brasa quando selecionadas. Navega pelas setas do teclado, <kbd>Home</kbd> e{' '}
        <kbd>End</kbd>.
      </p>

      <h4>Estados</h4>
      <div className="ds-specimens ds-specimens--stack">
        <Specimen backdrop={backdrop} caption="Duas placas com selo (escolha de Regras)">
          <ChoiceCard
            className="ds-size-wide"
            label="Regras da campanha"
            hint="As Regras não podem ser trocadas depois da primeira sessão."
            columns={2}
            value={ruleset}
            onValueChange={setRuleset}
            options={RULESET_OPTIONS}
          />
        </Specimen>
        <Specimen backdrop={backdrop} caption="Três placas (presets de qualidade gráfica)">
          <ChoiceCard
            className="ds-size-wide"
            label="Qualidade gráfica"
            columns={3}
            value={quality}
            onValueChange={setQuality}
            options={QUALITY_OPTIONS}
          />
        </Specimen>
        <Specimen backdrop={backdrop} caption="Desabilitado (travado após a primeira sessão)">
          <ChoiceCard
            className="ds-size-wide"
            label="Regras travadas"
            columns={2}
            disabled
            value="sotdl"
            onValueChange={() => {}}
            options={RULESET_OPTIONS}
          />
        </Specimen>
      </div>
    </>
  );
}
