# Spec P2 · CLAUDE.md e AGENTS.md
Status: aprovada em 2026-12-12 · executor: agente Sonnet (esforço máximo)

## Objetivo
Criar as instruções que todo agente de IA (Claude Code, Codex, Cursor etc.) lê ao trabalhar no repo do Searud, para que qualquer sessão futura, do dono ou dos amigos, comece alinhada com os princípios e convenções do projeto.

## Entregas
- `AGENTS.md` na raiz: o conteúdo principal, neutro de ferramenta.
- `CLAUDE.md` na raiz: começa importando o `AGENTS.md` (linha `@AGENTS.md`) e acrescenta só o que é específico do Claude Code (ex.: a skill `grill-me` em `.claude/skills/grill-me/SKILL.md`).
- Ambos em português do Brasil com acentuação correta. Juntos, de preferência abaixo de 180 linhas: são lidos a cada sessão, então cada linha precisa valer.

## Fontes (ler por completo)
- `.specs/fundacao/grill.md`, `.specs/fundacao/stack.md`, `.specs/roadmap.md`
- `.specs/produto/grill.md`, `.specs/mestre/grill.md`, `.specs/dominio/grill.md`
- `.specs/exploracao/grill.md`, `.specs/personagem/grill.md`, `.specs/sessao-ao-vivo/grill.md`, `.specs/combate/grill.md`
- `.claude/skills/grill-me/SKILL.md`
- `docs/arte/moodboard-v0.md`

Caminhos relativos a `C:\Users\Windows\Desktop\prj-rpg-mesa\`. Decisões revogadas (riscadas ou "revoga a Dx") não valem.

## Conteúdo obrigatório do AGENTS.md
1. **O que é o Searud**, em 3 frases, e o **estado atual**: fase de planejamento, ainda sem código; a primeira sprint de código é a S0 (`.specs/roadmap.md`).
2. **Mapa do repo:** `docs/` (visão, arte), `.specs/` (logs de grill por tema, specs de sprint, roadmap), e a estrutura **planejada** do monorepo (`apps/web`, `apps/server`, `packages/rules`, `packages/shared`, `packages/vision`, `infra/`), marcada como planejada.
3. **Princípios de produto** (inegociáveis):
   - não truncar o jogo: o sistema nunca impõe por mecânica o que é decisão de roleplay;
   - feedback dos amigos mestres tem precedência sobre preferências do dono;
   - ferramentas genéricas que servem para tudo, nada específico por tipo de lugar;
   - o mestre decide; o sistema sugere e automatiza a contabilidade.
4. **Princípios técnicos** (de `stack.md` e do parecer do Fable):
   - TypeScript em tudo; motor de regras compartilhado entre cliente e servidor;
   - estado autoritativo no servidor + log de eventos append-only; comando ≠ evento;
   - memória é cache: persistir antes de transmitir, `UNIQUE (session_id, seq)`, reidratação;
   - RNG e visibilidade só no servidor (o cliente nunca recebe o que o jogador não pode ver);
   - motor de regras com vocabulário fechado de primitivas; fórmulas como AST, sem `eval`;
   - sem deploy durante sessão ao vivo; sem over-engineering; custo sempre considerado.
5. **Segurança e repo público** (regras duras):
   - nunca commitar e-mails da whitelist, segredos, `*.tfvars`, IDs de faturamento, assets de terceiros, conteúdo de livros de RPG (stat blocks, textos), dados exportados do Spine;
   - CI: nunca `pull_request_target` com checkout do código do PR; actions fixadas por SHA; GitHub Actions → GCP só via Workload Identity Federation (chave de service account é proibida pela org);
   - artefatos locais de ferramentas (ex.: `.playwright-mcp/`) não vão para o repo.
6. **Convenções:** código em inglês (identificadores, commits, branches); documentação em português (`docs/`, `.specs/`, PRs). Conventional Commits em inglês. Os comandos de build, teste e lint ainda não existem: deixar uma seção "Comandos" marcada como "a definir na S0".
7. **Fluxo de trabalho:** plano → spec em arquivo → agente executando. Nenhum agente roda sem plano aprovado e spec escrita. Decisões novas são registradas no `grill.md` do tema, com número, e revogações são explícitas.
8. **Visual:** a imagem-mestre (`docs/arte/moodboard/v1-cena-gemini.png`) define o estilo; itens realistas e low fantasy (raridade só na interface); prompts de imagem nunca citam jogos pelo nome; a bíblia de arte fica em `docs/arte/` (em escrita).
9. **Onde está cada coisa:** tabela curta "preciso de X → leia Y".

## Conteúdo do CLAUDE.md
- `@AGENTS.md` na primeira linha.
- Quando usar a skill `grill-me` (rodadas curtas no planejamento; não o tempo todo).
- Responder ao usuário em português do Brasil com acentuação correta.

## Critérios de aceite
- Nenhuma regra contradiz os logs vigentes.
- Um agente novo, lendo só esses arquivos, sabe o que não pode fazer (segurança), como decidir (princípios) e onde procurar (mapa).
- Nada de instruções genéricas que qualquer projeto teria ("escreva código limpo"). Só o que é específico do Searud.

## Restrições
- Criar só `AGENTS.md` e `CLAUDE.md` na raiz. Não editar outros arquivos. Não rodar comandos que alterem nada.
- Não incluir e-mails, IDs de faturamento nem outros dados pessoais.

## Relatório final do agente
Os caminhos, a contagem de linhas de cada arquivo e qualquer ponto em que os logs eram ambíguos e exigiram escolha.
