import { describe, expect, it } from 'vitest';
import { formatRuleLogEntryPtBr, RuleLogEntrySchema } from '../log';
import { ActionDefinitionSchema, EffectDefinitionSchema } from '../primitives';
import { createSeededRng, createSequenceRng } from '../rng';
import { instantiateCreature, SotdlActorSheetSchema, SotdlCreatureSchema } from '../sheets';
import { applyEffectInstance, MAX_TRIGGER_DEPTH } from './effects-runtime';
import { resolveAction } from './resolve-action';
import { createEngineState, getActor } from './state';
import { advanceTurnEnd, advanceTurnStart } from './turn-lifecycle';

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    Object.freeze(value);
    for (const key of Object.keys(value)) {
      const child = (value as Record<string, unknown>)[key];
      if (child !== null && typeof child === 'object' && !Object.isFrozen(child)) {
        deepFreeze(child);
      }
    }
  }
  return value;
}

const BLEEDING_EFFECT = EffectDefinitionSchema.parse({
  id: 'bleeding',
  name: 'sangramento',
  description: 'Perda contínua de sangue ao fim de cada turno.',
  visualIcon: 'bleeding',
  tags: ['bleed'],
  defaultDurationTurns: 2,
  triggers: [
    {
      event: 'on_turn_end',
      effects: [
        {
          kind: 'deal_damage',
          target: { kind: 'self' },
          amount: '1d3',
          damageType: 'bleed',
        },
      ],
    },
  ],
});

const INFECTED_CLAW_ACTION = ActionDefinitionSchema.parse({
  id: 'infected_claw',
  name: 'Garra Infecta',
  tags: ['melee'],
  target: { kind: 'target' },
  resolution: {
    kind: 'attack',
    attackAttribute: 'agility',
    defenseStat: 'defense',
    onHit: [
      {
        kind: 'deal_damage',
        target: { kind: 'target' },
        amount: '1d6',
        damageType: 'slashing',
      },
      {
        kind: 'apply_effect',
        target: { kind: 'target' },
        effect: BLEEDING_EFFECT,
        durationTurns: 2,
      },
    ],
  },
});

function makeBaldo(currentHp = 16, baseMaxHp = Math.max(16, currentHp)) {
  return SotdlActorSheetSchema.parse({
    id: 'baldo',
    name: 'Baldo',
    kind: 'character',
    attributes: { strength: 12, agility: 11, intellect: 10, will: 10 },
    baseMaxHp,
    currentHp,
    baseDefense: 13,
    baseSpeed: 5,
  });
}

function makeGhoul() {
  const blueprint = SotdlCreatureSchema.parse({
    id: 'catacomb_ghoul',
    name: 'Ghoul',
    visualModel: 'ghoul',
    difficulty: 10,
    tags: ['undead'],
    attributes: { strength: 11, agility: 12, intellect: 7, will: 9 },
    maxHp: 14,
    defense: 12,
    speed: 6,
    actions: [INFECTED_CLAW_ACTION],
  });
  return instantiateCreature(blueprint, { id: 'ghoul-1', name: 'Ghoul' });
}

describe('S3-06 acceptance suite (spec 6, A8, A9, A10, R02, R03)', () => {
  it('1. Canonical roadmap scenario: Ghoul attacks Baldo with 1 boon -> hits -> 6 damage -> bleeding 2 turns -> 3 damage ticks with origin and expiration', () => {
    const initialState = deepFreeze(
      createEngineState({
        ruleset: 'sotdl',
        actors: [makeGhoul(), makeBaldo(16)],
      }),
    );

    // Sequence:
    // - Attack 1d20 = 11, 1 boon d6 = 4 (+2 agility => 17 vs Defense 13 => HIT)
    // - Damage 1d6 = 6
    // - Turn 1 end bleeding 1d3 = 3
    // - Turn 2 end bleeding 1d3 = 3
    const rng = createSequenceRng([11, 4, 6, 3, 3]);

    const attackStep = resolveAction(
      initialState,
      {
        actorId: 'ghoul-1',
        action: 'infected_claw',
        targetIds: ['baldo'],
        extraBoons: 1,
      },
      rng,
    );

    expect(attackStep.outcome.kind).toBe('attack');
    if (attackStep.outcome.kind === 'attack') {
      expect(attackStep.outcome.attacks).toHaveLength(1);
      expect(attackStep.outcome.attacks[0]?.hit).toBe(true);
      expect(attackStep.outcome.attacks[0]?.roll.total).toBe(17);
      expect(attackStep.outcome.attacks[0]?.roll.boons.net).toBe(1);
    }

    const attackLogLines = attackStep.logs.map((entry) =>
      formatRuleLogEntryPtBr(RuleLogEntrySchema.parse(entry)),
    );
    expect(attackLogLines).toEqual([
      'Ghoul atacou Baldo com Garra Infecta: 17 contra Defesa 13 (1d20 [11], @agility +2, +4 (1 dádiva: [4])) — acertou',
      'Baldo tomou 6 de dano, origem: Garra Infecta (Ghoul)',
      'Baldo recebeu sangramento (2 turnos), origem: Garra Infecta',
    ]);

    const baldoAfterHit = getActor(attackStep.state, 'baldo');
    expect(baldoAfterHit?.ruleset === 'sotdl' && baldoAfterHit.currentHp).toBe(10);
    expect(baldoAfterHit?.activeEffects).toHaveLength(1);
    expect(baldoAfterHit?.activeEffects[0]?.remainingTurns).toBe(2);

    // Baldo's 1st turn end: bleeding ticks 3 damage (10 -> 7), 1 turn remaining.
    const turn1End = advanceTurnEnd(attackStep.state, 'baldo', rng);
    const turn1Lines = turn1End.logs.map((entry) =>
      formatRuleLogEntryPtBr(RuleLogEntrySchema.parse(entry)),
    );
    expect(turn1Lines).toEqual(['Baldo tomou 3 de dano, origem: sangramento']);
    expect(turn1End.expiredEffects).toHaveLength(0);
    const baldoAfterTurn1 = getActor(turn1End.state, 'baldo');
    expect(baldoAfterTurn1?.ruleset === 'sotdl' && baldoAfterTurn1.currentHp).toBe(7);
    expect(baldoAfterTurn1?.activeEffects).toHaveLength(1);
    expect(baldoAfterTurn1?.activeEffects[0]?.remainingTurns).toBe(1);

    // Baldo's 2nd turn end: bleeding ticks 3 damage (7 -> 4) and expires cleanly.
    const turn2End = advanceTurnEnd(turn1End.state, 'baldo', rng);
    const turn2Lines = turn2End.logs.map((entry) =>
      formatRuleLogEntryPtBr(RuleLogEntrySchema.parse(entry)),
    );
    expect(turn2Lines).toEqual([
      'Baldo tomou 3 de dano, origem: sangramento',
      'Efeito sangramento encerrou em Baldo',
    ]);
    expect(turn2End.expiredEffects).toHaveLength(1);
    const baldoAfterTurn2 = getActor(turn2End.state, 'baldo');
    expect(baldoAfterTurn2?.ruleset === 'sotdl' && baldoAfterTurn2.currentHp).toBe(4);
    expect(baldoAfterTurn2?.activeEffects).toHaveLength(0);

    // Original frozen state remains untouched (zero mutation).
    const baldoOriginal = getActor(initialState, 'baldo');
    expect(baldoOriginal?.ruleset === 'sotdl' && baldoOriginal.currentHp).toBe(16);
    expect(baldoOriginal?.activeEffects).toHaveLength(0);
  });

  it('2. Independent stacking (session D21): Bleeding A (2 turns) + Bleeding B (5 turns) -> 2 turns with both rolling, 3 turns with only B, then 0 active effects', () => {
    const initialState = deepFreeze(
      createEngineState({
        ruleset: 'sotdl',
        actors: [makeBaldo(30)],
      }),
    );

    const bleedA = EffectDefinitionSchema.parse({
      ...BLEEDING_EFFECT,
      name: 'sangramento A',
    });
    const bleedB = EffectDefinitionSchema.parse({
      ...BLEEDING_EFFECT,
      name: 'sangramento B',
    });

    const appliedA = applyEffectInstance(
      initialState,
      {
        targetId: 'baldo',
        effect: bleedA,
        durationTurns: 2,
        origin: { kind: 'action', id: 'claw_a', label: 'Garra A' },
      },
      createSequenceRng([]),
    );
    const appliedB = applyEffectInstance(
      appliedA.state,
      {
        targetId: 'baldo',
        effect: bleedB,
        durationTurns: 5,
        origin: { kind: 'action', id: 'claw_b', label: 'Garra B' },
      },
      createSequenceRng([]),
    );

    // Turn 1: A rolls 2, B rolls 3 (both tick)
    // Turn 2: A rolls 1, B rolls 2 (both tick; A expires)
    // Turn 3: B rolls 3 (only B ticks)
    // Turn 4: B rolls 2 (only B ticks)
    // Turn 5: B rolls 1 (only B ticks; B expires)
    const rng = createSequenceRng([2, 3, 1, 2, 3, 2, 1]);
    let state = appliedB.state;
    const damageCountsPerTurn: number[] = [];
    const expiredLabelsPerTurn: string[][] = [];

    for (let turn = 1; turn <= 5; turn += 1) {
      const step = advanceTurnEnd(state, 'baldo', rng);
      state = step.state;
      damageCountsPerTurn.push(step.logs.filter((entry) => entry.kind === 'damage_applied').length);
      expiredLabelsPerTurn.push(step.expiredEffects.map((effect) => effect.definition.name));
    }

    expect(damageCountsPerTurn).toEqual([2, 2, 1, 1, 1]);
    expect(expiredLabelsPerTurn).toEqual([[], ['sangramento A'], [], [], ['sangramento B']]);

    const baldoFinal = getActor(state, 'baldo');
    expect(baldoFinal?.activeEffects).toHaveLength(0);
    // 30 - (2 + 3 + 1 + 2 + 3 + 2 + 1) = 16
    expect(baldoFinal?.ruleset === 'sotdl' && baldoFinal.currentHp).toBe(16);
  });

  it('3. Automatic cancellation with affliction: frightened attacker (1 bane) using a 2-boon attack rolls exactly 1 net boon', () => {
    const frightened = EffectDefinitionSchema.parse({
      id: 'frightened',
      name: 'amedrontado',
      visualIcon: 'frightened',
      tags: ['affliction', 'fear'],
      defaultDurationTurns: 2,
      modifiers: [{ kind: 'grant_bane', count: 1, appliesTo: 'all_rolls' }],
    });
    const heroicStrike = ActionDefinitionSchema.parse({
      id: 'heroic_strike',
      name: 'Golpe Resoluto',
      tags: ['melee'],
      target: { kind: 'target' },
      resolution: {
        kind: 'attack',
        attackAttribute: 'strength',
        boons: 2,
        defenseStat: 'defense',
        onHit: [
          {
            kind: 'deal_damage',
            target: { kind: 'target' },
            amount: '1d6',
            damageType: 'slashing',
          },
        ],
      },
    });

    const baseState = deepFreeze(
      createEngineState({
        ruleset: 'sotdl',
        actors: [makeBaldo(16), makeGhoul()],
      }),
    );

    const afflicted = applyEffectInstance(
      baseState,
      {
        targetId: 'baldo',
        effect: frightened,
        origin: { kind: 'action', id: 'dread_gaze', label: 'Olhar Terrível' },
      },
      createSequenceRng([]),
    );

    // Only 3 rolls: 1d20 [10], 1 net boon d6 [5] (2 boons - 1 bane = +1 net boon), damage 1d6 [4]
    const attack = resolveAction(
      afflicted.state,
      { actorId: 'baldo', action: heroicStrike, targetIds: ['ghoul-1'] },
      createSequenceRng([10, 5, 4]),
    );

    expect(attack.outcome.kind).toBe('attack');
    if (attack.outcome.kind === 'attack') {
      const roll = attack.outcome.attacks[0]?.roll;
      expect(roll?.boons.totalBoons).toBe(2);
      expect(roll?.boons.totalBanes).toBe(1);
      expect(roll?.boons.net).toBe(1);
      expect(roll?.boons.rolls).toEqual([5]);
      expect(roll?.boons.delta).toBe(5);
      // 10 + @strength (+2) + 5 = 17 vs Ghoul Defense 12
      expect(roll?.total).toBe(17);
      expect(attack.outcome.attacks[0]?.hit).toBe(true);
    }
  });

  it('4. Recursion guard (R03, DP-08): two actors with on_damaged retaliating against attacker halt at MAX_TRIGGER_DEPTH = 3', () => {
    const emberWard = EffectDefinitionSchema.parse({
      id: 'ember_ward',
      name: 'manto de brasa',
      visualIcon: 'ember_ward',
      tags: ['fire'],
      defaultDurationTurns: 3,
      triggers: [
        {
          event: 'on_damaged',
          effects: [
            {
              kind: 'deal_damage',
              target: { kind: 'attacker' },
              amount: '2',
              damageType: 'fire',
            },
          ],
        },
      ],
    });
    const strike = ActionDefinitionSchema.parse({
      id: 'quick_strike',
      name: 'Estocada',
      target: { kind: 'target' },
      resolution: {
        kind: 'automatic',
        effects: [
          {
            kind: 'deal_damage',
            target: { kind: 'target' },
            amount: '5',
            damageType: 'piercing',
          },
        ],
      },
    });

    const actorA = SotdlActorSheetSchema.parse({
      id: 'actor-a',
      name: 'Juramentado',
      kind: 'character',
      attributes: { strength: 12, agility: 10, intellect: 10, will: 10 },
      baseMaxHp: 30,
      currentHp: 30,
      baseSpeed: 5,
    });
    const actorB = SotdlActorSheetSchema.parse({
      id: 'actor-b',
      name: 'Bruto',
      kind: 'creature',
      difficulty: 25,
      attributes: { strength: 14, agility: 10, intellect: 8, will: 10 },
      baseMaxHp: 30,
      currentHp: 30,
      baseDefense: 12,
      baseSpeed: 5,
    });

    let state = createEngineState({ ruleset: 'sotdl', actors: [actorA, actorB] });
    state = applyEffectInstance(
      state,
      { targetId: 'actor-a', effect: emberWard, origin: { kind: 'gm', label: 'escudo A' } },
      createSequenceRng([]),
    ).state;
    state = applyEffectInstance(
      state,
      { targetId: 'actor-b', effect: emberWard, origin: { kind: 'gm', label: 'escudo B' } },
      createSequenceRng([]),
    ).state;
    deepFreeze(state);

    const result = resolveAction(
      state,
      { actorId: 'actor-a', action: strike, targetIds: ['actor-b'] },
      createSequenceRng([]),
    );

    expect(result.outcome.triggerDepthLimitReached).toBe(true);
    const damageLogs = result.logs.filter((entry) => entry.kind === 'damage_applied');
    // Depth 0: A -> B (5)
    // Depth 1: B -> A (2)
    // Depth 2: A -> B (2)
    // Depth 3: B -> A (2)
    // Depth 4: halted!
    expect(damageLogs).toHaveLength(1 + MAX_TRIGGER_DEPTH);
    expect(damageLogs.map((entry) => [entry.targetId, entry.amount])).toEqual([
      ['actor-b', 5],
      ['actor-a', 2],
      ['actor-b', 2],
      ['actor-a', 2],
    ]);
    expect(
      getActor(result.state, 'actor-a')?.ruleset === 'sotdl' &&
        getActor(result.state, 'actor-a')?.currentHp,
    ).toBe(26);
    expect(
      getActor(result.state, 'actor-b')?.ruleset === 'sotdl' &&
        getActor(result.state, 'actor-b')?.currentHp,
    ).toBe(23);
  });

  it('5. Replay determinism (A10): running a full combat sequence twice with createSeededRng(42) produces identical final state and logs', () => {
    const heroSlash = ActionDefinitionSchema.parse({
      id: 'longsword_slash',
      name: 'Espada Longa',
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
            amount: '1d6 + 1',
            damageType: 'slashing',
          },
        ],
      },
    });

    const initialState = deepFreeze(
      createEngineState({
        ruleset: 'sotdl',
        actors: [makeGhoul(), makeBaldo(24)],
      }),
    );

    const runCombatSimulation = (seed: number) => {
      const rng = createSeededRng(seed);
      let state = initialState;
      const allLogs = [];

      for (let round = 1; round <= 3; round += 1) {
        const ghoulStart = advanceTurnStart(state, 'ghoul-1', rng);
        state = ghoulStart.state;
        allLogs.push(...ghoulStart.logs);

        const ghoulAttack = resolveAction(
          state,
          { actorId: 'ghoul-1', action: 'infected_claw', targetIds: ['baldo'], extraBoons: 1 },
          rng,
        );
        state = ghoulAttack.state;
        allLogs.push(...ghoulAttack.logs);

        const ghoulEnd = advanceTurnEnd(state, 'ghoul-1', rng);
        state = ghoulEnd.state;
        allLogs.push(...ghoulEnd.logs);

        const baldoStart = advanceTurnStart(state, 'baldo', rng);
        state = baldoStart.state;
        allLogs.push(...baldoStart.logs);

        const baldoAttack = resolveAction(
          state,
          { actorId: 'baldo', action: heroSlash, targetIds: ['ghoul-1'] },
          rng,
        );
        state = baldoAttack.state;
        allLogs.push(...baldoAttack.logs);

        const baldoEnd = advanceTurnEnd(state, 'baldo', rng);
        state = baldoEnd.state;
        allLogs.push(...baldoEnd.logs);
      }

      return { state, logs: allLogs };
    };

    const run1 = runCombatSimulation(42);
    const run2 = runCombatSimulation(42);

    expect(run1.state).toEqual(run2.state);
    expect(run1.logs).toEqual(run2.logs);
    expect(run1.logs.length).toBeGreaterThan(0);

    // Every emitted log entry conforms to RuleLogEntrySchema and formats cleanly in pt-BR.
    for (const entry of run1.logs) {
      const parsed = RuleLogEntrySchema.parse(entry);
      expect(formatRuleLogEntryPtBr(parsed).length).toBeGreaterThan(0);
    }
  });
});
