# Tarefas da S0 · Fundação técnica

Status: **proposta para aprovação do dono** · Atualizado em: 2026-12-12 · Spec: `.specs/sprint-00/spec.md` (todas as seções citadas aqui são dela) · Origem: `.specs/planejamento/p5-spec-s0.md`

São **19 tarefas ordenadas**. Cada uma cabe em **um PR revisável** ou é um **passo manual do dono**, marcado **[manual]**. O objetivo é que um agente possa pegar, por exemplo, a `S0-03`, ler as seções que ela cita e executá-la sem fazer perguntas de arquitetura: o que os logs não decidiam está na spec como **decisão proposta (DP-nn)**, com justificativa. Nenhuma tarefa começa antes de o dono aprovar a spec (fundação D18).

## 1. Regras comuns (valem para toda tarefa)

1. **Ler antes de escrever:** `AGENTS.md`, `.specs/fundacao/stack.md`, as seções da spec citadas na tarefa e a seção 11 (riscos) quando a tarefa a menciona. A spec manda. Se faltar uma informação, **pare e pergunte ao dono num comentário do PR** em vez de inventar arquitetura; qualquer escolha que você precise fazer fora da spec entra no PR como "decisão proposta" com justificativa curta.
2. **Uma tarefa = um PR** (ou um passo manual). Branch a partir da `main` atualizada, no formato `feat/s0-NN-slug` (`chore/` ou `docs/` quando couber). Commits e título do PR em **Conventional Commits, em inglês** (`feat(server): ...`); descrição do PR e documentação em português, com o checklist do template. O agente executor faz push da branch, deixa a descrição do PR num arquivo `.pr-body-s0-NN.md` da própria worktree (sem commitar) e **não abre o PR nem faz merge**: a branch passa por uma revisão independente e depois a sessão principal abre o PR e faz o merge por *squash* (fundação D25).
3. **Antes de abrir o PR:** `pnpm check` (quando já existir código); em `infra/`, `terraform fmt -check -recursive` e `terraform validate` (com `init -backend=false`); `shellcheck` em todo script `.sh`. Depois que o CI existir, todos os gates precisam estar verdes.
4. **Agentes não executam comandos que alteram estado fora do repositório:** `terraform apply`, `terraform import`, `gcloud` que cria, altera ou apaga, `gh` que muda configuração do repositório, `git push` na `main`. Isso são passos **[manual]** do dono. Comandos somente de leitura (`gcloud ... describe/list`, `gh api` com GET) são permitidos quando a tarefa os cita.
5. **Nada sensível no repo** (público): e-mails de pessoas, ID de faturamento ou de organização, segredos, `*.tfvars`, conteúdo de livros de RPG, assets de terceiros, dados do Spine. Exemplos e testes usam `example.com` e `000000-000000-000000`. A guarda `check-no-sensitive.sh` (S0-03) bloqueia o óbvio, mas a responsabilidade é de quem escreve.
6. **Versões e SHAs:** usar exatamente os da spec (1.2 e 7.9). Reconferir o SHA de toda action com `gh api repos/<dono>/<repo>/git/ref/tags/<tag>` antes de commitar. Se `pnpm install` recusar uma versão por `minimumReleaseAge`, subir **patch ou minor da mesma linha** e anotar no PR; troca de major só com decisão do dono.
7. **Arquivos compartilhados** (seção 3.4): faça só a mudança da sua tarefa; quem entra depois no `main` faz `rebase` e resolve o conflito. O `pnpm-lock.yaml` nunca é resolvido à mão: refazer com `pnpm install`.
8. **Tarefa "pronta"** = critérios de "Pronto quando" cumpridos, gates verdes, docs ou runbook da tarefa escritos, nenhum `TODO` sem tarefa correspondente e o PR descrito. Defeito achado em tarefa anterior vira PR separado.
9. **Tarefas com `apply`:** o dono aplica **depois do merge, a partir da `main` atualizada** (`git pull`), nunca de uma branch de PR. Se o `apply` falhar, a correção vem em novo PR pequeno.
10. **Registro:** ao fim de cada tarefa **[manual]**, o dono anota na descrição do PR seguinte (ou num comentário) o que fez e o que decidiu, **sem IDs nem segredos**.

## 2. Visão geral

Porte: P = pequeno, M = médio, G = grande (referência de revisão, não de prazo).

| ID | Título | Quem | Porte | Depende de |
|---|---|---|---|---|
| S0-01 | **[manual]** Criar o repositório e importar o planejamento | dono | P | nada |
| S0-02 | Esqueleto do monorepo, ferramentas e contratos compartilhados | agente | G | S0-01 |
| S0-03 | CI: workflow `checks` e guarda anti-vazamento | agente | M | S0-02 |
| S0-04 | Arquivos do repositório: CODEOWNERS, template de PR, README, CONTRIBUTING e ADRs | agente | M | S0-02 |
| S0-05 | Segurança no CI: CodeQL, dependency review e Dependabot | agente | P | S0-02 |
| S0-06 | Terraform I: esqueleto, estado remoto e APIs (**[manual]** bootstrap e `apply`) | agente + dono | M | S0-03 |
| S0-07 | Terraform II: rede, Artifact Registry, segredos e service accounts (**[manual]** `apply`) | agente + dono | M | S0-06 |
| S0-08 | Terraform III: VM do Postgres, cloud-init e backups (**[manual]** `apply` e validação) | agente + dono | G | S0-07 |
| S0-09 | **[manual]** OAuth: tela de consentimento, cliente e segredos | dono | P | S0-07 |
| S0-10 | Terraform IV: Cloud Run, domínio, WIF, SA de deploy e orçamento (**[manual]** `apply`) | agente + dono | G | S0-07, S0-09 |
| S0-11 | GitHub: script de configuração e rulesets (**[manual]** executar) | agente + dono | M | S0-03, S0-04, S0-05, S0-06 |
| S0-12 | Servidor: núcleo (Fastify, config, logs, banco, migrações, `/healthz`, `/readyz`, SPA estático) | agente | G | S0-02 |
| S0-13 | Servidor: login Google, sessões e proteção CSRF | agente | G | S0-12 |
| S0-14 | Servidor: CLI da whitelist, `/internal/live-sessions` e `/ws` de diagnóstico | agente | M | S0-13 |
| S0-15 | Web: SPA mínimo (login, "Olá", conexão) | agente | M | S0-02 |
| S0-16 | Dockerfile, build da imagem no CI e runbook de desenvolvimento | agente | M | S0-12, S0-15 |
| S0-17 | Workflow de deploy, trava de sessão ao vivo e runbook de deploy | agente | G | S0-14, S0-16 |
| S0-18 | **[manual]** Primeiro deploy e ligar o probe | dono | M | S0-08, S0-10, S0-11, S0-17 |
| S0-19 | **[manual]** Aceite e fechamento da S0 | dono (com um amigo) | M | S0-18 |

## 3. Ordem e paralelismo

### 3.1 Dependências

```text
Repositório e CI   S0-01 ► S0-02 ► { S0-03 , S0-04 , S0-05 } ─────────────────────────► S0-11 ─┐
Infraestrutura                      S0-03 ► S0-06 ► S0-07 ► { S0-08 , S0-09 } ► S0-10 ───────┤
Servidor                            S0-02 ► S0-12 ► S0-13 ► S0-14 ──────────────► S0-17 ─────┼► S0-18 ► S0-19
Web e imagem                        S0-02 ► S0-15 ► S0-16 ──────────────────────► S0-17 ─────┘
```
A tabela da seção 2 é a fonte; o desenho resume. Além do que ele mostra: S0-06 também alimenta S0-11 (precisa do job `terraform`); S0-16 também espera S0-12; S0-10 só é **aplicada** depois da S0-08; S0-18 espera S0-08, S0-10, S0-11 e S0-17.

### 3.2 Ondas (o que pode andar junto)

| Onda | Tarefas | Observação |
|---|---|---|
| 1 | S0-01 | só o dono |
| 2 | S0-02 | tudo depende dela (contratos em `packages/shared` liberam o paralelismo) |
| 3 | S0-03, S0-04, S0-05, S0-12, S0-15 | independentes entre si. S0-12 pode começar já, mas **só entra no `main` depois de S0-03** (precisa do serviço Postgres no CI) |
| 4 | S0-06, S0-13 | S0-06 depois de S0-03 (edita `ci.yml`); S0-13 depois de S0-12 |
| 5 | S0-07, S0-14, S0-16 | S0-07 só depois do `apply` da S0-06; S0-16 precisa de S0-12 e S0-15 |
| 6 | S0-08, S0-09, S0-11, S0-17 | S0-08 e S0-09 precisam do `apply` da S0-07; S0-11 precisa de S0-03 a S0-06; S0-17 precisa de S0-14 e S0-16 |
| 7 | S0-10 | precisa de S0-07 e S0-09; **aplicar depois do `apply` da S0-08** |
| 8 | S0-18 | primeiro deploy |
| 9 | S0-19 | aceite com um amigo |

### 3.3 Trilhas para agentes em paralelo

| Trilha | Tarefas (em ordem) | Pode correr junto com |
|---|---|---|
| R (repositório e CI) | S0-03, S0-04, S0-05, depois S0-11 | I e A |
| I (infraestrutura) | S0-06, S0-07, S0-08, S0-10 | R e A (o ritmo é do dono, que roda os `apply`) |
| A (aplicação, servidor) | S0-12, S0-13, S0-14, depois S0-16 e S0-17 | R e I |
| W (aplicação, web) | S0-15 | todas (só precisa dos contratos da S0-02) |
| Dono | S0-01, `apply` de S0-06/07/08/10, S0-09, executar S0-11, S0-18, S0-19 | revisa os PRs das outras trilhas |

Com isso dá para ter **até 4 agentes** trabalhando ao mesmo tempo (R, I, A, W) mais o dono.

### 3.4 Arquivos compartilhados (quem entra depois faz `rebase`)

| Arquivo | Tarefas que o editam | Regra |
|---|---|---|
| `.github/workflows/ci.yml` | S0-03 (cria o job `checks`), S0-06 (job `terraform`), S0-12 (passo "Generated files are committed"), S0-16 (passo "Docker image builds"), S0-08 (linha do `shellcheck` do cloud-init) | cada tarefa só acrescenta o seu bloco, como marcado nos comentários do YAML (7.1) |
| `infra/outputs.tf` | S0-06 (cria), S0-08 (`db_*`, `backups_bucket`), S0-10 (restante) | idem |
| `infra/variables.tf` | **só S0-06** (declara todas as variáveis da seção 5.3) | as demais não editam; se faltar variável, justificar no PR |
| `docs/runbooks/terraform.md` | S0-06 (cria), S0-10 (import do orçamento e WIF) | acrescentar seções |
| `apps/server/src/app.ts`, `job.ts`, `whitelist/repo.ts` | S0-12, S0-13, S0-14 | são sequenciais; sem paralelismo entre elas |
| `apps/server/package.json`, `pnpm-lock.yaml` | S0-02, S0-12, S0-13, S0-14, S0-15 | refazer o lock com `pnpm install` após o `rebase` |
| `AGENTS.md` | S0-02 (seção "Comandos"), S0-19 (fechamento) | |

## 4. Tarefas

---

### S0-01 · **[manual]** Criar o repositório e importar o planejamento

- **Quem:** dono (um agente pode preparar `.gitignore` e `.gitattributes`).
- **Branch / PR:** não há PR: é o commit inicial na `main`.
- **Depende de:** nada. **Em paralelo com:** nada.
- **Ler antes:** spec 1.8, 6 (item 1), 7.7 (item 1), 11 (R17) e Apêndice C; regras duras do `AGENTS.md`.
- **Objetivo:** ter `euvhmac/searud` público, com secret scanning e push protection ligados **antes** do primeiro push, e o planejamento atual (`.specs/`, `docs/`, `AGENTS.md`, `CLAUDE.md`, `.claude/`) como commit inicial.
- **Passos:**
  1. **Revisar o que vai a público** (R17): (a) licença: sem `LICENSE` vale "todos os direitos reservados" e o PR de um amigo fica ambíguo; sugestão MIT; se decidir, criar o `LICENSE` neste commit; (b) abrir `docs/VTTs e Ferramentas…md` e `docs/arte/biblia-v1.md` e conferir que **não há trechos de livros de RPG**; (c) `docs/arte/moodboard/v1-cena-gemini.png` é imagem gerada por IA e o `AGENTS.md` deixa os termos "em aberto": manter, trocar ou não publicar; (d) `.specs/fundacao/grill.md` (D14) cita o **nome** da organização do Google Cloud (não é ID): manter ou trocar por "organização do dono".
  2. Criar `.gitignore` e `.gitattributes` na raiz conforme a spec 1.8 (o `.gitignore` deve existir **antes** do `git add`: ele mantém `.playwright-mcp/` e `.claude/settings.local.json` fora).
  3. Criar o repositório vazio: `gh repo create euvhmac/searud --public --description "VTT web para mesas de RPG de amigos"` (sem `--source` nem `--push`).
  4. **Antes de qualquer push**, ligar a proteção: `gh api -X PATCH repos/euvhmac/searud -f 'security_and_analysis[secret_scanning][status]=enabled' -f 'security_and_analysis[secret_scanning_push_protection][status]=enabled'` e conferir com `gh api repos/euvhmac/searud --jq .security_and_analysis`.
  5. `git init -b main`, `git add -A` e conferir o que entra: `git status`; nenhum `*.tfvars`, `.env`, `.playwright-mcp/` ou `settings.local.json` (`git ls-files | grep -E '\.tfvars$|^\.env|playwright|settings\.local'` deve ficar vazio). Rodar a busca de e-mails: `git grep -I -n -E '[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}'` e remover o que for de pessoa (ignorar `example.com`, contas de serviço `*.iam.gserviceaccount.com`, `noreply@github.com`, `noreply@anthropic.com` e URLs de conexão local como `usuario:senha@host.docker.internal`).
  6. `git commit -m "chore: import planning documents and repository hygiene files"`, `git remote add origin https://github.com/euvhmac/searud.git`, `git push -u origin main`.
- **Pronto quando:**
  - [ ] repositório **público** com o commit inicial na `main`;
  - [ ] secret scanning e push protection `enabled` (saída do `gh api` conferida);
  - [ ] `git ls-files` sem `*.tfvars`, `.env*` (exceto `.env.example`, que ainda não existe), `.playwright-mcp/` e `settings.local.json`;
  - [ ] nenhum e-mail de pessoa, ID de faturamento ou de organização no histórico (a busca do passo 5 limpa);
  - [ ] decisões de R17 anotadas: licença, imagem do moodboard e nome da organização.
- **Atenção:** a partir daqui toda mudança vai por PR, mesmo antes de os rulesets existirem (S0-11). Um segredo que vazar no primeiro commit não se apaga com um commit novo: se isso acontecer, revogar o segredo e reescrever o histórico antes de seguir.

---

### S0-02 · Esqueleto do monorepo, ferramentas e contratos compartilhados

- **Quem:** agente. **Porte:** G (organizar em commits pequenos).
- **Branch / PR:** `feat/s0-02-monorepo-skeleton` · `chore: scaffold pnpm monorepo with strict tooling and shared contracts`.
- **Depende de:** S0-01. **Em paralelo com:** nada (as demais dependem dela).
- **Ler antes:** spec 1 (inteira), 2.1 (variáveis), 2.10 (build do servidor), 0.7; `AGENTS.md` (seção "Comandos").
- **Objetivo:** monorepo pnpm que **instala, checa, testa e compila** do zero, com TypeScript estrito, Biome e Vitest, e com **todos os contratos HTTP/WS** em `packages/shared` para que S0-12 a S0-15 corram em paralelo sem conflito.
- **Criar:**
  - Raiz: `package.json`, `pnpm-workspace.yaml`, `.nvmrc`, `tsconfig.base.json`, `biome.jsonc`, `vitest.config.ts` (`projects: ['apps/*','packages/*']`), `docker-compose.yml` (serviço `db`, 1.9), `.env.example` (todas as variáveis da tabela 2.1 com valores de desenvolvimento; e-mails só em `example.com`) e o `pnpm-lock.yaml` gerado.
  - `apps/server`: `package.json` (scripts, dependências e `"files": ["dist", "drizzle"]` da 2.10, versões exatas da 1.2), `tsconfig.json`, `vitest.config.ts`, `scripts/build.mjs` e `src/main.ts` e `src/job.ts` apenas com `export {};` e o comentário `// implemented in S0-12`.
  - `apps/web`: `package.json`, `tsconfig.json`, `vite.config.ts` (plugin React e *proxy* da 1.9; **sem** o plugin do TanStack Router, que entra na S0-15), `vitest.config.ts` (happy-dom), `index.html` e um `src/main.tsx` mínimo que renderiza "Searud".
  - `packages/shared`: todos os schemas Zod da 1.7 (`HealthResponseSchema`, `ReadyResponseSchema`, `MeResponseSchema`, `ApiErrorSchema`, `AuthErrorCodeSchema`, `LiveSessionsResponseSchema`, `WsDiagnosticMessageSchema`) com testes (exemplos válidos aceitos, inválidos rejeitados).
  - `packages/rules` e `packages/vision`: `src/index.ts` exportando `PACKAGE_NAME` e um teste de fiação.
  - Alterar `AGENTS.md`: preencher a seção **"Comandos"** (hoje "a definir na S0") com `pnpm install`, `pnpm dev`, `pnpm build`, `pnpm test`, `pnpm lint`, `pnpm lint:fix`, `pnpm typecheck`, `pnpm check`, `pnpm db:up`, `pnpm db:down`, e a versão de Node e pnpm.
- **Pronto quando:**
  - [ ] em clone limpo, com Node 26.15.0 e pnpm 12.29.0 (`corepack enable` ou `npm install -g pnpm@12.29.0`): `pnpm install --frozen-lockfile` e `pnpm check` **passam** (lint, typecheck, testes e build);
  - [ ] versões idênticas à tabela 1.2 (`saveExact`), `packageManager` e `engines` preenchidos, `.nvmrc` = `26.15.0`;
  - [ ] `tsconfig.base.json` estrito conforme 1.4 (`types: []`, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`, `erasableSyntaxOnly`); nenhum `any` no código;
  - [ ] `pnpm db:up` sobe o Postgres 17.12 do compose e fica `healthy`; `pnpm db:down` o derruba;
  - [ ] `.env.example` completo e sem dado real; o `.env` real segue ignorado;
  - [ ] seção "Comandos" do `AGENTS.md` preenchida;
  - [ ] se alguma ferramenta quebrar no TypeScript 7.0.2 (ele **não tem API programática**), aplicar o fallback 6.0.3 (DP-18), registrar no PR e criar a ADR correspondente em `docs/adr/` junto com a S0-04.
- **Atenção:** o conjunto de scripts raiz funciona no Windows (Git Bash) e no Linux, sem *bash-isms* no `package.json`. As flags de `pnpm --parallel`/`--filter` devem ser conferidas com `pnpm --help` no pnpm 12 (1.3). Não criar `Dockerfile` nem `.github/` aqui.

---

### S0-03 · CI: workflow `checks` e guarda anti-vazamento

- **Quem:** agente. **Porte:** M.
- **Branch / PR:** `feat/s0-03-ci-checks` · `ci: add checks workflow and sensitive data guard`.
- **Depende de:** S0-02. **Em paralelo com:** S0-04, S0-05, S0-12, S0-15.
- **Ler antes:** spec 7.1, 7.8, 7.9, 0.2 (SHAs), DP-39 (em 7.1) e DP-41.
- **Objetivo:** todo PR roda lint, tipos, testes e build com Postgres 17 de verdade, e a guarda que impede e-mails, IDs e chaves de entrarem no repo público.
- **Criar:**
  - `.github/workflows/ci.yml` com **só o job `checks`** (nome exato `checks`), `permissions: {}` no topo e `contents: read` no job, serviço `postgres:17.12-trixie`, `DATABASE_URL` e `CI=true`, actions fixadas por SHA (7.9; reconferir os SHAs). **Não** incluir ainda: job `terraform` (S0-06), passo "Generated files are committed" (S0-12), passo "Docker image builds" (S0-16).
  - `.github/scripts/check-no-sensitive.sh` e `.github/scripts/check-no-sensitive.test.sh` exatamente como descritos em 7.1 (padrões, exceções, exclusão do próprio script e do teste, valores falsos montados por concatenação).
- **Pronto quando:**
  - [ ] o próprio PR dispara o `checks` e ele fica **verde**;
  - [ ] o teste da guarda cobre cada tipo de violação (e-mail, ID de faturamento, `organizations/<dígitos>`, chave privada, `private_key_id`, `GOCSPX-…`) e o caso limpo, e passa;
  - [ ] `bash .github/scripts/check-no-sensitive.sh` passa em toda a árvore atual (inclusive `.specs/` e `docs/`);
  - [ ] `shellcheck .github/scripts/*.sh` limpo;
  - [ ] todas as `uses:` com SHA de 40 hex e comentário `# vX.Y.Z`; `timeout-minutes` em todo job.
- **Atenção:** sem `paths`/`paths-ignore` (um check obrigatório que não roda fica pendente para sempre). Nenhum segredo no CI de PR. Regras duras da 7.8.

---

### S0-04 · Arquivos do repositório: CODEOWNERS, template de PR, README, CONTRIBUTING e ADRs

- **Quem:** agente. **Porte:** M.
- **Branch / PR:** `docs/s0-04-repo-files` · `docs: add codeowners, pr template, readme, contributing and initial adrs`.
- **Depende de:** S0-02. **Em paralelo com:** S0-03, S0-05, S0-12, S0-15.
- **Ler antes:** spec 8.1 a 8.6, 0.5 (decisões herdadas); `docs/visao.md`; logs de fundação (`stack.md`, `grill.md`) para redigir as ADRs.
- **Objetivo:** o repositório se explica para um amigo que chega e as decisões já tomadas ficam registradas.
- **Criar:**
  - `.github/CODEOWNERS` (8.1), `.github/pull_request_template.md` (8.2).
  - `README.md` (8.3, pt-BR, aponta para `docs/visao.md`) e `CONTRIBUTING.md` (8.4, curto); `LICENSE` se o dono decidiu na S0-01.
  - `docs/adr/0000-template.md` e as ADRs `0001-stack`, `0002-custom-realtime`, `0003-postgres-on-vm`, `0004-workload-identity-federation`, `0005-memory-is-cache` (decisões já tomadas, **status "aceita"**, com Contexto, Decisão, Consequências, Alternativas e Fontes) e `0006-deploy-live-session-lock` (**status "proposta"**, DP-37), conforme a tabela 8.5.
- **Pronto quando:**
  - [ ] cada ADR cita as decisões dos logs (D-nn) e `stack.md` como fonte; nenhuma ADR inventa decisão nova (a 0006 é a única marcada como proposta);
  - [ ] README roda "do zero" (comandos da S0-02) e todos os links funcionam; texto em pt-BR com acentuação correta;
  - [ ] `CODEOWNERS` sem erro de sintaxe: depois do merge, a página do arquivo no GitHub não mostra o painel de erros;
  - [ ] o template de PR tem o checklist da 8.2;
  - [ ] guarda anti-vazamento limpa; se a S0-02 usou o fallback do TypeScript, a ADR dele existe.
- **Atenção:** `CONTRIBUTING.md` e o template falam com amigos que **não são programadores experientes**: texto direto, comandos copiáveis.

---

### S0-05 · Segurança no CI: CodeQL, dependency review e Dependabot

- **Quem:** agente. **Porte:** P.
- **Branch / PR:** `feat/s0-05-security-workflows` · `ci: add codeql, dependency review and dependabot config`.
- **Depende de:** S0-02 (precisa do `pnpm-lock.yaml`). **Em paralelo com:** S0-03, S0-04, S0-12, S0-15.
- **Ler antes:** spec 7.2, 7.3, 7.8, 7.9, 11 (R12).
- **Objetivo:** análise estática (JavaScript/TypeScript e os próprios workflows), revisão de dependências no PR e atualizações automáticas com freio.
- **Criar:** `.github/workflows/codeql.yml` (matriz `javascript-typescript` e `actions`, job `analyze (${{ matrix.language }})`, `security-events: write` só nesse job), `.github/workflows/dependency-review.yml` (job `dependency-review`) e `.github/dependabot.yml` (7.3).
- **Pronto quando:**
  - [ ] os jobs `analyze (javascript-typescript)`, `analyze (actions)` e `dependency-review` rodam no PR e passam (esses nomes são os checks obrigatórios da S0-11);
  - [ ] **verificação somente leitura:** `gh api repos/euvhmac/searud/code-scanning/default-setup --jq .state` retorna `not-configured`. Se retornar `configured`, o CodeQL avançado falha: pedir ao dono o passo 3 da 7.7 (`PATCH ... default-setup -f state=not-configured`) e reexecutar;
  - [ ] depois do merge, em *Insights → Dependency graph* do GitHub as dependências do `pnpm-lock.yaml` aparecem **listadas** (critério A12/R12); se o grafo vier vazio, avisar o dono: a dependency review não protege nada;
  - [ ] a aba *Dependabot* não mostra erro de configuração; se houver PRs duplicados por causa de `directories`, reduzir para `/` e anotar.
- **Atenção:** nenhuma action fora da *allowlist* da 7.7 (GitHub-owned, `pnpm/action-setup`, `hashicorp/setup-terraform`, `google-github-actions/auth`). `comment-summary-in-pr: never` porque o job não recebe `pull-requests: write`.

---

### S0-06 · Terraform I: esqueleto, estado remoto e APIs (**[manual]** bootstrap e `apply`)

- **Quem:** agente (código) + dono (bootstrap e `apply`). **Porte:** M.
- **Branch / PR:** `feat/s0-06-terraform-skeleton` · `feat(infra): terraform skeleton, state bootstrap and project apis`.
- **Depende de:** S0-03 (edita o `ci.yml`). **Em paralelo com:** S0-04, S0-05, S0-12 a S0-15.
- **Ler antes:** spec 5.1 a 5.4, 5.11, 6 (itens 2 e 3), 11 (R02, R03, R11), Apêndice C.
- **Objetivo:** projeto Terraform pronto, estado em bucket versionado e as APIs ativas, com o CI validando formatação e sintaxe.
- **Parte do agente:**
  - `infra/versions.tf`, `providers.tf`, `variables.tf` (**todas** as variáveis da 5.3, mesmo as usadas só em tarefas futuras), `terraform.tfvars.example` (5.3, só valores falsos e comentários), `apis.tf` (5.4), `outputs.tf` (com `project_number`), `scripts/bootstrap-state.sh` (5.2), `.terraform.lock.hcl` com hashes das 4 plataformas (`terraform providers lock -platform=linux_amd64 -platform=windows_amd64 -platform=darwin_amd64 -platform=darwin_arm64`).
  - `ci.yml`: acrescentar o job `terraform` (7.1), **sem** a linha do `shellcheck` do cloud-init (entra na S0-08).
  - `docs/runbooks/terraform.md`: bootstrap, `apply` em etapas, import do orçamento (a ser completado na S0-10), a armadilha dos IDs do WIF (R10), como achar os valores do `tfvars` (Apêndice C).
- **Parte do dono [manual], depois do merge, a partir da `main` atualizada:**
  1. Rodar as verificações somente leitura do Apêndice C (inclui `gcloud domains list-user-verified` e as `org-policies describe`); anotar o que bloquear (R02, R03).
  2. `gcloud auth login` e `gcloud auth application-default login` com a conta Owner que verificou `vhmac.com`.
  3. `bash infra/scripts/bootstrap-state.sh`.
  4. `cp infra/terraform.tfvars.example infra/terraform.tfvars` e preencher com os valores reais (faturamento, orçamento, ID do repositório). **Este arquivo nunca é commitado.**
  5. `cd infra && terraform init && terraform plan` e, se só houver as APIs, `terraform apply`.
  6. `gcloud compute networks list`: se existir a rede `default`, avisar o agente/dono (ela tem regras abertas); apagar é decisão do dono.
- **Pronto quando:**
  - [ ] gates verdes no PR, incluindo `terraform` (`fmt -check`, `validate`, `shellcheck`);
  - [ ] bucket `rpg-mesa-prod-tfstate` existe, com versionamento, acesso uniforme e prevenção de acesso público;
  - [ ] `terraform apply` das APIs concluído; `terraform plan` em seguida mostra **"No changes"**;
  - [ ] `.terraform.lock.hcl` commitado com 4 plataformas; `*.tfvars` fora do git;
  - [ ] runbook `terraform.md` escrito; situação da rede `default` anotada.
- **Atenção:** `enable_startup_probe` tem default `true` na variável e `false` no `.tfvars.example` (5.3). A propagação de APIs pode demorar: se o `apply` reclamar de API desativada, esperar um minuto e repetir.

---

### S0-07 · Terraform II: rede, Artifact Registry, segredos e service accounts (**[manual]** `apply`)

- **Quem:** agente (código) + dono (`apply`). **Porte:** M.
- **Branch / PR:** `feat/s0-07-terraform-network-secrets` · `feat(infra): network, artifact registry, secrets and service accounts`.
- **Depende de:** S0-06 (com o `apply` das APIs feito). **Em paralelo com:** tarefas das trilhas R e A.
- **Ler antes:** spec 3.2, 3.4 (só a parte do repositório remoto), 4.4, 5.5, 5.6, 5.7, 0.7, 11 (R02, R05).
- **Objetivo:** a base de rede, imagens e segredos, sem nenhum IP externo, NAT ou chave de service account.
- **Parte do agente:**
  - `infra/network.tf` (VPC `searud`, sub-redes `searud-db` e `searud-run`, IP interno `10.20.0.10`, firewalls `searud-allow-iap-ssh` e `searud-allow-run-to-db`; 3.2).
  - `infra/artifact_registry.tf` (repositório `searud` com a política de limpeza da 5.5 e repositório remoto `dockerhub`; 3.4).
  - `infra/secrets.tf` (4 contêineres, versões efêmeras e *write-only* de `searud-db-password` e `searud-cookie-secret`; 5.6) e `infra/iam.tf` (4 service accounts, 6 vínculos `secretAccessor` por segredo, papéis de projeto só para `searud-db`; 5.7). Os vínculos da SA de deploy ficam na S0-10.
- **Parte do dono [manual], depois do merge:**
  1. Antes: rodar de novo as verificações de política de organização do Apêndice C (R02).
  2. `terraform plan` (conferir que **não há** IP externo, NAT nem chave) e `terraform apply`.
  3. Conferir: `gcloud compute networks subnets list`, `gcloud artifacts repositories list --location us-central1`, `gcloud secrets list`, `gcloud iam service-accounts list`.
- **Pronto quando:**
  - [ ] gates verdes; `terraform plan` pós-`apply` = "No changes";
  - [ ] existem: VPC `searud` com as 2 sub-redes (PGA ligado em `searud-db`), os 2 repositórios do Artifact Registry, os 4 segredos, as 4 SAs;
  - [ ] `searud-db-password` e `searud-cookie-secret` têm **1 versão ativa** cada (o valor nunca aparece no state: conferir com `terraform state show`); `searud-oauth-client-secret` e `searud-allowed-emails` **ainda sem versão**;
  - [ ] nenhum papel de projeto além dos listados em 5.7; nenhuma chave de SA.
- **Atenção:** `google_secret_manager_secret_version` usa `secret_data_wo` + `secret_data_wo_version = "1"` (provider 8.x, Terraform ≥ 1.11). Não criar versão "placeholder" para os dois segredos que dependem do dono (5.6 explica o porquê).

---

### S0-08 · Terraform III: VM do Postgres, cloud-init e backups (**[manual]** `apply` e validação)

- **Quem:** agente (código) + dono (`apply` e validação). **Porte:** G.
- **Branch / PR:** `feat/s0-08-terraform-database-vm` · `feat(infra): postgres vm with cloud-init and backups`.
- **Depende de:** S0-07 (com `apply` feito). **Em paralelo com:** S0-09, S0-11, S0-17 e a trilha A; a S0-10 pode ser **escrita** em paralelo, mas seu `apply` vem depois deste.
- **Ler antes:** spec 3 (inteira), 5.1, 11 (R04 a R07, R09), Apêndice C.
- **Objetivo:** Postgres 17 rodando numa VM e2-micro privada, com backup diário por snapshot e por `pg_dump`, e a restauração **testada**.
- **Parte do agente:**
  - `infra/database_vm.tf` (disco de dados, VM em COS, metadados, `ignore_changes` da imagem; 3.3), `infra/backups.tf` (política de snapshot e bucket `rpg-mesa-prod-backups` com ciclo de vida de 30 dias; 3.7), `infra/cloud-init/db.yaml.tftpl`, `infra/cloud-init/scripts/*.sh` e `units/*` (3.5), saídas `db_internal_ip`, `db_instance_name`, `db_zone`, `backups_bucket`.
  - `ci.yml`: a linha do `shellcheck --shell=sh infra/cloud-init/scripts/*.sh` no job `terraform`.
  - `docs/runbooks/database.md` (3.8: IAP/SSH, `psql`, logs, recriação trimestral do COS, rotação da senha, restauração).
- **Parte do dono [manual]:**
  1. **Antes do `apply`:** pré-checagem do caminho da imagem no espelho do Artifact Registry (loop de `curl` da 3.4: `library/postgres` e `postgres`) e, se necessário, ajustar `var.postgres_image` (R05; planos B, C e D da 3.4 são decisão do dono).
  2. Depois do merge, `terraform plan` e `apply`.
  3. Validar a VM (IAP): `gcloud compute ssh searud-db --zone us-central1-a --tunnel-through-iap`; `docker ps`, `systemctl status`, `command -v curl sed base64 date blkid mountpoint` (R07: se faltar ferramenta, usar o plano B da 3.7 com a imagem `google-cloud-cli` e voltar ao agente).
  4. `psql` via túnel IAP; criar nada além do que o contêiner já criou (banco e usuário `searud`).
  5. **Benchmark (R04):** `pg_test_fsync` e `pgbench` com 5 clientes; anotar p95 do commit no runbook. Se o alvo (≤ ~50 ms) não passar, decidir sobre `pd-balanced` (sai da faixa gratuita) **antes** de seguir.
  6. Rodar o backup à mão: `sudo systemctl start searud-pgdump.service`; conferir o objeto com `gcloud storage ls gs://rpg-mesa-prod-backups/pg/`; **restaurar num banco de teste** (3.7) e conferir tabelas e contagens; no dia seguinte, `gcloud compute snapshots list`.
- **Pronto quando:**
  - [ ] gates verdes; `terraform plan` pós-`apply` = "No changes";
  - [ ] a VM **não tem IP externo** e o Postgres 17.12 responde por `10.20.0.10:5432` a partir da sub-rede (teste real vem na S0-18, pelo Cloud Run);
  - [ ] reiniciar a VM (`gcloud compute instances reset searud-db --zone us-central1-a`) traz o Postgres de volta sozinho e **sem** depender do Secret Manager (3.5);
  - [ ] um `.dump` existe no bucket e a restauração foi verificada; a política de snapshot está anexada ao disco de dados;
  - [ ] números do benchmark e a decisão sobre R04 no runbook; plano usado para a imagem (A, B, C ou D) registrado.
- **Atenção:** `db_deletion_protection = true` por padrão (para recriar a VM, o dono muda a variável conscientemente). Nunca `terraform destroy` do disco de dados sem backup restaurável. O COS não se atualiza sozinho: a rotina de recriação a cada ~3 meses é do runbook (R07).

---

### S0-09 · **[manual]** OAuth: tela de consentimento, cliente e segredos

- **Quem:** dono (um agente pode escrever o runbook no PR depois). **Porte:** P.
- **Branch / PR:** só o runbook: `docs/s0-09-oauth-runbook` · `docs: add oauth runbook`.
- **Depende de:** S0-07 (os contêineres de segredo precisam existir). **Em paralelo com:** S0-08.
- **Ler antes:** spec 6 (item 4), 2.4, 2.5, 11 (R20, R19).
- **Objetivo:** cliente OAuth do Google funcionando (Externo, em produção, só escopos básicos) e os dois segredos que dependem do dono gravados.
- **Passos [manual]:** seguir a spec 6, item 4, com a conta Google do dono:
  1. Google Auth Platform no projeto `rpg-mesa-prod`: nome do app "Searud", público **Externo**, e-mails de suporte e contato digitados no console (nunca em arquivo), escopos **só** `openid`, `email` e `profile`, **publicar o app** (status "Em produção").
  2. Criar o cliente "Aplicativo da Web" "Searud web" com as origens `https://searud.vhmac.com` e `http://localhost:5173` e os redirecionamentos `https://searud.vhmac.com/auth/callback` e `http://localhost:5173/auth/callback`.
  3. Gravar o segredo do cliente sem deixar rastro: `read -rs OAUTH_SECRET`, depois `printf '%s' "${OAUTH_SECRET}" | gcloud secrets versions add searud-oauth-client-secret --data-file=- --project rpg-mesa-prod` e `unset OAUTH_SECRET`.
  4. Gravar a primeira whitelist: arquivo local `*.local.txt` (um e-mail por linha: o do dono e o do amigo que fará o aceite), `gcloud secrets versions add searud-allowed-emails --data-file=<arquivo> --project rpg-mesa-prod`, e **apagar o arquivo**.
  5. Colocar o **Client ID** (não é segredo) em `google_oauth_client_id` no `infra/terraform.tfvars` e no `.env` local.
- **Pronto quando:**
  - [ ] `gcloud secrets versions list searud-oauth-client-secret` e `searud-allowed-emails` mostram **uma versão ativa** cada;
  - [ ] o cliente tem exatamente as 2 origens e os 2 redirecionamentos acima; app em produção; nenhum escopo além dos 3;
  - [ ] nenhum arquivo com segredo ou e-mail ficou no disco nem no repositório; `.env` local preenchido;
  - [ ] (agente, opcional) `docs/runbooks/oauth.md` escrito a partir do item 4 da seção 6, sem prints com dados pessoais.
- **Atenção:** quem usa uma conta não listada vê "Este e-mail não tem acesso" (a barreira é a whitelist, não o OAuth). Se o Google mostrar aviso de app não verificado, anotar (R20).

---

### S0-10 · Terraform IV: Cloud Run, domínio, WIF, SA de deploy e orçamento (**[manual]** `apply`)

- **Quem:** agente (código) + dono (`apply` e verificações). **Porte:** G.
- **Branch / PR:** `feat/s0-10-terraform-cloud-run-wif` · `feat(infra): cloud run service and job, domain mapping, wif and budget import`.
- **Depende de:** S0-07, S0-09 (as duas versões de segredo e o Client ID precisam existir). **Aplicar depois do `apply` da S0-08.**
- **Ler antes:** spec 4 (inteira), 5.7 a 5.10, 0.4, 11 (R01, R02, R03, R10, R16, R18).
- **Objetivo:** serviço e job do Cloud Run (imagem *placeholder*), `searud.vhmac.com` mapeado, Workload Identity Federation com a SA de deploy de privilégio mínimo e o alerta de orçamento importado.
- **Parte do agente:**
  - `infra/cloud_run.tf` (serviço `searud`, job `searud-job`, mapeamento de domínio; 4.2, 4.3, 4.6; `invoker_iam_disabled = true`, Direct VPC egress, `max = 1`, `min = 0`, timeout 3600 s, afinidade de sessão, `ignore_changes` da imagem; probe controlado por `enable_startup_probe`).
  - `infra/wif.tf` (pool, provider com a condição da 5.8, vínculos da SA de deploy da 5.7), `infra/budget.tf` (recurso e bloco `import`, 5.9), `infra/outputs.tf` (restante da 5.10, incluindo `github_environment_variables`).
  - Atualizar `docs/runbooks/terraform.md` (import do orçamento e WIF).
- **Parte do dono [manual]:**
  1. Ler o orçamento existente (somente leitura): `gcloud billing budgets describe <BUDGET_ID> --billing-account=<ID>`; passar ao agente os campos (filtro, período, créditos, notificações) para o HCL **espelhar** o existente; `terraform plan` deve mostrar **importação e nenhuma mudança** nele.
  2. Conferir `gcloud domains list-user-verified` com a conta do `apply` (R03). `terraform plan` e `terraform apply` com `enable_startup_probe = false`.
  3. Conferir o serviço: a URL `run.app` responde (página *hello*, sem login); `terraform output domain_mapping_dns_records` confere com o CNAME existente (`ghs.googlehosted.com`); aguardar o certificado (de ~15 min a 24 h) e abrir `https://searud.vhmac.com`.
  4. **Medir (R01):** TTFB do domínio × `run.app` (`curl -o /dev/null -s -w '%{time_starttransfer}\n'` várias vezes) e anotar. **Decisão do dono:** aceitar o domain mapping (D16) ou ir ao plano B (4.6).
- **Pronto quando:**
  - [ ] gates verdes; `terraform plan` pós-`apply` = "No changes";
  - [ ] `https://searud.vhmac.com` responde com certificado válido (a imagem ainda é a *hello*);
  - [ ] orçamento importado **sem diferença** no plano; WIF: pool `searud-github` e provider `github-actions` existem;
  - [ ] SA `searud-deploy` tem só os papéis da 5.7 (conferir com `gcloud iam service-accounts get-iam-policy` e as políticas dos recursos);
  - [ ] valores de `terraform output github_environment_variables` disponíveis para a S0-18;
  - [ ] TTFB registrado e a decisão sobre R01 anotada.
- **Atenção:** os IDs `searud-github` e `github-actions` **não são reaproveitáveis por ~30 dias** se apagados: nunca `destroy` nem renomear (R10). O bloco `import` e a variável `budget_id` saem na S0-19.

---

### S0-11 · GitHub: script de configuração e rulesets (**[manual]** executar)

- **Quem:** agente (script e JSONs) + dono (executar e conferir). **Porte:** M.
- **Branch / PR:** `chore/s0-11-github-settings` · `chore(github): add repository settings script and rulesets`.
- **Depende de:** S0-03, S0-04, S0-05, S0-06 (os nomes dos 5 checks e o `CODEOWNERS` precisam existir). **Em paralelo com:** S0-08, S0-09, S0-17.
- **Ler antes:** spec 7.7 (inteira), 7.8, 6 (item 5), 11 (R13).
- **Objetivo:** a configuração do repositório (política de Actions, Environment `production`, rulesets, merge por squash, Dependabot, secret scanning) **versionada e reaplicável**.
- **Parte do agente:** `.github/scripts/apply-settings.sh` (7.7), `.github/rulesets/main-integrity.json` e `.github/rulesets/main-review.json` (7.7; JSON puro, com o marcador `__OWNER_USER_ID__`), `shellcheck` limpo. Se o GitHub recusar algum campo, ajustar o script e registrar o motivo no PR.
- **Parte do dono [manual], depois do merge:** `bash .github/scripts/apply-settings.sh`; conferir na interface (*Settings → Rules*, *Actions*, *Environments*); testar que um *push* direto na `main` é recusado.
- **Pronto quando:**
  - [ ] o script é **idempotente** (rodar duas vezes não duplica nada);
  - [ ] rulesets `main-integrity` (sem bypass; 5 checks obrigatórios: `checks`, `terraform`, `analyze (javascript-typescript)`, `analyze (actions)`, `dependency-review`) e `main-review` (1 aprovação, code owner, bypass só do dono em PR) ativos;
  - [ ] Environment `production` com política de branch só `main`; `sha_pinning_required` ligado; *allowlist* de actions; token padrão somente leitura; aprovação de PR de fork para novos contribuidores;
  - [ ] squash como única forma de merge; secret scanning e push protection `enabled`; CodeQL *default setup* desligado;
  - [ ] um PR de teste mostra os 5 checks como obrigatórios e o merge bloqueado até a aprovação (o dono pode usar o bypass dele).
- **Atenção:** os nomes dos checks vêm dos **nomes dos jobs**; qualquer renomeação nas tarefas S0-03/05/06 exige atualizar o JSON. Esta tarefa não habilita deploy: isso é a S0-18.

---

### S0-12 · Servidor: núcleo (Fastify, config, logs, banco, migrações, `/healthz`, `/readyz`, SPA estático)

- **Quem:** agente. **Porte:** G (commits pequenos: config/logger, banco, rotas, estático).
- **Branch / PR:** `feat/s0-12-server-core` · `feat(server): fastify core, drizzle schema, migrations and health endpoints`.
- **Depende de:** S0-02 (**entra no `main` depois da S0-03**). **Em paralelo com:** S0-03 a S0-06, S0-15.
- **Ler antes:** spec 2.1, 2.2, 2.3, 2.6, 2.7, 2.10, 2.11, 1.6 (testes de integração), 7.1 (passo "Generated files").
- **Objetivo:** um servidor que sobe, valida configuração, fala com o Postgres, aplica migrações, responde `/healthz` e `/readyz` e serve o SPA, tudo testado contra Postgres real.
- **Criar ou alterar** (`apps/server`): `src/main.ts`, `src/job.ts` (só o comando `migrate`), `src/config.ts` (`loadServerConfig` e `loadJobConfig`, 2.1), `src/logger.ts`, `src/app.ts` (`buildApp(deps)`), `src/db/{client,schema,migrate}.ts` (tabelas `users`, `sessions`, `allowed_emails` exatamente como na 2.6), `src/http/{health,static,security}.ts` (helmet, host canônico, 404 JSON para `/api`, `/auth`, `/internal`, `/ws`), `drizzle.config.ts`, `drizzle/0000_*.sql` (gerado por `drizzle-kit generate` e commitado), `src/test/db.ts` (banco por arquivo de teste), `scripts/build.mjs` (já existe; garantir que gera `dist/main.mjs` e `dist/job.mjs`) e os testes da 2.11 que cabem aqui. Acrescentar ao `ci.yml` o passo **"Generated files are committed"** (7.1).
- **Pronto quando:**
  - [ ] testes passam localmente (`pnpm db:up`) **e** no CI (serviço Postgres): configuração válida/inválida, migrações aplicam em banco novo e reaplicar é no-op, `/healthz` 200, `/readyz` 503 com banco indisponível, SPA com *fallback* e 404 JSON, `308` para o host não canônico, exceto `/healthz`, `/readyz` e `/internal/*`;
  - [ ] **no CI, a falta de `DATABASE_URL` faz o teste de integração falhar** (nunca "pular"; 1.6);
  - [ ] `pnpm build` gera `dist/main.mjs` e `dist/job.mjs`; `node --env-file-if-exists=../../.env dist/job.mjs migrate` aplica o esquema no Postgres do compose;
  - [ ] logs em JSON com `severity`, `redact` de cookies e `authorization`, e e-mail sempre mascarado;
  - [ ] o passo "Generated files are committed" está no CI e passa (um esquema alterado sem migração commitada o quebra);
  - [ ] nenhum `any`; sem dependência `dotenv`.
- **Atenção:** o Drizzle aplica todas as migrações pendentes **numa só transação** e não tem *lock* (7.6): nada de `CREATE INDEX CONCURRENTLY`. Migrações sempre compatíveis com a revisão anterior (DP-29). O pool de conexões tolera reinício da VM e resets do Direct VPC (2.6).

---

### S0-13 · Servidor: login Google, sessões e proteção CSRF

- **Quem:** agente. **Porte:** G.
- **Branch / PR:** `feat/s0-13-server-auth` · `feat(server): google oidc login, sessions and csrf protection`.
- **Depende de:** S0-12. **Em paralelo com:** trilhas R e I, S0-15.
- **Ler antes:** spec 2.3, 2.4, 2.5 (a parte de e-mails normalizados), 2.6, 2.11, 11 (R19, R20).
- **Objetivo:** login com Google (OIDC + PKCE, `email_verified`, whitelist), sessão opaca em cookie `__Host-` e logout, sem escrever nada para quem for barrado.
- **Criar ou alterar** (`apps/server/src`): `auth/oidc.ts` (openid-client v6, API funcional), `auth/session.ts` (token de 32 bytes, SHA-256 hex no banco, expiração absoluta de 30 dias), `auth/origin.ts` (checagem de `Origin` como CSRF), `auth/routes.ts` (`GET /auth/login`, `GET /auth/callback`, `POST /auth/logout`, `GET /api/me`), `whitelist/parse.ts` (normalizar, mascarar, *parse* da lista) e `whitelist/repo.ts` (só `isAllowed`; o resto vem na S0-14), `@fastify/cookie`, `@fastify/rate-limit` em `/auth/*` (20/min), `trustProxy: 1`; atualizar `app.ts` e os testes da 2.11 (rotas de login com **OIDC falso injetado**).
- **Pronto quando:**
  - [ ] testes: cookie e flags (`HttpOnly`, `Secure`, `SameSite=Lax`, prefixo `__Host-`; sem prefixo e sem `Secure` só em desenvolvimento), `302` para o Google com PKCE S256, estado/nonce inválidos, `email_verified=false`, **barrado sem criar linha em `users` nem em `sessions`**, sessão válida/expirada/revogada, `/api/me` 401 e 200, logout apaga sessão e cookie, `POST` sem `Origin` → 403, *rate limit*;
  - [ ] log `auth.denied` com e-mail **mascarado**; a query de `/auth/callback` não aparece nos logs;
  - [ ] nenhum e-mail real nos testes (só `example.com`); nenhum segredo no código;
  - [ ] teste manual opcional do dono: login real local (S0-09 concluída, e-mail próprio no `.env`, `pnpm --filter @searud/server job whitelist sync` só depois da S0-14).
- **Atenção:** o redirect do OAuth é montado a partir de `PUBLIC_URL`, nunca do `Host` (2.4). CSP e HSTS conforme 2.4 (HSTS **sem** `includeSubDomains` e **sem** `preload`).

---

### S0-14 · Servidor: CLI da whitelist, `/internal/live-sessions` e `/ws` de diagnóstico

- **Quem:** agente. **Porte:** M.
- **Branch / PR:** `feat/s0-14-server-whitelist-gate-ws` · `feat(server): whitelist cli, live sessions endpoint and ws diagnostic channel`.
- **Depende de:** S0-13. **Em paralelo com:** trilhas R, I e W.
- **Ler antes:** spec 2.5, 2.8, 2.9, 2.11, 7.5, 11 (R01, R08, R19).
- **Objetivo:** o dono administra a whitelist por CLI sem e-mails no repo; o servidor expõe o contrato da trava de deploy; existe um canal WebSocket de diagnóstico que prova o caminho domínio → Cloud Run → WebSocket.
- **Criar ou alterar:** `whitelist/repo.ts` (`sync`, `list`, `--prune` que revoga sessões, `--dry-run`, recusa lista vazia), `whitelist/cli.ts`, `job.ts` (`whitelist sync [--prune] [--dry-run]` e `whitelist list`; usa `loadJobConfig` e lê `ALLOWED_EMAILS`), `internal/live-sessions.ts` (provedor que devolve `{live: []}` + verificação do ID token do Google com `jose`: `aud` = `PUBLIC_URL`, `email` = `DEPLOY_SA_EMAIL`, `email_verified`; **503** sem `DEPLOY_SA_EMAIL`, **401/403** nos demais casos), `ws/diagnostic.ts` (`hello`, `ping`/`pong`, heartbeat de 30 s, fechamento `4001` após 90 s de silêncio, máximo de 5 sockets por usuário, `Origin` e cookie no `preValidation`), `@fastify/websocket` registrado **antes** das rotas, testes da 2.11 e `docs/runbooks/whitelist.md` (fluxo do dono da 2.5).
- **Pronto quando:**
  - [ ] testes: `sync` (inclusão, deduplicação, `--prune` revoga sessões de quem saiu, `--dry-run` não grava, lista vazia recusada), saída **só com contagens e e-mails mascarados**; `/internal/live-sessions` 401/403/200 com JWKS **falso**; `/ws` sem cookie, `Origin` errado, `hello`, `ping/pong`, fechamento por heartbeat com timers falsos;
  - [ ] `LiveSessionsResponseSchema` e `WsDiagnosticMessageSchema` (de `packages/shared`) usados nas duas pontas;
  - [ ] runbook de whitelist escrito; nenhum e-mail real em arquivo ou teste;
  - [ ] o contrato `GET /internal/live-sessions` → `200 {"live":[]}` está descrito no código com um comentário apontando para a spec 2.8 (a S2 troca só o provedor).
- **Atenção:** a regra de custo do `/ws` (cliente fecha com a aba oculta por mais de 5 min) é do cliente (S0-15); aqui o servidor só impõe heartbeat e limites. O endpoint `/internal/*` **não** passa pelo redirecionamento de host canônico (2.7).

---

### S0-15 · Web: SPA mínimo (login, "Olá", conexão)

- **Quem:** agente. **Porte:** M.
- **Branch / PR:** `feat/s0-15-web-minimal-spa` · `feat(web): minimal spa with login button and connection indicator`.
- **Depende de:** S0-02 (usa só os contratos de `packages/shared`). **Em paralelo com:** todas as outras trilhas.
- **Ler antes:** spec 2.12, 2.9 (regra de custo), 1.9 (proxy do Vite), 1.5 (Biome ignora `routeTree.gen.ts`).
- **Objetivo:** a tela provisória da S0 (DP-28): entrar com Google, "Olá, {nome}", indicador de conexão e sair. A cara de jogo vem na I2/S1.
- **Criar ou alterar** (`apps/web`): `vite.config.ts` com `tanstackRouter({ target: 'react', autoCodeSplitting: true })` **antes** de `react()`; `src/routes/__root.tsx` e `index.tsx` (valida `?auth_error=` com `AuthErrorCodeSchema`; mensagens em português da 2.12); `src/lib/api.ts` (`fetchMe` com `MeResponseSchema`), `src/lib/ws.ts` (cliente do `/ws` com a **regra de custo**: fechar o socket com a aba oculta por mais de 5 min e reconectar só quando visível); `src/routeTree.gen.ts` **commitado**; testes da 2.12 (happy-dom e Testing Library).
- **Pronto quando:**
  - [ ] testes: o botão de login é um `<a href="/auth/login">`; mensagem por código de erro; `fetchMe` mapeia 401 em "sem sessão"; lógica de visibilidade do `ws` como **função pura** testada;
  - [ ] `pnpm --filter @searud/web build` passa e `routeTree.gen.ts` está commitado e atualizado (`git status` limpo após o build);
  - [ ] o Vite em `localhost:5173` faz proxy de `/api`, `/auth`, `/healthz` e `/ws` (com `ws: true`) para `localhost:8080`; com o servidor das S0-12/13 no ar, o fluxo funciona localmente;
  - [ ] nenhum design system, animação ou asset de terceiros (fora do escopo: DP-28).
- **Atenção:** o plugin do TanStack Router precisa vir antes do plugin React. `routeTree.gen.ts` fica fora do Biome.

---

### S0-16 · Dockerfile, build da imagem no CI e runbook de desenvolvimento

- **Quem:** agente. **Porte:** M.
- **Branch / PR:** `feat/s0-16-dockerfile` · `build: add dockerfile, ci image build and local development runbook`.
- **Depende de:** S0-12, S0-15 (build do servidor e do web); **entra no `main` depois da S0-03**. **Em paralelo com:** S0-13, S0-14.
- **Ler antes:** spec 8.7 (Dockerfile), 2.10, 1.2 (digests das imagens), 1.8 (`.dockerignore`), 1.9 (compose), 7.1 (passo "Docker image builds").
- **Objetivo:** uma imagem pequena, sem root, que roda o serviço **e** o job (`dist/job.mjs`) e que é construída em todo PR para nunca quebrar só no deploy (DP-41).
- **Criar ou alterar:**
  - `Dockerfile` **exatamente como na spec 8.7** (dois estágios, `FROM` literais com **digest**, `pnpm --filter @searud/server --prod deploy /out`, `USER node`, `ARG GIT_SHA` → `ENV APP_VERSION`, sem `ENTRYPOINT`).
  - `.dockerignore` (1.8).
  - `ci.yml`: passo **"Docker image builds"** (7.1), sem *push*.
  - `docs/runbooks/dev-local.md`: pré-requisitos (Node 26.15.0, pnpm 12.29.0, Docker), `pnpm install`, `pnpm db:up`, `cp .env.example .env`, `pnpm dev`, como colocar o **próprio** e-mail em `ALLOWED_EMAILS` no `.env` local e rodar `pnpm --filter @searud/server job whitelist sync`, como rodar os testes, como criar uma migração, solução de problemas no Windows.
- **Pronto quando:**
  - [ ] `docker build --build-arg GIT_SHA=test -t searud:local .` passa localmente e no CI;
  - [ ] `docker run` com o banco do compose (`-e DATABASE_URL=...@host.docker.internal:5432/searud` mais as variáveis obrigatórias do `.env.example`): `/healthz` devolve `version` = `test`; `/readyz` 200; o processo roda como `node` (não root; `docker exec ... id`);
  - [ ] `docker run --rm <mesmas variáveis> searud:local node dist/job.mjs migrate` aplica as migrações (o job só exige as variáveis do banco: `loadJobConfig`);
  - [ ] a imagem não contém `.env`, `.git`, `infra/`, `docs/`, `.specs/` (conferir com `docker run --rm searud:local ls -la /app`); tamanho anotado no PR;
  - [ ] os dois `FROM` com digest; Dependabot (docker) consegue ler.
- **Atenção:** o `@searud/*` entra no bundle (são `devDependencies`); só as dependências de runtime vão para a imagem. Nada de `latest`.

---

### S0-17 · Workflow de deploy, trava de sessão ao vivo e runbook de deploy

- **Quem:** agente. **Porte:** G.
- **Branch / PR:** `feat/s0-17-deploy-workflow` · `ci: add deploy workflow with live session lock and smoke test`.
- **Depende de:** S0-14 (contrato `/internal/live-sessions`), S0-16 (imagem). **Em paralelo com:** S0-08, S0-09, S0-10, S0-11.
- **Ler antes:** spec 7.4, 7.5, 7.6, 7.8, 7.9, 2.8, 4.3, 11 (R15, R16).
- **Objetivo:** merge na `main` publica sozinho, **sem** deploy durante sessão ao vivo, com migração segura e verificação pós-deploy. Nasce **desligado** (`DEPLOY_ENABLED` vazio).
- **Criar:**
  - `.github/workflows/deploy.yml` exatamente como na 7.4: `guard` (descarta execução obsoleta) e `deploy` (`environment: production`, `permissions` mínimas com `id-token: write`, build, `auth` com `token_format: id_token`, push, trava, `jobs update`, `jobs execute --args=migrate --wait`, segunda trava com ID token novo, `services update`, *smoke test*).
  - `.github/scripts/live-gate.sh` (falha **fechada**; parametrizado por `LIVE_GATE_MAX_TIME`, `LIVE_GATE_RETRIES`, `LIVE_GATE_RETRY_DELAY`) e `.github/scripts/smoke-test.sh` (7.4).
  - `apps/server/src/test/scripts/live-gate.test.ts` (7.5: servidor HTTP falso e `gcloud` falso).
  - `docs/runbooks/deploy.md`: o fluxo, a trava, `DEPLOY_ENABLED`, o que fazer quando a migração falha, rollback por *revert* de PR, `skip_live_check`, primeiro deploy (S0-18).
- **Pronto quando:**
  - [ ] o teste do `live-gate.sh` cobre: `{"live":[]}` → 0; sessão ao vivo → 1; HTTP 500 → 1; JSON inesperado → 1; sem token → 1; imagem *hello* → 0 **sem** chamar o servidor; `SKIP_LIVE_CHECK=true` → 0; no CI, falta de `bash`/`curl`/`jq` **falha** o teste;
  - [ ] `shellcheck` limpo; a análise `analyze (actions)` do CodeQL passa no workflow novo; nenhum `pull_request_target`; todas as `uses:` por SHA e dentro da *allowlist*;
  - [ ] **valores de contexto entram em `run:` só por `env:`**;
  - [ ] depois do merge, a execução do `deploy` no `main` mostra o job `guard` **pulado** (variável `DEPLOY_ENABLED` ainda não definida): nada foi publicado.
- **Atenção:** se a action `auth` rejeitar `token_format: id_token` junto com o arquivo de credenciais, dividir em dois passos e anotar no PR (7.4). A imagem é enviada com a tag do `GITHUB_SHA`, nunca `latest`. O deploy usa `gcloud` e Docker do runner (DP-33).

---

### S0-18 · **[manual]** Primeiro deploy e ligar o probe

- **Quem:** dono. **Porte:** M.
- **Branch / PR:** nenhum PR de código (se algo precisar de correção, abrir PR pequeno na tarefa correspondente).
- **Depende de:** S0-08, S0-09 (via S0-10), S0-10, S0-11, S0-17.
- **Ler antes:** spec 6 (item 6), 7.4, 7.5, 5.11, 4.2 (probe), 10 (A1, A5).
- **Objetivo:** a primeira versão real no ar em `https://searud.vhmac.com`, com o dono logando.
- **Passos [manual]:**
  1. **Variáveis do Environment `production`** (valores de `terraform output github_environment_variables`): `gh variable set GCP_PROJECT_ID --env production --body <valor>`, e o mesmo para `GCP_REGION`, `WIF_PROVIDER`, `DEPLOY_SA_EMAIL` e `PUBLIC_URL`. Conferir com `gh variable list --env production`.
  2. **Ligar o deploy:** `gh variable set DEPLOY_ENABLED --body true`.
  3. **Disparar:** `gh workflow run deploy.yml` (ou um merge na `main`). Acompanhar: o *guard*, o `auth` (WIF), o push, a trava (que **pula** no primeiro deploy por causa da imagem *hello*), o job `migrate`, o `services update` e o *smoke test*.
  4. **Whitelist:** `gcloud run jobs execute searud-job --region us-central1 --args=whitelist,sync,--prune --wait`; conferir a saída (só contagens).
  5. **Ligar o probe:** em `infra/terraform.tfvars` colocar `enable_startup_probe = true`; `terraform plan` deve mostrar **só** o probe; `terraform apply`.
  6. **Testar:** abrir `https://searud.vhmac.com`, entrar com Google, conferir "Olá, {nome}" e o indicador de conexão (WebSocket) em "Conectado"; `https://searud.vhmac.com/healthz` com `version` = SHA do deploy.
- **Pronto quando:**
  - [ ] o workflow `deploy` terminou verde e o `/healthz` mostra o SHA;
  - [ ] o dono logou e o indicador de conexão ficou "Conectado" pelo domínio;
  - [ ] `terraform plan` depois do passo 5 = "No changes"; o `startup_probe` aparece na revisão;
  - [ ] a imagem do app está no Artifact Registry `searud` e a revisão usa essa imagem;
  - [ ] **teste negativo do WIF:** `gh workflow run deploy.yml --ref <branch-de-teste>` é **recusado** (política do Environment e/ou condição do WIF).
- **Atenção:** se o probe `/readyz` falhar na revisão nova, o Cloud Run não promove a revisão e a antiga segue (7.6): olhar os logs do Cloud Run e do Postgres antes de qualquer reversão. Em caso de emergência, `DEPLOY_ENABLED=false` pausa novos deploys.

---

### S0-19 · **[manual]** Aceite e fechamento da S0

- **Quem:** dono, com um amigo. **Porte:** M.
- **Branch / PR:** `chore/s0-19-close-sprint` · `chore: close sprint 0 and clean up bootstrap code`.
- **Depende de:** S0-18.
- **Ler antes:** spec 10 (todos os critérios A1 a A13), 11 (riscos), 9 (custos), Apêndice A.
- **Objetivo:** provar o "pronto quando" do roadmap com evidências e deixar o repositório limpo para a S1.
- **Passos [manual]:**
  1. **Percorrer a tabela da seção 10 (A1 a A13)**, colando as evidências (sem IDs nem e-mails) na descrição do PR de fechamento.
  2. **Amigo:** colocar o e-mail dele em `searud-allowed-emails` (nova versão, destruindo a antiga), rodar `whitelist sync`, ele loga; um **terceiro e-mail fora da lista** é barrado e **nenhuma linha** aparece em `users`/`sessions` (A3).
  3. **PR de teste do amigo (A4, A5):** o amigo faz *fork*, altera um arquivo inócuo e abre o PR; o dono aprova a primeira execução do CI; os 5 checks passam; o dono aprova e faz o *squash merge*; o deploy publica sozinho (`/healthz` = SHA do merge).
  4. **Derrubar a revisão e subir de novo (A6)** e o teste de reinício da VM; **backup e restauração (A9)**; WebSocket estável por ≥ 10 min pelo domínio (A8); `request.ip` correto (2.4).
  5. **Limpeza:** PR removendo o bloco `import` e a variável `budget_id` (5.9), confirmando `terraform plan` = "No changes".
  6. **Custos:** conferir o relatório de faturamento 7 dias depois (A13) e a seção 9.1.
  7. **Documentação:** atualizar `.specs/roadmap.md` (S0 concluída, M1 alcançado) e, se o dono aprovar, promover as decisões propostas (Apêndice A) a **D19 em diante** em `.specs/fundacao/grill.md`; atualizar o `AGENTS.md` (infra e deploy, com links dos runbooks); registrar as decisões sobre os riscos R01 a R21 que ficaram em aberto.
- **Pronto quando:**
  - [ ] A1 a A13 com evidência anexada; nenhum item vermelho sem decisão registrada;
  - [ ] `terraform plan` limpo e sem o bloco `import`;
  - [ ] roadmap atualizado; ADRs coerentes com o que foi feito (inclusive a 0006, que passa de "proposta" a "aceita" se o dono aprovar);
  - [ ] lista de pendências para a S1 anotada (administração da whitelist, alerta de backup, documentação de rollback, rotina de recriação do COS).
- **Atenção:** o aceite só vale com um **amigo de verdade**; teste com uma segunda conta própria não substitui o critério (D4, D6, roadmap).

---

## 5. Checklist de fechamento da S0 (resumo)

- [ ] `https://searud.vhmac.com` no ar; o dono e um amigo logam; e-mail fora da whitelist é barrado.
- [ ] PR de teste de um amigo passou nos gates e o merge publicou sozinho.
- [ ] Derrubar a revisão e subir de novo não quebrou nada; backup restaurado com sucesso.
- [ ] `terraform plan` limpo; nenhum IP externo, NAT ou chave de service account.
- [ ] Nenhum ID de faturamento, ID de organização ou e-mail de pessoa no repositório.
- [ ] Custos dentro da seção 9 da spec; alerta de orçamento ativo e gerenciado pelo Terraform.
- [ ] Riscos R01 a R21 com decisão do dono registrada ou pendência explícita para a S1.
