# 0007. Vocabulário fechado do motor de regras, idioma do Conteúdo e parser de fórmulas

- **Status:** proposta
- **Data:** 2026-12-22

## Contexto

O diferencial do Searud é o motor de regras declarativo (`@searud/rules`), compartilhado entre servidor (autoritativo) e cliente (UI otimista e prévia de ficha), organizado em três camadas: **Motor**, **Regras** (`SotDL` e `Livre`) e **Conteúdo** (100% do mestre; produto D5 a D8). O mestre escreve regras como dados — manualmente ou assistido por IA — e o motor aplica efeitos, modificadores e rolagens, citando sempre a origem no log (mestre D12 a D16; combate D5 e D6; sessão D2, D3 e D21).

O desenho precisa obedecer a restrições duras já firmadas no projeto:

- **Segurança e CSP:** nenhum código dinâmico (`eval`, `new Function` ou `Function(`) pode existir no motor; o navegador roda sob `script-src 'self'`, e toda validação Zod precisa operar com `jitless: true` (`stack.md`, princípio 3).
- **Determinismo e pureza:** o gerador de números aleatórios vive no servidor (`stack.md`, princípio 4); o motor recebe o RNG injetado, não chama `Math.random()` e não faz I/O, garantindo o mesmo resultado no cliente e no servidor.
- **Simplicidade e repo público:** sem *over-engineering* nem dependências pesadas sem necessidade (fundação D8), e sem conteúdo de livros de RPG no repositório público.

Ao iniciar a sprint S3, três escolhas estavam explicitamente em aberto: (1) formalizar o vocabulário fechado de primitivas e o fluxo de validação a seco; (2) definir o idioma das chaves do JSON de Conteúdo e dos nomes das primitivas (em aberto no `AGENTS.md`, já que `stack.md` trazia exemplos ilustrativos em português); e (3) decidir entre um gerador de parser (Peggy ou Chevrotain, marcados com dúvida em `stack.md`) ou um parser próprio em TypeScript, bem como a fronteira de pacotes entre `@searud/rules` e `@searud/shared`.

## Decisão

1. **Vocabulário fechado de primitivas.** Efeitos atômicos (`deal_damage`, `heal`, `apply_effect`, `remove_effect`), modificadores passivos (`modify_stat`, `grant_boon`, `grant_bane`, `bonus_damage`), eventos de gatilho (`on_apply`, `on_turn_start`, `on_turn_end`, `on_hit`, `on_miss`, `on_damaged`, `on_expire`), seletores de alvo (`self`, `target`, `attacker`, `multiple`, `area`) e modos de resolução de ação (`attack`, `challenge`, `automatic`) são uniões discriminadas fechadas validadas com Zod 4 (`z.discriminatedUnion('kind', [...])` e `z.strictObject(...)`). Nem o mestre nem a IA fornecem código executável: toda regra nova é composição declarativa dessas primitivas combinadas com fórmulas de texto convertidas em AST.
2. **Idioma do JSON de Conteúdo e das primitivas (`S3 DP-01`).**
   - **Chaves estruturais JSON** em inglês `camelCase` (`durationTurns`, `attackAttribute`, `damageType`, `visualModel`, `defaultDurationTurns`).
   - **Discriminadores `kind`, enums, gatilhos, slugs de atributo, raridades e tags** em inglês `snake_case` (`deal_damage`, `apply_effect`, `modify_stat`, `grant_boon`, `grant_bane`, `on_turn_end`, `on_damaged`, `@agility`, `@agility_score`, `@defense`, `common`..`mythic`, `bleeding`).
   - **Textos voltados a pessoas** (`name`, `description`, `origin.label`) e **toda saída formatada do log** (`"Baldo tomou 3 de dano, origem: sangramento"`) em português do Brasil, com acentuação correta.
3. **Parser recursivo descendente próprio, sem dependências externas (`S3 DP-02`).** Fórmulas são analisadas por um lexer linear `O(n)` e um parser recursivo descendente escritos à mão em TypeScript puro em `packages/rules/src/formula/`, produzindo uma AST imutável com `SourceSpan` (`start`, `end`) para mensagens de erro precisas e futuro autocompletar. O parser aplica limites anti-DoS (comprimento máximo de `512` caracteres, profundidade máxima de `16`, `128` nós, `100` dados por termo, `200` dados por avaliação, `100.000` faces, até `8` argumentos por função), bloqueia segmentos de *prototype pollution* (`__proto__`, `prototype`, `constructor`) e rejeita explicitamente `- N boon`/`- N bane` para impedir dupla negação (`S3 DP-03`).
4. **Validação em camadas (Zod `jitless` + checagem semântica + teste a seco) e fronteira de pacotes (`S3 DP-09`).**
   - Todos os schemas de `@searud/rules` usam o `z` reexportado de `@searud/shared` (`z.config({ jitless: true })`), aplicam `z.strictObject(...)` para rejeitar chaves desconhecidas e validam a sintaxe de toda fórmula via `parseFormula` já dentro de `FormulaStringSchema`.
   - Antes de salvar qualquer Conteúdo (manual ou gerado por IA), o motor roda três camadas de validação: (a) validação de schema Zod estrito; (b) checagem semântica de `@bindings` e referências contra as Regras escolhidas (`sotdl` ou `free`); e (c) execução simulada (*dry-run*) determinística com `Rng` injetado (`createSeededRng`) e teto de recursão de gatilhos (`MAX_TRIGGER_DEPTH = 3`, `S3 DP-08`), devolvendo erros estruturados com `path`, `code`, `message` e `suggestion`.
   - Os schemas Zod de Conteúdo e Regras ficam em `@searud/rules` com dependência unidirecional `@searud/rules → @searud/shared`, evitando ciclo com `FormulaStringSchema`. Os JSON Schemas Draft 2020-12 são exportados com `z.toJSONSchema` para `docs/schemas/v1/` e mantidos sincronizados por teste automatizado no CI (`S3 DP-12`).

## Consequências

- **Segurança e CSP garantidas por construção:** não há `eval`, `Function(` nem código gerado em tempo de execução, e tanto o servidor quanto o navegador executam exatamente a mesma lógica.
- **Menos atrito no código e na geração com IA:** manter chaves e primitivas em inglês elimina tradução entre JSON e TypeScript, alinha o motor com `@searud/shared` (`sotdl`, `free`, `startingLevel`) e com `RARITY_IDS` (`common`..`mythic`), e reduz erros de acentuação/grafia em saídas estruturadas de LLMs, enquanto a experiência do jogador e do mestre segue 100% em português do Brasil.
- **Bundle enxuto e zero codegen:** o parser próprio não adiciona dependências de runtime ao cliente nem etapa de compilação de gramática ao monorepo.
- **Custo de manutenção consciente:** o vocabulário fechado impede expressar mecânicas fora das primitivas sem evoluir o motor (o que é intencional para segurança e previsibilidade); toda primitiva nova exige atualizar os schemas Zod, os testes *dry-run*, os JSON Schemas em `docs/schemas/v1/` e o guia de autoria com IA.
- **Gatilho para revisão:** caso no futuro o motor precise de uma linguagem de expressões muito mais ampla (condicionais aninhados, laços ou definições locais — hoje fora do escopo), reavaliar a escolha do parser manual.

## Alternativas consideradas

- **Chaves e primitivas em português** (`modificar_atributo`, `fim_de_turno`, `@agilidade`, como nos exemplos ilustrativos da `stack.md`): rejeitada. Divergiria da convenção de código em inglês (fundação D17), dos schemas já entregues em `@searud/shared` e das raridades de `apps/web`, exigindo conversão constante ou tipos híbridos e degradando a confiabilidade de geração estruturada por IAs.
- **Peggy ou Chevrotain** (marcados como dúvida em `stack.md`): rejeitados. Peggy requer geração prévia de código e introduz código gerado que exige cuidado extra com lint, tipos estritos e CSP; Chevrotain traz peso de runtime e complexidade desproporcionais para uma gramática aritmética compacta (~12 produções EBNF).
- **Motor baseado em script em sandbox (QuickJS/WASM, `vm` ou `eval` restrito):** rejeitado por superfície de risco, incompatibilidade com CSP `script-src 'self'` no cliente e *over-engineering* frente ao modelo declarativo (fundação D8; `stack.md`, princípio 3).
- **Manter os schemas de Conteúdo em `@searud/shared`:** rejeitado (`S3 DP-09`). Como `FormulaStringSchema` invoca `parseFormula` de `@searud/rules`, colocar os schemas em `@searud/shared` criaria dependência circular `@searud/shared ⇄ @searud/rules`.

## Fontes

- `.specs/fundacao/stack.md`: princípios técnicos nº 3 (vocabulário fechado, fórmulas → AST sem `eval`, validação Zod e teste a seco) e nº 4 (RNG só no servidor), e tabela da stack.
- `.specs/fundacao/grill.md`: fundação D8 (sem *over-engineering*), D13 (stack v2 aprovada), D17 (código em inglês, documentação em português do Brasil) e D18 (spec aprovada antes da execução).
- `.specs/produto/grill.md`: produto D5 a D8 (camadas Motor · Regras · Conteúdo; `SotDL` e `Livre`), D24 e D26 (raridades e interface em português do Brasil).
- `.specs/dominio/grill.md`: domínio D2, D4 a D6, D17 e D18 (blocos reutilizáveis em JSON e 6 raridades).
- `.specs/sessao-ao-vivo/grill.md`: sessão D2, D3 e D21 (efeitos com duração finita, instâncias independentes e dados de qualquer tamanho).
- `.specs/combate/grill.md`: combate D5 e D6 (modificadores automáticos e ordem acerto → dano).
- `.specs/mestre/grill.md`: mestre D12 a D16 (fórmulas com `@atributo`, efeitos automáticos e citação da origem no log).
- `.specs/sprint-03/spec.md`: seções 1.1, 1.3, 2, 3, 4, 7 e 8; decisões propostas `S3 DP-01`, `S3 DP-02`, `S3 DP-03`, `S3 DP-08`, `S3 DP-09` e `S3 DP-12`.
- [ADR 0001](0001-stack.md) (stack do Searud).
