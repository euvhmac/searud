import { describe, expect, it } from 'vitest';
import {
  ActionDefinitionSchema,
  ActiveEffectInstanceSchema,
  ActorSheetSchema,
  AtomicEffectSchema,
  advanceTurnEnd,
  advanceTurnStart,
  applyEffectInstance,
  BattlemapDefinitionSchema,
  buildActorFormulaContext,
  buildContentJsonSchemas,
  CampaignSeedSchema,
  CONTENT_JSON_SCHEMA_NAMES,
  collectReferencedAttributes,
  computeSotdlDerivedStats,
  createEngineState,
  createSeededRng,
  createSequenceRng,
  DEMO_CAMPAIGN_ID,
  DiceFormulaStringSchema,
  EffectDefinitionSchema,
  EffectTriggerRuleSchema,
  EncounterTableSchema,
  EquipSlotSchema,
  evaluateFormula,
  FormulaEvaluationError,
  FormulaParseError,
  FormulaStringSchema,
  FreeActorSheetSchema,
  formatRuleLogEntryPtBr,
  InventoryItemInstanceSchema,
  ItemDefinitionSchema,
  instantiateCharacterFromClass,
  instantiateCreature,
  LocalityDefinitionSchema,
  LogOriginSchema,
  loadDemoCampaignSeed,
  MAX_FORMULA_LENGTH,
  MAX_TRIGGER_DEPTH,
  PACKAGE_NAME,
  PassiveModifierSchema,
  parseFormula,
  RARITY_IDS,
  RarityIdSchema,
  RuleLogEntrySchema,
  removeEffectInstances,
  resolveAction,
  resolveBoonsAndBanes,
  rollEncounterTable,
  SlugIdSchema,
  SOTDL_ALLOWED_FORMULA_PATHS,
  SOTDL_ATTRIBUTE_IDS,
  SotdlActorSheetSchema,
  SotdlAttributeIdSchema,
  SotdlClassSchema,
  SotdlCreatureSchema,
  TagIdSchema,
  TargetSelectorSchema,
  TriggerEventSchema,
  tokenizeFormula,
  useInventoryItem,
  validateAndDryRunAction,
  validateAndDryRunBattlemap,
  validateAndDryRunCampaignSeed,
  validateAndDryRunClass,
  validateAndDryRunCreature,
  validateAndDryRunEffect,
  validateAndDryRunItem,
  z,
} from './index';

describe('@searud/rules', () => {
  it('is wired into the workspace', () => {
    expect(PACKAGE_NAME).toBe('@searud/rules');
  });

  it('re-exports jitless Zod, core IDs and deterministic RNG helpers', () => {
    expect(z.config().jitless).toBe(true);
    expect(SlugIdSchema.parse('bleeding')).toBe('bleeding');
    expect(TagIdSchema.parse('fire')).toBe('fire');
    expect(RARITY_IDS).toHaveLength(6);
    expect(RarityIdSchema.parse('mythic')).toBe('mythic');
    expect(SOTDL_ATTRIBUTE_IDS).toHaveLength(4);
    expect(SotdlAttributeIdSchema.parse('agility')).toBe('agility');
    expect(createSequenceRng([14]).rollDie(20)).toBe(14);
    expect(createSeededRng(42).rollDie(20)).toBe(createSeededRng(42).rollDie(20));
  });

  it('re-exports the formula lexer, parser, limits and Zod schemas', () => {
    expect(MAX_FORMULA_LENGTH).toBe(512);
    expect(tokenizeFormula('1d20 + 2').length).toBeGreaterThan(3);
    const ast = parseFormula('1d20 + @agility + 1 boon');
    expect(ast.expression.kind).toBe('binary');
    expect(ast.modifiers).toHaveLength(1);
    expect(FormulaStringSchema.parse('1d20 + @agility')).toBe('1d20 + @agility');
    expect(DiceFormulaStringSchema.parse('2d6')).toBe('2d6');
    expect(() => parseFormula('1d20 - 1 bane')).toThrow(FormulaParseError);
  });

  it('re-exports the deterministic formula evaluator, boons/banes resolver and attribute collector', () => {
    const boons = resolveBoonsAndBanes(3, 1, createSequenceRng([2, 5]));
    expect(boons.net).toBe(2);
    expect(boons.delta).toBe(5);

    const evaluated = evaluateFormula(
      '1d20 + @agility + 1 boon',
      { attributes: { agility: 2 } },
      createSequenceRng([12, 4]),
    );
    expect(evaluated.total).toBe(18);
    expect(collectReferencedAttributes('1d20 + @agility + @power boons')).toEqual([
      'agility',
      'power',
    ]);
    expect(() => evaluateFormula('10 / 0', {}, createSequenceRng([]))).toThrow(
      FormulaEvaluationError,
    );
  });

  it('re-exports closed rule primitives schemas and the pt-BR log formatter', () => {
    expect(TargetSelectorSchema.parse({ kind: 'target' })).toEqual({ kind: 'target' });
    expect(TriggerEventSchema.parse('on_turn_end')).toBe('on_turn_end');
    expect(
      PassiveModifierSchema.parse({
        kind: 'modify_stat',
        stat: 'agility',
        operation: 'add',
        value: -1,
        perElapsedTurn: true,
      }).kind,
    ).toBe('modify_stat');
    expect(
      EffectTriggerRuleSchema.parse({
        event: 'on_turn_end',
        effects: [
          {
            kind: 'deal_damage',
            target: { kind: 'self' },
            amount: '1d3',
            damageType: 'bleed',
          },
        ],
      }).event,
    ).toBe('on_turn_end');
    const effect = EffectDefinitionSchema.parse({
      id: 'bleeding',
      name: 'sangramento',
      visualIcon: 'bleeding',
      defaultDurationTurns: 2,
    });
    expect(
      AtomicEffectSchema.parse({
        kind: 'apply_effect',
        target: { kind: 'target' },
        effect,
      }).kind,
    ).toBe('apply_effect');
    expect(
      ActiveEffectInstanceSchema.parse({
        instanceId: 'eff-1',
        appliedSeq: 1,
        definition: effect,
        remainingTurns: 2,
        elapsedTurns: 0,
        appliedDuringOwnTurn: false,
        origin: LogOriginSchema.parse({ kind: 'effect', id: 'bleeding', label: 'sangramento' }),
      }).remainingTurns,
    ).toBe(2);
    expect(
      ActionDefinitionSchema.parse({
        id: 'slash',
        name: 'Corte',
        target: { kind: 'target' },
        resolution: {
          kind: 'attack',
          attackAttribute: 'strength',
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
      }).id,
    ).toBe('slash');

    const logEntry = RuleLogEntrySchema.parse({
      kind: 'damage_applied',
      targetId: 'baldo',
      targetName: 'Baldo',
      amount: 3,
      origin: { kind: 'effect', id: 'bleeding', label: 'sangramento' },
    });
    expect(formatRuleLogEntryPtBr(logEntry)).toBe('Baldo tomou 3 de dano, origem: sangramento');
  });

  it('re-exports SotDL and Free actor sheets, items, classes, creatures, derived stats, and @bindings', () => {
    expect(EquipSlotSchema.parse('main_hand')).toBe('main_hand');
    const sword = ItemDefinitionSchema.parse({
      id: 'iron_sword',
      name: 'Espada de Ferro',
      rarity: 'common',
      category: 'weapon',
      equipSlot: 'main_hand',
      visualIcon: 'iron_sword',
      handPieceKey: 'hand_iron_sword',
    });
    expect(
      InventoryItemInstanceSchema.parse({
        instanceId: 'inv-1',
        itemId: sword.id,
        quantity: 1,
        equippedSlot: 'main_hand',
      }).equippedSlot,
    ).toBe('main_hand');

    const cls = SotdlClassSchema.parse({
      id: 'frontier_warrior',
      name: 'Guerreiro da Fronteira',
      visualArchetype: 'warrior',
      armorStyles: [
        { id: 'leather', name: 'Couro', visualKey: 'warrior_leather' },
        { id: 'mail', name: 'Malha', visualKey: 'warrior_mail' },
      ],
      startingAttributes: { strength: 12, agility: 11, intellect: 9, will: 10 },
      startingHp: 14,
      startingSpeed: 5,
      startingEquipmentIds: [sword.id],
    });
    const hero = instantiateCharacterFromClass(cls, {
      id: 'hero-1',
      name: 'Baldo',
      itemCatalog: { [sword.id]: sword },
    });
    expect(SotdlActorSheetSchema.parse(hero).kind).toBe('character');
    expect(computeSotdlDerivedStats(hero, { [sword.id]: sword }).agilityMod).toBe(1);

    const creatureBlueprint = SotdlCreatureSchema.parse({
      id: 'ash_hound',
      name: 'Cão das Cinzas',
      visualModel: 'ash_hound',
      difficulty: 10,
      attributes: { strength: 11, agility: 12, intellect: 6, will: 9 },
      maxHp: 12,
      defense: 12,
      speed: 7,
      actions: [
        {
          id: 'bite',
          name: 'Mordida',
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
                damageType: 'piercing',
              },
            ],
          },
        },
      ],
    });
    const creature = instantiateCreature(creatureBlueprint, { id: 'hound-1' });
    expect(ActorSheetSchema.parse(creature).ruleset).toBe('sotdl');

    const freeActor = FreeActorSheetSchema.parse({
      id: 'free-1',
      name: 'Lira',
      kind: 'character',
      customStats: { courage: 2 },
    });
    const freeContext = buildActorFormulaContext(freeActor);
    expect(
      evaluateFormula('1d20 + @custom.courage', freeContext, createSequenceRng([10])).total,
    ).toBe(12);
    expect(SOTDL_ALLOWED_FORMULA_PATHS).toContain('agility');
    expect(SOTDL_ALLOWED_FORMULA_PATHS).toContain('agility_score');
  });

  it('re-exports the pure rules engine runtime (state, effects, turn lifecycle, actions, items)', () => {
    expect(MAX_TRIGGER_DEPTH).toBe(3);

    const tonic = ItemDefinitionSchema.parse({
      id: 'ash_tonic',
      name: 'Tônico de Cinza',
      rarity: 'common',
      category: 'consumable',
      equipSlot: null,
      visualIcon: 'ash_tonic',
      consumeOnUse: true,
      grantedActions: [
        {
          id: 'drink_tonic',
          name: 'Beber Tônico',
          target: { kind: 'self' },
          resolution: {
            kind: 'automatic',
            effects: [{ kind: 'heal', target: { kind: 'self' }, amount: '2' }],
          },
        },
      ],
    });
    const baldo = SotdlActorSheetSchema.parse({
      id: 'baldo',
      name: 'Baldo',
      kind: 'character',
      attributes: { strength: 11, agility: 10, intellect: 10, will: 10 },
      baseMaxHp: 14,
      currentHp: 10,
      baseSpeed: 5,
      inventory: [{ instanceId: 'inv-tonic', itemId: tonic.id, quantity: 1, equippedSlot: null }],
    });
    const bleed = EffectDefinitionSchema.parse({
      id: 'bleeding',
      name: 'sangramento',
      visualIcon: 'bleeding',
      tags: ['bleed'],
      defaultDurationTurns: 1,
      triggers: [
        {
          event: 'on_turn_end',
          effects: [
            { kind: 'deal_damage', target: { kind: 'self' }, amount: '2', damageType: 'bleed' },
          ],
        },
      ],
    });

    const initialState = createEngineState({
      ruleset: 'sotdl',
      actors: [baldo],
      itemCatalog: { [tonic.id]: tonic },
    });

    const afterItem = useInventoryItem(
      initialState,
      { actorId: 'baldo', inventoryInstanceId: 'inv-tonic' },
      createSequenceRng([]),
    );
    expect(afterItem.consumed).toBe(true);
    expect(afterItem.remainingQuantity).toBe(0);

    const afterApply = applyEffectInstance(
      afterItem.state,
      { targetId: 'baldo', effect: bleed, origin: { kind: 'gm', label: 'armadilha' } },
      createSequenceRng([]),
    );
    const afterStart = advanceTurnStart(afterApply.state, 'baldo', createSequenceRng([]));
    const afterEnd = advanceTurnEnd(afterStart.state, 'baldo', createSequenceRng([]));
    expect(afterEnd.expiredEffects).toHaveLength(1);

    const afterRemove = removeEffectInstances(afterApply.state, {
      targetId: 'baldo',
      effectId: 'bleeding',
      origin: { kind: 'gm', label: 'cura' },
    });
    expect(afterRemove.removed).toHaveLength(1);

    const autoResult = resolveAction(
      afterEnd.state,
      {
        actorId: 'baldo',
        action: ActionDefinitionSchema.parse({
          id: 'rally',
          name: 'Fôlego',
          target: { kind: 'self' },
          resolution: {
            kind: 'automatic',
            effects: [{ kind: 'heal', target: { kind: 'self' }, amount: '1' }],
          },
        }),
      },
      createSequenceRng([]),
    );
    expect(autoResult.outcome.kind).toBe('automatic');
  });

  it('re-exports battlemap/seed schemas, dry-run validators, and Draft 2020-12 JSON Schema builder', () => {
    const table = EncounterTableSchema.parse({
      id: 'smoke_table',
      name: 'Encontros',
      dice: '1d6',
      entries: [{ rangeMin: 1, rangeMax: 6, outcome: { kind: 'nothing', narration: 'Calmo.' } }],
    });
    expect(rollEncounterTable(table, createSequenceRng([4])).roll.total).toBe(4);

    const locality = LocalityDefinitionSchema.parse({
      id: 'courtyard',
      name: 'Pátio',
      area: { kind: 'rect', x: 0, y: 0, width: 4, height: 4 },
      encounterTable: table,
    });
    const map = BattlemapDefinitionSchema.parse({
      id: 'smoke_map',
      name: 'Mapa Teste',
      imageKey: 'maps/smoke_map',
      grid: { kind: 'square', columns: 8, rows: 8, cellSizePx: 64 },
      playerSpawns: [{ x: 0, y: 0 }],
      localities: [locality],
    });
    expect(validateAndDryRunBattlemap(map).ok).toBe(true);

    const seed = CampaignSeedSchema.parse({
      schemaVersion: 1,
      id: 'smoke_seed',
      name: 'Campanha Teste',
      ruleset: 'free',
      rulesetSettings: { allowPlayerFreeRolls: true },
      battlemaps: [map],
    });
    expect(validateAndDryRunCampaignSeed(seed).ok).toBe(true);
    expect(typeof validateAndDryRunEffect).toBe('function');
    expect(typeof validateAndDryRunAction).toBe('function');
    expect(typeof validateAndDryRunItem).toBe('function');
    expect(typeof validateAndDryRunClass).toBe('function');
    expect(typeof validateAndDryRunCreature).toBe('function');

    const schemas = buildContentJsonSchemas();
    expect(Object.keys(schemas)).toEqual([...CONTENT_JSON_SCHEMA_NAMES]);
    expect(schemas.creature.$schema).toBe('https://json-schema.org/draft/2020-12/schema');
  });

  it('re-exports the validated demo campaign seed loader', () => {
    const demoSeed = loadDemoCampaignSeed();
    expect(demoSeed.id).toBe(DEMO_CAMPAIGN_ID);
    expect(demoSeed.ruleset).toBe('sotdl');
    expect(validateAndDryRunCampaignSeed(demoSeed).ok).toBe(true);
  });
});
