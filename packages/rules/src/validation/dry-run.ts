import {
  DEFAULT_FREE_SETTINGS,
  DEFAULT_SOTDL_SETTINGS,
  type Ruleset,
  type SotdlSettings,
} from '@searud/shared';
import {
  advanceTurnEnd,
  advanceTurnStart,
  applyEffectInstance,
  buildFormulaContextForActor,
  createEngineState,
  EngineExecutionError,
  type EngineState,
  resolveAction,
  useInventoryItem,
} from '../engine';
import {
  collectReferencedAttributes,
  evaluateFormula,
  type FormulaEvaluationContext,
  FormulaEvaluationError,
  FormulaParseError,
} from '../formula';
import { SLUG_ID_PATTERN } from '../ids';
import {
  type ActionDefinition,
  ActionDefinitionSchema,
  type AtomicEffect,
  type EffectDefinition,
  EffectDefinitionSchema,
  type PassiveModifier,
} from '../primitives';
import { createSeededRng } from '../rng';
import {
  type BattlemapDefinition,
  BattlemapDefinitionSchema,
  type CampaignSeed,
  CampaignSeedSchema,
  rollEncounterTable,
} from '../schemas';
import {
  type ActorSheet,
  computeSotdlDerivedStats,
  type FreeActorSheet,
  FreeActorSheetSchema,
  type ItemCatalog,
  type ItemDefinition,
  ItemDefinitionSchema,
  instantiateCharacterFromClass,
  instantiateCreature,
  lookupItemDefinition,
  SOTDL_ALLOWED_FORMULA_PATH_SET,
  SOTDL_ALLOWED_FORMULA_PATHS,
  type SotdlActorSheet,
  SotdlCharacterSheetSchema,
  type SotdlClass,
  SotdlClassSchema,
  type SotdlCreature,
  SotdlCreatureSchema,
  SotdlCreatureSheetSchema,
} from '../sheets';
import type { z } from '../zod';

/** Structured validation or dry-run issue formatted in pt-BR for GM and AI self-correction (S3 spec 7). */
export interface DryRunIssue {
  readonly path: string;
  readonly code: string;
  readonly message: string;
  readonly suggestion: string;
}

/** Discriminated result returned by every `validateAndDryRun*` validator. */
export type DryRunResult<T> =
  | { readonly ok: true; readonly data: T }
  | { readonly ok: false; readonly issues: readonly DryRunIssue[] };

/** Optional context supplied to `validateAndDryRun*` validators. */
export interface DryRunOptions {
  /** Target ruleset for `@binding` checks (defaults to `'sotdl'`). */
  readonly ruleset?: Ruleset;
  /** Allowed custom stat slugs when `ruleset === 'free'`. */
  readonly freeCustomStats?: readonly string[];
  /** Item catalog used to verify `startingEquipmentIds` and equip items when validating classes. */
  readonly itemCatalog?: ItemCatalog;
  /** Known effect slugs used to verify `remove_effect.effectId` references when supplied. */
  readonly knownEffectIds?: ReadonlySet<string> | readonly string[];
  /** Known creature slugs used to verify encounter table `creatureId` references when supplied. */
  readonly knownCreatureIds?: ReadonlySet<string> | readonly string[];
  /** Optional SotDL campaign settings (defaults to `DEFAULT_SOTDL_SETTINGS`). */
  readonly sotdlSettings?: SotdlSettings;
}

interface FormulaOccurrence {
  readonly path: string;
  readonly formula: string;
}

interface RemoveEffectOccurrence {
  readonly path: string;
  readonly effectId: string;
}

const PT_BR_ATTRIBUTE_ALIASES: Readonly<Record<string, string>> = Object.freeze({
  forca: 'strength',
  forca_mod: 'strength',
  forca_bruta: 'strength_score',
  str: 'strength',
  agilidade: 'agility',
  agilidade_mod: 'agility',
  agi: 'agility',
  dex: 'agility',
  destreza: 'agility',
  intelecto: 'intellect',
  inteligencia: 'intellect',
  int: 'intellect',
  vontade: 'will',
  wil: 'will',
  percepcao: 'perception',
  per: 'perception',
  defesa: 'defense',
  def: 'defense',
  ca: 'defense',
  ac: 'defense',
  vida: 'hp',
  pv: 'hp',
  hp_atual: 'hp',
  vida_atual: 'hp',
  vida_max: 'max_hp',
  vida_maxima: 'max_hp',
  pv_max: 'max_hp',
  taxa_de_cura: 'healing_rate',
  cura: 'healing_rate',
  velocidade: 'speed',
  deslocamento: 'speed',
  movimento: 'speed',
  poder: 'power',
  tamanho: 'size',
  nivel: 'level',
  dificuldade: 'difficulty',
  insanidade: 'insanity',
  corrupcao: 'corruption',
});

function normalizeAliasKey(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9_]/g, '_');
}

function suggestSotdlAttributeBinding(invalidPath: string): string {
  const normalized = normalizeAliasKey(invalidPath);
  if (Object.hasOwn(PT_BR_ATTRIBUTE_ALIASES, normalized)) {
    const mapped = PT_BR_ATTRIBUTE_ALIASES[normalized];
    if (mapped !== undefined) {
      return `Substitua "@${invalidPath}" por "@${mapped}". Bindings válidos no SotDL: ${SOTDL_ALLOWED_FORMULA_PATHS.map((p) => `@${p}`).join(', ')}.`;
    }
  }

  const prefixMatch = SOTDL_ALLOWED_FORMULA_PATHS.find(
    (candidate) => candidate.startsWith(normalized) || normalized.startsWith(candidate),
  );
  if (prefixMatch !== undefined) {
    return `Você quis dizer "@${prefixMatch}"? Use apenas bindings oficiais do SotDL: ${SOTDL_ALLOWED_FORMULA_PATHS.map((p) => `@${p}`).join(', ')}.`;
  }

  return `Use apenas bindings oficiais do SotDL: ${SOTDL_ALLOWED_FORMULA_PATHS.map((p) => `@${p}`).join(', ')}.`;
}

function formatZodPath(path: readonly PropertyKey[]): string {
  if (path.length === 0) {
    return '$';
  }
  let result = '';
  for (const segment of path) {
    if (typeof segment === 'number') {
      result += `[${segment}]`;
    } else {
      const key = String(segment);
      result = result.length === 0 ? key : `${result}.${key}`;
    }
  }
  return result;
}

function joinPath(prefix: string, suffix: string): string {
  if (prefix.length === 0 || prefix === '$') {
    return suffix;
  }
  if (suffix.length === 0 || suffix === '$') {
    return prefix;
  }
  if (suffix.startsWith('[')) {
    return `${prefix}${suffix}`;
  }
  return `${prefix}.${suffix}`;
}

function toStringSet(
  values: ReadonlySet<string> | readonly string[] | undefined,
): ReadonlySet<string> | undefined {
  if (values === undefined) {
    return undefined;
  }
  return values instanceof Set ? values : new Set<string>(values);
}

function mergeKnownEffectIds(
  knownEffectIds: ReadonlySet<string> | undefined,
  inlineEffectIds: ReadonlySet<string>,
): ReadonlySet<string> | undefined {
  if (knownEffectIds === undefined) {
    return undefined;
  }
  if (inlineEffectIds.size === 0) {
    return knownEffectIds;
  }
  return new Set<string>([...knownEffectIds, ...inlineEffectIds]);
}

function readCustomParams(issue: z.core.$ZodIssue): Readonly<Record<string, unknown>> | undefined {
  if (issue.code !== 'custom') {
    return undefined;
  }
  const params = (issue as { readonly params?: unknown }).params;
  if (typeof params === 'object' && params !== null) {
    return params as Readonly<Record<string, unknown>>;
  }
  return undefined;
}

function suggestionForFormulaCode(errorCode: string): string {
  switch (errorCode) {
    case 'AMBIGUOUS_BOON_BANE_SIGN':
      return 'Use "+ 1 bane" ou "with 1 bane" em vez de "- 1 bane" (banes já subtraem automaticamente após o cancelamento 1:1 com boons).';
    case 'FORMULA_TOO_LONG':
      return 'Reduza a fórmula para no máximo 512 caracteres.';
    case 'MAX_AST_DEPTH_EXCEEDED':
      return 'Simplifique o aninhamento de parênteses e operadores para no máximo 16 níveis.';
    case 'MAX_AST_NODES_EXCEEDED':
      return 'Simplifique a fórmula para no máximo 128 nós de expressão.';
    case 'DICE_COUNT_OUT_OF_RANGE':
      return 'Use entre 1 e 100 dados por termo NdM (ex.: "2d6").';
    case 'DIE_SIDES_OUT_OF_RANGE':
      return 'Use dados com 1 a 100000 faces (ex.: "1d6", "1d20", "1d1000").';
    case 'FORBIDDEN_PATH_SEGMENT':
      return 'Remova segmentos reservados (__proto__, prototype, constructor) e use apenas atributos válidos como @agility ou @strength.';
    case 'PATH_TOO_DEEP':
      return 'Use no máximo 4 segmentos no caminho do atributo (ex.: "@agility" ou "@custom.courage").';
    case 'UNKNOWN_FUNCTION':
      return 'Use apenas funções suportadas pela gramática: floor, ceil, round, min, max ou abs.';
    case 'INVALID_FUNCTION_ARITY':
      return 'Passe exatamente 1 argumento para floor/ceil/round/abs e entre 2 e 8 argumentos para min/max.';
    case 'INVALID_DICE_TERM':
      return 'Informe um termo de dado puro como "1d6", "1d8" ou "2d6", sem operadores aritméticos nem boons/banes.';
    default:
      return 'Corrija a sintaxe da fórmula conforme a gramática (ex.: "1d20 + @agility + 1 boon" ou "2d6 + 2").';
  }
}

function mapCustomZodIssue(issue: z.core.$ZodIssue, path: string): DryRunIssue {
  const params = readCustomParams(issue);
  const errorCode = typeof params?.errorCode === 'string' ? params.errorCode : undefined;

  if (errorCode !== undefined) {
    switch (errorCode) {
      case 'ENCOUNTER_RANGE_INVERTED':
        return {
          path,
          code: errorCode,
          message: `Faixa invertida na tabela de encontros: ${issue.message}`,
          suggestion:
            'Ajuste rangeMin e rangeMax para que rangeMin seja menor ou igual a rangeMax.',
        };
      case 'ENCOUNTER_RANGE_OUT_OF_BOUNDS': {
        const expectedMin = params?.expectedMin;
        const expectedMax = params?.expectedMax;
        return {
          path,
          code: errorCode,
          message: `Faixa da tabela de encontros fora do intervalo possível do dado: ${issue.message}`,
          suggestion: `Mantenha todas as faixas dentro de ${String(expectedMin ?? 1)}..${String(expectedMax ?? 6)} conforme o dado declarado.`,
        };
      }
      case 'ENCOUNTER_RANGE_GAP': {
        const missingMin = params?.missingMin;
        const missingMax = params?.missingMax;
        const expectedMin = params?.expectedMin;
        const expectedMax = params?.expectedMax;
        const rangeLabel =
          missingMin !== undefined && missingMax !== undefined
            ? missingMin === missingMax
              ? String(missingMin)
              : `${String(missingMin)}..${String(missingMax)}`
            : 'os valores faltantes';
        return {
          path,
          code: errorCode,
          message: `Tabela de encontros com lacuna de rolagem (${rangeLabel}): ${issue.message}`,
          suggestion: `Adicione ou amplie entradas para cobrir ${rangeLabel} e completar exatamente o intervalo ${String(expectedMin ?? 1)}..${String(expectedMax ?? 6)} sem lacunas nem sobreposições.`,
        };
      }
      case 'ENCOUNTER_RANGE_OVERLAP': {
        const expectedMin = params?.expectedMin;
        const expectedMax = params?.expectedMax;
        return {
          path,
          code: errorCode,
          message: `Sobreposição de faixas na tabela de encontros: ${issue.message}`,
          suggestion: `Ajuste rangeMin/rangeMax para que cada resultado de ${String(expectedMin ?? 1)}..${String(expectedMax ?? 6)} pertença a exatamente uma entrada.`,
        };
      }
      case 'COORDINATE_OUT_OF_BOUNDS': {
        const columns = params?.columns;
        const rows = params?.rows;
        return {
          path,
          code: errorCode,
          message: `Coordenada fora dos limites do grid quadrado: ${issue.message}`,
          suggestion: `Mantenha x entre 0 e ${Number(columns ?? 1) - 1} e y entre 0 e ${Number(rows ?? 1) - 1} (e x + width <= ${String(columns ?? 1)}, y + height <= ${String(rows ?? 1)}).`,
        };
      }
      case 'DUPLICATE_ID':
        return {
          path,
          code: errorCode,
          message: `Identificador duplicado: ${issue.message}`,
          suggestion: 'Atribua um slug snake_case único para cada entrada da coleção.',
        };
      default:
        return {
          path,
          code: errorCode,
          message: `Erro de fórmula ou regra em "${path}": ${issue.message}`,
          suggestion: suggestionForFormulaCode(errorCode),
        };
    }
  }

  if (path.endsWith('equipSlot') && issue.message.includes('cannot use equipSlot')) {
    return {
      path,
      code: 'INCOMPATIBLE_EQUIP_SLOT',
      message: `Slot de equipamento incompatível com a categoria do item: ${issue.message}`,
      suggestion:
        'Escolha um equipSlot compatível com a categoria (weapon: main_hand/off_hand/two_hand; armor: armor/head; shield: off_hand; consumable: null; relic/gear: qualquer slot ou null).',
    };
  }

  if (path.endsWith('handPieceKey') && issue.message.includes('handPieceKey')) {
    return {
      path,
      code: 'MISSING_HAND_PIECE_KEY',
      message: 'Armas precisam informar "handPieceKey" para renderização da peça na mão.',
      suggestion:
        'Adicione "handPieceKey" com um slug snake_case (ex.: "hand_iron_sword") ou altere a categoria se não for uma arma.',
    };
  }

  if (path.endsWith('effectId') && issue.message.includes('remove_effect')) {
    return {
      path,
      code: 'INVALID_REMOVE_FILTER',
      message: 'A primitiva "remove_effect" exige "effectId" e/ou "tag".',
      suggestion:
        'Informe ao menos "effectId" (ex.: "bleeding") ou "tag" (ex.: "bleed") para indicar quais efeitos remover.',
    };
  }

  if (path.endsWith('attackAttribute') && issue.message.includes('Attack resolution')) {
    return {
      path,
      code: 'MISSING_ATTACK_ROLL_SOURCE',
      message: 'Ação de ataque precisa definir "attackAttribute" e/ou "rollFormula".',
      suggestion:
        'Informe "attackAttribute" (strength, agility, intellect ou will) ou uma "rollFormula" explícita (ex.: "1d20 + @agility").',
    };
  }

  if (path.endsWith('perElapsedTurn')) {
    return {
      path,
      code: 'INVALID_PER_ELAPSED_TURN',
      message: '"perElapsedTurn: true" só é permitido com "operation": "add".',
      suggestion: 'Troque "operation" para "add" ou remova "perElapsedTurn".',
    };
  }

  if (issue.message.startsWith('Duplicate armor style id')) {
    return {
      path,
      code: 'DUPLICATE_ID',
      message: `Identificador de estilo de armadura duplicado: ${issue.message}`,
      suggestion: 'Atribua um slug snake_case único para cada estilo em "armorStyles".',
    };
  }

  return {
    path,
    code: 'SCHEMA_CUSTOM_ERROR',
    message: `Regra de schema violada em "${path}": ${issue.message}`,
    suggestion: 'Ajuste o campo conforme as restrições do JSON Schema oficial v1.',
  };
}

function mapZodIssueToDryRunIssue(issue: z.core.$ZodIssue): DryRunIssue {
  const path = formatZodPath(issue.path);

  if (issue.code === 'custom') {
    return mapCustomZodIssue(issue, path);
  }

  if (issue.code === 'unrecognized_keys') {
    const keys = (issue as { readonly keys?: readonly string[] }).keys ?? [];
    const formattedKeys = keys.map((k) => `"${k}"`).join(', ');
    return {
      path,
      code: 'UNRECOGNIZED_KEYS',
      message: `Chave(s) não reconhecida(s) em "${path}": ${formattedKeys}.`,
      suggestion: `Remova ${formattedKeys} e use apenas as propriedades declaradas no JSON Schema oficial v1.`,
    };
  }

  if (issue.code === 'invalid_type') {
    const expected = (issue as { readonly expected?: string }).expected ?? 'tipo válido';
    return {
      path,
      code: 'INVALID_TYPE',
      message: `Tipo inválido em "${path}": esperado ${expected}. (${issue.message})`,
      suggestion: `Forneça um valor do tipo "${expected}" para o campo "${path}".`,
    };
  }

  if (issue.code === 'invalid_value') {
    const values = (issue as { readonly values?: readonly unknown[] }).values;
    const allowedText =
      values !== undefined && values.length > 0
        ? values.map((v) => JSON.stringify(v)).join(', ')
        : 'um dos valores permitidos no schema';
    if (path.endsWith('grid.kind')) {
      return {
        path,
        code: 'INVALID_GRID_KIND',
        message: `Tipo de grid inválido em "${path}": o Searud suporta apenas grid quadrado ("square").`,
        suggestion: 'Defina "grid.kind" como "square" (hexágonos não são suportados).',
      };
    }
    return {
      path,
      code: 'INVALID_VALUE',
      message: `Valor inválido em "${path}": ${issue.message}`,
      suggestion: `Use exatamente um dos valores permitidos: ${allowedText}.`,
    };
  }

  if (issue.code === 'too_small') {
    if (path.endsWith('defaultDurationTurns') || path.endsWith('durationTurns')) {
      return {
        path,
        code: 'INVALID_DURATION',
        message: `Duração inválida em "${path}": efeitos precisam de duração finita de pelo menos 1 turno.`,
        suggestion: 'Defina um número inteiro entre 1 e 100 turnos (duração infinita é proibida).',
      };
    }
    return {
      path,
      code: 'TOO_SMALL',
      message: `Valor abaixo do mínimo permitido em "${path}": ${issue.message}`,
      suggestion:
        'Aumente o valor ou o número de itens/caracteres para respeitar o mínimo do schema.',
    };
  }

  if (issue.code === 'too_big') {
    return {
      path,
      code: 'TOO_BIG',
      message: `Valor acima do máximo permitido em "${path}": ${issue.message}`,
      suggestion: 'Reduza o valor ou o tamanho da lista/texto para respeitar o teto do schema.',
    };
  }

  if (issue.code === 'invalid_format') {
    return {
      path,
      code: 'INVALID_FORMAT',
      message: `Formato inválido em "${path}": ${issue.message}`,
      suggestion:
        'Para slugs e tags use apenas letras minúsculas ASCII, dígitos e sublinhado começando por letra (snake_case, ex.: "garra_infecta").',
    };
  }

  if (issue.code === 'invalid_union') {
    return {
      path,
      code: 'INVALID_UNION',
      message: `Variante inválida em "${path}": ${issue.message}`,
      suggestion:
        'Verifique o campo discriminador ("kind" ou "ruleset") e todos os campos obrigatórios da variante escolhida no JSON Schema oficial v1.',
    };
  }

  return {
    path,
    code: 'SCHEMA_VALIDATION_ERROR',
    message: `Erro de validação em "${path}": ${issue.message}`,
    suggestion: 'Revise o campo indicado contra o JSON Schema oficial v1.',
  };
}

function collectFormulasFromModifiers(
  modifiers: readonly PassiveModifier[],
  basePath: string,
  out: FormulaOccurrence[],
): void {
  for (let index = 0; index < modifiers.length; index += 1) {
    const mod = modifiers[index];
    if (mod === undefined) {
      continue;
    }
    if (mod.kind === 'bonus_damage') {
      out.push({
        path: joinPath(basePath, `[${index}].amount`),
        formula: mod.amount,
      });
    }
  }
}

function collectFromAtomicEffects(
  effects: readonly AtomicEffect[],
  basePath: string,
  formulasOut: FormulaOccurrence[],
  removeRefsOut: RemoveEffectOccurrence[],
  inlineEffectIdsOut: Set<string>,
): void {
  for (let index = 0; index < effects.length; index += 1) {
    const atomic = effects[index];
    if (atomic === undefined) {
      continue;
    }
    const itemPath = joinPath(basePath, `[${index}]`);
    switch (atomic.kind) {
      case 'deal_damage':
      case 'heal':
        formulasOut.push({
          path: joinPath(itemPath, 'amount'),
          formula: atomic.amount,
        });
        break;
      case 'apply_effect':
        inlineEffectIdsOut.add(atomic.effect.id);
        collectFromEffectDefinition(
          atomic.effect,
          joinPath(itemPath, 'effect'),
          formulasOut,
          removeRefsOut,
          inlineEffectIdsOut,
        );
        break;
      case 'remove_effect':
        if (atomic.effectId !== undefined) {
          removeRefsOut.push({
            path: joinPath(itemPath, 'effectId'),
            effectId: atomic.effectId,
          });
        }
        break;
    }
  }
}

function collectFromEffectDefinition(
  effect: EffectDefinition,
  basePath: string,
  formulasOut: FormulaOccurrence[],
  removeRefsOut: RemoveEffectOccurrence[],
  inlineEffectIdsOut: Set<string>,
): void {
  collectFormulasFromModifiers(effect.modifiers, joinPath(basePath, 'modifiers'), formulasOut);
  for (let tIndex = 0; tIndex < effect.triggers.length; tIndex += 1) {
    const trigger = effect.triggers[tIndex];
    if (trigger === undefined) {
      continue;
    }
    collectFromAtomicEffects(
      trigger.effects,
      joinPath(basePath, `triggers[${tIndex}].effects`),
      formulasOut,
      removeRefsOut,
      inlineEffectIdsOut,
    );
  }
}

function collectFromActionDefinition(
  action: ActionDefinition,
  basePath: string,
  formulasOut: FormulaOccurrence[],
  removeRefsOut: RemoveEffectOccurrence[],
  inlineEffectIdsOut: Set<string>,
): void {
  const res = action.resolution;
  const resPath = joinPath(basePath, 'resolution');
  switch (res.kind) {
    case 'attack':
      if (res.rollFormula !== undefined) {
        formulasOut.push({
          path: joinPath(resPath, 'rollFormula'),
          formula: res.rollFormula,
        });
      }
      collectFromAtomicEffects(
        res.onHit,
        joinPath(resPath, 'onHit'),
        formulasOut,
        removeRefsOut,
        inlineEffectIdsOut,
      );
      if (res.onMiss !== undefined) {
        collectFromAtomicEffects(
          res.onMiss,
          joinPath(resPath, 'onMiss'),
          formulasOut,
          removeRefsOut,
          inlineEffectIdsOut,
        );
      }
      break;
    case 'challenge':
      collectFromAtomicEffects(
        res.onSuccess,
        joinPath(resPath, 'onSuccess'),
        formulasOut,
        removeRefsOut,
        inlineEffectIdsOut,
      );
      if (res.onFailure !== undefined) {
        collectFromAtomicEffects(
          res.onFailure,
          joinPath(resPath, 'onFailure'),
          formulasOut,
          removeRefsOut,
          inlineEffectIdsOut,
        );
      }
      break;
    case 'automatic':
      collectFromAtomicEffects(
        res.effects,
        joinPath(resPath, 'effects'),
        formulasOut,
        removeRefsOut,
        inlineEffectIdsOut,
      );
      break;
  }
}

function validateFormulaAttributeBindings(
  formulas: readonly FormulaOccurrence[],
  ruleset: Ruleset,
  freeCustomStats: ReadonlySet<string> | undefined,
): DryRunIssue[] {
  const issues: DryRunIssue[] = [];

  for (const occurrence of formulas) {
    let referenced: readonly string[];
    try {
      referenced = collectReferencedAttributes(occurrence.formula);
    } catch (error) {
      if (error instanceof FormulaParseError) {
        issues.push({
          path: occurrence.path,
          code: error.code,
          message: `Erro ao analisar a fórmula "${occurrence.formula}": ${error.message}`,
          suggestion: suggestionForFormulaCode(error.code),
        });
        continue;
      }
      if (error instanceof FormulaEvaluationError) {
        issues.push({
          path: occurrence.path,
          code: error.code,
          message: `Erro nos atributos da fórmula "${occurrence.formula}": ${error.message}`,
          suggestion: suggestionForFormulaCode(error.code),
        });
        continue;
      }
      throw error;
    }

    for (const attrPath of referenced) {
      if (ruleset === 'sotdl') {
        if (!SOTDL_ALLOWED_FORMULA_PATH_SET.has(attrPath)) {
          issues.push({
            path: occurrence.path,
            code: 'UNKNOWN_ATTRIBUTE',
            message: `Atributo "@${attrPath}" na fórmula "${occurrence.formula}" não existe nas Regras SotDL.`,
            suggestion: suggestSotdlAttributeBinding(attrPath),
          });
        }
        continue;
      }

      // Free (`Livre`) ruleset: allows `hp`, `max_hp`, `<slug>` or `custom.<slug>`.
      if (attrPath === 'hp' || attrPath === 'max_hp') {
        continue;
      }
      const segments = attrPath.split('.');
      let statKey: string | undefined;
      if (segments.length === 1) {
        statKey = segments[0];
      } else if (segments.length === 2 && segments[0] === 'custom') {
        statKey = segments[1];
      }

      if (statKey === undefined || !SLUG_ID_PATTERN.test(statKey)) {
        issues.push({
          path: occurrence.path,
          code: 'UNKNOWN_ATTRIBUTE',
          message: `Caminho de atributo "@${attrPath}" inválido nas Regras Livre.`,
          suggestion:
            'Use "@hp", "@max_hp", "@<stat>" ou "@custom.<stat>" (sempre com espaço antes de "@", ex.: "1d20 + @custom.coragem").',
        });
        continue;
      }

      if (freeCustomStats !== undefined && !freeCustomStats.has(statKey)) {
        issues.push({
          path: occurrence.path,
          code: 'UNKNOWN_ATTRIBUTE',
          message: `Atributo personalizado "@${attrPath}" não está declarado em customStats.`,
          suggestion: `Declare "${statKey}" em customStats ou use um dos atributos disponíveis: ${Array.from(freeCustomStats).join(', ') || 'hp, max_hp'}.`,
        });
      }
    }
  }

  return issues;
}

function validateRemoveEffectReferences(
  removeRefs: readonly RemoveEffectOccurrence[],
  knownEffectIds: ReadonlySet<string> | undefined,
): DryRunIssue[] {
  if (knownEffectIds === undefined) {
    return [];
  }
  const issues: DryRunIssue[] = [];
  for (const ref of removeRefs) {
    if (!knownEffectIds.has(ref.effectId)) {
      const available = Array.from(knownEffectIds).slice(0, 12).join(', ');
      issues.push({
        path: ref.path,
        code: 'UNKNOWN_EFFECT_REFERENCE',
        message: `Efeito "${ref.effectId}" referenciado em remove_effect não existe no catálogo.`,
        suggestion:
          available.length > 0
            ? `Substitua por um effectId existente (${available}) ou cadastre o efeito "${ref.effectId}" na biblioteca.`
            : `Cadastre o efeito "${ref.effectId}" na biblioteca de efeitos ou remova por "tag".`,
      });
    }
  }
  return issues;
}

function checkDuplicateIds<T extends { readonly id: string }>(
  items: readonly T[],
  collectionPath: string,
  label: string,
): DryRunIssue[] {
  const seen = new Set<string>();
  const issues: DryRunIssue[] = [];
  for (let index = 0; index < items.length; index += 1) {
    const entry = items[index];
    if (entry === undefined) {
      continue;
    }
    if (seen.has(entry.id)) {
      issues.push({
        path: joinPath(collectionPath, `[${index}].id`),
        code: 'DUPLICATE_ID',
        message: `ID duplicado "${entry.id}" encontrado em ${label}.`,
        suggestion: `Renomeie "${entry.id}" para um slug snake_case único dentro de ${label}.`,
      });
    } else {
      seen.add(entry.id);
    }
  }
  return issues;
}

function createSyntheticSotdlActor(id: string, name: string): SotdlActorSheet {
  return SotdlCharacterSheetSchema.parse({
    ruleset: 'sotdl',
    kind: 'character',
    id,
    name,
    level: 1,
    attributes: { strength: 12, agility: 12, intellect: 12, will: 12 },
    baseMaxHp: 24,
    currentHp: 18,
    perceptionBonus: 0,
    baseSpeed: 5,
    basePower: 2,
    size: 1,
    insanity: 1,
    corruption: 1,
    tags: ['human'],
    actions: [],
    inventory: [],
    activeEffects: [],
  });
}

function createSyntheticSotdlTarget(id: string, name: string): SotdlActorSheet {
  return SotdlCreatureSheetSchema.parse({
    ruleset: 'sotdl',
    kind: 'creature',
    id,
    name,
    visualModel: 'dummy_target',
    difficulty: 10,
    size: 1,
    tags: ['undead'],
    attributes: { strength: 11, agility: 11, intellect: 10, will: 10 },
    baseMaxHp: 28,
    currentHp: 22,
    baseDefense: 10,
    perceptionBonus: 0,
    baseSpeed: 5,
    basePower: 1,
    insanity: 0,
    corruption: 0,
    actions: [],
    inventory: [],
    activeEffects: [],
  });
}

function createSyntheticFreeActor(
  id: string,
  name: string,
  referencedPaths: readonly string[],
  freeCustomStats: ReadonlySet<string> | undefined,
): FreeActorSheet {
  const customStats: Record<string, number> = {};
  if (freeCustomStats !== undefined) {
    for (const stat of freeCustomStats) {
      if (SLUG_ID_PATTERN.test(stat)) {
        customStats[stat] = 2;
      }
    }
  }
  for (const attrPath of referencedPaths) {
    if (attrPath === 'hp' || attrPath === 'max_hp') {
      continue;
    }
    const segments = attrPath.split('.');
    const statKey = segments.length === 2 && segments[0] === 'custom' ? segments[1] : segments[0];
    if (statKey !== undefined && SLUG_ID_PATTERN.test(statKey)) {
      customStats[statKey] = 2;
    }
  }
  return FreeActorSheetSchema.parse({
    ruleset: 'free',
    kind: 'character',
    id,
    name,
    hp: { current: 18, max: 24 },
    customStats,
    notes: '',
    inventory: [],
    activeEffects: [],
  });
}

function createSyntheticState(
  ruleset: Ruleset,
  formulas: readonly FormulaOccurrence[],
  options: {
    readonly itemCatalog?: ItemCatalog;
    readonly sotdlSettings?: SotdlSettings;
    readonly freeCustomStats?: ReadonlySet<string>;
    readonly primaryActor?: SotdlActorSheet;
  } = {},
): EngineState {
  if (ruleset === 'sotdl') {
    const actor = options.primaryActor ?? createSyntheticSotdlActor('dry_run_actor', 'Ator Teste');
    const target = createSyntheticSotdlTarget('dry_run_target', 'Alvo Teste');
    return createEngineState({
      ruleset: 'sotdl',
      settings: options.sotdlSettings ?? DEFAULT_SOTDL_SETTINGS,
      actors: [actor, target],
      ...(options.itemCatalog !== undefined ? { itemCatalog: options.itemCatalog } : {}),
    });
  }

  const allReferenced: string[] = [];
  for (const occ of formulas) {
    allReferenced.push(...collectReferencedAttributes(occ.formula));
  }
  const actor = createSyntheticFreeActor(
    'dry_run_actor',
    'Ator Teste',
    allReferenced,
    options.freeCustomStats,
  );
  const target = createSyntheticFreeActor(
    'dry_run_target',
    'Alvo Teste',
    allReferenced,
    options.freeCustomStats,
  );
  return createEngineState({
    ruleset: 'free',
    settings: DEFAULT_FREE_SETTINGS,
    actors: [actor, target],
    ...(options.itemCatalog !== undefined ? { itemCatalog: options.itemCatalog } : {}),
  });
}

function mapRuntimeErrorToIssue(error: unknown, path: string, formula?: string): DryRunIssue {
  if (error instanceof FormulaEvaluationError) {
    const contextLabel = formula !== undefined ? ` na fórmula "${formula}"` : '';
    switch (error.code) {
      case 'DIVISION_BY_ZERO':
        return {
          path,
          code: 'DIVISION_BY_ZERO',
          message: `Divisão por zero detectada durante o teste a seco${contextLabel}.`,
          suggestion:
            'Garanta que o denominador nunca seja 0 (ex.: use "max(1, @level)" ou um divisor constante positivo).',
        };
      case 'MAX_TOTAL_DICE_EXCEEDED':
        return {
          path,
          code: 'MAX_TOTAL_DICE_EXCEEDED',
          message: `A fórmula excede o limite de 200 dados por avaliação${contextLabel}: ${error.message}`,
          suggestion:
            'Reduza a quantidade total de dados (incluindo boons/banes) para no máximo 200.',
        };
      case 'UNKNOWN_ATTRIBUTE':
        return {
          path,
          code: 'UNKNOWN_ATTRIBUTE',
          message: `Atributo desconhecido durante o teste a seco${contextLabel}: ${error.message}`,
          suggestion: `Use apenas bindings válidos: ${SOTDL_ALLOWED_FORMULA_PATHS.map((p) => `@${p}`).join(', ')}.`,
        };
      case 'INVALID_MODIFIER_COUNT':
        return {
          path,
          code: 'INVALID_MODIFIER_COUNT',
          message: `Quantidade inválida de boons/banes durante o teste a seco${contextLabel}: ${error.message}`,
          suggestion:
            'Garanta que a expressão antes de "boon"/"bane" avalie sempre para um inteiro maior ou igual a 0 (ex.: "max(0, @power) boons").',
        };
      default:
        return {
          path,
          code: error.code,
          message: `Falha ao avaliar fórmula no teste a seco${contextLabel}: ${error.message}`,
          suggestion: 'Revise a fórmula para produzir sempre um número finito válido.',
        };
    }
  }

  if (error instanceof FormulaParseError) {
    return {
      path,
      code: error.code,
      message: `Erro de sintaxe de fórmula: ${error.message}`,
      suggestion: suggestionForFormulaCode(error.code),
    };
  }

  if (error instanceof EngineExecutionError) {
    return {
      path,
      code: error.code,
      message: `Falha na execução simulada do motor: ${error.message}`,
      suggestion:
        'Revise os alvos, referências e parâmetros da regra para garantir execução consistente no motor.',
    };
  }

  const message = error instanceof Error ? error.message : String(error);
  return {
    path,
    code: 'DRY_RUN_RUNTIME_ERROR',
    message: `Erro inesperado durante o teste a seco: ${message}`,
    suggestion: 'Revise a estrutura e os valores do objeto antes de salvar.',
  };
}

function dryRunEvaluateAllFormulas(
  formulas: readonly FormulaOccurrence[],
  context: FormulaEvaluationContext,
): DryRunIssue[] {
  const issues: DryRunIssue[] = [];
  const rng = createSeededRng(1);
  for (const occurrence of formulas) {
    try {
      evaluateFormula(occurrence.formula, context, rng);
    } catch (error) {
      issues.push(mapRuntimeErrorToIssue(error, occurrence.path, occurrence.formula));
    }
  }
  return issues;
}

function buildDryRunTargetIds(action: ActionDefinition, targetId: string): readonly string[] {
  switch (action.target.kind) {
    case 'self':
      return [];
    case 'target':
    case 'attacker':
    case 'multiple':
    case 'area':
      return [targetId];
  }
}

function dryRunActionInState(
  state: EngineState,
  actorId: string,
  targetId: string,
  action: ActionDefinition,
  basePath: string,
): DryRunIssue[] {
  const issues: DryRunIssue[] = [];
  const rng = createSeededRng(1);
  try {
    const resolved = resolveAction(
      state,
      {
        actorId,
        action,
        targetIds: buildDryRunTargetIds(action, targetId),
      },
      rng,
    );
    const afterActorStart = advanceTurnStart(resolved.state, actorId, rng);
    const afterActorEnd = advanceTurnEnd(afterActorStart.state, actorId, rng);
    const afterTargetStart = advanceTurnStart(afterActorEnd.state, targetId, rng);
    advanceTurnEnd(afterTargetStart.state, targetId, rng);
  } catch (error) {
    issues.push(mapRuntimeErrorToIssue(error, basePath));
  }
  return issues;
}

function dryRunEffectInState(
  state: EngineState,
  actorId: string,
  targetId: string,
  effect: EffectDefinition,
  basePath: string,
): DryRunIssue[] {
  const issues: DryRunIssue[] = [];
  const rng = createSeededRng(1);
  try {
    const applied = applyEffectInstance(
      state,
      {
        targetId: actorId,
        effect,
        origin: { kind: 'gm', label: effect.name },
      },
      rng,
    );
    let currentState = applied.state;

    if (currentState.ruleset === 'sotdl') {
      const liveActor = currentState.actors[actorId];
      if (liveActor !== undefined) {
        computeSotdlDerivedStats(liveActor, currentState.itemCatalog, currentState.settings);
      }
    }

    const afterStart = advanceTurnStart(currentState, actorId, rng);
    currentState = afterStart.state;
    const afterEnd = advanceTurnEnd(currentState, actorId, rng);
    currentState = afterEnd.state;

    // If the effect defines reactive `on_damaged`, exercise it via a 1-point synthetic hit.
    if (effect.triggers.some((trigger) => trigger.event === 'on_damaged')) {
      const pokeAction = ActionDefinitionSchema.parse({
        id: 'dry_run_poke',
        name: 'Toque de Teste',
        target: { kind: 'target' },
        resolution: {
          kind: 'automatic',
          effects: [
            { kind: 'deal_damage', target: { kind: 'target' }, amount: '1', damageType: 'untyped' },
          ],
        },
      });
      resolveAction(
        applied.state,
        {
          actorId: targetId,
          action: pokeAction,
          targetIds: [actorId],
        },
        rng,
      );
    }
  } catch (error) {
    issues.push(mapRuntimeErrorToIssue(error, basePath));
  }
  return issues;
}

/** Validates and dry-runs an `EffectDefinition` across Zod, `@bindings`, and simulated turn lifecycle. */
export function validateAndDryRunEffect(
  input: unknown,
  options: DryRunOptions = {},
): DryRunResult<EffectDefinition> {
  const parsed = EffectDefinitionSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      issues: parsed.error.issues.map(mapZodIssueToDryRunIssue),
    };
  }

  const effect = parsed.data;
  const ruleset = options.ruleset ?? 'sotdl';
  const freeCustomStats = toStringSet(options.freeCustomStats);
  const knownEffectIds = toStringSet(options.knownEffectIds);

  const formulas: FormulaOccurrence[] = [];
  const removeRefs: RemoveEffectOccurrence[] = [];
  const inlineEffectIds = new Set<string>([effect.id]);
  collectFromEffectDefinition(effect, '', formulas, removeRefs, inlineEffectIds);

  const semanticIssues: DryRunIssue[] = [
    ...validateFormulaAttributeBindings(formulas, ruleset, freeCustomStats),
    ...validateRemoveEffectReferences(
      removeRefs,
      mergeKnownEffectIds(knownEffectIds, inlineEffectIds),
    ),
  ];
  if (semanticIssues.length > 0) {
    return { ok: false, issues: semanticIssues };
  }

  const state = createSyntheticState(ruleset, formulas, {
    ...(options.sotdlSettings !== undefined ? { sotdlSettings: options.sotdlSettings } : {}),
    ...(freeCustomStats !== undefined ? { freeCustomStats } : {}),
  });
  const actor = state.actors.dry_run_actor;
  if (actor === undefined) {
    return { ok: true, data: effect };
  }

  const context = buildFormulaContextForActor(state, actor);
  const formulaRuntimeIssues = dryRunEvaluateAllFormulas(formulas, context);
  if (formulaRuntimeIssues.length > 0) {
    return { ok: false, issues: formulaRuntimeIssues };
  }

  const engineIssues = dryRunEffectInState(state, 'dry_run_actor', 'dry_run_target', effect, '$');
  if (engineIssues.length > 0) {
    return { ok: false, issues: engineIssues };
  }

  return { ok: true, data: effect };
}

/** Validates and dry-runs an `ActionDefinition` across Zod, `@bindings`, and simulated execution. */
export function validateAndDryRunAction(
  input: unknown,
  options: DryRunOptions = {},
): DryRunResult<ActionDefinition> {
  const parsed = ActionDefinitionSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      issues: parsed.error.issues.map(mapZodIssueToDryRunIssue),
    };
  }

  const action = parsed.data;
  const ruleset = options.ruleset ?? 'sotdl';
  const freeCustomStats = toStringSet(options.freeCustomStats);
  const knownEffectIds = toStringSet(options.knownEffectIds);

  const formulas: FormulaOccurrence[] = [];
  const removeRefs: RemoveEffectOccurrence[] = [];
  const inlineEffectIds = new Set<string>();
  collectFromActionDefinition(action, '', formulas, removeRefs, inlineEffectIds);

  const semanticIssues: DryRunIssue[] = [
    ...validateFormulaAttributeBindings(formulas, ruleset, freeCustomStats),
    ...validateRemoveEffectReferences(
      removeRefs,
      mergeKnownEffectIds(knownEffectIds, inlineEffectIds),
    ),
  ];
  if (semanticIssues.length > 0) {
    return { ok: false, issues: semanticIssues };
  }

  const state = createSyntheticState(ruleset, formulas, {
    ...(options.sotdlSettings !== undefined ? { sotdlSettings: options.sotdlSettings } : {}),
    ...(freeCustomStats !== undefined ? { freeCustomStats } : {}),
  });
  const actor = state.actors.dry_run_actor;
  if (actor === undefined) {
    return { ok: true, data: action };
  }

  const context = buildFormulaContextForActor(state, actor);
  const formulaRuntimeIssues = dryRunEvaluateAllFormulas(formulas, context);
  if (formulaRuntimeIssues.length > 0) {
    return { ok: false, issues: formulaRuntimeIssues };
  }

  const engineIssues = dryRunActionInState(state, 'dry_run_actor', 'dry_run_target', action, '$');
  if (engineIssues.length > 0) {
    return { ok: false, issues: engineIssues };
  }

  return { ok: true, data: action };
}

/** Validates and dry-runs an `ItemDefinition` across Zod, equip simulation, modifiers, and granted actions. */
export function validateAndDryRunItem(
  input: unknown,
  options: DryRunOptions = {},
): DryRunResult<ItemDefinition> {
  const parsed = ItemDefinitionSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      issues: parsed.error.issues.map(mapZodIssueToDryRunIssue),
    };
  }

  const item = parsed.data;
  const ruleset = options.ruleset ?? 'sotdl';
  const freeCustomStats = toStringSet(options.freeCustomStats);
  const knownEffectIds = toStringSet(options.knownEffectIds);

  const formulas: FormulaOccurrence[] = [];
  const removeRefs: RemoveEffectOccurrence[] = [];
  const inlineEffectIds = new Set<string>();

  collectFormulasFromModifiers(item.equippedModifiers, 'equippedModifiers', formulas);
  for (let index = 0; index < item.grantedActions.length; index += 1) {
    const action = item.grantedActions[index];
    if (action === undefined) {
      continue;
    }
    collectFromActionDefinition(
      action,
      `grantedActions[${index}]`,
      formulas,
      removeRefs,
      inlineEffectIds,
    );
  }

  const semanticIssues: DryRunIssue[] = [
    ...checkDuplicateIds(item.grantedActions, 'grantedActions', `o item "${item.id}"`),
    ...validateFormulaAttributeBindings(formulas, ruleset, freeCustomStats),
    ...validateRemoveEffectReferences(
      removeRefs,
      mergeKnownEffectIds(knownEffectIds, inlineEffectIds),
    ),
  ];
  if (semanticIssues.length > 0) {
    return { ok: false, issues: semanticIssues };
  }

  const itemCatalog: ItemCatalog = { [item.id]: item };
  const baseState = createSyntheticState(ruleset, formulas, {
    itemCatalog,
    ...(options.sotdlSettings !== undefined ? { sotdlSettings: options.sotdlSettings } : {}),
    ...(freeCustomStats !== undefined ? { freeCustomStats } : {}),
  });

  const baseActor = baseState.actors.dry_run_actor;
  if (baseActor === undefined) {
    return { ok: true, data: item };
  }

  const inventory = [
    {
      instanceId: 'dry_run_inv_1',
      itemId: item.id,
      quantity: 2,
      equippedSlot: item.equipSlot,
    },
  ];
  Object.freeze(inventory);
  const actorWithItem: ActorSheet = Object.freeze({
    ...baseActor,
    inventory,
  });

  const stateWithItem: EngineState =
    baseState.ruleset === 'sotdl'
      ? createEngineState({
          ruleset: 'sotdl',
          settings: baseState.settings,
          actors: [
            actorWithItem as SotdlActorSheet,
            baseState.actors.dry_run_target as SotdlActorSheet,
          ],
          itemCatalog,
        })
      : createEngineState({
          ruleset: 'free',
          settings: baseState.settings,
          actors: [
            actorWithItem as FreeActorSheet,
            baseState.actors.dry_run_target as FreeActorSheet,
          ],
          itemCatalog,
        });

  if (stateWithItem.ruleset === 'sotdl') {
    const equippedSotdl = stateWithItem.actors.dry_run_actor;
    if (equippedSotdl !== undefined) {
      computeSotdlDerivedStats(equippedSotdl, stateWithItem.itemCatalog, stateWithItem.settings);
    }
  }

  const context = buildFormulaContextForActor(stateWithItem, actorWithItem);
  const formulaRuntimeIssues = dryRunEvaluateAllFormulas(formulas, context);
  if (formulaRuntimeIssues.length > 0) {
    return { ok: false, issues: formulaRuntimeIssues };
  }

  const runtimeIssues: DryRunIssue[] = [];
  for (let index = 0; index < item.grantedActions.length; index += 1) {
    const action = item.grantedActions[index];
    if (action === undefined) {
      continue;
    }
    const rng = createSeededRng(1);
    try {
      const used = useInventoryItem(
        stateWithItem,
        {
          actorId: 'dry_run_actor',
          inventoryInstanceId: 'dry_run_inv_1',
          actionId: action.id,
          targetIds: buildDryRunTargetIds(action, 'dry_run_target'),
        },
        rng,
      );
      const afterActorStart = advanceTurnStart(used.state, 'dry_run_actor', rng);
      const afterActorEnd = advanceTurnEnd(afterActorStart.state, 'dry_run_actor', rng);
      const afterTargetStart = advanceTurnStart(afterActorEnd.state, 'dry_run_target', rng);
      advanceTurnEnd(afterTargetStart.state, 'dry_run_target', rng);
    } catch (error) {
      runtimeIssues.push(mapRuntimeErrorToIssue(error, `grantedActions[${index}]`));
    }
  }

  if (runtimeIssues.length > 0) {
    return { ok: false, issues: runtimeIssues };
  }

  return { ok: true, data: item };
}

/** Validates and dry-runs a `SotdlClass` blueprint (instantiation, starting gear, derived stats, and actions). */
export function validateAndDryRunClass(
  input: unknown,
  options: DryRunOptions = {},
): DryRunResult<SotdlClass> {
  const parsed = SotdlClassSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      issues: parsed.error.issues.map(mapZodIssueToDryRunIssue),
    };
  }

  const characterClass = parsed.data;
  const knownEffectIds = toStringSet(options.knownEffectIds);
  const formulas: FormulaOccurrence[] = [];
  const removeRefs: RemoveEffectOccurrence[] = [];
  const inlineEffectIds = new Set<string>();

  for (let index = 0; index < characterClass.startingActions.length; index += 1) {
    const action = characterClass.startingActions[index];
    if (action === undefined) {
      continue;
    }
    collectFromActionDefinition(
      action,
      `startingActions[${index}]`,
      formulas,
      removeRefs,
      inlineEffectIds,
    );
  }

  const semanticIssues: DryRunIssue[] = [
    ...checkDuplicateIds(
      characterClass.startingActions,
      'startingActions',
      `a classe "${characterClass.id}"`,
    ),
    ...validateFormulaAttributeBindings(formulas, 'sotdl', undefined),
    ...validateRemoveEffectReferences(
      removeRefs,
      mergeKnownEffectIds(knownEffectIds, inlineEffectIds),
    ),
  ];

  if (options.itemCatalog !== undefined) {
    for (let index = 0; index < characterClass.startingEquipmentIds.length; index += 1) {
      const itemId = characterClass.startingEquipmentIds[index];
      if (itemId === undefined) {
        continue;
      }
      if (lookupItemDefinition(options.itemCatalog, itemId) === undefined) {
        semanticIssues.push({
          path: `startingEquipmentIds[${index}]`,
          code: 'UNKNOWN_ITEM_REFERENCE',
          message: `Item inicial "${itemId}" referenciado pela classe "${characterClass.id}" não existe no catálogo.`,
          suggestion: `Cadastre o item "${itemId}" em "items" ou substitua por um itemId existente.`,
        });
      }
    }
  }

  if (semanticIssues.length > 0) {
    return { ok: false, issues: semanticIssues };
  }

  const settings = options.sotdlSettings ?? DEFAULT_SOTDL_SETTINGS;
  let instantiated: SotdlActorSheet;
  try {
    instantiated = instantiateCharacterFromClass(characterClass, {
      id: 'dry_run_actor',
      name: characterClass.name,
      settings,
      ...(options.itemCatalog !== undefined ? { itemCatalog: options.itemCatalog } : {}),
    });
    computeSotdlDerivedStats(instantiated, options.itemCatalog ?? {}, settings);
  } catch (error) {
    return {
      ok: false,
      issues: [mapRuntimeErrorToIssue(error, '$')],
    };
  }

  const state = createSyntheticState('sotdl', formulas, {
    primaryActor: instantiated,
    sotdlSettings: settings,
    ...(options.itemCatalog !== undefined ? { itemCatalog: options.itemCatalog } : {}),
  });

  const context = buildFormulaContextForActor(state, instantiated);
  const formulaRuntimeIssues = dryRunEvaluateAllFormulas(formulas, context);
  if (formulaRuntimeIssues.length > 0) {
    return { ok: false, issues: formulaRuntimeIssues };
  }

  const runtimeIssues: DryRunIssue[] = [];
  for (let index = 0; index < characterClass.startingActions.length; index += 1) {
    const action = characterClass.startingActions[index];
    if (action === undefined) {
      continue;
    }
    runtimeIssues.push(
      ...dryRunActionInState(
        state,
        'dry_run_actor',
        'dry_run_target',
        action,
        `startingActions[${index}]`,
      ),
    );
  }

  if (runtimeIssues.length > 0) {
    return { ok: false, issues: runtimeIssues };
  }

  return { ok: true, data: characterClass };
}

/** Validates and dry-runs a `SotdlCreature` blueprint (instantiation, passive effects, and every action). */
export function validateAndDryRunCreature(
  input: unknown,
  options: DryRunOptions = {},
): DryRunResult<SotdlCreature> {
  const parsed = SotdlCreatureSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      issues: parsed.error.issues.map(mapZodIssueToDryRunIssue),
    };
  }

  const creature = parsed.data;
  const knownEffectIds = toStringSet(options.knownEffectIds);
  const formulas: FormulaOccurrence[] = [];
  const removeRefs: RemoveEffectOccurrence[] = [];
  const inlineEffectIds = new Set<string>();

  for (let index = 0; index < creature.actions.length; index += 1) {
    const action = creature.actions[index];
    if (action === undefined) {
      continue;
    }
    collectFromActionDefinition(action, `actions[${index}]`, formulas, removeRefs, inlineEffectIds);
  }

  const passiveEffects = creature.passiveEffects ?? [];
  for (let index = 0; index < passiveEffects.length; index += 1) {
    const passive = passiveEffects[index];
    if (passive === undefined) {
      continue;
    }
    inlineEffectIds.add(passive.id);
    collectFromEffectDefinition(
      passive,
      `passiveEffects[${index}]`,
      formulas,
      removeRefs,
      inlineEffectIds,
    );
  }

  const semanticIssues: DryRunIssue[] = [
    ...checkDuplicateIds(creature.actions, 'actions', `a criatura "${creature.id}"`),
    ...checkDuplicateIds(passiveEffects, 'passiveEffects', `a criatura "${creature.id}"`),
    ...validateFormulaAttributeBindings(formulas, 'sotdl', undefined),
    ...validateRemoveEffectReferences(
      removeRefs,
      mergeKnownEffectIds(knownEffectIds, inlineEffectIds),
    ),
  ];
  if (semanticIssues.length > 0) {
    return { ok: false, issues: semanticIssues };
  }

  const settings = options.sotdlSettings ?? DEFAULT_SOTDL_SETTINGS;
  let instantiated: SotdlActorSheet;
  try {
    instantiated = instantiateCreature(creature, {
      id: 'dry_run_actor',
      settings,
    });
    computeSotdlDerivedStats(instantiated, {}, settings);
  } catch (error) {
    return {
      ok: false,
      issues: [mapRuntimeErrorToIssue(error, '$')],
    };
  }

  const state = createSyntheticState('sotdl', formulas, {
    primaryActor: instantiated,
    sotdlSettings: settings,
  });

  const context = buildFormulaContextForActor(state, instantiated);
  const formulaRuntimeIssues = dryRunEvaluateAllFormulas(formulas, context);
  if (formulaRuntimeIssues.length > 0) {
    return { ok: false, issues: formulaRuntimeIssues };
  }

  const runtimeIssues: DryRunIssue[] = [];
  const passiveRng = createSeededRng(1);
  try {
    const afterStart = advanceTurnStart(state, 'dry_run_actor', passiveRng);
    advanceTurnEnd(afterStart.state, 'dry_run_actor', passiveRng);

    if (
      passiveEffects.some((passive) =>
        passive.triggers.some((trigger) => trigger.event === 'on_damaged'),
      )
    ) {
      const pokeAction = ActionDefinitionSchema.parse({
        id: 'dry_run_poke',
        name: 'Toque de Teste',
        target: { kind: 'target' },
        resolution: {
          kind: 'automatic',
          effects: [
            { kind: 'deal_damage', target: { kind: 'target' }, amount: '1', damageType: 'untyped' },
          ],
        },
      });
      resolveAction(
        state,
        {
          actorId: 'dry_run_target',
          action: pokeAction,
          targetIds: ['dry_run_actor'],
        },
        passiveRng,
      );
    }
  } catch (error) {
    runtimeIssues.push(mapRuntimeErrorToIssue(error, 'passiveEffects'));
  }

  for (let index = 0; index < creature.actions.length; index += 1) {
    const action = creature.actions[index];
    if (action === undefined) {
      continue;
    }
    runtimeIssues.push(
      ...dryRunActionInState(state, 'dry_run_actor', 'dry_run_target', action, `actions[${index}]`),
    );
  }

  if (runtimeIssues.length > 0) {
    return { ok: false, issues: runtimeIssues };
  }

  return { ok: true, data: creature };
}

/** Validates and dry-runs a `BattlemapDefinition` (grid, interactions, localities, and encounter tables). */
export function validateAndDryRunBattlemap(
  input: unknown,
  options: DryRunOptions = {},
): DryRunResult<BattlemapDefinition> {
  const parsed = BattlemapDefinitionSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      issues: parsed.error.issues.map(mapZodIssueToDryRunIssue),
    };
  }

  const map = parsed.data;
  const ruleset = options.ruleset ?? 'sotdl';
  const freeCustomStats = toStringSet(options.freeCustomStats);
  const knownEffectIds = toStringSet(options.knownEffectIds);
  const knownCreatureIds = toStringSet(options.knownCreatureIds);

  const formulas: FormulaOccurrence[] = [];
  const removeRefs: RemoveEffectOccurrence[] = [];
  const inlineEffectIds = new Set<string>();
  const semanticIssues: DryRunIssue[] = [];

  for (let i = 0; i < map.interactions.length; i += 1) {
    const interaction = map.interactions[i];
    if (interaction?.challengeAction !== undefined) {
      collectFromActionDefinition(
        interaction.challengeAction,
        `interactions[${i}].challengeAction`,
        formulas,
        removeRefs,
        inlineEffectIds,
      );
    }
  }

  for (let lIndex = 0; lIndex < map.localities.length; lIndex += 1) {
    const locality = map.localities[lIndex];
    const table = locality?.encounterTable;
    if (table === undefined) {
      continue;
    }
    for (let eIndex = 0; eIndex < table.entries.length; eIndex += 1) {
      const entry = table.entries[eIndex];
      if (entry === undefined) {
        continue;
      }
      const outcomePath = `localities[${lIndex}].encounterTable.entries[${eIndex}].outcome`;
      if (entry.outcome.kind === 'creatures') {
        formulas.push({
          path: `${outcomePath}.countFormula`,
          formula: entry.outcome.countFormula,
        });
        if (knownCreatureIds !== undefined && !knownCreatureIds.has(entry.outcome.creatureId)) {
          const available = Array.from(knownCreatureIds).slice(0, 12).join(', ');
          semanticIssues.push({
            path: `${outcomePath}.creatureId`,
            code: 'UNKNOWN_CREATURE_REFERENCE',
            message: `Criatura "${entry.outcome.creatureId}" referenciada na tabela de encontros "${table.id}" não existe no bestiário.`,
            suggestion:
              available.length > 0
                ? `Use um creatureId cadastrado (${available}) ou adicione "${entry.outcome.creatureId}" em "creatures".`
                : `Cadastre "${entry.outcome.creatureId}" no bestiário ("creatures") antes de referenciá-la.`,
          });
        }
      } else if (entry.outcome.kind === 'hazard') {
        collectFromActionDefinition(
          entry.outcome.action,
          `${outcomePath}.action`,
          formulas,
          removeRefs,
          inlineEffectIds,
        );
      }
    }
  }

  semanticIssues.push(
    ...validateFormulaAttributeBindings(formulas, ruleset, freeCustomStats),
    ...validateRemoveEffectReferences(
      removeRefs,
      mergeKnownEffectIds(knownEffectIds, inlineEffectIds),
    ),
  );

  if (semanticIssues.length > 0) {
    return { ok: false, issues: semanticIssues };
  }

  const state = createSyntheticState(ruleset, formulas, {
    ...(options.sotdlSettings !== undefined ? { sotdlSettings: options.sotdlSettings } : {}),
    ...(freeCustomStats !== undefined ? { freeCustomStats } : {}),
  });
  const actor = state.actors.dry_run_actor;
  if (actor === undefined) {
    return { ok: true, data: map };
  }

  const context = buildFormulaContextForActor(state, actor);
  const formulaRuntimeIssues = dryRunEvaluateAllFormulas(formulas, context);
  if (formulaRuntimeIssues.length > 0) {
    return { ok: false, issues: formulaRuntimeIssues };
  }

  const runtimeIssues: DryRunIssue[] = [];
  for (let i = 0; i < map.interactions.length; i += 1) {
    const interaction = map.interactions[i];
    if (interaction?.challengeAction !== undefined) {
      runtimeIssues.push(
        ...dryRunActionInState(
          state,
          'dry_run_actor',
          'dry_run_target',
          interaction.challengeAction,
          `interactions[${i}].challengeAction`,
        ),
      );
    }
  }

  const rng = createSeededRng(1);
  for (let lIndex = 0; lIndex < map.localities.length; lIndex += 1) {
    const locality = map.localities[lIndex];
    const table = locality?.encounterTable;
    if (table === undefined) {
      continue;
    }
    try {
      rollEncounterTable(table, rng);
    } catch (error) {
      runtimeIssues.push(mapRuntimeErrorToIssue(error, `localities[${lIndex}].encounterTable`));
    }

    for (let eIndex = 0; eIndex < table.entries.length; eIndex += 1) {
      const entry = table.entries[eIndex];
      if (entry === undefined) {
        continue;
      }
      if (entry.outcome.kind === 'hazard') {
        runtimeIssues.push(
          ...dryRunActionInState(
            state,
            'dry_run_actor',
            'dry_run_target',
            entry.outcome.action,
            `localities[${lIndex}].encounterTable.entries[${eIndex}].outcome.action`,
          ),
        );
      }
    }
  }

  if (runtimeIssues.length > 0) {
    return { ok: false, issues: runtimeIssues };
  }

  return { ok: true, data: map };
}

function prefixIssues(prefix: string, issues: readonly DryRunIssue[]): DryRunIssue[] {
  return issues.map((issue) => ({
    ...issue,
    path: joinPath(prefix, issue.path),
  }));
}

/**
 * Validates and dry-runs an entire `CampaignSeed`, verifying Zod schemas, duplicate IDs,
 * cross-references (`startingEquipmentIds`, `creatureId`, `effectId`), `@bindings`, and
 * deterministic runtime execution across every content collection (S3 spec 7).
 */
export function validateAndDryRunCampaignSeed(
  input: unknown,
  options: Omit<DryRunOptions, 'ruleset'> = {},
): DryRunResult<CampaignSeed> {
  const parsed = CampaignSeedSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      issues: parsed.error.issues.map(mapZodIssueToDryRunIssue),
    };
  }

  const seed = parsed.data;
  const ruleset = seed.ruleset;
  const sotdlSettings =
    seed.ruleset === 'sotdl'
      ? seed.rulesetSettings
      : (options.sotdlSettings ?? DEFAULT_SOTDL_SETTINGS);

  const duplicateIssues: DryRunIssue[] = [
    ...checkDuplicateIds(seed.effects, 'effects', 'effects'),
    ...checkDuplicateIds(seed.actions, 'actions', 'actions'),
    ...checkDuplicateIds(seed.items, 'items', 'items'),
    ...checkDuplicateIds(seed.classes, 'classes', 'classes'),
    ...checkDuplicateIds(seed.creatures, 'creatures', 'creatures'),
    ...checkDuplicateIds(seed.battlemaps, 'battlemaps', 'battlemaps'),
  ];

  // Collect all declared item, creature, and effect slugs across the seed for cross-reference checks.
  const itemCatalogRecord: Record<string, ItemDefinition> = {};
  for (const item of seed.items) {
    itemCatalogRecord[item.id] = item;
  }

  const knownCreatureIds = new Set<string>(seed.creatures.map((c) => c.id));
  const knownEffectIds = new Set<string>(seed.effects.map((e) => e.id));

  // Include inline effect definitions declared inside actions, items, classes, creatures, and battlemaps.
  const discardFormulas: FormulaOccurrence[] = [];
  const discardRemoves: RemoveEffectOccurrence[] = [];
  for (const effect of seed.effects) {
    collectFromEffectDefinition(effect, '', discardFormulas, discardRemoves, knownEffectIds);
  }
  for (const action of seed.actions) {
    collectFromActionDefinition(action, '', discardFormulas, discardRemoves, knownEffectIds);
  }
  for (const item of seed.items) {
    for (const action of item.grantedActions) {
      collectFromActionDefinition(action, '', discardFormulas, discardRemoves, knownEffectIds);
    }
  }
  for (const cls of seed.classes) {
    for (const action of cls.startingActions) {
      collectFromActionDefinition(action, '', discardFormulas, discardRemoves, knownEffectIds);
    }
  }
  for (const creature of seed.creatures) {
    for (const action of creature.actions) {
      collectFromActionDefinition(action, '', discardFormulas, discardRemoves, knownEffectIds);
    }
    for (const passive of creature.passiveEffects ?? []) {
      knownEffectIds.add(passive.id);
      collectFromEffectDefinition(passive, '', discardFormulas, discardRemoves, knownEffectIds);
    }
  }
  for (const map of seed.battlemaps) {
    for (const interaction of map.interactions) {
      if (interaction.challengeAction !== undefined) {
        collectFromActionDefinition(
          interaction.challengeAction,
          '',
          discardFormulas,
          discardRemoves,
          knownEffectIds,
        );
      }
    }
    for (const locality of map.localities) {
      for (const entry of locality.encounterTable?.entries ?? []) {
        if (entry.outcome.kind === 'hazard') {
          collectFromActionDefinition(
            entry.outcome.action,
            '',
            discardFormulas,
            discardRemoves,
            knownEffectIds,
          );
        }
      }
    }
  }

  const sharedOptions: DryRunOptions = {
    ruleset,
    sotdlSettings,
    itemCatalog: itemCatalogRecord,
    knownEffectIds,
    knownCreatureIds,
    ...(options.freeCustomStats !== undefined ? { freeCustomStats: options.freeCustomStats } : {}),
  };

  const allIssues: DryRunIssue[] = [...duplicateIssues];

  for (let i = 0; i < seed.effects.length; i += 1) {
    const res = validateAndDryRunEffect(seed.effects[i], sharedOptions);
    if (!res.ok) {
      allIssues.push(...prefixIssues(`effects[${i}]`, res.issues));
    }
  }

  for (let i = 0; i < seed.actions.length; i += 1) {
    const res = validateAndDryRunAction(seed.actions[i], sharedOptions);
    if (!res.ok) {
      allIssues.push(...prefixIssues(`actions[${i}]`, res.issues));
    }
  }

  for (let i = 0; i < seed.items.length; i += 1) {
    const res = validateAndDryRunItem(seed.items[i], sharedOptions);
    if (!res.ok) {
      allIssues.push(...prefixIssues(`items[${i}]`, res.issues));
    }
  }

  for (let i = 0; i < seed.classes.length; i += 1) {
    const res = validateAndDryRunClass(seed.classes[i], sharedOptions);
    if (!res.ok) {
      allIssues.push(...prefixIssues(`classes[${i}]`, res.issues));
    }
  }

  for (let i = 0; i < seed.creatures.length; i += 1) {
    const res = validateAndDryRunCreature(seed.creatures[i], sharedOptions);
    if (!res.ok) {
      allIssues.push(...prefixIssues(`creatures[${i}]`, res.issues));
    }
  }

  for (let i = 0; i < seed.battlemaps.length; i += 1) {
    const res = validateAndDryRunBattlemap(seed.battlemaps[i], sharedOptions);
    if (!res.ok) {
      allIssues.push(...prefixIssues(`battlemaps[${i}]`, res.issues));
    }
  }

  if (allIssues.length > 0) {
    return { ok: false, issues: allIssues };
  }

  return { ok: true, data: seed };
}
