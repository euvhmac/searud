/**
 * The six rarities of an item (domain D17; art bible 3.3; I2 spec, 4.2 and 4.3), from the most
 * common to the rarest. The color of a rarity lives only in the interface: the name in a tooltip,
 * the ring of a slot. The color is never the only sign (the label is always written, and a slot
 * shows `marks` diamonds), so a color-blind player can still tell the six apart.
 */
export const RARITY_IDS = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic'] as const;

export type RarityId = (typeof RARITY_IDS)[number];

export interface Rarity {
  /** In English, like every identifier: it is also the value of `data-rarity`. */
  readonly id: RarityId;
  /** What the interface writes: "Épico". */
  readonly label: string;
  /** The color token of tokens.css. */
  readonly token: `--rarity-${RarityId}`;
  /** Diamonds a filled slot shows in its lower edge: 0 (common) to 5 (mythic). */
  readonly marks: 0 | 1 | 2 | 3 | 4 | 5;
}

export const RARITIES: readonly Rarity[] = [
  { id: 'common', label: 'Comum', token: '--rarity-common', marks: 0 },
  { id: 'uncommon', label: 'Incomum', token: '--rarity-uncommon', marks: 1 },
  { id: 'rare', label: 'Raro', token: '--rarity-rare', marks: 2 },
  { id: 'epic', label: 'Épico', token: '--rarity-epic', marks: 3 },
  { id: 'legendary', label: 'Lendário', token: '--rarity-legendary', marks: 4 },
  { id: 'mythic', label: 'Mítico', token: '--rarity-mythic', marks: 5 },
];

const BY_ID: ReadonlyMap<RarityId, Rarity> = new Map(RARITIES.map((rarity) => [rarity.id, rarity]));

/** The rarity with that id. The id is a closed type, so there is always one. */
export function rarityOf(id: RarityId): Rarity {
  const rarity = BY_ID.get(id);
  if (rarity === undefined) throw new Error(`unknown rarity ${id}`);
  return rarity;
}
