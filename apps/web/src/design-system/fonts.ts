// The two fonts of the interface, chosen by the owner among the six candidates of I2-02 (product
// D23). The page shows and credits them; styles/fonts.css loads them and styles/tokens.css names
// them in --font-display and --font-serif.

export type FontRole = 'display' | 'serif';

export interface FontInfo {
  readonly id: string;
  readonly role: FontRole;
  readonly name: string;
  /** Where the font is used. */
  readonly use: string;
  /** The `font-family` the @fontsource package declares. */
  readonly family: string;
  readonly package: string;
  readonly version: string;
  readonly weights: string;
  /** Who holds the copyright, as the OFL file of the package says. */
  readonly authors: string;
  readonly note: string;
}

export const DISPLAY_FONT: FontInfo = {
  id: 'pirata-one',
  role: 'display',
  name: 'Pirata One',
  use: 'Título',
  family: 'Pirata One',
  package: '@fontsource/pirata-one',
  version: '5.3.1',
  weights: 'só 400',
  authors: 'Rodrigo Fuenzalida e Nicolas Massi',
  note: 'Só em títulos curtos e grandes, a partir de --text-lg. Tem um peso só: nunca se pede negrito.',
};

export const SERIF_FONT: FontInfo = {
  id: 'crimson-pro',
  role: 'serif',
  name: 'Crimson Pro',
  use: 'Texto e números',
  family: 'Crimson Pro Variable',
  package: '@fontsource-variable/crimson-pro',
  version: '5.3.1',
  weights: 'variável, 200 a 900',
  authors: 'The Crimson Pro Project Authors (Fonthausen)',
  note: 'Mais estreita, boa em tamanho pequeno. Números com lining-nums e tabular-nums.',
};

export const FONTS: readonly FontInfo[] = [DISPLAY_FONT, SERIF_FONT];
