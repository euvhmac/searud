import { DEFAULT_SOTDL_SETTINGS } from '@searud/shared';
import { describe, expect, it } from 'vitest';
import {
  advanceTurnEnd,
  advanceTurnStart,
  createEngineState,
  resolveAction,
  type SotdlEngineState,
  useInventoryItem,
} from '../engine';
import { RARITY_IDS } from '../ids';
import { formatRuleLogEntryPtBr, type RuleLogEntry } from '../log';
import { createSeededRng, createSequenceRng } from '../rng';
import { rollEncounterTable } from '../schemas';
import {
  computeSotdlDerivedStats,
  type ItemDefinition,
  instantiateCharacterFromClass,
  instantiateCreature,
  type SotdlCharacterSheet,
} from '../sheets';
import { validateAndDryRunCampaignSeed } from '../validation';
import demoCampaignJson from './demo-campaign.json' with { type: 'json' };
import { DEMO_CAMPAIGN_ID, loadDemoCampaignSeed } from './index';

function buildItemCatalog(
  items: readonly ItemDefinition[],
): Readonly<Record<string, ItemDefinition>> {
  const catalog: Record<string, ItemDefinition> = {};
  for (const item of items) {
    catalog[item.id] = item;
  }
  return catalog;
}

function equipCatalogItem(
  hero: SotdlCharacterSheet,
  item: ItemDefinition,
  instanceId: string,
): SotdlCharacterSheet {
  if (item.equipSlot === null) {
    return hero;
  }
  const slotToOccupy = item.equipSlot;
  const freedInventory = hero.inventory.map((entry) => {
    if (entry.equippedSlot === null) {
      return entry;
    }
    const conflicts =
      entry.equippedSlot === slotToOccupy ||
      (slotToOccupy === 'two_hand' &&
        (entry.equippedSlot === 'main_hand' || entry.equippedSlot === 'off_hand')) ||
      ((slotToOccupy === 'main_hand' || slotToOccupy === 'off_hand') &&
        entry.equippedSlot === 'two_hand');

    return conflicts ? { ...entry, equippedSlot: null } : entry;
  });

  return {
    ...hero,
    inventory: [
      ...freedInventory,
      {
        instanceId,
        itemId: item.id,
        quantity: 1,
        equippedSlot: slotToOccupy,
      },
    ],
  };
}

interface DemoSimulationSummary {
  readonly state: SotdlEngineState;
  readonly logs: readonly RuleLogEntry[];
  readonly formattedLogs: readonly string[];
}

function runFullDemoRoundSimulation(seedNumber: number): DemoSimulationSummary {
  const seed = loadDemoCampaignSeed();
  if (seed.ruleset !== 'sotdl') {
    throw new Error('Expected demo campaign seed to use the "sotdl" ruleset.');
  }

  const itemCatalog = buildItemCatalog(seed.items);
  const classById = new Map(seed.classes.map((cls) => [cls.id, cls]));
  const creatureById = new Map(seed.creatures.map((creature) => [creature.id, creature]));

  const oathswornClass = classById.get('ash_oathsworn');
  const mercenaryClass = classById.get('frontier_mercenary');
  const conjurorClass = classById.get('soot_conjuror');
  const watcherClass = classById.get('ruins_watcher');
  if (
    oathswornClass === undefined ||
    mercenaryClass === undefined ||
    conjurorClass === undefined ||
    watcherClass === undefined
  ) {
    throw new Error('Missing expected demo classes.');
  }

  const ghoulDef = creatureById.get('catacomb_ghoul');
  const impDef = creatureById.get('slag_imp');
  const huskDef = creatureById.get('gallows_husk');
  const bruteDef = creatureById.get('charcoal_horned_brute');
  if (
    ghoulDef === undefined ||
    impDef === undefined ||
    huskDef === undefined ||
    bruteDef === undefined
  ) {
    throw new Error('Missing expected demo creatures.');
  }

  const chainmail = itemCatalog.riveted_chainmail;
  const flangedMace = itemCatalog.masterwork_flanged_mace;
  const vaelenBlade = itemCatalog.vaelen_ancient_blade;
  const reliquaryStaff = itemCatalog.fallen_order_reliquary_staff;
  if (
    chainmail === undefined ||
    flangedMace === undefined ||
    vaelenBlade === undefined ||
    reliquaryStaff === undefined
  ) {
    throw new Error('Missing expected catalog items for simulation.');
  }

  // Instantiate all 4 heroes from the 4 demo classes and equip higher-rarity seed items.
  const baldo = equipCatalogItem(
    equipCatalogItem(
      instantiateCharacterFromClass(oathswornClass, {
        id: 'hero_baldo',
        name: 'Baldo',
        armorStyleId: 'riveted_plate',
        itemCatalog,
        settings: seed.rulesetSettings,
        tags: ['human'],
      }),
      chainmail,
      'inv_baldo_chainmail',
    ),
    flangedMace,
    'inv_baldo_flanged_mace',
  );

  const tormen = equipCatalogItem(
    instantiateCharacterFromClass(mercenaryClass, {
      id: 'hero_tormen',
      name: 'Tormen',
      armorStyleId: 'brigandine_cloak',
      itemCatalog,
      settings: seed.rulesetSettings,
      tags: ['human'],
    }),
    vaelenBlade,
    'inv_tormen_vaelen_blade',
  );

  const vespera = equipCatalogItem(
    instantiateCharacterFromClass(conjurorClass, {
      id: 'hero_vespera',
      name: 'Vespera',
      armorStyleId: 'fallen_order_vestments',
      itemCatalog,
      settings: seed.rulesetSettings,
      tags: ['human'],
    }),
    reliquaryStaff,
    'inv_vespera_reliquary_staff',
  );

  const corvo = instantiateCharacterFromClass(watcherClass, {
    id: 'hero_corvo',
    name: 'Corvo',
    armorStyleId: 'dark_mantle_plates',
    itemCatalog,
    settings: seed.rulesetSettings,
    tags: ['human'],
  });

  // Instantiate all 4 original creatures.
  const ghoul = instantiateCreature(ghoulDef, {
    id: 'enemy_ghoul',
    startingAppliedSeq: 1,
    settings: seed.rulesetSettings,
  });
  const imp = instantiateCreature(impDef, {
    id: 'enemy_imp',
    startingAppliedSeq: 10,
    settings: seed.rulesetSettings,
  });
  const husk = instantiateCreature(huskDef, {
    id: 'enemy_husk',
    startingAppliedSeq: 20,
    settings: seed.rulesetSettings,
  });
  const brute = instantiateCreature(bruteDef, {
    id: 'enemy_brute',
    startingAppliedSeq: 30,
    settings: seed.rulesetSettings,
  });

  // Ensure Baldo and Tormen start slightly bruised so healing from bandage/tonic is observable.
  const bruisedBaldo: SotdlCharacterSheet = { ...baldo, currentHp: baldo.currentHp - 2 };
  const bruisedTormen: SotdlCharacterSheet = { ...tormen, currentHp: tormen.currentHp - 4 };

  let state = createEngineState({
    ruleset: 'sotdl',
    settings: seed.rulesetSettings,
    actors: [bruisedBaldo, bruisedTormen, vespera, corvo, ghoul, imp, husk, brute],
    itemCatalog,
  });

  const rng = createSeededRng(seedNumber);
  const logs: RuleLogEntry[] = [];

  const record = (result: {
    readonly state: SotdlEngineState;
    readonly logs: readonly RuleLogEntry[];
  }): void => {
    state = result.state;
    logs.push(...result.logs);
  };

  // 1. Vespera raises Ash Veil (ember_ward) and unleashes Ember Sphere across multiple enemies.
  record(advanceTurnStart(state, 'hero_vespera', rng));
  record(resolveAction(state, { actorId: 'hero_vespera', action: 'ash_veil' }, rng));
  record(
    resolveAction(
      state,
      {
        actorId: 'hero_vespera',
        action: 'ember_sphere',
        targetIds: ['enemy_ghoul', 'enemy_imp', 'enemy_brute'],
      },
      rng,
    ),
  );
  record(advanceTurnEnd(state, 'hero_vespera', rng));

  // 2. Carniçal das Catacumbas slashes Baldo with Infected Claw (extraBoons guarantees bleeding tick).
  record(advanceTurnStart(state, 'enemy_ghoul', rng));
  record(
    resolveAction(
      state,
      {
        actorId: 'enemy_ghoul',
        action: 'infected_claw',
        targetIds: ['hero_baldo'],
        extraBoons: 3,
      },
      rng,
    ),
  );
  record(advanceTurnEnd(state, 'enemy_ghoul', rng));

  // 3. Baldo strikes the Charcoal Horned Brute with Flanged Mace (triggers furnace_hide on_damaged)
  //    and ends his turn (ticks bleeding), then uses Boiled Linen Bandage on his follow-up turn.
  record(advanceTurnStart(state, 'hero_baldo', rng));
  record(
    resolveAction(
      state,
      {
        actorId: 'hero_baldo',
        action: 'flanged_mace_smash',
        targetIds: ['enemy_brute'],
        extraBoons: 2,
      },
      rng,
    ),
  );
  record(advanceTurnEnd(state, 'hero_baldo', rng));

  const baldoSheet = state.actors.hero_baldo;
  const bandageEntry = baldoSheet?.inventory.find(
    (entry) => entry.itemId === 'boiled_linen_bandage',
  );
  if (bandageEntry === undefined) {
    throw new Error('Expected Baldo to carry boiled_linen_bandage.');
  }
  const bandageResult = useInventoryItem(
    state,
    { actorId: 'hero_baldo', inventoryInstanceId: bandageEntry.instanceId },
    rng,
  );
  expect(bandageResult.consumed).toBe(true);
  expect(bandageResult.remainingQuantity).toBe(0);
  record(bandageResult);

  // 4. Esfolado da Forca targets Tormen with Noose Gaze (frightened) and Rusted Touch (aging_curse).
  record(advanceTurnStart(state, 'enemy_husk', rng));
  record(
    resolveAction(
      state,
      {
        actorId: 'enemy_husk',
        action: 'noose_gaze',
        targetIds: ['hero_tormen'],
        extraBoons: 2,
      },
      rng,
    ),
  );
  record(
    resolveAction(
      state,
      {
        actorId: 'enemy_husk',
        action: 'rusted_touch',
        targetIds: ['hero_tormen'],
        extraBoons: 2,
      },
      rng,
    ),
  );
  record(advanceTurnEnd(state, 'enemy_husk', rng));

  // 5. Tormen retaliates with Vaelen Ancient Blade and drinks Ashroot Tonic from his bag.
  record(advanceTurnStart(state, 'hero_tormen', rng));
  record(
    resolveAction(
      state,
      {
        actorId: 'hero_tormen',
        action: 'vaelen_execution_cut',
        targetIds: ['enemy_husk'],
        extraBoons: 2,
      },
      rng,
    ),
  );
  const tormenSheet = state.actors.hero_tormen;
  const tonicEntry = tormenSheet?.inventory.find((entry) => entry.itemId === 'ashroot_tonic');
  if (tonicEntry === undefined) {
    throw new Error('Expected Tormen to carry ashroot_tonic.');
  }
  const tonicResult = useInventoryItem(
    state,
    { actorId: 'hero_tormen', inventoryInstanceId: tonicEntry.instanceId },
    rng,
  );
  expect(tonicResult.consumed).toBe(true);
  expect(tonicResult.remainingQuantity).toBe(0);
  record(tonicResult);
  record(advanceTurnEnd(state, 'hero_tormen', rng));

  // 6. Diabrete de Escória spits embers at Corvo; Corvo fires Barbed Quarrel at the Imp.
  record(advanceTurnStart(state, 'enemy_imp', rng));
  record(
    resolveAction(
      state,
      {
        actorId: 'enemy_imp',
        action: 'ember_spit',
        targetIds: ['hero_corvo'],
        extraBoons: 1,
      },
      rng,
    ),
  );
  record(advanceTurnEnd(state, 'enemy_imp', rng));

  record(advanceTurnStart(state, 'hero_corvo', rng));
  record(
    resolveAction(
      state,
      {
        actorId: 'hero_corvo',
        action: 'barbed_quarrel',
        targetIds: ['enemy_imp'],
        extraBoons: 2,
      },
      rng,
    ),
  );

  // Corvo also tests the locked iron door challenge from the battlemap.
  const chapelMap = seed.battlemaps[0];
  const doorInteraction = chapelMap?.interactions.find((item) => item.id === 'catacomb_iron_door');
  if (doorInteraction?.challengeAction === undefined) {
    throw new Error('Expected locked door challenge action on battlemap.');
  }
  record(
    resolveAction(
      state,
      {
        actorId: 'hero_corvo',
        action: doorInteraction.challengeAction,
      },
      rng,
    ),
  );
  record(advanceTurnEnd(state, 'hero_corvo', rng));

  // 7. Bruto de Carvão e Chifre strikes Vespera (triggers Vespera's ember_ward on_damaged)
  //    and unleashes Cinder Bellow against Baldo and Tormen.
  record(advanceTurnStart(state, 'enemy_brute', rng));
  record(
    resolveAction(
      state,
      {
        actorId: 'enemy_brute',
        action: 'horned_rend',
        targetIds: ['hero_vespera'],
        extraBoons: 2,
      },
      rng,
    ),
  );
  record(
    resolveAction(
      state,
      {
        actorId: 'enemy_brute',
        action: 'cinder_bellow',
        targetIds: ['hero_baldo', 'hero_tormen'],
      },
      rng,
    ),
  );
  record(advanceTurnEnd(state, 'enemy_brute', rng));

  const formattedLogs = logs.map((entry) => formatRuleLogEntryPtBr(entry));
  return { state, logs, formattedLogs };
}

describe('demo-campaign.json ("Cinzas de Valgris") seed validation and end-to-end simulation (S3-08, A13)', () => {
  it('loads via loadDemoCampaignSeed() and passes validateAndDryRunCampaignSeed with zero issues', () => {
    const firstLoad = loadDemoCampaignSeed();
    const secondLoad = loadDemoCampaignSeed();

    expect(firstLoad.id).toBe(DEMO_CAMPAIGN_ID);
    expect(firstLoad.name).toBe('Cinzas de Valgris');
    expect(firstLoad.ruleset).toBe('sotdl');
    expect(firstLoad.rulesetSettings).toEqual(DEFAULT_SOTDL_SETTINGS);
    expect(firstLoad).toEqual(secondLoad);
    expect(firstLoad).not.toBe(secondLoad);

    const rawDryRun = validateAndDryRunCampaignSeed(demoCampaignJson);
    expect(rawDryRun.ok).toBe(true);
    if (!rawDryRun.ok) {
      throw new Error(JSON.stringify(rawDryRun.issues, null, 2));
    }

    const parsedDryRun = validateAndDryRunCampaignSeed(firstLoad);
    expect(parsedDryRun.ok).toBe(true);
  });

  it('covers 4 classes (3 armor styles each), 5 effects, 4 creatures, >= 10 items across all 6 rarities, and a 24x14 square battlemap with 2 1d6 localities', () => {
    const seed = loadDemoCampaignSeed();

    // 4 original classes aligned to the 4 master-image silhouettes, 3 armor styles each
    expect(seed.classes).toHaveLength(4);
    expect(seed.classes.map((cls) => cls.name)).toEqual([
      'Juramentado das Cinzas',
      'Mercenário da Fronteira',
      'Conjurador da Fuligem',
      'Vigia das Ruínas',
    ]);
    expect(seed.classes.map((cls) => cls.visualArchetype)).toEqual([
      'knight',
      'warrior',
      'mage',
      'crossbowman',
    ]);
    for (const cls of seed.classes) {
      expect(cls.armorStyles).toHaveLength(3);
      expect(cls.startingEquipmentIds.length).toBeGreaterThan(0);
      expect(cls.startingActions.length).toBeGreaterThan(0);
    }

    // 5 required reusable effects
    expect(seed.effects.map((effect) => effect.id)).toEqual([
      'bleeding',
      'frightened',
      'aging_curse',
      'ember_ward',
      'staggered',
    ]);
    for (const effect of seed.effects) {
      expect(effect.defaultDurationTurns).toBeGreaterThanOrEqual(1);
      expect(effect.defaultDurationTurns).toBeLessThanOrEqual(100);
    }

    // 4 original creatures/demons
    expect(seed.creatures).toHaveLength(4);
    expect(seed.creatures.map((creature) => creature.name)).toEqual([
      'Carniçal das Catacumbas',
      'Diabrete de Escória',
      'Esfolado da Forca',
      'Bruto de Carvão e Chifre',
    ]);

    // >= 10 original low-fantasy items covering all 6 rarities and essential categories
    expect(seed.items.length).toBeGreaterThanOrEqual(10);
    const presentRarities = new Set(seed.items.map((item) => item.rarity));
    for (const rarity of RARITY_IDS) {
      expect(presentRarities.has(rarity)).toBe(true);
    }

    const categories = new Set(seed.items.map((item) => item.category));
    expect(categories.has('weapon')).toBe(true);
    expect(categories.has('armor')).toBe(true);
    expect(categories.has('shield')).toBe(true);
    expect(categories.has('relic')).toBe(true);
    expect(categories.has('consumable')).toBe(true);

    for (const item of seed.items) {
      if (item.category === 'weapon') {
        expect(item.handPieceKey).toBeDefined();
      }
    }

    // 1 square battlemap 24 x 14 with spawns, locked door, and 2 localities with 1d6 tables
    expect(seed.battlemaps).toHaveLength(1);
    const map = seed.battlemaps[0];
    if (map === undefined) {
      throw new Error('Expected demo battlemap.');
    }
    expect(map.name).toBe('Vila de Valgris — Ruínas da Capela');
    expect(map.grid).toEqual({
      kind: 'square',
      columns: 24,
      rows: 14,
      cellSizePx: 100,
    });
    expect(map.playerSpawns.length).toBeGreaterThanOrEqual(4);
    expect(
      map.interactions.some(
        (interaction) => interaction.kind === 'door' && interaction.challengeAction !== undefined,
      ),
    ).toBe(true);

    expect(map.localities).toHaveLength(2);
    const creatureIds = new Set(seed.creatures.map((creature) => creature.id));
    for (const locality of map.localities) {
      expect(locality.encounterTable).toBeDefined();
      const table = locality.encounterTable;
      if (table === undefined) {
        continue;
      }
      expect(table.dice).toBe('1d6');

      // Roll every single 1..6 value explicitly and verify valid resolution + creature refs.
      for (let face = 1; face <= 6; face += 1) {
        const rolled = rollEncounterTable(table, createSequenceRng([face]));
        expect(rolled.roll.total).toBe(face);
        if (rolled.entry.outcome.kind === 'creatures') {
          expect(creatureIds.has(rolled.entry.outcome.creatureId)).toBe(true);
        }
      }
    }
  });

  it('recalculates derived stats cleanly when equipping demo items and applying aging_curse', () => {
    const seed = loadDemoCampaignSeed();
    if (seed.ruleset !== 'sotdl') {
      throw new Error('Expected SotDL seed.');
    }
    const itemCatalog = buildItemCatalog(seed.items);
    const oathsworn = seed.classes.find((cls) => cls.id === 'ash_oathsworn');
    const conjuror = seed.classes.find((cls) => cls.id === 'soot_conjuror');
    const chainmail = itemCatalog.riveted_chainmail;
    const reliquaryStaff = itemCatalog.fallen_order_reliquary_staff;
    const agingCurse = seed.effects.find((effect) => effect.id === 'aging_curse');
    if (
      oathsworn === undefined ||
      conjuror === undefined ||
      chainmail === undefined ||
      reliquaryStaff === undefined ||
      agingCurse === undefined
    ) {
      throw new Error('Missing expected demo content.');
    }

    // Starting Juramentado has agility 9 + patched_gambeson (+1) + buckler (+1) => defense 11, maxHp 14.
    const baseHero = instantiateCharacterFromClass(oathsworn, {
      id: 'baldo_check',
      name: 'Baldo',
      itemCatalog,
      settings: seed.rulesetSettings,
    });
    const baseStats = computeSotdlDerivedStats(baseHero, itemCatalog, seed.rulesetSettings);
    expect(baseStats.defense).toBe(11);
    expect(baseStats.maxHp).toBe(14);

    // Equipping riveted_chainmail (+3 defense, +2 max_hp) replaces patched_gambeson (+1 defense) => defense 13, maxHp 16.
    const upgradedHero = equipCatalogItem(baseHero, chainmail, 'inv_chainmail');
    const upgradedStats = computeSotdlDerivedStats(upgradedHero, itemCatalog, seed.rulesetSettings);
    expect(upgradedStats.defense).toBe(13);
    expect(upgradedStats.maxHp).toBe(16);

    // Conjurador equipping Fallen Order Reliquary Staff gains +1 power (1 -> 2).
    const baseMage = instantiateCharacterFromClass(conjuror, {
      id: 'vespera_check',
      name: 'Vespera',
      itemCatalog,
      settings: seed.rulesetSettings,
    });
    expect(computeSotdlDerivedStats(baseMage, itemCatalog, seed.rulesetSettings).power).toBe(1);
    const armedMage = equipCatalogItem(baseMage, reliquaryStaff, 'inv_reliquary');
    expect(computeSotdlDerivedStats(armedMage, itemCatalog, seed.rulesetSettings).power).toBe(2);

    // Applying aging_curse halves speed and reduces agility by 1 + elapsedTurns.
    const cursedHero: SotdlCharacterSheet = {
      ...upgradedHero,
      activeEffects: [
        {
          instanceId: 'eff_curse_1',
          appliedSeq: 1,
          definition: agingCurse,
          remainingTurns: 3,
          elapsedTurns: 1,
          appliedDuringOwnTurn: false,
          origin: { kind: 'effect', id: 'aging_curse', label: agingCurse.name },
        },
      ],
    };
    const cursedStats = computeSotdlDerivedStats(cursedHero, itemCatalog, seed.rulesetSettings);
    expect(cursedStats.agilityScore).toBe(upgradedStats.agilityScore - 2);
    expect(cursedStats.speed).toBe(Math.floor(upgradedStats.speed * 0.5));
  });

  it('simulates a full combat round (4 heroes vs 4 creatures), consumables, door challenge, and both encounter tables with pt-BR logs citing origin', () => {
    const firstRun = runFullDemoRoundSimulation(2026);
    const secondRun = runFullDemoRoundSimulation(2026);

    // Full replay determinism
    expect(firstRun.state).toEqual(secondRun.state);
    expect(firstRun.logs).toEqual(secondRun.logs);
    expect(firstRun.formattedLogs).toEqual(secondRun.formattedLogs);

    expect(firstRun.logs.length).toBeGreaterThanOrEqual(15);

    // Every formatted log line is non-empty pt-BR citing origin (or effect expiration)
    for (let index = 0; index < firstRun.logs.length; index += 1) {
      const entry = firstRun.logs[index];
      const line = firstRun.formattedLogs[index];
      if (entry === undefined || line === undefined) {
        throw new Error('Unexpected missing log entry.');
      }
      expect(line.trim().length).toBeGreaterThan(0);
      expect(line).not.toContain('undefined');
      if (
        entry.kind === 'damage_applied' ||
        entry.kind === 'healing_applied' ||
        entry.kind === 'effect_applied' ||
        entry.kind === 'effect_removed'
      ) {
        expect(line).toContain('origem:');
      }
    }

    // Specific canonical log checks across the simulated round
    expect(
      firstRun.formattedLogs.some((line) =>
        /^Baldo tomou \d+ de dano, origem: sangramento$/.test(line),
      ),
    ).toBe(true);
    expect(
      firstRun.formattedLogs.some((line) => line.includes('origem: Atadura de Linho Fervido')),
    ).toBe(true);
    expect(
      firstRun.formattedLogs.some((line) => line.includes('origem: Tônico de Raiz-Cinza')),
    ).toBe(true);
    expect(
      firstRun.formattedLogs.some((line) =>
        line.includes('Corvo fez teste de Agilidade (Arrombar Fechadura Enferrujada)'),
      ),
    ).toBe(true);
    expect(
      firstRun.formattedLogs.some(
        (line) =>
          line.includes('origem: pele de fornalha') || line.includes('origem: manto de brasa'),
      ),
    ).toBe(true);

    // Bandage removed bleeding from Baldo
    expect(
      firstRun.state.actors.hero_baldo?.activeEffects.some(
        (eff) => eff.definition.id === 'bleeding',
      ),
    ).toBe(false);

    // Roll both locality encounter tables deterministically with a seeded RNG
    const seed = loadDemoCampaignSeed();
    const map = seed.battlemaps[0];
    if (map === undefined) {
      throw new Error('Expected demo battlemap.');
    }
    const encounterRng = createSeededRng(2026);
    for (const locality of map.localities) {
      if (locality.encounterTable === undefined) {
        throw new Error(`Expected encounter table on locality "${locality.id}".`);
      }
      const encounter = rollEncounterTable(locality.encounterTable, encounterRng);
      expect(encounter.roll.total).toBeGreaterThanOrEqual(1);
      expect(encounter.roll.total).toBeLessThanOrEqual(6);
      expect(encounter.entry.outcome.kind).toBeDefined();
    }
  });
});
