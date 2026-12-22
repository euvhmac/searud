# Tarefas da S3 · Motor de regras I

Status: **aprovada pelo dono em 2026-12-22** · Atualizado em: 2026-12-22 · Spec: `.specs/sprint-03/spec.md` (todas as seções citadas aqui são dela)

São **9 tarefas ordenadas**. Cada uma cabe em **um PR revisável** ou combina validação do dono com PR, marcado **[dono]**. Nenhuma tarefa começa antes de o dono aprovar a spec e as decisões destacadas na seção 0.2 (fundação D18). Como a S3 é biblioteca pura em `packages/rules/` + documentação em `docs/`, ela **pode correr em paralelo com a S1 e a S2** sem tocar em `apps/*`, `packages/shared`, `infra/` nem `.github/`.

## 1. Regras comuns (valem para toda tarefa)

1. **Ler antes de escrever:** `AGENTS.md`, as seções da spec citadas na tarefa e a seção 10 (aceite e riscos). A spec manda; se surgir escolha fora da spec, registrar como "decisão proposta" no PR com justificativa de uma linha.
2. **Uma tarefa = um PR.** Branch a partir da `main` atualizada (`feat/s3-NN-slug`, `docs/s3-NN-slug` ou `chore/s3-NN-slug`). Commits e título do PR em **Conventional Commits, em inglês**; descrição do PR e documentação em português do Brasil com acentuação correta, usando o checklist do template. O agente executor faz push, grava a descrição em `.pr-body-s3-NN.md` (fora do git) e **não abre o PR nem faz merge**: a branch passa pela revisão independente (fundação D25) antes de a sessão principal abrir o PR.
3. **Antes do push:** `pnpm check` verde (`lint` + `typecheck` + `test` + `build`) e `bash .github/scripts/check-no-sensitive.sh` verde. Não inventar novos scripts no `package.json` da raiz.
4. **Pureza, CSP e segurança:**
   - Zero `eval`, `new Function`, `Function(` ou `Math.random` em `packages/rules/src/`.
   - Zero I/O em `packages/rules/src/` (nenhum import de `node:fs`, `node:path`, `node:crypto`, `process` ou DOM).
   - Importar `z` sempre de `packages/rules/src/zod.ts` (que reexporta `z` com `jitless: true` de `@searud/shared`).
5. **TypeScript estrito + Biome:**
   - `erasableSyntaxOnly: true`: proibido usar `enum`, `namespace` com valores de runtime ou *parameter properties* (`constructor(readonly x: number)`).
   - `noUncheckedIndexedAccess: true` + Biome `noNonNullAssertion`: nunca usar `!` para forçar índice de array ou `Map.get`; tratar `undefined` explicitamente.
   - `verbatimModuleSyntax: true`: usar `import type` para importações só de tipo.
6. **Direitos autorais e repo público (regra dura):** nenhum stat block, texto descritivo ou nome proprietário copiado de livros de RPG entra em código, fixtures de teste, documentação ou na `demo-campaign.json`. Nenhum e-mail real (só `example.com` se preciso). Em fórmulas com `@` seguido de ponto (`@custom.stat`), manter sempre espaço antes de `@` (`1d20 + @custom.stat`) para não acionar falso positivo no `check-no-sensitive.sh` (spec R05).
7. **Isolamento paralelo com S1/S2:** não editar arquivos em `apps/web/`, `apps/server/`, `packages/shared/`, `infra/` ou `.github/` (exceto na `S3-09` ao atualizar `.specs/roadmap.md` e `AGENTS.md` no fechamento).
8. **Arquivos compartilhados** (seção 3.3): fazer apenas a mudança da própria tarefa; quem entra depois faz `rebase`. Nunca editar `pnpm-lock.yaml` à mão.
9. **Testes existentes permanecem verdes** sem relaxar asserções anteriores.

---

## 2. Visão geral

Porte: P = pequeno, M = médio, G = grande (referência de revisão, não de prazo).

| ID | Título | Quem | Porte | Depende de | Ação do dono? |
|---|---|---|---|---|---|
| S3-01 | ADR 0007 (vocabulário fechado e idioma) + base de `@searud/rules` (Zod `jitless`, IDs/raridades e RNG determinístico) | agente | P | aprovação da spec | não |
| S3-02 | Gramática de fórmulas I: Lexer, Parser recursivo descendente, AST, limites anti-DoS e `FormulaStringSchema` | agente | M | S3-01 | não |
| S3-03 | Gramática de fórmulas II: Avaliador determinístico, boons/banes do SotDL, breakdown e guarda `no-eval` | agente | M | S3-02 | não |
| S3-04 | Vocabulário fechado de primitivas (alvos, gatilhos, efeitos, modificadores, ações) e log estruturado em pt-BR | agente | M | S3-02 | não |
| S3-05 | Fichas em dados e Regras (`SotDL` e `Livre`): itens, classes, criaturas, recálculo derivado e `@bindings` | agente | M | S3-03, S3-04 | não |
| S3-06 | Executor do motor: ações (acerto → dano), instâncias independentes de efeitos, turnos e aceite canônico | agente | G | S3-05 | não |
| S3-07 | Battlemap/encontros, validador *dry-run*, exportação JSON Schema (Draft 2020-12) e guia de autoria com IA | agente | M | S3-06 | não |
| S3-08 | Campanha de demonstração (`demo-campaign.json` 100% original) e suíte de simulação ponta a ponta | agente | M | S3-07 | não |
| S3-09 | **[dono + PR]** Validação prática de geração com IA, aceite e fechamento da S3 | dono + agente | P | S3-08 | **sim** (aceite) |

---

## 3. Ordem e paralelismo

### 3.1 Dependências
```text
S3-01 ─► S3-02 ─┬─► S3-03 ─┬─► S3-05 ─► S3-06 ─► S3-07 ─► S3-08 ─► S3-09
                └─► S3-04 ─┘
```

### 3.2 Ondas
| Onda | Tarefas | Observação |
|---|---|---|
| 1 | `S3-01` | Registra a ADR 0007 e prepara `@searud/rules` (`zod` jitless, `Rng`, slugs e raridades) |
| 2 | `S3-02` | Lexer + Parser + AST + `FormulaStringSchema` (desbloqueia avaliador e schemas de primitivas) |
| 3 | `S3-03`, `S3-04` | **Em paralelo:** avaliador/boons-banes (`formula/`) e primitivas + log pt-BR (`primitives/`, `log/`) |
| 4 | `S3-05` | Fichas `SotDL` e `Livre`, itens, classes, criaturas, recálculo derivado e `@bindings` |
| 5 | `S3-06` | Executor imutável de ações/efeitos/turnos e cenário canônico `"Ghoul ataca Baldo com 1 boon…"` |
| 6 | `S3-07` | Schemas de battlemap/encontros, validador *dry-run*, `docs/schemas/v1/*.schema.json` e guia para IA |
| 7 | `S3-08` | Seed `demo-campaign.json` 100% original (*Cinzas de Valgris*) + testes de simulação completos |
| 8 | `S3-09` | Teste real de geração de criatura com IA usando a doc, aceite do dono e PR de fechamento |

### 3.3 Arquivos compartilhados
| Arquivo | Tarefas | Regra |
|---|---|---|
| `packages/rules/src/index.ts` | S3-01 a S3-08 | Apenas acrescentar reexportações do módulo entregue na tarefa |
| `packages/rules/src/index.test.ts` | S3-01 a S3-08 | Apenas acrescentar smoke check das novas exportações públicas |
| `packages/rules/src/formula/index.ts` | S3-02, S3-03 | S3-02 exporta AST/parser/schema; S3-03 acrescenta evaluator e boons/banes |

---

## 4. Tarefas

---

### S3-01 · ADR 0007 + base de `@searud/rules` (Zod `jitless`, IDs/raridades e RNG determinístico)

- **Quem:** agente. **Porte:** P.
- **Branch / PR:** `feat/s3-01-adr-and-rules-foundation` · `feat(rules): add adr 0007, zod jitless wiring, core ids and deterministic rng`.
- **Depende de:** aprovação da spec pelo dono.
- **Ler antes:** spec 1.1, 1.3, 2, 3.5 e DP-01, DP-02, DP-09; `docs/adr/0000-template.md`, `docs/adr/0001-stack.md`, `packages/shared/src/zod.ts`, `apps/web/src/lib/rarity.ts`.
- **Objetivo:** registrar a ADR 0007 e preparar os alicerces puros de `packages/rules` sem I/O.
- **Criar / alterar:**
  - `docs/adr/0007-closed-rules-vocabulary.md`: seguir `0000-template.md` (`Status: proposta`), cobrindo vocabulário fechado de primitivas, idioma do JSON de Conteúdo (DP-01), parser recursivo descendente próprio sem dependências em vez de Peggy/Chevrotain (DP-02) e validação Zod + teste a seco, citando todas as decisões dos logs.
  - `packages/rules/package.json`: adicionar `"@searud/shared": "workspace:*"` e `"zod": "4.6.7"` em `dependencies` (rodar `pnpm install` para atualizar `pnpm-lock.yaml` limpo).
  - `packages/rules/src/zod.ts` (+ `zod.test.ts`): importar e reexportar `{ z }` de `@searud/shared`, testando `z.config().jitless === true`.
  - `packages/rules/src/ids.ts` (+ `ids.test.ts`): `SlugIdSchema` (`/^[a-z][a-z0-9_]{0,63}$/`), `TagIdSchema`, `RARITY_IDS` (`['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic'] as const`) + `RarityIdSchema` e `SOTDL_ATTRIBUTE_IDS` (`['strength', 'agility', 'intellect', 'will'] as const`).
  - `packages/rules/src/rng.ts` (+ `rng.test.ts`): interface `Rng`, `createSeededRng(seed)` (Mulberry32 com *rejection sampling* sem viés de módulo, testando uniformidade básica, reprodutibilidade entre duas instâncias com a mesma seed e limites `[1, sides]` inclusive para `sides = 100_000`) e `createSequenceRng(rolls)` (testando consumo exato, erro de valor fora de `[1, sides]` e erro de exaustão).
  - `packages/rules/src/index.ts` e `index.test.ts`: exportar os novos módulos mantendo `PACKAGE_NAME`.
- **Pronto quando:**
  - [ ] `docs/adr/0007-closed-rules-vocabulary.md` completa, em português correto e alinhada ao template `0000`;
  - [ ] `z.config().jitless === true` comprovado por teste ao importar `@searud/rules`;
  - [ ] `createSeededRng` e `createSequenceRng` 100% cobertos sem usar `Math.random`;
  - [ ] `pnpm check` e `check-no-sensitive.sh` verdes.

---

### S3-02 · Gramática de fórmulas I: Lexer, Parser recursivo descendente, AST, limites anti-DoS e `FormulaStringSchema`

- **Quem:** agente. **Porte:** M.
- **Branch / PR:** `feat/s3-02-formula-parser-ast` · `feat(rules): add formula lexer, recursive-descent parser, ast and dos limits`.
- **Depende de:** S3-01.
- **Ler antes:** spec 1.3 (itens 4, 5 e 7), 3.1, 3.2, DP-02, DP-03, R01, R05 e R08.
- **Objetivo:** converter qualquer string de fórmula válida numa `FormulaAst` imutável e rejeitar entradas malformadas ou abusivas em tempo `O(n)`.
- **Criar / alterar (`packages/rules/src/`):**
  - `formula/limits.ts`: constantes `MAX_FORMULA_LENGTH = 512`, `MAX_AST_DEPTH = 16`, `MAX_AST_NODES = 128`, `MAX_DICE_PER_TERM = 100`, `MAX_TOTAL_DICE_PER_EVALUATION = 200`, `MAX_DIE_SIDES = 100_000`, `MAX_FUNCTION_ARGS = 8`, `MAX_PATH_SEGMENTS = 4`, `FORBIDDEN_PATH_SEGMENTS` (`__proto__`, `prototype`, `constructor`) e classe/tipo estruturado `FormulaParseError` (`code`, `message`, `span`).
  - `formula/tokens.ts` e `formula/ast.ts`: tokens e nós da AST com `SourceSpan`.
  - `formula/lexer.ts` (+ `lexer.test.ts`): varredura linear caractere a caractere (sem regex com backtracking), reconhecendo inteiros, `NdM`/`dM` (incluindo `1d2`, `1d3`, `1d1000`, `1d10000`), `@path`, operadores `+ - * / ( ) ,`, identificadores e palavras-chave.
  - `formula/parser.ts` (+ `parser.test.ts` e `limits.test.ts`): parser recursivo descendente implementando a EBNF da seção 3.1, precedência correta, funções (`floor`, `ceil`, `round`, `min`, `max`, `abs`), cláusulas de `boon[s]`/`bane[s]`, erro explícito `AMBIGUOUS_BOON_BANE_SIGN` para `- N boon` / `- N bane`, validação de aridade de funções e aplicação de todos os limites anti-DoS.
  - `formula/schema.ts` (+ `schema.test.ts`): `FormulaStringSchema` e `DiceFormulaStringSchema` (ex.: `'1d6'`, `'2d6'` puro para tabelas de encontro) usando `z` de `../zod` + `.superRefine` via `parseFormula` e `.meta({ description })`.
  - `formula/index.ts` e `src/index.ts`.
- **Pronto quando:**
  - [ ] precedência (`1 + 2 * 3`, `(1 + 2) * 3`, `-1d6 + @agility`, `floor((@strength_score - 10) / 2)`), dados (`d20`, `1d2`, `2d6`, `1d10000`) e cláusulas (`1d20 + @agility + 2 boons + 1 bane`, `1d20 + @will with 1 boon`) geram a AST esperada;
  - [ ] `1d20 - 1 bane` e `1d20 - 2 boons` falham com `AMBIGUOUS_BOON_BANE_SIGN`;
  - [ ] entradas acima de `512` chars, profundidade `> 16`, `> 128` nós, `101d6`, `0d6`, `1d0`, `1d100001` e `@__proto__.x` são rejeitadas com códigos específicos;
  - [ ] nenhum falso positivo em `check-no-sensitive.sh` (testes sem espaço com caminho pontuado montados via `.join('')`);
  - [ ] `pnpm check` e `check-no-sensitive.sh` verdes.

---

### S3-03 · Gramática de fórmulas II: Avaliador determinístico, boons/banes do SotDL e guarda `no-eval`

- **Quem:** agente. **Porte:** M.
- **Branch / PR:** `feat/s3-03-formula-evaluator-boons` · `feat(rules): add deterministic formula evaluator and sotdl boons/banes resolution`.
- **Depende de:** S3-02. **Em paralelo com:** S3-04.
- **Ler antes:** spec 1.3 (itens 1, 3, 4 e 5), 3.3, 3.4 e R01.
- **Objetivo:** avaliar `FormulaAst` (ou string) de forma 100% determinística com `Rng` injetado, aplicando o cancelamento 1:1 de boons/banes e devolvendo o `breakdown` completo.
- **Criar / alterar (`packages/rules/src/`):**
  - `formula/evaluator.ts` (+ `evaluator.test.ts`):
    - `resolveBoonsAndBanes(totalBoons, totalBanes, rng)`: cancelamento 1:1, rolagem de `|net|d6`, seleção apenas do maior dado (`max`), soma se `net > 0`, subtração se `net < 0`.
    - `evaluateFormula(formulaOrAst, context, rng)`: resolve `ExprNode`, soma boons/banes da fórmula com `context.extraBoons` / `context.extraBanes`, valida `MAX_TOTAL_DICE_PER_EVALUATION = 200` em tempo de avaliação (incluindo `d6` de boons/banes e contagens dinâmicas como `+ @power boons`), protege contra `DIVISION_BY_ZERO`, atributo ausente (`UNKNOWN_ATTRIBUTE`) e caminho proibido.
    - `collectReferencedAttributes(formulaOrAst): readonly string[]`: extrai todos os `@paths` da AST para o futuro autocompletar e para o validador *dry-run*.
  - `formula/no-eval.test.ts`: varre todos os arquivos `.ts` (exceto `*.test.ts`) dentro de `packages/rules/src/` garantindo ausência total de `eval(`, `new Function`, `Function(`, `Math.random(`, `node:fs`, `node:crypto` e imports diretos de `'zod'` fora de `src/zod.ts`.
  - Atualizar `formula/index.ts` e `src/index.ts`.
- **Pronto quando:**
  - [ ] testes cobrem `0 boons / 0 banes`, `3 boons / 0 banes` (mantém só o maior dos `3d6`, nunca a soma), `0 boons / 2 banes` (subtrai o maior dos `2d6`), `2 boons + 2 banes = 0` (zero `d6` consumidos do `Rng`) e `3 boons (fórmula) + 1 bane (contexto) = 2 net boons`;
  - [ ] `100d6 + 100d6 + 1d6` falha com `MAX_TOTAL_DICE_EXCEEDED` (`> 200`); divisão por zero falha com `DIVISION_BY_ZERO`;
  - [ ] `no-eval.test.ts` passa;
  - [ ] `pnpm check` e `check-no-sensitive.sh` verdes.

---

### S3-04 · Vocabulário fechado de primitivas e log estruturado com origem (pt-BR)

- **Quem:** agente. **Porte:** M.
- **Branch / PR:** `feat/s3-04-closed-primitives-and-log` · `feat(rules): add closed rule primitives schemas and structured pt-br log formatter`.
- **Depende de:** S3-02. **Em paralelo com:** S3-03.
- **Ler antes:** spec 2, 4 inteira, 6.3, DP-01, DP-04, DP-08 e DP-11.
- **Objetivo:** definir todas as uniões discriminadas fechadas do motor (com metadados `.meta(...)` prontos para `toJSONSchema`) e o formatador de log com origem em português do Brasil.
- **Criar / alterar (`packages/rules/src/`):**
  - `primitives/targets.ts`: `TargetSelectorSchema` (`self`, `target`, `attacker`, `multiple`, `area`).
  - `primitives/triggers.ts`: `TriggerEventSchema` (`on_apply`, `on_turn_start`, `on_turn_end`, `on_hit`, `on_miss`, `on_damaged`, `on_expire`) e `EffectTriggerRuleSchema`.
  - `primitives/modifiers.ts`: `StatModifierSchema` (`modify_stat` com `perElapsedTurn`), `RollModifierSchema` (`grant_boon`, `grant_bane`), `DamageBonusModifierSchema` (`bonus_damage` por `requiredTags`) e união `PassiveModifierSchema`.
  - `primitives/effects.ts`: `DamageTypeIdSchema`, `AtomicEffectSchema` (`deal_damage`, `heal`, `apply_effect`, `remove_effect`), `EffectDefinitionSchema` (`defaultDurationTurns` `1..100` obrigatório) e `ActiveEffectInstanceSchema`.
  - `primitives/actions.ts`: `ActionDefinitionSchema` (`attack`, `challenge`, `automatic`).
  - `primitives/primitives.test.ts` e `primitives/index.ts`.
  - `log/types.ts`, `log/format-pt-br.ts` (+ `format-pt-br.test.ts`) e `log/index.ts`: `LogOriginSchema`, `RuleLogEntrySchema` e `formatRuleLogEntryPtBr(entry, options)`.
  - Atualizar `src/index.ts`.
- **Pronto quando:**
  - [ ] todo schema usa `z.strictObject` (rejeita chaves extras) e `.meta({ title, description })`;
  - [ ] `EffectDefinitionSchema` rejeita duração `0`, negativa ou ausente (`sessão D21`) e `remove_effect` rejeita ausência simultânea de `effectId` e `tag`;
  - [ ] `formatRuleLogEntryPtBr` gera exatamente `"Baldo tomou 3 de dano, origem: sangramento"` para dano periódico de efeito e formata ataques com e sem `showRollMath`;
  - [ ] `pnpm check` e `check-no-sensitive.sh` verdes.

---

### S3-05 · Fichas em dados e Regras (`SotDL` e `Livre`): itens, classes, criaturas, recálculo derivado e `@bindings`

- **Quem:** agente. **Porte:** M.
- **Branch / PR:** `feat/s3-05-sheets-sotdl-and-free` · `feat(rules): add sotdl and free actor sheets, items, classes, creatures and derived stats`.
- **Depende de:** S3-03, S3-04.
- **Ler antes:** spec 5 inteira, DP-05, DP-06, DP-13; `packages/shared/src/campaigns.ts` (`SotdlSettingsSchema`, `DEFAULT_SOTDL_SETTINGS`, `FreeSettingsSchema`).
- **Objetivo:** modelar as fichas das duas Regras do lançamento (`sotdl` e `free`), os blocos de Conteúdo (itens, classes, criaturas) e o recálculo determinístico de atributos e `@bindings`.
- **Criar / alterar (`packages/rules/src/`):**
  - `sheets/items.ts` (+ `items.test.ts`): `ItemDefinitionSchema` (exigindo `handPieceKey` em armas), `EquipSlotSchema` e `InventoryItemInstanceSchema`.
  - `sheets/classes.ts` e `sheets/creatures.ts`: `SotdlClassSchema` (2 a 3 estilos de armadura, atributos e equipamento inicial) e `SotdlCreatureSchema` (`visualModel`, `difficulty`, atributos, ações e efeitos passivos), além de `instantiateCharacterFromClass(...)` e `instantiateCreature(...)`.
  - `sheets/sotdl.ts` (+ `sotdl.test.ts`): `SotdlActorSheetSchema` (personagem e criatura) e `computeSotdlDerivedStats(actor, itemCatalog, settings)` respeitando `SotdlSettings` (`useInsanity`, `useCorruption`).
  - `sheets/free.ts` (+ `free.test.ts`): `FreeActorSheetSchema` com `customStats`.
  - `sheets/context.ts` (+ `context.test.ts`): `buildActorFormulaContext(actor, options)` implementando toda a tabela da seção 5.3 e `SOTDL_ALLOWED_FORMULA_PATHS`.
  - `sheets/index.ts` e `src/index.ts`.
- **Pronto quando:**
  - [ ] equipar/desequipar armadura, escudo ou relíquia recalcula `defense`, `power`, `maxHp` e `@bindings` sem mutar o objeto de entrada;
  - [ ] `@agility` retorna `agilityScore - 10` (`+2` para Agilidade `12`) e `@agility_score` retorna `12`;
  - [ ] `useInsanity: false` e `useCorruption: false` em `SotdlSettings` zeram `@insanity` e `@corruption`;
  - [ ] `perElapsedTurn: true` em `modify_stat` + `multiply 0.5` em `speed` calculam corretamente a maldição escalonada (`-1`, `-2`, `-3` de agilidade e metade do deslocamento) e restauram os valores originais quando o efeito sai de `activeEffects`;
  - [ ] ficha `free` resolve `@custom.<stat>` e `@<stat>` em `evaluateFormula`;
  - [ ] `pnpm check` e `check-no-sensitive.sh` verdes.

---

### S3-06 · Executor do motor: ações (acerto → dano), instâncias independentes de efeitos, turnos e aceite canônico

- **Quem:** agente. **Porte:** G.
- **Branch / PR:** `feat/s3-06-rules-engine-runtime` · `feat(rules): add action resolver, independent effect instances, turn triggers and canonical acceptance suite`.
- **Depende de:** S3-05.
- **Ler antes:** spec 6 inteira, 10.1 (A8, A9, A10), DP-04, DP-07, DP-08, DP-10, R02 e R03.
- **Objetivo:** entregar o núcleo executável puro do motor e comprovar o cenário canônico do roadmap S3.
- **Criar / alterar (`packages/rules/src/`):**
  - `engine/state.ts`: `EngineState` imutável (`ruleset`, `settings`, `actors`, `itemCatalog`, `nextEffectSeq`) e helpers de atualização sem `immer` (DP-10).
  - `engine/effects-runtime.ts` (+ `effects-runtime.test.ts`): `applyEffectInstance`, `removeEffectInstances` (empilhamento independente em ordem FIFO `appliedSeq`).
  - `engine/turn-lifecycle.ts` (+ `turn-lifecycle.test.ts`): `advanceTurnStart` e `advanceTurnEnd` (execução de `on_turn_start`/`on_turn_end`, tratamento de `appliedDuringOwnTurn`, decremento de `remainingTurns`, disparo de `on_expire` e remoção em `0`).
  - `engine/resolve-action.ts` (+ `resolve-action.test.ts`): resolução de `attack` (coleta automática de `grant_boon`/`grant_bane` e `bonus_damage` por tag, acerto → dano → `apply_effect`), `challenge` (vs `targetNumber`, padrão `10`), `automatic` e uso de item consumível da bolsa (`useInventoryItem`, decrementando `quantity` quando `consumeOnUse === true`), com proteção `MAX_TRIGGER_DEPTH = 3` em reações `on_damaged`/`on_hit`/`on_miss`.
  - `engine/acceptance.test.ts`:
    1. **Cenário canônico do roadmap:** `"Ghoul ataca Baldo com 1 boon → acerta → 6 de dano → sangramento 2 turnos"`, seguido por 2 `advanceTurnEnd` de Baldo produzindo `"Baldo tomou 3 de dano, origem: sangramento"` e expirando ao fim do 2º turno;
    2. **Empilhamento independente (`sessão D21`):** `Sangramento A (2 turnos)` + `Sangramento B (5 turnos)` → 2 turnos com ambos rolando, seguidos de 3 turnos só com B, depois 0 efeitos ativos;
    3. **Cancelamento automático com aflição:** atacante `frightened` (`1 bane`) atacando com habilidade de `2 boons` → `1 net boon` rolado;
    4. **Guarda de recursão:** dois atores com reação `on_damaged` que causa dano ao `attacker` param em `MAX_TRIGGER_DEPTH = 3`;
    5. **Determinismo de replay:** rodar uma sequência completa de combate 2 vezes com `createSeededRng(42)` gera estado final e logs `toEqual`.
  - `engine/index.ts` e `src/index.ts`.
- **Pronto quando:**
  - [ ] todos os 5 cenários de `acceptance.test.ts` verdes;
  - [ ] zero mutação dos objetos `EngineState` de entrada (verificado com `Object.freeze` nos testes);
  - [ ] `pnpm check` e `check-no-sensitive.sh` verdes.

---

### S3-07 · Battlemap/encontros, validador *dry-run*, exportação JSON Schema e guia de autoria com IA

- **Quem:** agente. **Porte:** M.
- **Branch / PR:** `feat/s3-07-json-schemas-dry-run-and-ai-guide` · `feat(rules): export draft 2020-12 json schemas, dry-run validator, battlemap schema and ai authoring guide`.
- **Depende de:** S3-06.
- **Ler antes:** spec 7, 8 inteira, 10.1 (A11, A12), DP-12 e R04.
- **Objetivo:** publicar os JSON Schemas oficiais v1 a partir do Zod 4, entregar o validador *dry-run* com erros amigáveis para IA e redigir o guia completo de autoria com IA.
- **Criar / alterar:**
  - `packages/rules/src/schemas/battlemap.ts` (+ `battlemap.test.ts`): `BattlemapDefinitionSchema`, `LocalityDefinitionSchema` e `EncounterTableSchema` (validando cobertura exata de faixas `minRoll..maxRoll` do dado sem lacunas nem sobreposições).
  - `packages/rules/src/schemas/campaign-seed.ts` e `schemas/index.ts`: `CampaignSeedSchema`.
  - `packages/rules/src/validation/dry-run.ts` (+ `dry-run.test.ts`): `validateAndDryRunEffect`, `validateAndDryRunAction`, `validateAndDryRunItem`, `validateAndDryRunClass`, `validateAndDryRunCreature`, `validateAndDryRunBattlemap` e `validateAndDryRunCampaignSeed`, retornando `DryRunIssue[]` com `path`, `code`, `message` e `suggestion`.
  - `packages/rules/src/json-schema.ts` (+ `json-schema.test.ts`): `buildContentJsonSchemas()` usando `z.toJSONSchema(schema, { target: 'draft-2020-12' })` e teste que compara o resultado com `docs/schemas/v1/*.schema.json`.
  - `packages/rules/scripts/export-json-schemas.mjs`: script Node puro para (re)gravar os 7 arquivos em `docs/schemas/v1/`.
  - `docs/schemas/v1/{effect,action,item,character-class,creature,battlemap,campaign-seed}.schema.json`: gerados e commitados.
  - `docs/regras/guia-conteudo-ia.md`: documentação clara em pt-BR com gramática de fórmulas, `@bindings`, catálogo de primitivas, templates de prompt para criatura/item/efeito e instruções de validação *dry-run*.
  - Atualizar `packages/rules/src/index.ts`.
- **Pronto quando:**
  - [ ] `json-schema.test.ts` comprova que os 7 arquivos em `docs/schemas/v1/` são JSON Schema Draft 2020-12 válidos e idênticos a `buildContentJsonSchemas()`;
  - [ ] `dry-run.test.ts` comprova captura de `@atributo_invalido`, divisão por zero em fórmula, faixa faltando em `EncounterTable` e `equipSlot` incompatível, devolvendo `suggestion` acionável;
  - [ ] `docs/regras/guia-conteudo-ia.md` cobre todos os campos necessários para uma IA gerar uma criatura sem consultar o código-fonte;
  - [ ] `pnpm check` e `check-no-sensitive.sh` verdes.

---

### S3-08 · Campanha de demonstração (`demo-campaign.json` 100% original) e suíte de simulação

- **Quem:** agente. **Porte:** M.
- **Branch / PR:** `feat/s3-08-demo-campaign-seed` · `feat(rules): add original dark-fantasy demo campaign seed and simulation tests`.
- **Depende de:** S3-07.
- **Ler antes:** spec 0.3, 9, 10.1 (A13), DP-14 e R07; `docs/arte/biblia-v1.md` (seções 2.4, 5, 6.5, 7.1 e 8.2).
- **Objetivo:** entregar a campanha de demonstração completa, 100% autoral, validada pelos schemas e exercitada no motor.
- **Criar / alterar (`packages/rules/src/`):**
  - `seeds/demo-campaign.json`: campanha *"Cinzas de Valgris"* (`ruleset: 'sotdl'`) contendo:
    - 4 classes originais alinhadas às 4 silhuetas da imagem-mestre (*Juramentado das Cinzas*, *Mercenário da Fronteira*, *Conjurador da Fuligem*, *Vigia das Ruínas*), cada uma com 3 estilos de armadura, atributos, ações e equipamento inicial;
    - biblioteca de efeitos reutilizáveis (`bleeding`, `frightened`, `aging_curse`, `ember_ward`, `staggered`);
    - 4 criaturas/demônios originais (*Carniçal das Catacumbas*, *Diabrete de Escória*, *Esfolado da Forca*, *Bruto de Carvão e Chifre*);
    - pelo menos 10 itens originais low-fantasy cobrindo todas as 6 raridades (`common` a `mythic`), incluindo armas com `handPieceKey`, armaduras, escudo, relíquias e consumíveis;
    - 1 battlemap `24 × 14` (*Vila de Valgris — Ruínas da Capela*) com spawns, interação de porta trancada e 2 localidades com tabelas de encontro `1d6`.
  - `seeds/index.ts`: `loadDemoCampaignSeed()` retornando o objeto tipado e validado.
  - `seeds/demo-campaign.test.ts`:
    - valida `demo-campaign.json` em `validateAndDryRunCampaignSeed`;
    - verifica cobertura explícita das 4 classes, 4 criaturas, todas as 6 raridades de item e 1 battlemap quadrado;
    - instancia os 4 heróis a partir das 4 classes, equipa itens da seed e simula uma rodada completa de combate contra as 4 criaturas + uso de consumível + rolagem nas 2 tabelas de encontro, verificando que todas as entradas de log saem formatadas em pt-BR com origem.
  - Atualizar `src/index.ts`.
- **Pronto quando:**
  - [ ] `demo-campaign.json` 100% original (zero nomes/textos/stat blocks de livros de RPG e zero menções a nomes de outros jogos — `produto D12`);
  - [ ] `demo-campaign.test.ts` verde do início ao fim;
  - [ ] `pnpm check` (incluindo formatação Biome do JSON) e `check-no-sensitive.sh` verdes.

---

### S3-09 · **[dono + PR]** Validação prática de geração com IA, aceite e fechamento da S3

- **Quem:** dono + agente (teste prático com IA + PR de fechamento). **Porte:** P.
- **Branch / PR:** `chore/s3-09-close-sprint` · `chore: close sprint s3 and record approved rules decisions`.
- **Depende de:** S3-08 na `main`.
- **Ler antes:** spec 10 (`A1` a `A14`) e Apêndice A (`S3 DP-01` a `S3 DP-14`).
- **Passos [dono + agente]:**
  1. Testar o segundo critério do "pronto quando" do roadmap: entregar **apenas** `docs/regras/guia-conteudo-ia.md` e `docs/schemas/v1/creature.schema.json` a uma IA (Claude/ChatGPT/Gemini), pedir uma criatura inédita de dark fantasy com ataque + efeito periódico ou reação, e validar o JSON retornado em `validateAndDryRunCreature` sem edição manual.
  2. Revisar e confirmar (ou ajustar) as decisões propostas `S3 DP-01` a `S3 DP-14`.
- **Passos [PR]:**
  1. Mudar o status de `docs/adr/0007-closed-rules-vocabulary.md` de `proposta` para `aceita`.
  2. Promover as decisões aprovadas para `.specs/fundacao/grill.md` (ou `stack.md`), `.specs/sessao-ao-vivo/grill.md`, `.specs/dominio/grill.md`, `.specs/combate/grill.md` e `.specs/mestre/grill.md` (riscando as pendências fechadas).
  3. Marcar a S3 como concluída em `.specs/roadmap.md` e atualizar o "Estado atual" e a nota sobre o idioma das primitivas em `AGENTS.md`.
  4. Registrar na descrição do PR as evidências de `A1` a `A14` (incluindo o resultado do teste de geração de criatura com IA, sem dados sensíveis).
- **Pronto quando:**
  - [ ] `A1` a `A14` comprovados;
  - [ ] ADR 0007 marcada como `aceita`, decisões promovidas aos `grill.md`, `.specs/roadmap.md` e `AGENTS.md` atualizados;
  - [ ] `pnpm check` e `check-no-sensitive.sh` verdes.

---

## 5. Checklist de fechamento da S3 (resumo)

- [ ] ADR 0007 aceita e idioma do JSON de Conteúdo/primitivas registrado oficialmente em `AGENTS.md`.
- [ ] Gramática de fórmulas → AST sem `eval`, com boons/banes do SotDL, limites anti-DoS e `z.config({ jitless: true })` ativos.
- [ ] Cenário canônico `"Ghoul ataca Baldo com 1 boon → acerta → 6 de dano → sangramento 2 turnos"` + empilhamento `sangramento ×2` + log `"Baldo tomou 3 de dano, origem: sangramento"` passando nos testes.
- [ ] JSON Schemas Draft 2020-12 em `docs/schemas/v1/` sincronizados por teste e validados gerando uma criatura real com IA a partir de `docs/regras/guia-conteudo-ia.md`.
- [ ] Campanha de demonstração `demo-campaign.json` 100% autoral validada a seco e simulada ponta a ponta.
- [ ] Decisões promovidas aos logs `.specs/*/grill.md` e roadmap atualizado.
