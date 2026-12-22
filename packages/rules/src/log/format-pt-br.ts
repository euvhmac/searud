import type { ChallengeAttributeId, DefenseStatId } from '../primitives/actions';
import type { RollBreakdown, RuleLogEntry } from './types';

/** Formatting options for `formatRuleLogEntryPtBr` (S3 DP-11). */
export interface FormatRuleLogOptions {
  /**
   * Include the detailed roll math breakdown in attack and challenge entries.
   * Defaults to `true` (S3 spec 6.3, DP-11).
   */
  readonly showRollMath?: boolean;
}

const DEFENSE_STAT_LABELS_PT_BR: Readonly<Record<DefenseStatId, string>> = {
  defense: 'Defesa',
  strength_score: 'Força',
  agility_score: 'Agilidade',
  intellect_score: 'Intelecto',
  will_score: 'Vontade',
};

const CHALLENGE_ATTRIBUTE_LABELS_PT_BR: Readonly<Record<ChallengeAttributeId, string>> = {
  strength: 'Força',
  agility: 'Agilidade',
  intellect: 'Intelecto',
  will: 'Vontade',
  perception: 'Percepção',
};

function formatSignedNumber(value: number): string {
  return value >= 0 ? `+${value}` : `${value}`;
}

/**
 * Formats a `RollBreakdown` into a concise Portuguese (pt-BR) math summary for logs and tooltips.
 * Examples:
 * - `"1d20 [11], @agility +2, +4 (1 dádiva: [4])"`
 * - `"1d20 [14], -5 (2 perdições: [2, 5])"`
 */
export function formatRollMathPtBr(breakdown: RollBreakdown): string {
  const parts: string[] = [];
  let diceSubtotal = 0;

  for (const term of breakdown.diceRolls) {
    diceSubtotal += term.subtotal;
    parts.push(`${term.count}d${term.sides} [${term.rolls.join(', ')}]`);
  }

  let attributeSum = 0;
  for (const attr of breakdown.attributeReads) {
    attributeSum += attr.value;
    parts.push(`@${attr.path} ${formatSignedNumber(attr.value)}`);
  }

  const remainingBase = breakdown.baseTotal - diceSubtotal - attributeSum;
  if (parts.length === 0) {
    parts.push(`${breakdown.baseTotal}`);
  } else if (remainingBase !== 0) {
    parts.push(formatSignedNumber(remainingBase));
  }

  const { totalBoons, totalBanes, net, rolls, kept } = breakdown.boons;
  if (net > 0) {
    const noun = net === 1 ? 'dádiva' : 'dádivas';
    parts.push(`+${kept} (${net} ${noun}: [${rolls.join(', ')}])`);
  } else if (net < 0) {
    const absNet = Math.abs(net);
    const noun = absNet === 1 ? 'perdição' : 'perdições';
    parts.push(`-${kept} (${absNet} ${noun}: [${rolls.join(', ')}])`);
  } else if (totalBoons > 0 || totalBanes > 0) {
    parts.push(`dádivas/perdições canceladas (${totalBoons}×${totalBanes})`);
  }

  return parts.join(', ');
}

/**
 * Formats any structured `RuleLogEntry` into its canonical Portuguese (pt-BR) message with origin
 * (master D16, S3 spec 6.3, DP-11).
 */
export function formatRuleLogEntryPtBr(
  entry: RuleLogEntry,
  options: FormatRuleLogOptions = {},
): string {
  const showRollMath = options.showRollMath ?? true;

  switch (entry.kind) {
    case 'damage_applied': {
      if (entry.origin.kind === 'effect' || entry.origin.sourceActorName === undefined) {
        return `${entry.targetName} tomou ${entry.amount} de dano, origem: ${entry.origin.label}`;
      }
      return `${entry.targetName} tomou ${entry.amount} de dano, origem: ${entry.origin.label} (${entry.origin.sourceActorName})`;
    }

    case 'healing_applied': {
      return `${entry.targetName} recuperou ${entry.amount} de vida, origem: ${entry.origin.label}`;
    }

    case 'attack_resolved': {
      const targetStatLabel = entry.targetStatLabel ?? DEFENSE_STAT_LABELS_PT_BR[entry.targetStat];
      const outcome = entry.hit ? 'acertou' : 'errou';
      if (showRollMath) {
        const mathSummary = formatRollMathPtBr(entry.breakdown);
        return `${entry.attackerName} atacou ${entry.targetName} com ${entry.actionName}: ${entry.total} contra ${targetStatLabel} ${entry.targetValue} (${mathSummary}) — ${outcome}`;
      }
      return `${entry.attackerName} atacou ${entry.targetName} com ${entry.actionName}: ${entry.total} contra ${targetStatLabel} ${entry.targetValue} — ${outcome}`;
    }

    case 'challenge_resolved': {
      const attributeLabel =
        entry.attributeLabel ?? CHALLENGE_ATTRIBUTE_LABELS_PT_BR[entry.attribute];
      const outcome = entry.success ? 'sucesso' : 'falha';
      if (showRollMath) {
        const mathSummary = formatRollMathPtBr(entry.breakdown);
        return `${entry.actorName} fez teste de ${attributeLabel} (${entry.actionName}): ${entry.total} contra ${entry.targetNumber} (${mathSummary}) — ${outcome}`;
      }
      return `${entry.actorName} fez teste de ${attributeLabel} (${entry.actionName}): ${entry.total} contra ${entry.targetNumber} — ${outcome}`;
    }

    case 'effect_applied': {
      const turnWord = entry.durationTurns === 1 ? 'turno' : 'turnos';
      return `${entry.targetName} recebeu ${entry.effectName} (${entry.durationTurns} ${turnWord}), origem: ${entry.origin.label}`;
    }

    case 'effect_expired': {
      return `Efeito ${entry.effectName} encerrou em ${entry.targetName}`;
    }

    case 'effect_removed': {
      return `Efeito ${entry.effectName} removido de ${entry.targetName}, origem: ${entry.origin.label}`;
    }
  }
}
