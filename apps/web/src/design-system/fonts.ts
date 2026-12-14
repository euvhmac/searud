// The font candidates of I2 (spec 4.5). The page lets the owner swap --font-display and
// --font-serif to compare them; I2-09 keeps the chosen pair, uninstalls the others and removes this.

export type FontRole = 'display' | 'serif';

export interface FontCandidate {
  readonly id: string;
  readonly role: FontRole;
  readonly name: string;
  /** The `font-family` the @fontsource package declares. */
  readonly family: string;
  readonly package: string;
  readonly version: string;
  readonly weights: string;
  /** Who holds the copyright, as the OFL file of the package says. */
  readonly authors: string;
  readonly note: string;
}

const FALLBACK = 'Georgia, "Times New Roman", serif';

export const DISPLAY_FONTS: readonly FontCandidate[] = [
  {
    id: 'grenze-gotisch',
    role: 'display',
    name: 'Grenze Gotisch',
    family: 'Grenze Gotisch Variable',
    package: '@fontsource-variable/grenze-gotisch',
    version: '5.3.1',
    weights: 'variável, 100 a 900',
    authors: 'The Grenze Gotisch Project Authors (Omnibus-Type)',
    note: 'Padrão provisório. Gótica legível, com vários pesos; a mais próxima do título da maquete.',
  },
  {
    id: 'pirata-one',
    role: 'display',
    name: 'Pirata One',
    family: 'Pirata One',
    package: '@fontsource/pirata-one',
    version: '5.3.1',
    weights: 'só 400',
    authors: 'Rodrigo Fuenzalida e Nicolas Massi',
    note: 'Leve e legível, menos pesada.',
  },
  {
    id: 'unifrakturcook',
    role: 'display',
    name: 'UnifrakturCook',
    family: 'UnifrakturCook',
    package: '@fontsource/unifrakturcook',
    version: '5.3.1',
    weights: 'só 700',
    authors: "j. 'mach' wust e Peter Wiegel",
    note: 'Fraktur clássica; a menos legível, só para títulos grandes.',
  },
];

export const SERIF_FONTS: readonly FontCandidate[] = [
  {
    id: 'alegreya',
    role: 'serif',
    name: 'Alegreya',
    family: 'Alegreya Variable',
    package: '@fontsource-variable/alegreya',
    version: '5.3.1',
    weights: 'variável, 400 a 900',
    authors: 'The Alegreya Project Authors (Huerta Tipográfica)',
    note: 'Padrão provisório. Feita para texto longo, números firmes, combina com gótica.',
  },
  {
    id: 'eb-garamond',
    role: 'serif',
    name: 'EB Garamond',
    family: 'EB Garamond Variable',
    package: '@fontsource-variable/eb-garamond',
    version: '5.3.1',
    weights: 'variável, 400 a 800',
    authors: 'The EB Garamond Project Authors',
    note: 'Clássica; números antigos por padrão, por isso exige lining-nums.',
  },
  {
    id: 'crimson-pro',
    role: 'serif',
    name: 'Crimson Pro',
    family: 'Crimson Pro Variable',
    package: '@fontsource-variable/crimson-pro',
    version: '5.3.1',
    weights: 'variável, 200 a 900',
    authors: 'The Crimson Pro Project Authors (Fonthausen)',
    note: 'Mais estreita, boa em tamanho pequeno.',
  },
];

export const ALL_FONTS: readonly FontCandidate[] = [...DISPLAY_FONTS, ...SERIF_FONTS];

/** The `font-family` value for a candidate, with the same fallback as styles/tokens.css. */
export function stackOf(font: FontCandidate): string {
  return `"${font.family}", ${FALLBACK}`;
}

export interface FontChoice {
  readonly display: string;
  readonly serif: string;
}

/** The pair that styles/tokens.css and styles/fonts.css load for every page. */
export const DEFAULT_FONTS: FontChoice = { display: 'grenze-gotisch', serif: 'alegreya' };

export function findFont(id: string, role: FontRole): FontCandidate {
  const list = role === 'display' ? DISPLAY_FONTS : SERIF_FONTS;
  const found = list.find((font) => font.id === id) ?? list[0];
  if (found === undefined) throw new Error(`no ${role} font candidates`);
  return found;
}
