# Searud · Instruções para agentes de IA

Vale para qualquer agente (Claude Code, Codex, Cursor etc.). É um resumo operacional: a fonte da verdade são os logs vigentes em `.specs/`; antes de mexer num tema, ler o log dele (tabela no fim). Se este arquivo divergir de um log, vale o log mais recente; avisar o dono do projeto.

## O que é o Searud
Searud é um VTT (mesa virtual de RPG) web para o grupo de amigos do dono, começando por Shadow of the Demon Lord (SotDL), e é single-tenant: uma instância, um grupo.
O diferencial não é o tabuleiro, e sim o motor de regras: o mestre escreve as regras como dados, e o sistema aplica efeitos e rolagens, cita a origem no log e guia o jogador, para o mestre gastar a sessão em ambientação e NPCs.
São três camadas, **Motor** (nosso, genérico) · **Regras** (o mestre escolhe: SotDL ou Livre, esta sem automação de regras) · **Conteúdo** (100% do mestre), com cara de jogo dark fantasy em 2D, não de app.

**Estado atual:** **I1** (bíblia de arte, 2026-12-13), **I2** (marca e design system, 2026-12-14) e **S1** (telas iniciais, 2026-12-22) estão **concluídas e aprovadas em produção** (`https://searud.vhmac.com`). O app já conta com a tela inicial em 4 camadas com parallax, `/design-system`, `/opcoes` (com qualidade gráfica imediata), `/campanhas`, `/campanhas/nova`, `/campanhas/$campaignId` (próxima sessão agendada, ajustes de Regras, convites por e-mail e link compartilhável, sair preservando vínculo), `/notificacoes` e `/convite/$code`. A sprint **S0** (fundação técnica: monorepo, Terraform, CI/CD e login com Google) segue apenas aguardando fechamento formal (`.specs/sprint-00/tarefas.md`, S0-19). Próximas sprints aprovadas para início: **S2** (núcleo de tempo real e antessala) e **S3** (motor de regras I). Ordem das sprints em `.specs/roadmap.md`.

Onde ficam as coisas de UI e arte (I2/S1): tokens em `apps/web/src/styles/tokens.css`; componentes em `apps/web/src/components/ui/`; imagens otimizadas e `provenance.json` em `apps/web/src/assets/`; a página `/design-system` (pública) em `apps/web/src/design-system/`; o pipeline de imagem em `tools/art/build_ui_assets.py` e o runbook de arte em `docs/runbooks/art-assets.md`.

## Mapa do repo
Documentação e memória do projeto:
- `docs/`: visão do produto (`visao.md`), arte (`arte/`: imagem-mestre, moodboards, bíblia de arte `biblia-v1.md`) e a pesquisa de mercado de VTTs (contexto, não é decisão).
- `.specs/`: memória do projeto. Um log de decisões por tema (`<tema>/grill.md`), `fundacao/stack.md`, `roadmap.md`, `planejamento/` (specs dos pacotes de planejamento) e, a partir da S0, `sprint-XX/` (spec e tarefas de cada sprint).
- `.claude/skills/`: skills do Claude Code. A `grill-me` também define o formato dos logs.
- `docs/adr/` (decisões de arquitetura) e `docs/runbooks/` (como operar: Terraform, banco, deploy, assets de arte).

Estrutura do monorepo (criada na S0; o conteúdo de cada pacote cresce sprint a sprint):
```text
apps/web         SPA: React 19 + Vite; HUD em DOM, mapa em PixiJS
apps/server      Fastify 5 + WebSocket próprio
packages/rules   motor de regras (fórmulas → AST, efeitos, gatilhos)
packages/shared  protocolo (comandos e eventos) e schemas Zod do Conteúdo
packages/vision  visão e névoa, código compartilhado entre cliente e servidor
infra/           Terraform (GCP, tudo em `us-central1`)
tools/art        pipeline de imagem (Python + Pillow), rodado localmente, fora do `package.json` e do CI
```
`.github/` tem CODEOWNERS, template de PR e os workflows de CI (gates, CodeQL, revisão de dependências) e de deploy.

## Princípios de produto (inegociáveis)
- **Não truncar o jogo.** O sistema nunca impõe por mecânica o que é decisão de roleplay: se o grupo fica junto ou se separa, a ordem em que os jogadores agem, a rota, o que o mestre põe na cena. Nada de forçar caminho (exploração D10, sessão D8, mestre D4).
- **Feedback dos amigos mestres tem precedência** sobre as preferências do dono, que é jogador e nunca mestrou. Foi assim que o grid hexagonal virou quadrado (sessão D22).
- **Ferramentas genéricas, que servem para tudo.** Nada de mecânica específica por tipo de lugar (casa, torre, caverna): um mecanismo só, como a tabela de encontros atrelada à localidade (mestre D7, D8).
- **O mestre decide; o sistema sugere e automatiza a contabilidade** (efeitos, contadores, cálculos), sempre com a origem no log: "Baldo tomou 3 de dano, origem: sangramento". Um encontro, por exemplo, só é rolado e só vale quando o mestre manda (mestre D6, D10, D13).

## Princípios técnicos (`.specs/fundacao/stack.md` e parecer técnico)
- **TypeScript em tudo** (Node 26, pnpm workspaces). O motor de regras (`packages/rules`) é compartilhado entre cliente e servidor.
- **Estado autoritativo no servidor + log de eventos append-only** (não é event sourcing puro). Tudo o que acontece na sessão é evento. **Comando ≠ evento**: o cliente envia comandos; o servidor valida e emite eventos numerados (`seq`), persistentes ou efêmeros (cursor, régua). O log nunca é editado: desfazer é um evento compensatório. UI otimista no cliente.
- **A memória é cache, nunca a verdade.** Persistir no Postgres **antes** de transmitir; `UNIQUE (session_id, seq)` garante um único escritor; ao subir, reidratar por snapshot + eventos (o Cloud Run pode matar a instância a qualquer momento).
- **RNG e visibilidade só no servidor.** O evento já carrega o resultado (o dado na tela só anima até ele). O cliente nunca recebe o que o jogador não pode ver (token oculto, rolagem secreta, o que está sob névoa): o servidor filtra por jogador antes de enviar.
- **Motor de regras com vocabulário fechado:** efeitos, gatilhos e alvos são uma união discriminada de primitivas. Fórmulas são strings convertidas em **AST** por gramática própria, **sem `eval`**. A IA gera JSON dentro desse vocabulário, validado com Zod e testado a seco antes de salvar; o endpoint é só do mestre, com limite de taxa e teto de gasto.
- **Sem deploy durante sessão ao vivo** (o workflow de deploy checa e aborta).
- **Sem over-engineering**, no código e no que se provisiona. "Escalável" é arquitetura bem pensada, não volume. **Custo sempre considerado**: meta ~US$ 0–3/mês, tudo em `us-central1` (faixa Always Free).
- **Stack aprovada** (fundação D12, D13, D15): React 19 + Vite (sem Next.js), PixiJS 8 imperativo, Fastify 5 + WebSocket próprio, Postgres 17 + Drizzle numa VM e2-micro (não Cloud SQL), Zod 4, Terraform. Trocar uma peça exige decisão registrada.

## Segurança e repo público (regras duras)
O repo é **público**: tudo o que entra nele, inclusive `.specs/` e `docs/`, é público. Na dúvida, não commitar e perguntar. **Nunca commitar:**
- e-mails da whitelist (ela vive no banco, fora do repo) nem de pessoas; em testes e exemplos, usar endereços fictícios em `example.com`;
- segredos, `*.tfvars` (só `*.tfvars.example`), IDs de faturamento e de organização;
- assets de terceiros: o projeto é interno e não comercial e pode usá-los, mas só fora do repo público, num bucket da instância, carregados em tempo de execução (produto D17); sem repetir avisos de licença;
- conteúdo de livros de RPG (stat blocks, textos, imagens): o repo guarda só mecânica; o Conteúdo fica no banco, cadastrado pelo grupo. Vale também para seeds e fixtures de teste;
- dados exportados do Spine;
- artefatos locais de ferramentas, como `.playwright-mcp/` (vai no `.gitignore`).

**CI/CD e infra:**
- nunca `pull_request_target` com checkout do código do PR; actions fixadas por SHA; `permissions` mínimas por job;
- GitHub Actions → GCP **só via Workload Identity Federation**, restrito ao repo e à `main`. A org proíbe chave de service account: nunca criar nem commitar uma;
- todo PR passa pelos gates (lint, typecheck, testes, build, CodeQL, dependency review); gate vermelho bloqueia o PR, e não se desativa nem se contorna gate. Merge na `main` publica em produção (fundação D6, D7);
- infra só por Terraform e deploy só pelo CI (fundação D7, D12): nada de recurso criado à mão, `terraform apply` ou deploy manual sem pedido do dono. `.github/` e `infra/` terão CODEOWNERS (o dono).

## Convenções
- **Código em inglês**: identificadores, commits e branches. **Documentação em português do Brasil**, com acentuação correta: `docs/`, `.specs/`, PRs e estes arquivos (fundação D17).
- **Conventional Commits em inglês**, por exemplo `feat(rules): add bleeding effect primitive`.
- O idioma das chaves do JSON de Conteúdo e dos nomes das primitivas do motor (em `stack.md` aparecem em português, como `modificar_atributo`) **ainda não foi decidido**: nasce com a ADR e os schemas da S3. Até lá, identificadores de código em inglês.

## Comandos
Pré-requisitos: **Node 26.15.0** (`.nvmrc`) e **pnpm 12.29.0** (`corepack enable` ou `npm install -g pnpm@12.29.0`; o campo `packageManager` fixa a versão). O Docker só é preciso para o Postgres local. Os scripts rodam no Windows (Git Bash) e no Linux, então **sem bash-ismos** no `package.json`; não se inventam scripts além destes.

| Comando | O que faz |
|---|---|
| `pnpm install` | instala as dependências (versões exatas). Em clone novo e no CI: `pnpm install --frozen-lockfile` |
| `pnpm dev` | sobe o Vite (`localhost:5173`) e o servidor (`8080`) em paralelo; o servidor lê o `.env` da raiz (`cp .env.example .env`) |
| `pnpm build` | gera `apps/web/dist` e `apps/server/dist` |
| `pnpm test` | roda todos os projetos do Vitest; `pnpm test:watch` fica em modo contínuo |
| `pnpm lint` · `pnpm lint:fix` | Biome: checa (ou corrige) o **código**; não mexe em Markdown, YAML, HTML nem SQL |
| `pnpm typecheck` | `tsc --noEmit` em cada pacote (TypeScript estrito) |
| `pnpm check` | `lint` + `typecheck` + `test` + `build`: **rodar antes de abrir PR** |
| `pnpm db:up` · `pnpm db:down` | sobe e derruba o Postgres 17.12 do `docker-compose.yml` (só desenvolvimento) |

Para um pacote só: `pnpm --filter @searud/server <script>`. Previstos, ainda não instalados: fast-check ("replay do log = mesmo estado") e Playwright só como teste de fumaça.

## Fluxo de trabalho
- **Plano → spec em arquivo → agente executando.** Nenhum agente roda sem plano aprovado e spec escrita (fundação D18). Cada sprint vira `.specs/sprint-XX/` (spec e tarefas) antes de começar, e cada tarefa vira um PR revisável. Antes de abrir o PR, a branch passa por uma **revisão independente** (fundação D25): o agente executor faz push e para; o PR só é aberto depois da revisão.
- **Decisões novas** vão para o `grill.md` do tema, com número e estado: `- **D12** · decisão · motivo · firme` (ou `provisória`). Os números são por tema: cite "mestre D6". **Revogar é explícito:** riscar a antiga (`~~`) e apontar a nova ("revoga a D14"); nunca apagar nem reescrever em silêncio.
- **Nos logs, decisão riscada ou "revoga a Dx" não vale.** Eles guardam o histórico, então há itens mortos que parecem vivos. Os mais traiçoeiros:
  - grid hexagonal e câmera 3/4 → hoje **top-down com grid quadrado** (exploração D24, sessão D22);
  - mapa HD-2D, montado por peças e interiores procedurais → **estacionados**; hoje **o mapa é uma imagem** enviada pelo mestre (exploração D26, mestre D17);
  - personagem em 3D → **ilustração 2D por classe, animada por recorte** (personagem D6);
  - rolagem periódica automática de encontros → **o mestre decide quando rolar** (mestre D6);
  - Cloud SQL em São Paulo → **Postgres numa VM e2-micro em `us-central1`** (fundação D15).
- **"Em aberto" e "Estacionamento" não são plano nem decisão.** Se os logs não decidem algo, não inventar: marcar como **"decisão proposta"**, justificar em uma linha e listar no relatório final.

## Visual
- A **imagem-mestre** (`docs/arte/moodboard/v1-cena-gemini.png`) define o **estilo**: traço de tinta grosso, dark fantasy e low fantasy pesado, toque cartunesco, silhueta clara. Não define o formato: ela mostra câmera 3/4 e hexágonos, ambos revogados; o mapa é top-down com grid quadrado (exploração D23, D24). Os prompts de cena de `moodboard-v0*.md` ainda pedem hexágonos: não reutilizar como estão.
- Tudo é 2D por ora (produto D4): o 3D saiu do plano (personagem D6) e o HD-2D está estacionado (exploração D26). Personagem é ilustração por classe, pintada em partes e animada por recorte.
- Itens **realistas e low fantasy**: uma espada encantada existe, uma espada de lava não. A raridade (6 níveis) aparece no trabalho, no material, na idade e na história do item; **a cor de raridade vive só na interface** (nome do tooltip e anel do slot), nunca na arte do objeto (domínio D17, D18). Na interface a raridade **nunca é só cor**: o tooltip a escreve por extenso e o slot cheio mostra de 0 a 5 marcas (produto D26).
- Interface com **cara de jogo, não de app** (o primeiro protótipo ficou cru e desalinhado): pele dark fantasy "inferno forjado" (ferro enegrecido, couro, runas em brasa) sobre esqueleto de RPG clássico (hotbar, tooltip, painel de personagem, inventário), com muita animação (produto D10, D11; sessão D13). A base está pronta (I2, produto D24 a D29): fontes **Pirata One** (títulos) e **Crimson Pro** (textos e números), tokens, componentes em 9-slice e a página `/design-system`, que é a documentação viva.
- **Como mexer na interface:** cor, fonte, espaçamento e movimento só por **tokens semânticos** (`styles/tokens.css`; cor primitiva fora dele quebra o teste). Componente novo vai em `components/ui/` (CSS puro com prefixo `ui-` e variantes por `data-*`; sem CSS-in-JS nem `<style>` injetado, por causa da CSP) e entra na `/design-system`. Respeitar `prefers-reduced-motion` e o teclado (foco visível). **Imagem nova:** o bruto fica fora do git (`docs/arte/i2/`, `docs/arte/s1/`), a entrada vai no `provenance.json` e o script gera o WebP, dentro do orçamento de peso (exploração D30 a D32; passo a passo no runbook de arte).
- Quem gera as imagens são os modelos do dono (Gemini, ChatGPT); o agente escreve a direção de arte e os **prompts em inglês, anexando a imagem-mestre, sem nunca citar jogos pelo nome**. Referências a outros jogos são internas: nada de tagline ou marca com nome de jogo (produto D12). A bíblia de arte fica em `docs/arte/` (`biblia-v1.md`). As imagens geradas pelo dono ficam no repo público (exploração D28, D29), como WebP otimizado e com proveniência em `provenance.json`; PNG e JPEG brutos nunca entram no git.

## Onde está cada coisa
| Preciso de… | Leia |
|---|---|
| Pitch, jornada e telas, nome e marca | `.specs/produto/grill.md` (e `docs/visao.md`) |
| Ordem e escopo das sprints | `.specs/roadmap.md`, `.specs/sprint-XX/` |
| Stack, versões, custo | `.specs/fundacao/stack.md` |
| Infra, CI/CD, login, região, domínio | `.specs/fundacao/grill.md` |
| Campanha, sessão, biblioteca, raridade | `.specs/dominio/grill.md` |
| Turnos, dados, efeitos, desfazer | `.specs/sessao-ao-vivo/grill.md` |
| Mapa, grid, névoa, interações | `.specs/exploracao/grill.md` |
| Combate | `.specs/combate/grill.md` |
| Classe, loadout, aparência do personagem | `.specs/personagem/grill.md` |
| Encontros, regras ao vivo, IA, feedback dos mestres | `.specs/mestre/grill.md` |
| Estilo visual e prompts de arte | `docs/arte/` (imagem-mestre; `biblia-v1.md`) |
| Marca, tokens, fontes, componentes, raridade e tela inicial | `.specs/produto/grill.md` (D23 a D31), `.specs/sprint-i2/`, `.specs/sprint-01/`, a página `/design-system` |
| Pipeline de imagem, proveniência e orçamento de peso | `.specs/exploracao/grill.md` (D28 a D32), `docs/runbooks/art-assets.md` |
| Formato dos logs e como grelhar | `.claude/skills/grill-me/SKILL.md` |
| Contexto de mercado (VTTs, SotDL) | `docs/VTTs e Ferramentas de Mestre em 2026_...md` (pesquisa, não é decisão) |
