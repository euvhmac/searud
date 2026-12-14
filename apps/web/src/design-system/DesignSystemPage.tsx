import type { ComponentType } from 'react';
import './design-system.css';
import { Brand } from './sections/Brand';
import { Colors } from './sections/Colors';
import { Components } from './sections/Components';
import { Credits } from './sections/Credits';
import { Foundations } from './sections/Foundations';
import { Icons } from './sections/Icons';
import { Rarity } from './sections/Rarity';
import { TitleScreenSection } from './sections/TitleScreenSection';
import { Typography } from './sections/Typography';
import { Voice } from './sections/Voice';

interface DesignSystemSection {
  /** The anchor and the base of the ids: `#cores`. */
  readonly id: string;
  readonly title: string;
  readonly Component: ComponentType;
}

/**
 * The sections, in the order of the page (I2 spec, 6). Each task that creates something to show
 * (brand, components, icons, title screen) adds its own entry here.
 */
const SECTIONS: readonly DesignSystemSection[] = [
  { id: 'marca', title: 'Marca', Component: Brand },
  { id: 'cores', title: 'Cores', Component: Colors },
  { id: 'raridade', title: 'Raridade', Component: Rarity },
  { id: 'tipografia', title: 'Tipografia', Component: Typography },
  { id: 'fundamentos', title: 'Espaçamento, sombras e movimento', Component: Foundations },
  { id: 'componentes', title: 'Componentes', Component: Components },
  { id: 'icones', title: 'Ícones', Component: Icons },
  { id: 'tela-inicial', title: 'Tela inicial', Component: TitleScreenSection },
  { id: 'voz', title: 'Voz e tom', Component: Voice },
  { id: 'creditos', title: 'Créditos', Component: Credits },
];

/** The page of the design system (I2 spec, 6): public, with no loader and no socket. */
export function DesignSystemPage() {
  return (
    <div className="ds-page">
      <header className="ds-header">
        <h1 className="font-display">Design system</h1>
        <p>
          Tokens, tipografia, voz e componentes do Searud. Uma página só de leitura: nada aqui chama
          o servidor.
        </p>
      </header>

      <nav className="ds-nav" aria-label="Seções do design system">
        <ul>
          {SECTIONS.map((section) => (
            <li key={section.id}>
              <a href={`#${section.id}`}>{section.title}</a>
            </li>
          ))}
        </ul>
      </nav>

      <main className="ds-main">
        {SECTIONS.map(({ id, title, Component }) => (
          <section key={id} id={id} className="ds-section" aria-labelledby={`${id}-title`}>
            <h2 id={`${id}-title`} className="font-display">
              {title}
            </h2>
            <Component />
          </section>
        ))}
      </main>
    </div>
  );
}
