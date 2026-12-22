# Spec da S3 · Motor de regras I

Status: **aprovada pelo dono em 2026-12-22** (fundação D18: nenhum agente executa sem spec aprovada) · Atualizado em: 2026-12-22

Tarefas: `.specs/sprint-03/tarefas.md`.
Fontes lidas: `AGENTS.md`, `docs/visao.md`, `docs/arte/biblia-v1.md` (seções 2.4, 5, 6.5, 7 e 8), `.specs/roadmap.md` (S3 e pendências), `.specs/fundacao/stack.md`, `.specs/fundacao/grill.md` (D8 a D13, D17, D18, D25), `.specs/produto/grill.md` (D2, D5 a D9, D12, D19, D20, D24, D26), `.specs/dominio/grill.md` (D2, D4 a D6, D9, D11, D13, D16 a D18), `.specs/sessao-ao-vivo/grill.md` (D2, D3, D14, D16, D17, D21), `.specs/combate/grill.md` (D3 a D7), `.specs/personagem/grill.md` (D4 a D7), `.specs/mestre/grill.md` (F1 a F5, D1, D6 a D16), `.specs/sprint-01/spec.md`, `docs/adr/0000-template.md` a `0006-deploy-live-session-lock.md`, `packages/rules/` e `packages/shared/src/`.

---

## 0. Contexto e convenções

### 0.1 Objetivo e "pronto quando" (roadmap S3)
A S3 constrói o diferencial central do Searud — o **motor de regras declarativo** em `packages/rules` (`@searud/rules`) — como uma biblioteca TypeScript **100% pura, determinística, sem I/O e sem `eval`**, compartilhada entre servidor (autoritativo) e cliente (UI otimista e prévia de ficha). Ela formaliza na **ADR 0007** o vocabulário fechado de primitivas e o idioma do JSON de Conteúdo, entrega a gramática de fórmulas → AST com boons/banes do Shadow of the Demon Lord (SotDL), modela as fichas e Regras (`SotDL` e `Livre`), executa ações (acerto → dano) e efeitos com duração finita e instâncias independentes (`sangramento ×2`), gera mensagens de log estruturadas com origem em português, exporta os **JSON Schemas** documentados para uso com IA e inclui a **campanha de demonstração (`demo-campaign.json`)** 100% original no repositório público.

**Pronto quando** (roadmap):
1. Um teste automatizado executa ponta a ponta `"Ghoul ataca Baldo com 1 boon → acerta → 6 de dano → sangramento 2 turnos"` (incluindo os tiques dos turnos seguintes até a expiração) e o log sai completo citando a origem (`"Baldo tomou 3 de dano, origem: sangramento"`).
2. Os JSON Schemas exportados e a documentação em `docs/regras/guia-conteudo-ia.md` permitem gerar uma criatura (e item/efeito) válida com uma IA, aprovada na validação Zod e no teste a seco (*dry-run*) do motor.
3. A seed da campanha de demonstração (4 classes, 4 criaturas/demônios, itens nas 6 raridades, efeitos e metadados de 1 battlemap de vila, tudo 100% autoral) passa na validação completa e nos testes de simulação.

Critérios verificáveis na seção 10 (`A1` a `A14`).

### 0.2 Perguntas e decisões destacadas para aprovação do dono antes da execução
As escolhas abaixo fecham pontos explicitamente marcados como "em aberto" no `AGENTS.md` e nos logs `.specs/*/grill.md` (todas detalhadas no Apêndice A):

1. **Idioma das chaves do JSON de Conteúdo, primitivas e `@atributos` (`S3 DP-01` — aberto no `AGENTS.md`):**
   - **Proposta:** chaves estruturais em **inglês `camelCase`** (`durationTurns`, `damageType`, `attackAttribute`) e valores discriminadores/identificadores em **inglês `snake_case`** (`deal_damage`, `apply_effect`, `on_turn_end`, `on_damaged`, `@agility`, `@defense`, `bleeding`), mantendo **português do Brasil** em todos os campos voltados ao humano (`name`, `description`, `origin.label`) e na formatação do log (`"Baldo tomou 3 de dano, origem: sangramento"`). Alinha com `fundação D17`, com `@searud/shared` (`sotdl`, `free`, `startingLevel`) e com `RARITY_IDS` (`common`..`mythic`), evita camada de tradução no TypeScript e melhora a precisão de saída estruturada das IAs.
   - **Alternativa caso o dono prefira:** chaves e primitivas em português (`modificar_atributo`, `fim_de_turno`, `@agilidade`, como nos exemplos ilustrativos de `stack.md`).
2. **Momento do tique e decremento de duração dos efeitos (`S3 DP-04` — aberto em `sessao-ao-vivo/grill.md`):**
   - **Proposta:** modelo declarativo onde cada gatilho do efeito declara seu momento (`on_turn_start` ou `on_turn_end`, sendo `on_turn_end` o padrão canônico para dano periódico como sangramento — `mestre F4`), e o contador `remainingTurns` **decrementa sempre no fim do turno do alvo, após rodar `on_turn_end`** (com proteção `appliedDuringOwnTurn` para buffs aplicados no próprio turno). Assim, todo efeito de `N` turnos dura `N` turnos completos do alvo e tica exatamente `N` vezes.
3. **Convenção `@<atributo>` em fórmulas do SotDL (`S3 DP-05`):**
   - **Proposta:** `@strength`, `@agility`, `@intellect` e `@will` retornam o **modificador efetivo** (`score - 10`, ex.: Agilidade 12 → `+2`), fazendo `1d20 + @agility` funcionar exatamente como escrito em `mestre D14`; `@strength_score`, `@agility_score`, `@intellect_score` e `@will_score` expõem o valor bruto (`12`).
4. **Exibição da "conta" no log (`S3 DP-11` — aberto em `mestre/grill.md`):**
   - **Proposta:** o evento de log guarda sempre o `breakdown` estruturado completo; o formatador pt-BR exibe o resumo limpo nos efeitos (`"Baldo tomou 3 de dano, origem: sangramento"`) e inclui a conta detalhada nas rolagens/ataques por padrão (`showRollMath = true`), com opção booleana para ocultá-la na UI se desejado.
5. **Modelo de Item e Tags (`S3 DP-13` — aberto em `dominio/grill.md` e `combate/grill.md`):**
   - **Proposta:** separar `ItemDefinition` (catálogo/biblioteca: `visualModel`, `rarity`, `slot`, `modifiers`, `actions`) de `InventoryItemInstance` (instância na ficha/bolsa: `instanceId`, `itemId`, `quantity`, `equippedSlot`) e adotar `tags: string[]` (`snake_case`, ex.: `fire`, `spell`, `melee`, `bleed`, `fiend`, `undead`) em ações, itens, efeitos e criaturas para modificadores automáticos por tag (`combate D5`).

### 0.3 Convenções desta spec
- **Decisão proposta (`S3 DP-nn`):** escolha não fechada nos logs; listada e justificada no Apêndice A. Ao encerrar a S3 (`S3-09`), as decisões aprovadas sobem para os respectivos `grill.md` e a ADR 0007 passa de `proposta` para `aceita`.
- **Execução paralela à S1/S2:** a S3 **não altera** nenhum arquivo em `apps/web/`, `apps/server/`, `packages/shared/`, `infra/` ou `.github/`. Todo código vive em `packages/rules/` e toda documentação em `docs/adr/`, `docs/schemas/v1/` e `docs/regras/`.
- **TypeScript estrito (`tsconfig.base.json`):** `erasableSyntaxOnly: true` (proibido usar `enum`, `namespace` com runtime ou *parameter properties* `constructor(readonly x: number)`), `noUncheckedIndexedAccess: true` (tratar índices `T | undefined` sem `!` proibido pelo Biome) e `verbatimModuleSyntax: true` (`import type` obrigatório para tipos).
- **Segurança de CSP:** todo schema Zod em `@searud/rules` importa `z` exclusivamente via `packages/rules/src/zod.ts`, que reexporta o `z` de `@searud/shared` (`z.config({ jitless: true })`), sem jamais disparar `Function("")` ou `eval`.
- **Direitos autorais e repo público (regra dura):** zero stat blocks, nomes proprietários, textos ou mecânicas copiadas literalmente de livros de RPG em testes, documentação, schemas ou na seed de demonstração. Nenhum e-mail real (apenas `example.com` se necessário) e nenhuma imagem PNG/JPEG bruta.

### 0.4 Fora do escopo da S3
- Persistência em banco (Drizzle/Postgres), rotas HTTP e protocolo WebSocket de sessão ao vivo: **S2, S4, S6 e S8**.
- Telas de criação de personagem, ficha visual, loadout estilo WoW, bolsa e arte das classes/itens: **S4**.
- Renderização de battlemap em PixiJS, calibração visual do grid, paredes, visão e névoa (`packages/vision`): **S5**.
- Animação de dados no centro da tela, pedidos de rolagem em tempo real e HUD de efeitos/log: **S6**.
- Ordem de turnos rápido/lento na interface de combate, entrada/saída de encontro e animações de ataque/magia: **S7** (a S3 entrega as funções puras de resolução de ação e ciclo de início/fim de turno por ator, agnósticas à UI de iniciativa).
- Upload de JSON/PNG na biblioteca do mestre e geração de regras por chamada à API da Anthropic (`@anthropic-ai/sdk`): **S8 e S9** (a S3 já entrega os schemas Zod, o exportador `toJSONSchema`, o validador *dry-run* e o guia manual para usar com qualquer IA).

### 0.5 Decisões herdadas e como a S3 as cumpre
| Origem | Decisão | Onde a S3 cumpre |
|---|---|---|
| stack (princípio 3) e fundação D13 | Vocabulário fechado de primitivas; fórmulas → AST por gramática própria sem `eval`; validação Zod + teste a seco | ADR 0007 (seção 2), seções 3, 4, 7 e 8 |
| stack (princípio 4) | RNG só no servidor; motor recebe RNG injetado e nunca chama `Math.random()` | seção 1.3 e seção 3.5 |
| produto D5 a D8 | Três camadas (`Motor · Regras · Conteúdo`); Regras `SotDL` (atributos fixos + `SotdlSettings`) e `Livre` (mínima, sem automação) | seção 5 |
| produto D24, D26 e domínio D17, D18 | 6 raridades (`common`..`mythic`), itens realistas low fantasy, voz e tom em pt-BR | seções 5.4, 6.2 e 9 |
| domínio D2, D4 a D6 | Mapas, bestiário e blocos reutilizáveis (efeitos, ações, itens) em JSON documentado com `visualModel` | seções 5, 8 e 9 |
| sessão D2, D3, D21 | Efeitos com nome, duração, visual e rolagem por turno; dados de qualquer tamanho (`1d2` a `1d10000+`); instâncias independentes sem duração infinita | seções 3.2, 4.3 e 6.1 |
| combate D5, D6 | Modificadores ativos entram sozinhos na rolagem; ordem acerto → dano | seções 4.3, 6.2 e 6.3 |
| personagem D4 a D7 | Classes definidas no Conteúdo com estilos de armadura e equipamento inicial; recálculo da ficha ao equipar | seções 5.2, 5.4 e 5.5 |
| mestre D7, D8, D12 a D16 | Localidades com tabelas de encontro por dado e faixas; fórmulas com `@atributo`; efeitos automáticos com origem no log | seções 3, 6 e 8.1 |

---

## 1. Arquitetura e segurança

### 1.1 Visão geral e fronteira de pacotes
```text
packages/shared (@searud/shared)
  ├── zod.ts          z.config({ jitless: true })
  ├── ruleset.ts      RulesetSchema ('sotdl' | 'free')
  └── campaigns.ts    SotdlSettingsSchema, FreeSettingsSchema
        ▲
        │ dependência unidirecional (zero ciclo, zero conflito com S1/S2)
packages/rules (@searud/rules — biblioteca pura, zero I/O)
  ├── zod.ts          reexporta z (jitless) de @searud/shared
  ├── rng.ts          interface Rng + SeededRng (Mulberry32) + SequenceRng
  ├── formula/        Lexer → Parser recursivo descendente → AST → Evaluator + Boons/Banes
  ├── primitives/     União fechada: Targets, Triggers, AtomicEffects, Modifiers, Actions
  ├── log/            RuleLogEntry estruturado + LogOrigin + formatRuleLogEntryPtBr
  ├── sheets/         Regras SotDL e Livre, Classes, Criaturas, Itens, Recálculo e @bindings
  ├── engine/         Executor imutável: resolveAction, applyEffect, advanceTurnStart/End
  ├── schemas/        Battlemap + Localidades/Tabelas de Encontro + CampaignSeed
  ├── validation/     Validação Zod + Dry-Run semântico (fórmulas, @paths, simulação a seco)
  ├── json-schema.ts  buildContentJsonSchemas() via z.toJSONSchema (Draft 2020-12)
  └── seeds/          demo-campaign.json (100% original) + loader validado

docs/
  ├── adr/0007-closed-rules-vocabulary.md   ADR do vocabulário fechado, idioma e parser
  ├── schemas/v1/*.schema.json              JSON Schemas exportados e vigiados por teste
  └── regras/guia-conteudo-ia.md            Documentação e prompts para criar Conteúdo com IA
```

**Por que os schemas Zod de Conteúdo ficam em `@searud/rules` (`S3 DP-09`):** todo campo de fórmula do Conteúdo (`FormulaStringSchema`) valida a sintaxe convertendo a string em AST via `parseFormula`. Manter os schemas de Conteúdo em `@searud/rules` (importando `z`, `RulesetSchema`, `SotdlSettingsSchema` e `FreeSettingsSchema` de `@searud/shared`) evita dependência circular `@searud/shared ⇄ @searud/rules` e garante **zero arquivos tocados em `packages/shared`**, permitindo que S2 e S3 rodem em paralelo sem conflitos de merge.

### 1.2 Mapa de arquivos (entre colchetes, a tarefa que cria ou altera)
```text
docs/
  adr/
    0007-closed-rules-vocabulary.md                ADR do vocabulário fechado, idioma e parser [S3-01]
  regras/
    guia-conteudo-ia.md                            Guia completo + prompts de geração com IA [S3-07]
  schemas/v1/
    effect.schema.json                             [S3-07]
    action.schema.json                             [S3-07]
    item.schema.json                               [S3-07]
    character-class.schema.json                    [S3-07]
    creature.schema.json                           [S3-07]
    battlemap.schema.json                          [S3-07]
    campaign-seed.schema.json                      [S3-07]
packages/rules/
  package.json                                     dependência @searud/shared + zod 4.6.7 [S3-01]
  scripts/
    export-json-schemas.mjs                        gera docs/schemas/v1/*.schema.json [S3-07]
  src/
    index.ts                                       API pública de @searud/rules [S3-01..S3-08]
    index.test.ts                                  smoke tests das exportações públicas [S3-01..S3-08]
    zod.ts (+ .test.ts)                            reexporta z jitless de @searud/shared [S3-01]
    ids.ts (+ .test.ts)                            slugs, raridades ('common'..'mythic'), tags [S3-01]
    rng.ts (+ .test.ts)                            Rng, createSeededRng, createSequenceRng [S3-01]
    formula/
      limits.ts                                    constantes anti-DoS e códigos de erro [S3-02]
      tokens.ts                                    tipos de token e spans [S3-02]
      ast.ts                                       nós imutáveis da AST de fórmulas [S3-02]
      lexer.ts (+ .test.ts)                        lexer linear O(n) sem backtracking [S3-02]
      parser.ts (+ .test.ts)                       parser recursivo descendente + limites [S3-02]
      schema.ts (+ .test.ts)                       FormulaStringSchema (Zod + parseFormula) [S3-02]
      evaluator.ts (+ .test.ts)                    avaliador determinístico + boons/banes [S3-03]
      no-eval.test.ts                              guarda estática contra eval/Function/Math.random [S3-03]
      index.ts                                     barrel interno de fórmulas [S3-02, S3-03]
    primitives/
      targets.ts                                   TargetSelectorSchema [S3-04]
      triggers.ts                                  TriggerEventSchema e regras de disparo [S3-04]
      modifiers.ts                                 StatModifierSchema e RollModifierSchema [S3-04]
      effects.ts                                   AtomicEffectSchema, EffectDefinitionSchema, ActiveEffectInstanceSchema [S3-04]
      actions.ts                                   ActionDefinitionSchema (attack, challenge, automatic) [S3-04]
      primitives.test.ts                           testes de validação e rejeição das primitivas [S3-04]
      index.ts                                     barrel interno de primitivas [S3-04]
    log/
      types.ts                                     LogOriginSchema e RuleLogEntrySchema [S3-04]
      format-pt-br.ts (+ .test.ts)                 formatRuleLogEntryPtBr com origem [S3-04]
      index.ts                                     barrel interno de log [S3-04]
    sheets/
      items.ts (+ .test.ts)                        ItemDefinitionSchema e InventoryItemInstanceSchema [S3-05]
      classes.ts                                   SotdlClassSchema (estilos de armadura + kit inicial) [S3-05]
      creatures.ts                                 SotdlCreatureSchema [S3-05]
      sotdl.ts (+ .test.ts)                        SotdlCharacterSheetSchema + computeSotdlDerivedStats [S3-05]
      free.ts (+ .test.ts)                         FreeActorSheetSchema (Regras Livre mínima) [S3-05]
      context.ts (+ .test.ts)                      buildActorFormulaContext (@bindings seguros) [S3-05]
      index.ts                                     barrel interno de fichas [S3-05]
    engine/
      state.ts                                     EncounterActorState e EngineState imutáveis [S3-06]
      effects-runtime.ts (+ .test.ts)              aplicar, empilhar (FIFO) e remover instâncias [S3-06]
      turn-lifecycle.ts (+ .test.ts)               advanceTurnStart e advanceTurnEnd [S3-06]
      resolve-action.ts (+ .test.ts)               acerto → dano, testes, gatilhos reativos [S3-06]
      acceptance.test.ts                           cenário canônico Ghoul → Baldo + replay determinístico [S3-06]
      index.ts                                     barrel interno do executor [S3-06]
    schemas/
      battlemap.ts (+ .test.ts)                    BattlemapDefinitionSchema + localidades + tabelas de encontro [S3-07]
      campaign-seed.ts                             CampaignSeedSchema [S3-07]
      index.ts                                     barrel interno de schemas de campanha [S3-07]
    validation/
      dry-run.ts (+ .test.ts)                      validação Zod + checagem de @paths + execução a seco [S3-07]
    json-schema.ts (+ .test.ts)                    buildContentJsonSchemas() e teste de sincronia com docs/schemas/v1/ [S3-07]
    seeds/
      demo-campaign.json                           seed 100% original da campanha de demonstração [S3-08]
      index.ts                                     loadDemoCampaignSeed() tipado [S3-08]
      demo-campaign.test.ts                        validação dry-run e simulação completa da seed [S3-08]
```

### 1.3 Regras de segurança e determinismo obrigatórias na S3
1. **Proibição absoluta de `eval`, `new Function` e `Math.random`:** nenhum código em `packages/rules/src/` pode construir código dinâmico nem ler entropia global. Um teste dedicado (`no-eval.test.ts`) inspeciona todos os arquivos `.ts` de `packages/rules/src/` e falha se encontrar `eval(`, `new Function`, `Function(` ou `Math.random(`.
2. **Zod 4 `jitless` (`script-src 'self'`):** nenhum arquivo em `packages/rules/src/` importa `'zod'` diretamente (exceto `packages/rules/src/zod.ts`, se reexportar de `@searud/shared`). Todos importam `{ z } from '../zod'` (ou `'./zod'`), garantindo `z.config().jitless === true` no navegador sob a CSP estrita do Fastify.
3. **Zero I/O em `packages/rules/src/`:** proibido importar `node:fs`, `node:path`, `node:crypto`, `process` ou APIs de DOM dentro de `src/` (apenas scripts auxiliares em `packages/rules/scripts/` e testes `*.test.ts` podem ler arquivos do disco, como `docs/schemas/v1/*.schema.json`).
4. **Proteção anti-DoS em fórmulas e JSON de Conteúdo (`S3 DP-03`):**
   - Comprimento máximo de fórmula: `MAX_FORMULA_LENGTH = 512` caracteres.
   - Profundidade máxima de AST: `MAX_AST_DEPTH = 16` níveis; total de nós: `MAX_AST_NODES = 128`.
   - Limites de dados: `1 <= count <= 100` por termo `NdM` (`MAX_DICE_PER_TERM = 100`), `1 <= sides <= 100_000` (`MAX_DIE_SIDES = 100_000`, cobrindo `1d1000` e `1d10000` da `sessão D3` sem estouro de memória/CPU), e teto acumulado `MAX_TOTAL_DICE_PER_EVALUATION = 200` rolagens individuais por avaliação (somando todos os `NdM` e os `d6` de boons/banes).
   - Argumentos de função: `MAX_FUNCTION_ARGS = 8`.
   - Todos os objetos de Conteúdo usam `z.strictObject(...)` com tetos explícitos em strings e arrays (`max`), rejeitando chaves desconhecidas injetadas por alucinação de IA.
5. **Proteção contra *prototype pollution* em `@path`:** o parser e o avaliador rejeitam qualquer segmento igual a `__proto__`, `prototype` ou `constructor` (`MAX_PATH_SEGMENTS = 4`) e resolvem leituras exclusivamente via `Object.hasOwn` / `Map`.
6. **Guarda contra loop infinito de gatilhos reativos (`S3 DP-08`):** gatilhos encadeados (ex.: dois efeitos `on_damaged` que devolvem dano um ao outro) respeitam `MAX_TRIGGER_DEPTH = 3`; ao atingir o limite, o motor interrompe novas reações encadeadas sem travar o processo.
7. **Compatibilidade com `.github/scripts/check-no-sensitive.sh` (R05):** o guarda de vazamentos do CI varre `[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}`. Como os `@bindings` canônicos não têm ponto (`@agility`, `@agility_score`, `@defense`, `@hp`), eles nunca colidem; em fórmulas com caminhos pontuados (`@custom.courage`), escrever sempre espaço antes de `@` (`1d20 + @custom.courage`).

---

## 2. ADR 0007 · Vocabulário fechado, idioma do Conteúdo e parser (`docs/adr/0007-closed-rules-vocabulary.md`)

Segue rigorosamente `docs/adr/0000-template.md` (status inicial: `proposta`, passando a `aceita` no fechamento `S3-09` após aprovação do dono) e registra três decisões arquiteturais interligadas:

1. **Vocabulário fechado de primitivas:** efeitos, modificadores, gatilhos, seletores de alvo e modos de resolução de ação são uniões discriminadas fechadas validadas com Zod (`z.discriminatedUnion('kind', [...])`). Nem o mestre nem a IA enviam código executável; toda regra nova é composição declarativa dessas primitivas + fórmulas convertidas em AST.
2. **Idioma dos identificadores e chaves do JSON de Conteúdo (`S3 DP-01`):**
   - Chaves de propriedades JSON: inglês em `camelCase` (`durationTurns`, `attackAttribute`, `damageType`, `visualModel`).
   - Valores de enum, discriminadores `kind`, eventos de gatilho, slugs de atributo e tags: inglês em `snake_case` (`deal_damage`, `apply_effect`, `modify_stat`, `grant_boon`, `grant_bane`, `on_turn_end`, `on_damaged`, `agility`, `bleeding`).
   - Textos voltados a pessoas (`name`, `description`, `origin.label`) e saída de `formatRuleLogEntryPtBr`: português do Brasil com acentuação correta.
3. **Parser próprio em vez de gerador externo (`S3 DP-02`, fecha a dúvida "Peggy ou Chevrotain?" de `stack.md`):** lexer linear `O(n)` + parser recursivo descendente escrito à mão em TypeScript puro em `packages/rules/src/formula/`, sem dependências de runtime nem etapa de codegen, com spans exatos (`offset`, `length`, `column`) para autocompletar e diagnóstico na S9.

---

## 3. Gramática de fórmulas → AST, avaliador e boons/banes

### 3.1 Gramática formal (EBNF)
```ebnf
Formula        ::= Expr ( BoonBaneClause )* EOF
BoonBaneClause ::= ( "+" | "with" )? ModifierCount ( "boon" | "boons" | "bane" | "banes" )
ModifierCount  ::= Integer | AttributeRef | "(" Expr ")"

Expr           ::= Additive
Additive       ::= Multiplicative ( ( "+" | "-" ) Multiplicative )*
Multiplicative ::= Unary ( ( "*" | "/" ) Unary )*
Unary          ::= ( "+" | "-" ) Unary | Primary
Primary        ::= DiceTerm
                 | Integer
                 | AttributeRef
                 | FunctionCall
                 | "(" Expr ")"

DiceTerm       ::= ( Integer )? ( "d" | "D" ) Integer
AttributeRef   ::= "@" Identifier ( "." Identifier )*
FunctionCall   ::= FunctionName "(" Expr ( "," Expr )* ")"
FunctionName   ::= "floor" | "ceil" | "round" | "min" | "max" | "abs"
Identifier     ::= [a-zA-Z_][a-zA-Z0-9_]*
Integer        ::= [0-9]+
```

**Regras sintáticas importantes:**
- **Desambiguação `DiceTerm` × `Integer`:** no lexer, dígitos seguidos imediatamente de `d`/`D` e dígitos (`2d6`, `1d10000`) formam um único token `DICE`; `d`/`D` isolado seguido de dígitos (`d20`) também forma `DICE` com `count = 1` (exceto se precedido por letras/sublinhado, caso em que faz parte de `Identifier`, como `damage_d6`).
- **Prevenção de dupla negação em `bane` (`S3 DP-03`):** se após `Expr` aparecer `- <count> bane[s]` ou `- <count> boon[s]`, o parser emite erro explícito `AMBIGUOUS_BOON_BANE_SIGN` explicando: *"Use '+ 1 bane' ou 'with 1 bane': banes já subtraem após o cancelamento 1:1 com boons."* Isso impede que alguém escreva `1d20 - 1 bane` achando que está aplicando penalidade.
- **Case-sensitivity:** palavras-chave (`boon`, `boons`, `bane`, `banes`, `with`, nomes de função e o `d` de `NdM`) são *case-insensitive* e normalizadas para minúsculas na AST; caminhos `@path` exigem `snake_case` minúsculo `/^[a-z][a-z0-9_]*$/` por segmento.

### 3.2 Tipos da AST (`packages/rules/src/formula/ast.ts`)
```ts
export interface SourceSpan {
  readonly start: number;
  readonly end: number;
}

export type ExprNode =
  | { readonly kind: 'number'; readonly value: number; readonly span: SourceSpan }
  | { readonly kind: 'dice'; readonly count: number; readonly sides: number; readonly span: SourceSpan }
  | { readonly kind: 'attribute'; readonly path: readonly string[]; readonly span: SourceSpan }
  | { readonly kind: 'unary'; readonly op: '+' | '-'; readonly operand: ExprNode; readonly span: SourceSpan }
  | {
      readonly kind: 'binary';
      readonly op: '+' | '-' | '*' | '/';
      readonly left: ExprNode;
      readonly right: ExprNode;
      readonly span: SourceSpan;
    }
  | {
      readonly kind: 'call';
      readonly fn: 'floor' | 'ceil' | 'round' | 'min' | 'max' | 'abs';
      readonly args: readonly ExprNode[];
      readonly span: SourceSpan;
    };

export interface BoonBaneModifierNode {
  readonly kind: 'boon' | 'bane';
  readonly count: ExprNode;
  readonly span: SourceSpan;
}

export interface FormulaAst {
  readonly source: string;
  readonly expression: ExprNode;
  readonly modifiers: readonly BoonBaneModifierNode[];
}
```

### 3.3 Boons e Banes do SotDL (cancelamento 1:1)
A função pura `resolveBoonsAndBanes(totalBoons, totalBanes, rng)`:
1. Soma **todas** as fontes de dádivas (*boons*) e perdições (*banes*) da rolagem antes de rolar qualquer `d6`: cláusulas `boon`/`bane` da fórmula + modificadores da ação + modificadores ativos no ator/alvo (`grant_boon`, `grant_bane`).
2. Cancela 1 para 1: `net = totalBoons - totalBanes`.
3. Se `net === 0`: não rola `d6`; `rolls = []`, `kept = 0`, `delta = 0`.
4. Se `net !== 0`: rola `Math.abs(net)` dados de 6 faces via `rng.rollDie(6)`, toma **apenas o maior valor** (`kept = Math.max(...rolls)`) e define `delta = net > 0 ? kept : -kept`.

### 3.4 Semântica de avaliação e resultado detalhado
- Aritmética intermediária usa números finitos IEEE-754 para que `floor((@strength_score - 10) / 2)` e `ceil(@speed * 0.5)` sejam exatos; divisão por zero falha de forma controlada (`FormulaEvaluationError` com código `DIVISION_BY_ZERO`), nunca retornando `NaN` ou `Infinity`.
- Funções embutidas exigem aridade válida: `floor`, `ceil`, `round`, `abs` = exatamente `1` argumento; `min`, `max` = `2` a `8` argumentos.
- `evaluateFormula(formulaOrAst, context, rng)` retorna `FormulaEvaluationResult`:
  - `formula: string`
  - `baseTotal: number` (resultado de `expression`)
  - `total: number` (`baseTotal + boons.delta`)
  - `diceRolls: readonly { count: number; sides: number; rolls: readonly number[]; subtotal: number }[]`
  - `attributeReads: readonly { path: string; value: number }[]`
  - `boons: { totalBoons: number; totalBanes: number; net: number; rolls: readonly number[]; kept: number; delta: number }`

### 3.5 RNG determinístico injetado (`packages/rules/src/rng.ts`)
- Interface mínima:
  ```ts
  export interface Rng {
    /** Returns an integer uniformly in [1, sides] (sides >= 1). */
    rollDie(sides: number): number;
  }
  ```
- `createSeededRng(seed: number): Rng`: gerador determinístico **Mulberry32** com *rejection sampling* sem viés de módulo (`unbiased`), reprodutível bit a bit entre cliente e servidor para testes de propriedade e simulações. (Em produção na S2/S6, o servidor injetará um `Rng` apoiado em `node:crypto.randomInt` fora de `@searud/rules`.)
- `createSequenceRng(rolls: readonly number[]): Rng`: consome valores pré-fixados em testes unitários (validando `1 <= value <= sides` e falhando com erro claro se a sequência acabar antes do esperado).

---

## 4. Vocabulário fechado de primitivas (`packages/rules/src/primitives/`)

### 4.1 Seletores de alvo (`TargetSelectorSchema`)
União discriminada por `kind`:
- `{ kind: 'self' }` — quem executa a ação ou quem porta o efeito que disparou o gatilho.
- `{ kind: 'target' }` — alvo primário selecionado na ação.
- `{ kind: 'attacker' }` — disponível em gatilhos reativos (`on_damaged`), aponta para o causador do dano.
- `{ kind: 'multiple', maxTargets: 1..20 }` — até `maxTargets` alvos passados na execução.
- `{ kind: 'area', shape: 'square' | 'radius', sizeSquares: 1..20 }` — metadado declarativo de área em casas do grid quadrado; na S3 resolve sobre a lista `targetIds` informada pelo chamador (e na S5/S7 será filtrada pela geometria do mapa).

### 4.2 Gatilhos (`TriggerEventSchema`)
Eventos fechados suportados por um `EffectDefinition`:
- `'on_apply'` — imediatamente ao aplicar a instância do efeito.
- `'on_turn_start'` — no início do turno do portador.
- `'on_turn_end'` — no fim do turno do portador (padrão canônico para sangramento, veneno e queimadura).
- `'on_hit'` — quando o portador acerta uma ação de ataque.
- `'on_miss'` — quando o portador erra uma ação de ataque.
- `'on_damaged'` — quando o portador sofre dano efetivo (`amount > 0`).
- `'on_expire'` — quando `remainingTurns` chega a `0` e a instância se encerra.

### 4.3 Primitivas atômicas e modificadores passivos
**Primitivas atômicas de execução (`AtomicEffectSchema`, discriminadas por `kind`):**
1. `deal_damage`: `{ kind: 'deal_damage', target: TargetSelector, amount: FormulaString, damageType: DamageTypeId, tags?: TagId[] }`
   - `DamageTypeId`: slug fechado/padronizado (`'physical' | 'slashing' | 'piercing' | 'bludgeoning' | 'fire' | 'cold' | 'lightning' | 'acid' | 'poison' | 'necrotic' | 'psychic' | 'holy' | 'bleed' | 'untyped'`).
   - Avalia `amount`, aplica `Math.max(0, Math.floor(total))`, reduz `hp.current` (mínimo `0`), registra `damage_applied` com origem e dispara `on_damaged` se o dano efetivo for `> 0`.
2. `heal`: `{ kind: 'heal', target: TargetSelector, amount: FormulaString, tags?: TagId[] }`
   - Avalia `amount`, aplica `Math.max(0, Math.floor(total))`, soma a `hp.current` limitado a `hp.max`, registra `healing_applied` com origem.
3. `apply_effect`: `{ kind: 'apply_effect', target: TargetSelector, effect: EffectDefinition, durationTurns?: number }`
   - `durationTurns` (ou `effect.defaultDurationTurns`) é obrigatório e finito: inteiro `1..100` (`sessão D21`). Cria sempre uma **nova instância independente** (`ActiveEffectInstance`).
4. `remove_effect`: `{ kind: 'remove_effect', target: TargetSelector, effectId?: SlugId, tag?: TagId, mode: 'oldest' | 'all' }`
   - Exige ao menos `effectId` ou `tag` (validado por `.refine`), removendo a instância mais antiga ou todas as correspondentes (ex.: atadura que estanca `bleeding`).

**Modificadores passivos carregados por efeitos ativos e itens equipados:**
5. `StatModifierSchema` (`kind: 'modify_stat'`):
   - `{ kind: 'modify_stat', stat: ModifiableStatId, operation: 'add' | 'multiply' | 'min' | 'max', value: number, perElapsedTurn?: boolean }`
   - `ModifiableStatId`: `'strength' | 'agility' | 'intellect' | 'will' | 'perception' | 'defense' | 'max_hp' | 'healing_rate' | 'speed' | 'power'`.
   - `perElapsedTurn: true` (opcional, padrão `false`) multiplica um modificador `add` por `(1 + elapsedTurns)` enquanto a instância estiver ativa, permitindo expressar declarativamente efeitos escalonados como `"maldição que envelhece: −1 de agilidade por turno durante 3 turnos e anda metade"` (`add -1` com `perElapsedTurn: true` em `agility` + `multiply 0.5` em `speed`) e revertendo **tudo** automaticamente ao expirar!
6. `RollModifierSchema` (`kind: 'grant_boon' | 'grant_bane'`):
   - `{ kind: 'grant_boon' | 'grant_bane', count: 1..10, appliesTo: 'attacks' | 'attribute_rolls' | 'all_rolls' | 'defenses_against', filterAttribute?: SotdlAttributeId, filterTags?: TagId[] }`
   - `'defenses_against'` concede boons/banes a **quem ataca** o portador do efeito (ex.: alvo caído ou atordoado).
7. `DamageBonusModifierSchema` (`kind: 'bonus_damage'`, opcional dentro de `modifiers` para cumprir `combate D5`: *"+1d6 em skills de fogo"*):
   - `{ kind: 'bonus_damage', amount: FormulaString, damageType?: DamageTypeId, requiredTags: readonly [TagId, ...TagId[]] }`
   - Quando o portador executa `deal_damage` cujas `tags` (da ação + do efeito) contêm todas as `requiredTags`, soma automaticamente a rolagem de `amount` ao dano e registra a contribuição no log.

### 4.4 Definição e instância de efeito (`EffectDefinition` × `ActiveEffectInstance`)
- `EffectDefinitionSchema`:
  - `id: SlugId`, `name: string` (1..80, pt-BR), `description: string` (0..400, pt-BR)
  - `visualIcon: SlugId` (ex.: `'bleeding'`, `'frightened'`, `'ember_shield'` — `sessão D2`)
  - `tags: TagId[]` (até 12 tags)
  - `defaultDurationTurns: z.number().int().min(1).max(100)` (`sessão D21`: nunca infinito)
  - `modifiers: PassiveModifier[]` (padrão `[]`)
  - `triggers: Array<{ event: TriggerEvent, effects: AtomicEffect[] }>` (padrão `[]`)
- `ActiveEffectInstanceSchema`:
  - `instanceId: string`, `appliedSeq: number`, `definition: EffectDefinition`
  - `remainingTurns: number` (`1..100`), `elapsedTurns: number` (`>= 0`)
  - `appliedDuringOwnTurn: boolean`
  - `origin: LogOrigin`

### 4.5 Definição de ação (`ActionDefinitionSchema`)
- Campos comuns: `id: SlugId`, `name: string`, `description: string`, `tags: TagId[]`, `target: TargetSelector`.
- `resolution`: união discriminada por `kind`:
  - `attack`:
    - `attackAttribute?: 'strength' | 'agility' | 'intellect' | 'will'`
    - `rollFormula?: FormulaString` (se omitido, usa `'1d20 + @<attackAttribute>'`; exige um dos dois)
    - `boons?: 0..10`, `banes?: 0..10`
    - `defenseStat: 'defense' | 'strength_score' | 'agility_score' | 'intellect_score' | 'will_score'`
    - `onHit: AtomicEffect[]` (1..10 efeitos, ex.: `deal_damage` seguido de `apply_effect`)
    - `onMiss?: AtomicEffect[]` (0..10 efeitos, ex.: metade do dano em magia de área)
  - `challenge`:
    - `attribute: 'strength' | 'agility' | 'intellect' | 'will' | 'perception'`
    - `targetNumber: number` (inteiro `1..40`, padrão `10` no SotDL — `S3 DP-07`)
    - `boons?: 0..10`, `banes?: 0..10`
    - `onSuccess: AtomicEffect[]`, `onFailure?: AtomicEffect[]`
  - `automatic`:
    - `effects: AtomicEffect[]` (1..10 efeitos aplicados sem rolagem de acerto, ex.: poção ou bênção)

---

## 5. Fichas em dados e Regras (`SotDL` e `Livre`)

### 5.1 Regras `SotDL` (`packages/rules/src/sheets/sotdl.ts`)
Respeita os atributos fixos das Regras (`produto D6`) e os ajustes `SotdlSettings` já definidos em `packages/shared/src/campaigns.ts` (`startingLevel`, `useCorruption`, `useInsanity`, `startingEquipment`, `diagonalRule`):

- **Atributos primários fixos (`SotdlAttributesSchema`):**
  `{ strength: 0..30, agility: 0..30, intellect: 0..30, will: 0..30 }`.
- **Campos-base de qualquer ator SotDL (personagem ou criatura):**
  - `id: string`, `name: string`, `kind: 'character' | 'creature'`
  - `level: 0..10` (personagem) ou `difficulty: 0..1000` (criatura)
  - `attributes: SotdlAttributes`
  - `baseMaxHp: 1..1000`, `currentHp: 0..1000` (`S3 DP-06`: vida atual decrescente `0..maxHp`)
  - `baseDefense?: 0..40` (se omitido em personagem sem armadura, deriva de `effectiveAgilityScore`; em armadura pesada ou criatura, pode fixar base própria)
  - `perceptionBonus: -10..20` (somado ao `effectiveIntellectScore` para formar `perceptionScore`)
  - `baseSpeed: 0..30` (em casas do grid quadrado), `basePower: 0..10`, `size: number` (`0.125` a `10`)
  - `insanity: 0..100`, `corruption: 0..100` (expostos/ativos conforme `SotdlSettings.useInsanity` e `useCorruption`)
  - `tags: TagId[]` (ex.: `['human']`, `['undead']`, `['fiend']`)
  - `actions: ActionDefinition[]`
  - `inventory: InventoryItemInstance[]`
  - `activeEffects: ActiveEffectInstance[]`

### 5.2 Recálculo derivado (`computeSotdlDerivedStats`)
Função pura `(actor, itemCatalog, settings = DEFAULT_SOTDL_SETTINGS) => SotdlComputedStats`:
1. Coleta todos os `StatModifier` de itens equipados no `inventory` e de `activeEffects` ativos.
2. Aplica modificadores por estatística em ordem determinística: soma todos os `add` (considerando `perElapsedTurn`), depois multiplica todos os `multiply` (com `Math.floor`), depois aplica pisos `min` e tetos `max`, respeitando limites inferiores seguros (`score >= 0`, `maxHp >= 1`, `speed >= 0`, `defense >= 0`, `power >= 0`).
3. Calcula:
   - `strengthScore`, `agilityScore`, `intellectScore`, `willScore` e respectivos modificadores `score - 10` (`strengthMod`, `agilityMod`, `intellectMod`, `willMod`);
   - `perceptionScore = Math.max(0, intellectScore + actor.perceptionBonus + perceptionAdd)...` e `perceptionMod = perceptionScore - 10`;
   - `defense`: `(actor.baseDefense ?? agilityScore)` + modificadores de armadura/escudo/efeitos;
   - `maxHp`, `currentHp = Math.min(actor.currentHp, maxHp)` e `healingRate = Math.max(1, Math.floor(maxHp / 4) + healingRateBonus)`;
   - `speed`, `power`, `insanity` (`0` se `!settings.useInsanity`), `corruption` (`0` se `!settings.useCorruption`).

### 5.3 Tabela oficial de `@bindings` em fórmulas (`S3 DP-05`)
| Binding em fórmula | Valor em `sotdl` | Observação |
|---|---|---|
| `@strength`, `@strength_mod` | `strengthScore - 10` | Modificador usado em `1d20 + @strength` |
| `@agility`, `@agility_mod` | `agilityScore - 10` | Modificador usado em `1d20 + @agility` |
| `@intellect`, `@intellect_mod` | `intellectScore - 10` | Modificador usado em `1d20 + @intellect` |
| `@will`, `@will_mod` | `willScore - 10` | Modificador usado em `1d20 + @will` |
| `@perception`, `@perception_mod` | `perceptionScore - 10` | Modificador de Percepção |
| `@strength_score`, `@agility_score`, `@intellect_score`, `@will_score`, `@perception_score` | Valor bruto efetivo (`0..40`) | Usado em Defesa base e alvos de resistência |
| `@defense` | Defesa efetiva | Alvo padrão de ataques físicos |
| `@hp`, `@max_hp`, `@healing_rate` | Vida atual, vida máxima, taxa de cura | Inteiros |
| `@speed`, `@power`, `@size`, `@level` | Deslocamento, Poder, Tamanho, Nível | `difficulty` em criaturas mapeia `@level` = `0` e `@difficulty` |
| `@insanity`, `@corruption` | Insanidade e Corrupção (`0` se desativadas nos ajustes) | Respeita `SotdlSettings` |

Em Regras **`free` (`Livre`)**, `buildActorFormulaContext` expõe `@hp`, `@max_hp` (se definidos na ficha) e todas as chaves numéricas de `customStats` tanto planas (`@<chave>`) quanto em `@custom.<chave>`.

### 5.4 Classes, Criaturas e Itens (`classes.ts`, `creatures.ts`, `items.ts`)
- **`SotdlClassSchema` (`personagem D4 a D7`, `biblia-v1.md` 6.5):**
  - `id: SlugId`, `name: string`, `description: string`, `visualArchetype: SlugId` (ex.: `'knight'`, `'warrior'`, `'mage'`, `'crossbowman'`)
  - `armorStyles: readonly [ArmorStyle, ...ArmorStyle[]]` (2 a 3 estilos por classe, ex.: `id: 'mercenary' | 'knight_plate' | 'full_helm'`, `name`, `visualKey`)
  - `startingAttributes: SotdlAttributes`, `startingHp: 1..100`, `startingSpeed: 1..20`, `startingPower: 0..5`
  - `startingEquipmentIds: SlugId[]` (referências a itens da biblioteca/seed, incluindo a arma inicial que aparece na mão)
  - `startingActions: ActionDefinition[]`
- **`SotdlCreatureSchema` (`domínio D4, D5`, `biblia-v1.md` 7.1):**
  - `id: SlugId`, `name: string`, `description: string`, `visualModel: SlugId` (ex.: `'ghoul'`, `'horned_fiend'`)
  - `difficulty: 1..1000`, `size: number`, `tags: TagId[]`
  - `attributes: SotdlAttributes`, `maxHp: 1..1000`, `defense: 1..40`, `perceptionBonus: -10..20`, `speed: 0..30`, `power: 0..10`
  - `actions: readonly [ActionDefinition, ...ActionDefinition[]]`
  - `passiveEffects?: EffectDefinition[]` (auras/traços passivos aplicados ao instanciar a criatura em cena)
- **`ItemDefinitionSchema` (`domínio D13, D17, D18`, `sessão D16, D17`, `S3 DP-13`):**
  - `id: SlugId`, `name: string`, `description: string`
  - `rarity: 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary' | 'mythic'` (idêntico a `RARITY_IDS` de `apps/web/src/lib/rarity.ts`)
  - `category: 'weapon' | 'armor' | 'shield' | 'consumable' | 'relic' | 'gear'`
  - `equipSlot: 'main_hand' | 'off_hand' | 'two_hand' | 'armor' | 'head' | 'accessory' | null`
  - `visualIcon: SlugId`, `handPieceKey?: SlugId` (obrigatório quando `category === 'weapon'`, preparando a versão "na mão" de `personagem D7`)
  - `tags: TagId[]`
  - `equippedModifiers: PassiveModifier[]` (aplicados automaticamente enquanto equipado!)
  - `grantedActions: ActionDefinition[]` (ataque da arma equipada ou efeito de uso de um consumível da bolsa)
  - `consumeOnUse: boolean` (quando `true`, usar o item na S6 decrementa `quantity`)
- **`InventoryItemInstanceSchema`:** `{ instanceId: string, itemId: SlugId, quantity: 1..999, equippedSlot: EquipSlot | null }`.

### 5.5 Regras `Livre` (`packages/rules/src/sheets/free.ts`)
Cumpre `produto D8` (*"só o motor, sem automação de regras; o mestre decide os resultados na mão"*):
- `FreeActorSheetSchema`: `{ id, name, kind: 'character' | 'creature', hp?: { current: number, max: number }, customStats: Record<SlugId, number>, notes: string, inventory: InventoryItemInstance[], activeEffects: ActiveEffectInstance[] }`.
- O motor permite rolar qualquer fórmula livre referenciando `customStats`, aplicar dano/cura manual e manter contadores de efeitos com duração e origem no log, sem impor atributos do SotDL nem cálculo automático de Defesa.

---

## 6. Execução do motor, ciclo de efeitos e log com origem

### 6.1 Ciclo de vida e empilhamento de efeitos (`sessão D2, D21` e `S3 DP-04, DP-08`)
1. **Instâncias independentes:** aplicar `bleeding` num ator que já tem `bleeding` cria uma segunda `ActiveEffectInstance` com novo `instanceId` e `appliedSeq` monotônico. Nenhuma instância sobrescreve, soma nem renova a duração da outra.
2. **Início do turno (`advanceTurnStart(state, actorId, rng)`):**
   - Dispara em ordem crescente de `appliedSeq` (FIFO) todos os gatilhos `on_turn_start` das instâncias ativas de `actorId`.
3. **Fim do turno (`advanceTurnEnd(state, actorId, rng)`):**
   - Passo 1: dispara em ordem FIFO todos os gatilhos `on_turn_end` das instâncias que já estavam em `actorId` antes do início da fase de fim de turno.
   - Passo 2: para cada instância sobrevivente em `actorId`:
     - Se `appliedDuringOwnTurn === true`, limpa `appliedDuringOwnTurn = false` sem decrementar `remainingTurns` (assim um efeito de `1` turno aplicado pelo próprio ator durante seu turno dura até o fim do seu próximo turno).
     - Caso contrário, incrementa `elapsedTurns += 1` e decrementa `remainingTurns -= 1`.
   - Passo 3: toda instância com `remainingTurns <= 0` dispara eventual gatilho `on_expire`, é removida de `activeEffects` e emite `effect_expired` no log.

### 6.2 Resolução de ação (`resolveAction`)
`resolveAction(state, input, rng)` é pura e retorna `{ state: EngineState, outcome: ActionOutcome, logs: readonly RuleLogEntry[] }`:
1. Monta `LogOrigin` da ação (`{ kind: 'action', id: action.id, label: action.name, sourceActorId: actor.id, sourceActorName: actor.name }`).
2. Se `action.resolution.kind === 'attack'`:
   - Para cada alvo resolvido:
     - Coleta automaticamente (`combate D5`): `boons`/`banes` declarados na ação + `extraBoons`/`extraBanes` passados pelo chamador + `RollModifier` ativos do atacante (`attacks` / `all_rolls`, filtrados por atributo e tags) + `RollModifier` ativos do defensor (`defenses_against`).
     - Avalia a fórmula de ataque (`1d20 + @<attackAttribute>` ou `rollFormula`) com o pool unificado de boons/banes.
     - Lê o valor efetivo de `defenseStat` do defensor (em `sotdl`, via `computeSotdlDerivedStats`).
     - Compara `attackRoll.total >= targetStatValue` (`S3 DP-07`): emite `attack_resolved` no log.
     - **Acerto → dano (`combate D6`):** se acertou, executa `onHit` na ordem declarada (rolando o dado de dano apenas após o acerto!) e depois dispara gatilhos `on_hit` do atacante; se errou, executa `onMiss` (se houver) e gatilhos `on_miss`.
3. Se `action.resolution.kind === 'challenge'`:
   - Coleta `RollModifier` ativos aplicáveis (`attribute_rolls` / `all_rolls`), rola `1d20 + @<attribute>`, compara `total >= targetNumber`, emite `challenge_resolved` e executa `onSuccess` ou `onFailure`.
4. Se `action.resolution.kind === 'automatic'`:
   - Executa `effects` diretamente na ordem declarada.

### 6.3 Log estruturado e formatador pt-BR (`packages/rules/src/log/`)
Toda entrada de `RuleLogEntrySchema` inclui `origin: LogOriginSchema` obrigatório (`{ kind: 'action' | 'effect' | 'item' | 'environment' | 'gm', id?: string, label: string, sourceActorId?: string, sourceActorName?: string }`).

**Saídas canônicas de `formatRuleLogEntryPtBr(entry, options)`:**
- Dano por efeito periódico (`origin.kind === 'effect'`):
  `"{targetName} tomou {amount} de dano, origem: {origin.label}"`
  → Exemplo exato: **`"Baldo tomou 3 de dano, origem: sangramento"`** (`AGENTS.md`, `mestre D16`, `roadmap S6`).
- Dano por ação/item (`origin.sourceActorName` presente):
  `"{targetName} tomou {amount} de dano, origem: {origin.label} ({origin.sourceActorName})"`
  → Exemplo: `"Baldo tomou 6 de dano, origem: Garra Infecta (Ghoul)"`.
- Cura: `"{targetName} recuperou {amount} de vida, origem: {origin.label}"`.
- Ataque resolvido (`showRollMath = true`, padrão):
  `"{attackerName} atacou {targetName} com {actionName}: {total} contra {targetStatLabel} {targetValue} ({mathSummary}) — {acertou|errou}"`.
- Efeito aplicado: `"{targetName} recebeu {effectName} ({durationTurns} {turno|turnos}), origem: {origin.label}"`.
- Efeito expirado/removido: `"Efeito {effectName} encerrou em {targetName}"` / `"Efeito {effectName} removido de {targetName}, origem: {origin.label}"`.

---

## 7. Validação a seco (*Dry-Run*) de Conteúdo (`packages/rules/src/validation/dry-run.ts`)

Para cumprir `stack.md` (*"validado com Zod e testado a seco antes de salvar"*) e facilitar o conserto de JSON gerado por IA:
1. **Camada 1 — Schema Zod estrito:** valida tipos, limites, `z.strictObject` e sintaxe de todas as `FormulaStringSchema` (que já invoca `parseFormula`).
2. **Camada 2 — Checagem semântica de referências:** verifica que todo `@path` usado nas fórmulas do objeto pertence à tabela de bindings das Regras alvo (`sotdl` ou `free`), que referências entre itens/equipamentos iniciais existem (quando validando uma `CampaignSeed`) e que não há IDs duplicados.
3. **Camada 3 — Execução simulada (*dry-run*):** instancia um ator sintético de teste e um alvo sintético, equipa o item / aplica o efeito / executa cada ação com `createSeededRng(1)` + `advanceTurnStart` + `advanceTurnEnd`, garantindo que nenhuma fórmula falhe em tempo de execução (ex.: divisão por zero como `10 / (@level - @level)`).
4. **Erros amigáveis para colar na IA:** retorna `{ ok: true, data } | { ok: false, issues: readonly DryRunIssue[] }`, onde cada `DryRunIssue` traz `{ path: string, code: string, message: string, suggestion: string }`.

---

## 8. Schemas de mapa/encontros, JSON Schema exportado e guia para IA

### 8.1 Battlemap e tabelas de encontro por localidade (`packages/rules/src/schemas/battlemap.ts`)
Cobre os metadados declarativos do mapa para a seed da S3 e prepara S5 e S8 (`exploração D24, D26`, `mestre D7, D8, D9, D12`):
- `BattlemapDefinitionSchema`:
  - `id: SlugId`, `name: string`, `description: string`
  - `imageKey: string` (identificador lógico do asset/upload; nenhum binário no JSON)
  - `grid: { kind: 'square', columns: 4..200, rows: 4..200, cellSizePx: 32..512 }` (apenas `'square'`; hexágonos continuam revogados)
  - `playerSpawns: Array<{ x: number, y: number }>` (coordenadas inteiras dentro de `columns × rows`)
  - `interactions: Array<{ id: SlugId, name: string, x: number, y: number, kind: 'door' | 'object' | 'passage', challengeAction?: ActionDefinition, notes: string }>`
  - `localities: Array<LocalityDefinition>` (`mestre D8`: áreas retangulares/poligonais marcadas sobre o mapa, cada uma com sua tabela de encontro opcional)
- `EncounterTableSchema` (`mestre D9, D12`):
  - `id: SlugId`, `name: string`, `dice: DiceFormulaString` (ex.: `'1d6'`, `'1d8'`, `'2d6'`)
  - `entries: Array<{ rangeMin: number, rangeMax: number, outcome: EncounterOutcome }>` (validado para que `rangeMin <= rangeMax` e as faixas cubram exatamente todos os resultados possíveis do dado `minRoll..maxRoll` sem buracos nem sobreposição!)
  - `EncounterOutcome`: união discriminada por `kind`: `'creatures'` (`creatureId`, `countFormula`), `'ambient'` (`narration`), `'npc'` (`npcName`, `attitude`, `notes`), `'hazard'` (`action`), `'nothing'` (`narration`).

### 8.2 Exportação de JSON Schema (`docs/schemas/v1/` e `packages/rules/src/json-schema.ts`)
- Todos os schemas públicos de Conteúdo recebem `.meta({ id, title, description })` nas raízes e `.meta({ description })` nos campos.
- `buildContentJsonSchemas()` chama `z.toJSONSchema(schema, { target: 'draft-2020-12' })` (nativo do Zod `4.6.7`, compatível com `jitless: true`) e devolve os 7 schemas canônicos:
  `effect`, `action`, `item`, `character-class`, `creature`, `battlemap`, `campaign-seed`.
- `packages/rules/scripts/export-json-schemas.mjs` grava os 7 arquivos formatados em `docs/schemas/v1/<nome>.schema.json`.
- **Guarda automática sem criar script novo no `package.json` raiz (`S3 DP-12`):** `packages/rules/src/json-schema.test.ts` roda em todo `pnpm test` / `pnpm check` e compara a saída de `buildContentJsonSchemas()` com os arquivos em `docs/schemas/v1/*.schema.json`; se alguém alterar um schema Zod sem regenerar os JSON Schemas, o CI falha imediatamente.

### 8.3 Guia de autoria com IA (`docs/regras/guia-conteudo-ia.md`)
Documento em português do Brasil pensado para o mestre usar com Claude, ChatGPT ou Gemini:
1. Visão rápida das camadas e regras de ouro (vocabulário fechado, sem texto de livro no repo público).
2. Referência completa da gramática de fórmulas e tabela de `@bindings` do SotDL.
3. Catálogo resumido de primitivas (`deal_damage`, `heal`, `apply_effect`, `remove_effect`, `modify_stat`, `grant_boon`, `grant_bane`) e gatilhos.
4. Três templates de prompt prontos para copiar e colar (gerar **Criatura**, gerar **Item com raridade**, gerar **Maldição/Efeito**), instruindo a IA a seguir o `*.schema.json` anexado.
5. Como validar o JSON gerado com `validateAndDryRunCreature` e corrigir eventuais erros usando `issues[].suggestion`.

---

## 9. Campanha de demonstração (`packages/rules/src/seeds/demo-campaign.json`) — `S3 DP-14`

**Regra dura de direitos autorais:** 100% do conteúdo da seed é criação original do Searud, ambientada na cena da imagem-mestre (`docs/arte/moodboard/v1-cena-gemini.png` e `docs/arte/biblia-v1.md`) — **Vila de Valgris** — sem copiar nenhum nome proprietário, texto descritivo ou ficha de livros de SotDL ou de qualquer outro RPG.

| Bloco da seed | Conteúdo original incluído | Cobertura mecânica |
|---|---|---|
| **Campanha** | *"Cinzas de Valgris"* (`ruleset: 'sotdl'`, `DEFAULT_SOTDL_SETTINGS`) | Valida integração com `SotdlSettings` de `@searud/shared` |
| **4 Classes** (alinhadas às 4 silhuetas de `biblia-v1.md` 2.4 e 6.5) | 1. **Juramentado das Cinzas** (`knight`, 3 estilos de armadura, maça + escudo)<br>2. **Mercenário da Fronteira** (`warrior`, 3 estilos, espada longa + golpe impetuoso)<br>3. **Conjurador da Fuligem** (`mage`, 3 estilos, cajado + *Esfera de Brasa* em área `fire`/`spell` + *Véu de Cinza*)<br>4. **Vigia das Ruínas** (`crossbowman`, 3 estilos, besta pesada + virote farpado com `bleeding`) | Testam recálculo de Defesa, armas em mão (`handPieceKey`), ataques corpo a corpo/distância/magia e estilos de armadura para a S4 |
| **Efeitos reutilizáveis** | `bleeding` (*sangramento*, `1d3` em `on_turn_end`), `frightened` (*amedrontado*, `1 bane` em ataques e testes), `aging_curse` (*maldição da ferrugem*, `-1` agilidade por turno + `0.5×` deslocamento), `ember_ward` (*manto de brasa*, reação `on_damaged`), `staggered` (*desequilibrado*, `1 boon` para quem o ataca) | Cobrem todos os gatilhos, empilhamento e modificadores passivos |
| **4 Criaturas / Demônios** (`biblia-v1.md` 7.1) | 1. **Carniçal das Catacumbas** (`visualModel: 'ghoul'`, *Garra Infecta* com `bleeding` 2 turnos)<br>2. **Diabrete de Escória** (`visualModel: 'slag_imp'`, cuspe de brasa `fire`)<br>3. **Esfolado da Forca** (`visualModel: 'gallows_husk'`, olhar que aplica `frightened`)<br>4. **Bruto de Carvão e Chifre** (`visualModel: 'horned_fiend'`, demônio corcunda da imagem-mestre com reação de fornalha em `on_damaged`) | Cobrem o cenário canônico do Ghoul, tags `undead`/`fiend`, ataques contra Defesa e contra Vontade/Agilidade |
| **Itens nas 6 raridades** (`biblia-v1.md` 8.2) | Pelo menos **10 itens originais low-fantasy** cobrindo obrigatoriamente todas as 6 raridades: `common` (*Espada Curta Lascada*, *Atadura de Linho Fervido*, *Gibão Remendado*), `uncommon` (*Besta Pesada de Catraca*, *Tônico de Raiz-Cinza*), `rare` (*Maça Flangeada de Mestre Ferreiro*, *Cota de Malha Rebitada*), `epic` (*Lâmina Antiga de Vaelen*), `legendary` (*Cajado Relicário da Ordem Caída*), `mythic` (*Foice de Osso do Último Carrasco*) | Cobrem armas, armaduras, escudos, relíquias e consumíveis (`remove_effect` + `heal`), modificadores equipados e `bonus_damage` por tag |
| **1 Battlemap** | *"Vila de Valgris — Ruínas da Capela"* (grid quadrado `24 × 14`, `100 px/casa`, spawns, porta de ferro trancada com `challenge` de Agilidade contra `10`, e 2 localidades — *Capela Desabada* e *Praça da Forca* — com tabelas de encontro `1d6` completas) | Prepara diretamente S5 e S8 com dados reais validados |

---

## 10. Critérios de aceite (`A1` a `A14`) e riscos

### 10.1 Aceite da S3
| ID | Critério | Como verificar |
|---|---|---|
| A1 | ADR `docs/adr/0007-closed-rules-vocabulary.md` escrita em pt-BR no padrão do template `0000`, documentando vocabulário fechado, idioma (`S3 DP-01`) e parser próprio (`S3 DP-02`) | Revisão do arquivo + fechamento `S3-09` |
| A2 | Zero ocorrências de `eval`, `new Function`, `Function(` ou `Math.random` em `packages/rules/src/`, e `z.config().jitless === true` garantido ao importar `@searud/rules` | `no-eval.test.ts` + `zod.test.ts` |
| A3 | Zero I/O em `packages/rules/src/` (nenhum import de `node:*`, `fs`, `process` ou DOM); pacote compila e roda em ambiente Node e navegador | `no-eval.test.ts` + `pnpm check` |
| A4 | Gramática de fórmulas parseia e avalia `NdM` (incluindo `1d2`, `1d3`, `1d1000`, `1d10000`), `@bindings`, `+ - * /`, unários, parênteses e `floor`/`ceil`/`round`/`min`/`max`/`abs` | Testes unitários em `formula/*.test.ts` |
| A5 | Boons e banes do SotDL cancelam 1:1 somando fórmula + ação + efeitos ativos, rolam `\|net\|d6`, mantêm apenas o maior dado e somam/subtraem corretamente; `- N bane` falha com erro claro | `parser.test.ts` + `evaluator.test.ts` |
| A6 | Limites anti-DoS e segurança bloqueiam fórmulas longas/profundas, excesso de dados (`> 100` por termo ou `> 200` no total), divisão por zero e segmentos `__proto__`/`prototype`/`constructor` | `limits.test.ts` + `evaluator.test.ts` |
| A7 | Fichas `SotDL` (respeitando `SotdlSettings` de `@searud/shared`) e `Livre` validam dados, calculam atributos derivados ao equipar itens/aplicar efeitos e expõem `@bindings` corretos | `sheets/*.test.ts` |
| A8 | Efeitos exigem duração finita (`1..100`) e instâncias repetidas (`sangramento ×2`) acumulam de forma independente sem somar nem renovar turnos (`sessão D21`) | `effects-runtime.test.ts` + `turn-lifecycle.test.ts` |
| A9 | **Cenário canônico do roadmap:** `"Ghoul ataca Baldo com 1 boon → acerta → 6 de dano → sangramento 2 turnos"` + tiques dos 2 turnos seguintes executam de ponta a ponta e emitem `"Baldo tomou 3 de dano, origem: sangramento"` | `engine/acceptance.test.ts` |
| A10 | Determinismo: repetir a mesma sequência de ações e turnos com a mesma semente (`createSeededRng`) produz estado final e log idênticos; gatilhos reativos (`on_damaged`) param em `MAX_TRIGGER_DEPTH = 3` | `engine/acceptance.test.ts` + `resolve-action.test.ts` |
| A11 | JSON Schemas Draft 2020-12 exportados em `docs/schemas/v1/*.schema.json` batem byte a byte com `buildContentJsonSchemas()` no `pnpm test` | `json-schema.test.ts` |
| A12 | Guia `docs/regras/guia-conteudo-ia.md` + `creature.schema.json` permitem gerar com uma IA uma criatura nova que passa de primeira em `validateAndDryRunCreature` | Validação prática na `S3-09` |
| A13 | `demo-campaign.json` é 100% original (zero conteúdo de livros de RPG), traz 4 classes, 4 criaturas, ≥ 10 itens nas 6 raridades e 1 battlemap com localidades/encontros, e passa em `dryRunCampaignSeed` | `demo-campaign.test.ts` + revisão humana |
| A14 | `pnpm check` (Biome, `tsc --noEmit`, Vitest, builds), `check-no-sensitive.sh` e `docker build` verdes, sem tocar em arquivos de `apps/*`, `packages/shared`, `infra/` ou `.github/` | Gates do CI verdes em todos os PRs |

### 10.2 Riscos
| ID | Risco | Mitigação |
|---|---|---|
| R01 | Dupla negação ou soma indevida de dados em boons/banes (`1d20 - 1 bane` virando `+1d6` ou `2 boons` somando `2d6`) | Proibir `- N boon/bane` na gramática com erro dedicado e acumular todas as fontes num único pool antes de rolar `max(\|net\|d6)` |
| R02 | Erro *off-by-one* na duração de efeitos (efeito de 2 turnos ticando 1 ou 3 vezes, ou buff de 1 turno sumindo no mesmo turno em que foi usado) | Decrementar `remainingTurns` sempre após `on_turn_end` e tratar `appliedDuringOwnTurn`, com testes cobrindo `on_turn_start`, `on_turn_end` e self-buffs |
| R03 | Loop infinito entre dois efeitos reativos `on_damaged` (espinhos × escudo de brasa) | Contador `triggerDepth` no contexto de execução com corte seguro em `MAX_TRIGGER_DEPTH = 3` e teste dedicado |
| R04 | Fórmulas inválidas ou referenciando `@atributo_inexistente` passarem pelo JSON Schema estático | `FormulaStringSchema` valida a AST já no Zod e o validador `dryRun*` confere todos os `@paths` contra o ruleset e simula a execução |
| R05 | Falso positivo no `.github/scripts/check-no-sensitive.sh` se algum arquivo escrever `1d20+` colado em `@custom.stat` (sem espaço antes de `@` + ponto) | `@bindings` canônicos planos sem ponto (`@agility`, `@agility_score`); sempre usar espaços em torno de operadores e testar `check-no-sensitive.sh` antes de cada push |
| R06 | Conflito de merge com a S1 ou S2 rodando em paralelo | Dependência estritamente unidirecional `@searud/rules → @searud/shared`; nenhum arquivo de `packages/shared`, `apps/web` ou `apps/server` é editado na S3 |
| R07 | Contaminação acidental por texto ou stat block proprietário de livro na `demo-campaign.json` ou nos testes | Criar nomes, textos, números e poderes 100% originais ancorados na bíblia de arte do Searud (*Vila de Valgris*) e revisar no PR `S3-08` |
| R08 | `erasableSyntaxOnly` ou `noUncheckedIndexedAccess` quebrar `pnpm typecheck` ou Biome (`noNonNullAssertion`) | Proibir `enum` e operador `!` nas regras das tarefas; rodar `pnpm check` completo em toda branch |

---

## Apêndice A · Decisões propostas (para aprovação do dono)

| ID | Tema | Proposta | Justificativa |
|---|---|---|---|
| S3 DP-01 | Idioma do JSON de Conteúdo e das primitivas | Chaves em inglês `camelCase`, discriminadores/atributos/gatilhos/tags em inglês `snake_case`, e textos humanos + log formatado em português do Brasil | Coerente com `fundação D17`, `@searud/shared` e `RARITY_IDS`; elimina tradução entre JSON e TypeScript e aumenta precisão de geração por IA |
| S3 DP-02 | Parser da gramática de fórmulas | Lexer linear `O(n)` + parser recursivo descendente próprio em TypeScript puro (sem Peggy nem Chevrotain) | Zero dependências novas, zero codegen, zero peso extra no bundle web e 100% seguro sob CSP `script-src 'self'` |
| S3 DP-03 | Limites anti-DoS e sintaxe de boons/banes | `512` chars, profundidade `16`, `128` nós, `100` dados/termo, `200` dados/avaliação, `100.000` faces, bloqueio de `__proto__` e erro explícito em `- N boon/bane` | Cobre `1d10000` (`sessão D3`) bloqueando abuso de CPU/memória, *prototype pollution* e dupla negação em banes |
| S3 DP-04 | Tique e decremento de duração dos efeitos | Cada gatilho declara seu evento (`on_turn_start` ou `on_turn_end`; sangramento usa `on_turn_end`) e `remainingTurns` decrementa no fim do turno do portador após `on_turn_end` (com `appliedDuringOwnTurn`) | Garante que todo efeito de `N` turnos dure `N` turnos completos e tique exatamente `N` vezes sem *off-by-one* |
| S3 DP-05 | Semântica de `@<atributo>` no SotDL | `@strength`/`@agility`/`@intellect`/`@will` retornam o modificador (`score - 10`); `@<attr>_score` retorna o valor bruto | Faz `1d20 + @agility` funcionar diretamente como o mestre escreve (`mestre D14`) mantendo acesso ao valor bruto para Defesa |
| S3 DP-06 | Vida na ficha (`hp: { current, max }`) | Contador decrescente de vida atual (`max` → `0`) em vez de contador crescente de dano acumulado | Isomorfo à mecânica de saúde do SotDL e conecta sem conversão aos componentes `Bar` e `Orb` da I2 |
| S3 DP-07 | Limiar de sucesso no SotDL | Ataque acerta com `total >= estatísticaAlvo`; teste sem oposição (*challenge*) passa com `total >= 10` (configurável por ação) | Regra mecânica padrão, determinística e parametrizável pelo mestre por ação |
| S3 DP-08 | Ordem FIFO e teto de recursão de gatilhos | Instâncias disparam em ordem de `appliedSeq` (FIFO); reações encadeadas (`on_damaged`) cortam em `MAX_TRIGGER_DEPTH = 3` | Garante replay 100% determinístico e impede loop infinito entre efeitos reativos |
| S3 DP-09 | Fronteira `@searud/rules` × `@searud/shared` | Schemas Zod de Conteúdo e Regras ficam em `@searud/rules`, importando `z` e ajustes de campanha de `@searud/shared` | Evita ciclo `@searud/shared ⇄ @searud/rules` (fórmulas validam via parser) e zera conflitos com a S2 em paralelo |
| S3 DP-10 | Imutabilidade sem `immer` na S3 | Atualizações de estado por cópia estrutural tipada pura em TypeScript, sem instalar `immer` | O desfazer da sessão já é evento compensatório no log do servidor (S2); evita dependência extra no bundle |
| S3 DP-11 | Formato do log e exibição da "conta" | `RuleLogEntry` guarda sempre `breakdown` + `origin`; `formatRuleLogEntryPtBr` emite `"Baldo tomou 3 de dano, origem: sangramento"` e exibe a conta nos ataques por padrão (`showRollMath = true`) | Cumpre `mestre D16` e responde à dúvida sobre mostrar a conta sem acoplar o motor à interface |
| S3 DP-12 | JSON Schema Draft 2020-12 vigiado por teste | Exportar `docs/schemas/v1/*.schema.json` via `z.toJSONSchema` e validar sincronia byte a byte em `json-schema.test.ts` no `pnpm test` | Mantém documentação sempre sincronizada sem criar scripts novos no `package.json` raiz nem tocar em `.github/` |
| S3 DP-13 | Modelo `ItemDefinition` × instância e `tags` | Separar definição de catálogo/biblioteca da instância na bolsa/loadout, e incluir `tags: TagId[]` em ações, itens, efeitos e criaturas | Resolve de forma limpa o recálculo de loadout (S4), consumo na bolsa (S6) e bônus automáticos por tag (`combate D5`) |
| S3 DP-14 | Campanha de demonstração 100% original | Seed *"Cinzas de Valgris"* baseada na imagem-mestre e na bíblia de arte (4 classes, 4 criaturas, ≥ 10 itens nas 6 raridades, efeitos e 1 battlemap `24×14` com localidades e tabelas `1d6`) | Destrava S4 a S8 com dados ricos e testados sem violar a proibição de conteúdo de livros no repo público |
