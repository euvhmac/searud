import { describe, expect, it } from 'vitest';
import { formatRuleLogEntryPtBr, RuleLogEntrySchema } from '../log';
import { ActionDefinitionSchema, EffectDefinitionSchema } from '../primitives';
import { createSequenceRng } from '../rng';
import { ItemDefinitionSchema, SotdlActorSheetSchema } from '../sheets';
import { applyEffectInstance } from './effects-runtime';
import { resolveAction, useInventoryItem } from './resolve-action';
import { createEngineState, EngineExecutionError, getActor } from './state';

function makeActor(overrides: {
  id: string;
  name: string;
  strength?: number;
  agility?: number;
  intellect?: number;
  will?: number;
  baseDefense?: number;
  currentHp?: number;
  baseMaxHp?: number;
  actions?: unknown[];
  inventory?: unknown[];
}) {
  return SotdlActorSheetSchema.parse({
    id: overrides.id,
    name: overrides.name,
    kind: 'character',
    attributes: {
      strength: overrides.strength ?? 12,
      agility: overrides.agility ?? 12,
      intellect: overrides.intellect ?? 10,
      will: overrides.will ?? 10,
    },
    baseMaxHp: overrides.baseMaxHp ?? 16,
    currentHp: overrides.currentHp ?? overrides.baseMaxHp ?? 16,
    baseDefense: overrides.baseDefense ?? 13,
    baseSpeed: 5,
    actions: overrides.actions ?? [],
    inventory: overrides.inventory ?? [],
  });
}

describe('engine/resolve-action', () => {
  it('enforces hit -> damage order (never rolls damage dice on a miss) and fires on_miss / on_hit triggers', () => {
    const slash = ActionDefinitionSchema.parse({
      id: 'heavy_slash',
      name: 'Golpe Pesado',
      tags: ['melee'],
      target: { kind: 'target' },
      resolution: {
        kind: 'attack',
        attackAttribute: 'strength',
        defenseStat: 'defense',
        onHit: [
          {
            kind: 'deal_damage',
            target: { kind: 'target' },
            amount: '2d6',
            damageType: 'slashing',
          },
        ],
      },
    });
    const onMissEffect = EffectDefinitionSchema.parse({
      id: 'focus_on_miss',
      name: 'foco restaurado',
      visualIcon: 'focus',
      defaultDurationTurns: 1,
      triggers: [
        {
          event: 'on_miss',
          effects: [{ kind: 'heal', target: { kind: 'self' }, amount: '1' }],
        },
      ],
    });
    const onHitEffect = EffectDefinitionSchema.parse({
      id: 'blood_rush',
      name: 'frenesi',
      visualIcon: 'blood',
      defaultDurationTurns: 2,
      triggers: [
        {
          event: 'on_hit',
          effects: [{ kind: 'heal', target: { kind: 'self' }, amount: '2' }],
        },
      ],
    });

    let state = createEngineState({
      ruleset: 'sotdl',
      actors: [
        makeActor({ id: 'hero', name: 'Aldric', strength: 12, currentHp: 10, actions: [slash] }),
        makeActor({ id: 'foe', name: 'Carniçal', baseDefense: 14, currentHp: 15 }),
      ],
    });
    state = applyEffectInstance(
      state,
      { targetId: 'hero', effect: onMissEffect, origin: { kind: 'gm', label: 'postura' } },
      createSequenceRng([]),
    ).state;
    state = applyEffectInstance(
      state,
      { targetId: 'hero', effect: onHitEffect, origin: { kind: 'gm', label: 'postura' } },
      createSequenceRng([]),
    ).state;

    // Miss: only 1 roll consumed from SequenceRng (1d20 = 10 -> 10 + 2 = 12 < 14).
    const missResult = resolveAction(
      state,
      { actorId: 'hero', action: 'heavy_slash', targetIds: ['foe'] },
      createSequenceRng([10]),
    );
    expect(missResult.outcome.kind).toBe('attack');
    if (missResult.outcome.kind === 'attack') {
      expect(missResult.outcome.attacks[0]?.hit).toBe(false);
    }
    expect(
      getActor(missResult.state, 'foe')?.ruleset === 'sotdl' &&
        getActor(missResult.state, 'foe')?.currentHp,
    ).toBe(15);
    expect(
      getActor(missResult.state, 'hero')?.ruleset === 'sotdl' &&
        getActor(missResult.state, 'hero')?.currentHp,
    ).toBe(11);

    // Hit: consumes 1d20 (12 -> 14 >= 14) THEN 2d6 (3, 4 = 7 damage), and triggers on_hit (+2 HP).
    const hitResult = resolveAction(
      state,
      { actorId: 'hero', action: 'heavy_slash', targetIds: ['foe'] },
      createSequenceRng([12, 3, 4]),
    );
    expect(hitResult.outcome.kind).toBe('attack');
    if (hitResult.outcome.kind === 'attack') {
      expect(hitResult.outcome.attacks[0]?.hit).toBe(true);
    }
    expect(
      getActor(hitResult.state, 'foe')?.ruleset === 'sotdl' &&
        getActor(hitResult.state, 'foe')?.currentHp,
    ).toBe(8);
    expect(
      getActor(hitResult.state, 'hero')?.ruleset === 'sotdl' &&
        getActor(hitResult.state, 'hero')?.currentHp,
    ).toBe(12);
  });

  it('automatically applies grant_boon/grant_bane (including defenses_against) and bonus_damage by requiredTags', () => {
    const emberAmulet = ItemDefinitionSchema.parse({
      id: 'ember_amulet',
      name: 'Amuleto de Brasa',
      rarity: 'rare',
      category: 'relic',
      equipSlot: 'accessory',
      visualIcon: 'amulet',
      equippedModifiers: [
        {
          kind: 'bonus_damage',
          amount: '1d6',
          damageType: 'fire',
          requiredTags: ['fire', 'spell'],
        },
        {
          kind: 'grant_boon',
          count: 1,
          appliesTo: 'attacks',
          filterTags: ['fire'],
        },
      ],
    });
    const staggered = EffectDefinitionSchema.parse({
      id: 'staggered',
      name: 'desequilibrado',
      visualIcon: 'staggered',
      defaultDurationTurns: 1,
      modifiers: [{ kind: 'grant_boon', count: 1, appliesTo: 'defenses_against' }],
    });
    const fireBolt = ActionDefinitionSchema.parse({
      id: 'ember_bolt',
      name: 'Dardo de Brasa',
      tags: ['fire', 'spell'],
      target: { kind: 'target' },
      resolution: {
        kind: 'attack',
        attackAttribute: 'intellect',
        defenseStat: 'agility_score',
        onHit: [
          {
            kind: 'deal_damage',
            target: { kind: 'target' },
            amount: '1d6',
            damageType: 'fire',
          },
        ],
      },
    });

    let state = createEngineState({
      ruleset: 'sotdl',
      itemCatalog: { [emberAmulet.id]: emberAmulet },
      actors: [
        makeActor({
          id: 'mage',
          name: 'Corvus',
          intellect: 12,
          actions: [fireBolt],
          inventory: [
            {
              instanceId: 'inv-amulet',
              itemId: emberAmulet.id,
              quantity: 1,
              equippedSlot: 'accessory',
            },
          ],
        }),
        makeActor({ id: 'foe', name: 'Diabrete', agility: 13, currentHp: 15 }),
      ],
    });
    state = applyEffectInstance(
      state,
      { targetId: 'foe', effect: staggered, origin: { kind: 'gm', label: 'empurrão' } },
      createSequenceRng([]),
    ).state;

    // 1 boon from amulet + 1 boon from defender's defenses_against = 2 net boons -> 2d6 [2, 5] -> +5
    // Attack: 1d20 [9] + @intellect (+2) + 5 = 16 vs agility_score 13 -> HIT
    // Damage: 1d6 [4] + bonus_damage 1d6 [6] = 10
    const result = resolveAction(
      state,
      { actorId: 'mage', action: 'ember_bolt', targetIds: ['foe'] },
      createSequenceRng([9, 2, 5, 4, 6]),
    );

    expect(result.outcome.kind).toBe('attack');
    if (result.outcome.kind === 'attack') {
      expect(result.outcome.attacks[0]?.roll.boons.totalBoons).toBe(2);
      expect(result.outcome.attacks[0]?.roll.total).toBe(16);
      expect(result.outcome.attacks[0]?.targetStat).toBe('agility_score');
      expect(result.outcome.attacks[0]?.targetValue).toBe(13);
      expect(result.outcome.attacks[0]?.hit).toBe(true);
    }

    const damageEntry = result.logs.find((entry) => entry.kind === 'damage_applied');
    expect(damageEntry?.kind).toBe('damage_applied');
    if (damageEntry?.kind === 'damage_applied') {
      expect(damageEntry.amount).toBe(10);
      expect(damageEntry.breakdown?.formula).toBe('1d6 + 1d6');
      expect(damageEntry.breakdown?.diceRolls).toHaveLength(2);
    }
    expect(
      getActor(result.state, 'foe')?.ruleset === 'sotdl' &&
        getActor(result.state, 'foe')?.currentHp,
    ).toBe(5);
  });

  it('resolves challenge actions against default targetNumber 10 (S3 DP-07) and automatic actions', () => {
    const lockpick = ActionDefinitionSchema.parse({
      id: 'pick_lock',
      name: 'Abrir Fechadura',
      tags: ['stealth'],
      target: { kind: 'self' },
      resolution: {
        kind: 'challenge',
        attribute: 'agility',
        onSuccess: [{ kind: 'heal', target: { kind: 'self' }, amount: '1' }],
        onFailure: [
          { kind: 'deal_damage', target: { kind: 'self' }, amount: '2', damageType: 'piercing' },
        ],
      },
    });
    const blessing = ActionDefinitionSchema.parse({
      id: 'ash_blessing',
      name: 'Bênção de Cinza',
      target: { kind: 'area', shape: 'radius', sizeSquares: 2 },
      resolution: {
        kind: 'automatic',
        effects: [{ kind: 'heal', target: { kind: 'target' }, amount: '3' }],
      },
    });

    const state = createEngineState({
      ruleset: 'sotdl',
      actors: [
        makeActor({ id: 'rogue', name: 'Vigia', agility: 12, currentHp: 10 }),
        makeActor({ id: 'ally', name: 'Baldo', currentHp: 8 }),
      ],
    });

    // Failure: 1d20 [7] + @agility (+2) = 9 < 10 -> onFailure deals 2 damage (10 -> 8)
    const fail = resolveAction(
      state,
      { actorId: 'rogue', action: lockpick },
      createSequenceRng([7]),
    );
    expect(fail.outcome.kind).toBe('challenge');
    if (fail.outcome.kind === 'challenge') {
      expect(fail.outcome.targetNumber).toBe(10);
      expect(fail.outcome.success).toBe(false);
    }
    expect(
      getActor(fail.state, 'rogue')?.ruleset === 'sotdl' &&
        getActor(fail.state, 'rogue')?.currentHp,
    ).toBe(8);
    expect(formatRuleLogEntryPtBr(RuleLogEntrySchema.parse(fail.logs[0]))).toContain(
      'Vigia fez teste de Agilidade (Abrir Fechadura): 9 contra 10',
    );

    // Success: 1d20 [8] + @agility (+2) = 10 >= 10 -> onSuccess heals 1 (10 -> 11)
    const pass = resolveAction(
      state,
      { actorId: 'rogue', action: lockpick },
      createSequenceRng([8]),
    );
    expect(pass.outcome.kind === 'challenge' && pass.outcome.success).toBe(true);
    expect(
      getActor(pass.state, 'rogue')?.ruleset === 'sotdl' &&
        getActor(pass.state, 'rogue')?.currentHp,
    ).toBe(11);

    // Automatic area heal: heals both targets by 3.
    const area = resolveAction(
      state,
      { actorId: 'rogue', action: blessing, targetIds: ['rogue', 'ally'] },
      createSequenceRng([]),
    );
    expect(area.outcome.kind).toBe('automatic');
    expect(
      getActor(area.state, 'rogue')?.ruleset === 'sotdl' &&
        getActor(area.state, 'rogue')?.currentHp,
    ).toBe(13);
    expect(
      getActor(area.state, 'ally')?.ruleset === 'sotdl' && getActor(area.state, 'ally')?.currentHp,
    ).toBe(11);
  });

  it('uses consumable items from the bag, decrements quantity, removes stack at 0, and preserves non-consumable items', () => {
    const bleeding = EffectDefinitionSchema.parse({
      id: 'bleeding',
      name: 'sangramento',
      visualIcon: 'bleeding',
      tags: ['bleed'],
      defaultDurationTurns: 2,
    });
    const bandage = ItemDefinitionSchema.parse({
      id: 'boiled_bandage',
      name: 'Atadura de Linho Fervido',
      rarity: 'common',
      category: 'consumable',
      equipSlot: null,
      visualIcon: 'bandage',
      consumeOnUse: true,
      grantedActions: [
        {
          id: 'apply_bandage',
          name: 'Aplicar Atadura',
          target: { kind: 'self' },
          resolution: {
            kind: 'automatic',
            effects: [
              {
                kind: 'remove_effect',
                target: { kind: 'self' },
                effectId: 'bleeding',
                mode: 'all',
              },
              { kind: 'heal', target: { kind: 'self' }, amount: '1d3' },
            ],
          },
        },
      ],
    });
    const reusableRelic = ItemDefinitionSchema.parse({
      id: 'cinder_bell',
      name: 'Sino de Cinza',
      rarity: 'rare',
      category: 'relic',
      equipSlot: 'accessory',
      visualIcon: 'bell',
      consumeOnUse: false,
      grantedActions: [
        {
          id: 'ring_bell',
          name: 'Tocar Sino',
          target: { kind: 'self' },
          resolution: {
            kind: 'automatic',
            effects: [{ kind: 'heal', target: { kind: 'self' }, amount: '1' }],
          },
        },
      ],
    });

    let state = createEngineState({
      ruleset: 'sotdl',
      itemCatalog: { [bandage.id]: bandage, [reusableRelic.id]: reusableRelic },
      actors: [
        makeActor({
          id: 'baldo',
          name: 'Baldo',
          currentHp: 8,
          inventory: [
            { instanceId: 'inv-bandages', itemId: bandage.id, quantity: 2, equippedSlot: null },
            {
              instanceId: 'inv-bell',
              itemId: reusableRelic.id,
              quantity: 1,
              equippedSlot: 'accessory',
            },
          ],
        }),
      ],
    });
    state = applyEffectInstance(
      state,
      { targetId: 'baldo', effect: bleeding, origin: { kind: 'gm', label: 'corte' } },
      createSequenceRng([]),
    ).state;

    // 1st use: quantity 2 -> 1, removes bleeding, heals 3 (8 -> 11), cites item as origin.
    const use1 = useInventoryItem(
      state,
      { actorId: 'baldo', inventoryInstanceId: 'inv-bandages' },
      createSequenceRng([3]),
    );
    expect(use1.consumed).toBe(true);
    expect(use1.remainingQuantity).toBe(1);
    expect(getActor(use1.state, 'baldo')?.activeEffects).toHaveLength(0);
    expect(
      getActor(use1.state, 'baldo')?.ruleset === 'sotdl' &&
        getActor(use1.state, 'baldo')?.currentHp,
    ).toBe(11);
    expect(
      getActor(use1.state, 'baldo')?.inventory.find((i) => i.instanceId === 'inv-bandages')
        ?.quantity,
    ).toBe(1);
    expect(
      use1.logs.map((entry) => formatRuleLogEntryPtBr(RuleLogEntrySchema.parse(entry))),
    ).toEqual([
      'Efeito sangramento removido de Baldo, origem: Atadura de Linho Fervido',
      'Baldo recuperou 3 de vida, origem: Atadura de Linho Fervido',
    ]);

    // 2nd use: quantity 1 -> 0, stack removed from inventory.
    const use2 = useInventoryItem(
      use1.state,
      { actorId: 'baldo', inventoryInstanceId: 'inv-bandages' },
      createSequenceRng([2]),
    );
    expect(use2.consumed).toBe(true);
    expect(use2.remainingQuantity).toBe(0);
    expect(
      getActor(use2.state, 'baldo')?.inventory.find((i) => i.instanceId === 'inv-bandages'),
    ).toBeUndefined();

    // Non-consumable relic: quantity remains 1.
    const bellUse = useInventoryItem(
      use2.state,
      { actorId: 'baldo', inventoryInstanceId: 'inv-bell' },
      createSequenceRng([]),
    );
    expect(bellUse.consumed).toBe(false);
    expect(bellUse.remainingQuantity).toBe(1);
    expect(
      getActor(bellUse.state, 'baldo')?.inventory.find((i) => i.instanceId === 'inv-bell')
        ?.quantity,
    ).toBe(1);

    // Using an already depleted inventory instance throws INVENTORY_ITEM_NOT_FOUND.
    expect(() =>
      useInventoryItem(
        use2.state,
        { actorId: 'baldo', inventoryInstanceId: 'inv-bandages' },
        createSequenceRng([]),
      ),
    ).toThrow(EngineExecutionError);
  });

  it('scopes per-target onHit/onMiss effects to the resolved defender even when atomic effects repeat area/multiple selectors', () => {
    const emberSphere = ActionDefinitionSchema.parse({
      id: 'ember_sphere',
      name: 'Esfera de Brasa',
      tags: ['fire', 'spell'],
      target: { kind: 'area', shape: 'radius', sizeSquares: 2 },
      resolution: {
        kind: 'attack',
        attackAttribute: 'intellect',
        defenseStat: 'agility_score',
        onHit: [
          {
            kind: 'deal_damage',
            target: { kind: 'area', shape: 'radius', sizeSquares: 2 },
            amount: '2d6',
            damageType: 'fire',
          },
        ],
        onMiss: [
          {
            kind: 'deal_damage',
            target: { kind: 'area', shape: 'radius', sizeSquares: 2 },
            amount: '1d6',
            damageType: 'fire',
          },
        ],
      },
    });

    const state = createEngineState({
      ruleset: 'sotdl',
      actors: [
        makeActor({ id: 'mage', name: 'Corvus', intellect: 12 }),
        makeActor({ id: 'foe-1', name: 'Carniçal 1', agility: 12, currentHp: 20, baseMaxHp: 20 }),
        makeActor({ id: 'foe-2', name: 'Carniçal 2', agility: 12, currentHp: 20, baseMaxHp: 20 }),
      ],
    });

    // foe-1: 1d20 [12] + @intellect (+2) = 14 >= 12 (HIT) -> 2d6 [4, 3] = 7 damage to foe-1 ONLY
    // foe-2: 1d20 [5] + @intellect (+2) = 7 < 12 (MISS) -> 1d6 [2] = 2 damage to foe-2 ONLY
    const result = resolveAction(
      state,
      { actorId: 'mage', action: emberSphere, targetIds: ['foe-1', 'foe-2'] },
      createSequenceRng([12, 4, 3, 5, 2]),
    );

    expect(result.outcome.kind).toBe('attack');
    if (result.outcome.kind === 'attack') {
      expect(result.outcome.attacks.map((attack) => [attack.targetId, attack.hit])).toEqual([
        ['foe-1', true],
        ['foe-2', false],
      ]);
    }
    const damageLogs = result.logs.filter((entry) => entry.kind === 'damage_applied');
    expect(damageLogs.map((entry) => [entry.targetId, entry.amount])).toEqual([
      ['foe-1', 7],
      ['foe-2', 2],
    ]);
    expect(
      getActor(result.state, 'foe-1')?.ruleset === 'sotdl' &&
        getActor(result.state, 'foe-1')?.currentHp,
    ).toBe(13);
    expect(
      getActor(result.state, 'foe-2')?.ruleset === 'sotdl' &&
        getActor(result.state, 'foe-2')?.currentHp,
    ).toBe(18);
  });
});
