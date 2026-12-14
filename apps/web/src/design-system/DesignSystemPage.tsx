import { type ComponentType, useState } from 'react';
import './candidate-fonts';
import './design-system.css';
import { DEFAULT_FONTS, type FontChoice, findFont, stackOf } from './fonts';
import { cssVars } from './parts';
import type { SectionProps } from './section-props';
import { Colors } from './sections/Colors';
import { Credits } from './sections/Credits';
import { Foundations } from './sections/Foundations';
import { Rarity } from './sections/Rarity';
import { Typography } from './sections/Typography';
import { Voice } from './sections/Voice';

interface DesignSystemSection {
  /** The anchor and the base of the ids: `#cores`. */
  readonly id: string;
  readonly title: string;
  readonly Component: ComponentType<SectionProps>;
}

/**
 * The sections, in the order of the page (I2 spec, 6). Each task that creates something to show
 * (brand, components, icons, title screen) adds its own entry here.
 */
const SECTIONS: readonly DesignSystemSection[] = [
  { id: 'cores', title: 'Cores', Component: Colors },
  { id: 'raridade', title: 'Raridade', Component: Rarity },
  { id: 'tipografia', title: 'Tipografia', Component: Typography },
  { id: 'fundamentos', title: 'Espaçamento, sombras e movimento', Component: Foundations },
  { id: 'voz', title: 'Voz e tom', Component: Voice },
  { id: 'creditos', title: 'Créditos', Component: Credits },
];

/** The page of the design system (I2 spec, 6): public, with no loader and no socket. */
export function DesignSystemPage() {
  const [fonts, setFonts] = useState<FontChoice>(DEFAULT_FONTS);

  return (
    <div
      className="ds-page"
      data-font-display={fonts.display}
      data-font-serif={fonts.serif}
      style={cssVars({
        '--font-display': stackOf(findFont(fonts.display, 'display')),
        '--font-serif': stackOf(findFont(fonts.serif, 'serif')),
      })}
    >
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
            <Component fonts={fonts} onFontsChange={setFonts} />
          </section>
        ))}
      </main>
    </div>
  );
}
