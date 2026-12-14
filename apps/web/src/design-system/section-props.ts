import type { FontChoice } from './fonts';

/** What the page hands to each section; most sections ignore it. */
export interface SectionProps {
  readonly fonts: FontChoice;
  readonly onFontsChange: (next: FontChoice) => void;
}
