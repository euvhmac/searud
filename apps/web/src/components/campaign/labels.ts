import type { CampaignRole, Ruleset } from '@searud/shared';

/** Compact ruleset seal label used in Badges (S1 spec, 6.4–6.6). */
export function formatRulesetShort(ruleset: Ruleset): string {
  return ruleset === 'sotdl' ? 'SotDL' : 'Livre';
}

/** Full ruleset display name for detail and settings sections. */
export function formatRulesetFull(ruleset: Ruleset): string {
  return ruleset === 'sotdl' ? 'Shadow of the Demon Lord' : 'Livre';
}

/** Localized pt-BR label for a member's campaign role. */
export function formatCampaignRole(role: CampaignRole): string {
  return role === 'gm' ? 'Mestre' : 'Jogador';
}
