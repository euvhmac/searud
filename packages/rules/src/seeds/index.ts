import { type CampaignSeed, CampaignSeedSchema } from '../schemas';
import demoCampaignJson from './demo-campaign.json' with { type: 'json' };

/** Canonical slug of the original Searud demonstration campaign ("Cinzas de Valgris"). */
export const DEMO_CAMPAIGN_ID = 'cinzas_de_valgris' as const;

/**
 * Loads, validates, and returns a fresh typed copy of the 100% original dark-fantasy
 * demonstration campaign seed ("Cinzas de Valgris", S3 spec 9, DP-14).
 *
 * Uses a static JSON import with zero Node I/O so `@searud/rules` remains pure across
 * both Node and browser environments.
 */
export function loadDemoCampaignSeed(): CampaignSeed {
  return CampaignSeedSchema.parse(demoCampaignJson);
}
