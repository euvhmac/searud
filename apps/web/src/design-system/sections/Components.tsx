import type { ComponentType } from 'react';
import { BadgeDemo } from '../demos/BadgeDemo';
import { BarDemo } from '../demos/BarDemo';
import { ButtonDemo } from '../demos/ButtonDemo';
import { ChoiceCardDemo } from '../demos/ChoiceCardDemo';
import { DividerDemo } from '../demos/DividerDemo';
import { FrameDemo } from '../demos/FrameDemo';
import { IconDemo } from '../demos/IconDemo';
import { ItemSlotDemo } from '../demos/ItemSlotDemo';
import { ModalDemo } from '../demos/ModalDemo';
import { NotificationDemo } from '../demos/NotificationDemo';
import { OrbDemo } from '../demos/OrbDemo';
import { PanelDemo } from '../demos/PanelDemo';
import { RangeSliderDemo } from '../demos/RangeSliderDemo';
import { TextAreaDemo } from '../demos/TextAreaDemo';
import { TextFieldDemo } from '../demos/TextFieldDemo';
import { ToggleDemo } from '../demos/ToggleDemo';
import { TooltipDemo } from '../demos/TooltipDemo';
import { BackdropSwitch, type DemoProps, useBackdrop } from '../specimen';

/**
 * One demo per component, each in its own file in demos/ and each with an h3 of its own. The tasks
 * that add components (I2-06, I2-07, S1-06) add a file and one line here.
 */
const DEMOS: ReadonlyArray<{ id: string; Demo: ComponentType<DemoProps> }> = [
  { id: 'frame', Demo: FrameDemo },
  { id: 'panel', Demo: PanelDemo },
  { id: 'button', Demo: ButtonDemo },
  { id: 'divider', Demo: DividerDemo },
  { id: 'icon', Demo: IconDemo },
  { id: 'bar', Demo: BarDemo },
  { id: 'orb', Demo: OrbDemo },
  { id: 'text-field', Demo: TextFieldDemo },
  { id: 'notification', Demo: NotificationDemo },
  { id: 'tooltip', Demo: TooltipDemo },
  { id: 'item-slot', Demo: ItemSlotDemo },
  { id: 'modal', Demo: ModalDemo },
  { id: 'badge', Demo: BadgeDemo },
  { id: 'text-area', Demo: TextAreaDemo },
  { id: 'toggle', Demo: ToggleDemo },
  { id: 'range-slider', Demo: RangeSliderDemo },
  { id: 'choice-card', Demo: ChoiceCardDemo },
];

export function Components() {
  const [backdrop, setBackdrop] = useBackdrop();

  return (
    <>
      <p>
        Os componentes de base. Cada peça de arte aparece nos tamanhos mínimo, médio e largo e sobre
        três fundos de teste: o escuro e o claro mostram halo ou franja na borda da arte, e o xadrez
        mostra as partes transparentes. Os rebites têm de continuar redondos e nunca pode sobrar
        meio rebite na emenda.
      </p>
      <BackdropSwitch value={backdrop} onChange={setBackdrop} />
      {DEMOS.map(({ id, Demo }) => (
        <Demo key={id} backdrop={backdrop} />
      ))}
    </>
  );
}
