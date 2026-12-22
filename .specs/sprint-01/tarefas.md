# Tarefas da S1 · Telas iniciais

Status: **concluída em 2026-12-22** (spec e tarefas aprovadas pelo dono em 2026-12-14; aceite em produção e decisões propostas `S1 DP-01` a `DP-14` aprovadas em 2026-12-22) · Atualizado em: 2026-12-22 · Spec: `.specs/sprint-01/spec.md` (todas as seções citadas aqui são dela)

Entregue pelos PRs: spec/tarefas/prompts #36, S1-01 #37, S1-02 #38, S1-06 #39, S1-03 #40, S1-04 #41, S1-05 #42, S1-07 #43, S1-08 #44, S1-09 #45, S1-10 #46; a S1-11 é o PR de fechamento.

São **11 tarefas ordenadas**. Cada uma cabe em **um PR revisável** ou combina passo do dono com PR, marcado **[dono]**. Nenhuma tarefa começa antes de o dono aprovar a spec (fundação D18).

## 1. Regras comuns (valem para toda tarefa)

1. **Ler antes de escrever:** `AGENTS.md`, as seções da spec citadas na tarefa e a seção 9 (aceite e riscos). A spec manda; se surgir escolha fora da spec, registrar como "decisão proposta" no PR com justificativa curta.
2. **Uma tarefa = um PR.** Branch a partir da `main` atualizada (`feat/s1-NN-slug`, `fix/s1-NN-slug` ou `chore/s1-NN-slug`). Commits e título do PR em **Conventional Commits, em inglês**; descrição do PR e documentação em português, com o checklist do template. O agente executor faz push, grava a descrição em `.pr-body-s1-NN.md` (fora do git) e **não abre o PR nem faz merge**: a branch passa pela revisão independente (fundação D25) e depois a sessão principal abre o PR e faz o *squash merge* (modo automático aprovado pelo dono).
3. **Antes do push:** `pnpm check` verde (lint, typecheck, testes e build) e `bash .github/scripts/check-no-sensitive.sh` verde. Em tarefas de servidor com banco, os testes de integração contra Postgres real precisam passar (`pnpm db:up` local e serviço Postgres no CI).
4. **Segurança e repo público:** nenhum e-mail real (só `example.com`), nenhum segredo, nenhuma imagem PNG/JPEG bruta no git. E-mails em logs sempre mascarados via `maskEmail`.
5. **Migrações Drizzle:** alterou `apps/server/src/db/schema.ts`? Rodar `pnpm --filter @searud/server db:generate` e commitar o SQL + `meta/*`; o passo "Generated files are committed" do CI valida isso.
6. **Rotas TanStack Router:** criou ou renomeou arquivo em `apps/web/src/routes/`? Rodar o build do web e commitar `apps/web/src/routeTree.gen.ts` atualizado.
7. **Interface:** só tokens semânticos (`tokens.css`), CSS puro com prefixo `ui-` em `components/ui/`, foco por teclado visível, respeito a `prefers-reduced-motion`, sem CSS-in-JS nem `<style>` injetado. Todo componente novo em `components/ui/` entra na `/design-system`.
8. **Arquivos compartilhados** (seção 3.3): fazer apenas a mudança da sua tarefa; quem entra depois faz `rebase`. Nunca resolver `pnpm-lock.yaml` à mão.
9. **Testes existentes permanecem verdes** sem mudar asserções sem justificativa explícita no PR.

---

## 2. Visão geral

Porte: P = pequeno, M = médio, G = grande (referência de revisão, não de prazo).

| ID | Título | Quem | Porte | Depende de | Ação do dono? |
|---|---|---|---|---|---|
| S1-01 | Herdados da I2: Zod `jitless` (CSP), erros mobile 320 px, Marca 360 px e ignore `docs/arte/s1/` | agente | P | aprovação da spec | não |
| S1-02 | Contratos compartilhados em `packages/shared` (preferências, campanhas, convites e sessões) | agente | M | S1-01 | não |
| S1-03 | Servidor I: esquema Drizzle, migração, `requireSessionUser`, `returnTo` seguro e `/api/preferences` | agente | G | S1-02 | não |
| S1-04 | Servidor II: API de campanhas, ajustes de Regras, sair da campanha e agendamento de sessão | agente | G | S1-03 | não |
| S1-05 | Servidor III: convites por e-mail, notificações e links compartilháveis com rate limit | agente | G | S1-03 | não |
| S1-06 | Web I: novos primitivos UI (`Badge`, `TextArea`, `Toggle`, `RangeSlider`, `ChoiceCard`) + `/design-system` | agente | M | S1-01 | não |
| S1-07 | Web II: `AppShell`, menu completo na `/`, tela `/opcoes` e qualidade gráfica na cena | agente | M | S1-02, S1-03, S1-06 | não |
| S1-08 | Web III: telas `/campanhas` (Minhas campanhas) e `/campanhas/nova` (Criar campanha) | agente | M | S1-04, S1-07 | não |
| S1-09 | Web IV: `/campanhas/$campaignId`, `/notificacoes` e `/convite/$code` | agente | G | S1-04, S1-05, S1-07 | não |
| S1-10 | **[dono + agente]** Fundo em 4 camadas (parallax) na tela inicial | dono + agente | M | S1-07 + arte em `docs/arte/s1/` | **sim** (gerar 4 imagens) |
| S1-11 | **[dono + PR]** Aceite em produção (com amigo) e fechamento da S1 | dono + agente | M | S1-08, S1-09, S1-10 | **sim** (aceite) |

---

## 3. Ordem e paralelismo

### 3.1 Dependências
```text
S1-01 ─┬─► S1-02 ─► S1-03 ─┬─► S1-04 ───────────────────────┬─► S1-08 ──┐
       │                   ├─► S1-05 ───────────────────────┼─► S1-09 ──┼─► S1-11
       └─► S1-06 ──────────┴───────────────► S1-07 ─────────┴─► S1-10 ──┘
                                                                  ▲
                                          [dono: docs/arte/s1/] ──┘
```

### 3.2 Ondas
| Onda | Tarefas | Observação |
|---|---|---|
| 1 | `S1-01` | Desbloqueia CSP/Zod e `docs/arte/s1/`; o dono já pode gerar as 4 imagens em paralelo usando `docs/arte/prompts-s1/` |
| 2 | `S1-02`, `S1-06` | Independentes: contratos Zod (`packages/shared`) e novos primitivos UI (`apps/web`) |
| 3 | `S1-03` | Esquema Drizzle, migração, auth guard, `returnTo` e `/api/preferences` |
| 4 | `S1-04`, `S1-05`, `S1-07` | Em paralelo: campanhas (server), convites (server), e menu/`/opcoes` (web) |
| 5 | `S1-08`, `S1-09` | Em paralelo: telas de campanhas + detalhe/convites/notificações |
| 6 | `S1-10` | Entra assim que o dono salvar e aprovar as 4 imagens em `docs/arte/s1/` (pode rodar junto com a onda 5 se as imagens já estiverem prontas) |
| 7 | `S1-11` | Aceite ponta a ponta em produção pelo dono + amigo e PR de fechamento |

### 3.3 Arquivos compartilhados
| Arquivo | Tarefas | Regra |
|---|---|---|
| `packages/shared/src/index.ts` | S1-01, S1-02 | Só acrescentar exportações |
| `apps/server/src/app.ts` | S1-03, S1-04, S1-05 | Registrar cada grupo de rotas antes de `registerSpa` |
| `apps/web/src/lib/api.ts` | S1-07, S1-08, S1-09 | Acrescentar funções de API por domínio |
| `apps/web/src/components/ui/index.ts` | S1-06 | Só S1-06 altera |
| `apps/web/src/routeTree.gen.ts` | S1-07, S1-08, S1-09 | Regenerar pelo build após rebase |
| `apps/web/src/assets/assets.test.ts` | S1-01, S1-10 | S1-01 libera `prompts-s1`; S1-10 ajusta orçamento das camadas |

---

## 4. Tarefas

---

### S1-01 · Herdados da I2: Zod `jitless` (CSP), erros mobile 320 px, Marca 360 px e ignore `docs/arte/s1/`

- **Quem:** agente. **Porte:** P.
- **Branch / PR:** `fix/s1-01-i2-followups-and-csp` · `fix(web): enable zod jitless csp fix, mobile auth errors and brand scroll`.
- **Depende de:** aprovação da spec.
- **Ler antes:** spec 1.3 (item 1), 8 e R01; `packages/shared/src/http.ts`, `apps/web/src/lib/auth-errors.ts`, `apps/web/src/design-system/design-system.css`, `apps/web/src/assets/assets.test.ts`, `.gitignore`.
- **Objetivo:** fechar os 3 ajustes herdados da I2 e preparar o repo para a trilha de arte da S1.
- **Alterar / criar:**
  - `packages/shared/src/zod.ts`: chama `z.config({ jitless: true })` e reexporta `z`; `packages/shared/src/http.ts` e `ws.ts` importam `z` de `./zod`; `packages/shared/src/index.ts` reexporta `z` (ou garante inicialização no import).
  - `apps/web/src/main.tsx`: importa `@searud/shared` (ou chama `z.config({ jitless: true })`) antes de subir o roteador.
  - `apps/web/src/lib/auth-errors.ts` e `auth-errors.test.ts`: encurtar as mensagens para ≤ 56 caracteres (S1 DP-14), mantendo clareza e voz/tom, para caberem em 2 linhas na `Notification` a 320 px.
  - `apps/web/src/design-system/design-system.css`: impedir overflow horizontal em 360 px na seção Marca (`.ds-favicon-zoom { max-inline-size: 100%; block-size: auto; }` e ajuste no container se necessário).
  - `.gitignore`: adicionar `docs/arte/s1/`.
  - `apps/web/src/assets/assets.test.ts`: atualizar o regex de `entry.prompt` para aceitar `prompts-i2` e `prompts-s1`.
- **Pronto quando:**
  - [ ] teste confirma `z.config().jitless === true` ao importar `@searud/shared`;
  - [ ] `pnpm build` servido pelo Fastify local não gera nenhuma violação de CSP no console ao abrir `/` e `/design-system`;
  - [ ] todas as 5 mensagens de `AUTH_ERROR_MESSAGES` têm ≤ 56 chars e passam no teste;
  - [ ] nenhum scroll horizontal a 360 px na seção Marca;
  - [ ] `pnpm check` e `check-no-sensitive.sh` verdes.

---

### S1-02 · Contratos compartilhados em `packages/shared`

- **Quem:** agente. **Porte:** M.
- **Branch / PR:** `feat/s1-02-shared-contracts` · `feat(shared): add contracts for preferences, campaigns, invites and game sessions`.
- **Depende de:** S1-01. **Em paralelo com:** S1-06.
- **Ler antes:** spec 2 inteira e DP-05 a DP-07.
- **Objetivo:** definir todos os schemas Zod e tipos compartilhados da S1 para liberar servidor e web em paralelo.
- **Criar / alterar (`packages/shared/src/`):**
  - `preferences.ts` + `preferences.test.ts`
  - `game-sessions.ts` + `game-sessions.test.ts`
  - `campaigns.ts` + `campaigns.test.ts`
  - `invites.ts` + `invites.test.ts`
  - `index.ts`: exportar todos os novos schemas, constantes (`DEFAULT_USER_PREFERENCES`, `DEFAULT_SOTDL_SETTINGS`, `DEFAULT_FREE_SETTINGS`) e tipos.
- **Pronto quando:**
  - [ ] exemplos válidos aceitos e inválidos rejeitados (incluindo limites de volume 0–100, tamanho de nome/descrição, `ruleset` × `rulesetSettings` cruzado rejeitado, e-mail inválido rejeitado, código de convite fora do tamanho rejeitado);
  - [ ] todos os módulos usam `z` de `./zod` (`jitless: true`);
  - [ ] `pnpm check` verde.

---

### S1-03 · Servidor I: esquema Drizzle, migração, `requireSessionUser`, `returnTo` seguro e `/api/preferences`

- **Quem:** agente. **Porte:** G.
- **Branch / PR:** `feat/s1-03-server-schema-preferences` · `feat(server): add s1 schema, migrations, session guard, safe returnTo and preferences api`.
- **Depende de:** S1-02.
- **Ler antes:** spec 1.3 (itens 2 e 3), 3 inteira, 4.1 e R06; `apps/server/src/db/schema.ts`, `apps/server/src/auth/oidc.ts`, `apps/server/src/auth/routes.ts`.
- **Objetivo:** subir toda a base de dados aditiva da S1, padronizar o guard de autenticação, liberar o retorno seguro de `/convite/$code` no OAuth e entregar `/api/preferences`.
- **Criar / alterar (`apps/server`):**
  - `src/db/schema.ts`: adicionar as 6 tabelas (`user_preferences`, `campaigns`, `campaign_members`, `campaign_invites`, `campaign_invite_links`, `game_sessions`) com todas as constraints e índices (incluindo índices parciais únicos).
  - Gerar `drizzle/0001_*.sql` e `drizzle/meta/*` com `drizzle-kit generate`.
  - `src/auth/guard.ts` (+ testes): helper `requireSessionUser` reutilizável em toda rota `/api/*` autenticada (devolve `401 ApiError` + `Cache-Control: no-store`).
  - `src/auth/oidc.ts` e `src/auth/routes.ts` (+ testes): aceitar `?returnTo=` em `GET /auth/login`, validar estritamente `/^\/convite\/[A-Za-z0-9_-]{16,64}$/`, guardar em `OidcPending` (cookie assinado) e redirecionar para `pending.returnTo ?? '/'` no sucesso do `/auth/callback`.
  - `src/preferences/{repo,routes}.ts` (+ testes unitários e `*.int.test.ts` contra Postgres real): `GET /api/preferences` e `PUT /api/preferences`.
  - `src/app.ts`: registrar rotas de preferências.
- **Pronto quando:**
  - [ ] `drizzle-kit generate` não produz diff adicional (CI "Generated files are committed" passa);
  - [ ] migração aplica em banco limpo e reaplicar é no-op;
  - [ ] testes provam que `returnTo` aceita `/convite/<valido>` e descarta URLs externas (`https://evil.com`, `//evil.com`, `/campanhas`, `/convite/../../x`);
  - [ ] testes de integração cobrem `GET /api/preferences` (401 sem sessão, 200 com defaults sem criar linha) e `PUT /api/preferences` (400 payload inválido, 403 sem `Origin`, 200 persistindo e atualizando);
  - [ ] `pnpm check` verde.

---

### S1-04 · Servidor II: API de campanhas, ajustes de Regras, sair da campanha e agendamento de sessão

- **Quem:** agente. **Porte:** G.
- **Branch / PR:** `feat/s1-04-server-campaigns` · `feat(server): add campaigns api, ruleset settings, leave and session scheduling`.
- **Depende de:** S1-03. **Em paralelo com:** S1-05 e S1-07.
- **Ler antes:** spec 1.3 (item 2), 2.2, 2.4, 3.2, 3.3, 3.6, 4.2, DP-04, DP-05 e DP-07.
- **Objetivo:** entregar todo o ciclo de campanhas e agendamento de sessão no servidor, com isolamento estrito de autorização.
- **Criar / alterar (`apps/server`):**
  - `src/campaigns/repo.ts`, `src/campaigns/routes.ts`, `src/campaigns/routes.int.test.ts` (e unitários onde couber).
  - Endpoints: `GET /api/campaigns`, `POST /api/campaigns`, `GET /api/campaigns/:campaignId` (já consultando `campaign_invites` pendentes e o link ativo não expirado em `campaign_invite_links` para `role === 'gm'`, pois ambas as tabelas já existem na S1-03), `PATCH /api/campaigns/:campaignId`, `POST /api/campaigns/:campaignId/leave`, `POST /api/campaigns/:campaignId/sessions`, `PATCH /api/campaigns/:campaignId/sessions/:sessionId`.
  - Registrar em `src/app.ts`.
- **Pronto quando:**
  - [ ] criar campanha (`sotdl` e `free`) cria campanha + membro `gm` ativo numa transação;
  - [ ] usuário fora da campanha (ou que já saiu com `status = 'left'`) recebe `404` em `GET`/`PATCH`/`POST`;
  - [ ] mestre vê `pendingInvites` e `activeInviteLink` no detalhe da campanha; jogador ativo vê a campanha sem receber `pendingInvites`, `activeInviteLink` nem e-mail de outros membros, e recebe `403` ao tentar editar ajustes ou agendar/liberar sessão;
  - [ ] `POST .../leave` muda `status` para `'left'` e grava `left_at` sem apagar a linha; mestre tentando sair recebe `409`;
  - [ ] `POST .../sessions` cria a próxima sessão `prepared` (recusa `409` se já houver uma `prepared`) e `PATCH .../sessions/:id` atualiza data/hora/título e `entryOpen` (`entryOpenedAt`);
  - [ ] `pnpm check` verde com Postgres real.

---

### S1-05 · Servidor III: convites por e-mail, notificações e links compartilháveis

- **Quem:** agente. **Porte:** G.
- **Branch / PR:** `feat/s1-05-server-invites` · `feat(server): add email invites, notifications and shareable invite links`.
- **Depende de:** S1-03. **Em paralelo com:** S1-04 e S1-07.
- **Ler antes:** spec 1.3 (itens 2, 5 e 6), 2.3, 3.4, 3.5, 4.3, DP-03, DP-06 e R05.
- **Objetivo:** entregar os dois canais de convite aprovados pelo dono (e-mail + link compartilhável) e a caixa de notificações.
- **Criar / alterar (`apps/server`):**
  - `src/invites/repo.ts`, `src/invites/routes.ts`, `src/invites/routes.int.test.ts` (e unitários para geração/validação de código).
  - Endpoints: `GET /api/notifications`, `POST /api/campaigns/:campaignId/invites`, `DELETE /api/campaigns/:campaignId/invites/:inviteId`, `POST /api/invites/:inviteId/accept`, `POST /api/invites/:inviteId/decline`, `POST /api/campaigns/:campaignId/invite-link`, `DELETE /api/campaigns/:campaignId/invite-link`, `GET /api/invite-links/:code`, `POST /api/invite-links/:code/accept`.
  - Rate limit dedicado (`30/min` por IP) no escopo de `/api/invite-links/*`.
  - Registrar em `src/app.ts`.
- **Pronto quando:**
  - [ ] convite por e-mail normaliza caixa, impede duplicata pendente (`409`), impede convidar membro já ativo (`409`), permite reconvidar ex-membro (`left`), e mascara e-mail nos logs;
  - [ ] `GET /api/notifications` lista só convites `pending` do e-mail do usuário logado; aceitar cria ou reativa (`rejoined: true`, `left_at = null`) o registro em `campaign_members`;
  - [ ] gerar novo link revoga o anterior; revogar invalida imediatamente (`404`); link expirado devolve `expired: true` no GET e `410` no accept;
  - [ ] aceitar via link marca eventuais convites pendentes por e-mail desse usuário nessa campanha como `accepted`;
  - [ ] rate limit testado em `/api/invite-links/*`;
  - [ ] `pnpm check` verde com Postgres real e sem e-mails reais fora de `example.com`.

---

### S1-06 · Web I: novos primitivos UI + `/design-system`

- **Quem:** agente. **Porte:** M.
- **Branch / PR:** `feat/s1-06-ui-primitives` · `feat(web): add badge, textarea, toggle, range slider and choice card ui components`.
- **Depende de:** S1-01. **Em paralelo com:** S1-02, S1-03.
- **Ler antes:** spec 5 e DP-08; `apps/web/src/styles/tokens.css`, `apps/web/src/components/ui/TextField.tsx`, `apps/web/src/design-system/sections/Components.tsx`.
- **Objetivo:** adicionar os 5 primitivos necessários para os formulários e telas da S1 no mesmo padrão visual da I2.
- **Criar / alterar (`apps/web/src/`):**
  - `components/ui/Badge.{tsx,css,test.tsx}`
  - `components/ui/TextArea.{tsx,css,test.tsx}`
  - `components/ui/Toggle.{tsx,css,test.tsx}`
  - `components/ui/RangeSlider.{tsx,css,test.tsx}`
  - `components/ui/ChoiceCard.{tsx,css,test.tsx}`
  - `components/ui/index.ts`: exportar os 5 componentes e tipos.
  - `design-system/demos/*` e `design-system/sections/Components.tsx`: adicionar demos interativas de cada componente.
- **Pronto quando:**
  - [ ] nenhuma cor primitiva fora de `tokens.css` (`tokens.test.ts` verde); sem `<style>` injetado;
  - [ ] todos têm testes de acessibilidade (papel ARIA, rótulo ligado, teclado, `disabled`, erro no `TextArea`);
  - [ ] `/design-system` exibe todos em estados normal/ativo/desabilitado sem quebrar em 360 px;
  - [ ] `pnpm check` verde.

---

### S1-07 · Web II: `AppShell`, menu completo na `/`, tela `/opcoes` e qualidade gráfica

- **Quem:** agente. **Porte:** M.
- **Branch / PR:** `feat/s1-07-title-menu-and-options` · `feat(web): wire full title menu, app shell, options screen and graphics quality`.
- **Depende de:** S1-02, S1-03, S1-06. **Em paralelo com:** S1-04, S1-05.
- **Ler antes:** spec 6.1, 6.2, 6.3, 7.3, DP-09, DP-10 e R07; `apps/web/src/routes/index.tsx`, `apps/web/src/components/title/*`.
- **Objetivo:** ativar o menu completo da tela inicial logada, criar a moldura das telas internas (`AppShell`) e entregar a tela `/opcoes` com efeito real na qualidade gráfica da cena.
- **Criar / alterar (`apps/web/src/`):**
  - `lib/api.ts`: helper genérico `apiFetch` (JSON + erros estruturados) + `fetchPreferences`, `savePreferences`, `fetchNotifications` (tolerante enquanto S1-05 não entrar ou já usando o contrato da S1-02).
  - `lib/preferences.ts` (+ testes): leitura/escrita em `localStorage` (`searud.preferences.v1`) e aplicação de `data-graphics-quality` no `document.documentElement`.
  - `components/AppShell.{tsx,css,test.tsx}`: cabeçalho de navegação das telas internas (letreiro → `/`, `Campanhas`, `Notificações` com badge, `Opções`, `Sair`).
  - `components/title/TitleMenu.tsx` (+ testes): menu logado com **Minhas campanhas**, **Criar campanha**, **Notificações** (badge), **Opções** e **Sair** (importando direto dos arquivos UI, sem barrel `ui/index.ts`, R07).
  - `components/title/TitleScene.{tsx,css,test.tsx}`: respeitar `graphicsQuality` (`low` desliga névoa e não monta brasas; `medium` reduz brasas para 6; `high` completo; `prefers-reduced-motion` sempre prevalece).
  - `routes/index.tsx`, `routes/opcoes.tsx`, `routes/opcoes.test.tsx`, `routeTree.gen.ts` regenerado.
- **Pronto quando:**
  - [ ] `/` logado exibe todos os itens do menu funcionando e sem importar `ui/index.ts`;
  - [ ] `/opcoes` carrega do servidor, permite editar áudio e qualidade gráfica, aplica qualidade gráfica imediatamente e salva com `Notification` de confirmação;
  - [ ] `/opcoes` sem sessão redireciona para `/`;
  - [ ] `pnpm check` verde.

---

### S1-08 · Web III: telas `/campanhas` (Minhas campanhas) e `/campanhas/nova` (Criar campanha)

- **Quem:** agente. **Porte:** M.
- **Branch / PR:** `feat/s1-08-campaigns-list-and-create` · `feat(web): add my campaigns and create campaign screens`.
- **Depende de:** S1-04, S1-07. **Em paralelo com:** S1-09.
- **Ler antes:** spec 6.4 e DP-05.
- **Objetivo:** listar campanhas ativas do usuário e criar novas campanhas escolhendo Regras (`SotDL` ou `Livre`) e ajustes.
- **Criar / alterar (`apps/web/src/`):**
  - `lib/api.ts`: `fetchCampaigns`, `createCampaign`.
  - `routes/campanhas.index.tsx` (ou `campanhas.tsx` + layout conforme padrão TanStack Router) e `routes/campanhas.nova.tsx`, com CSS dedicado e testes.
  - `routeTree.gen.ts` regenerado.
- **Pronto quando:**
  - [ ] `/campanhas` exibe estado vazio, lista com selos `Mestre`/`Jogador` e `SotDL`/`Livre`, data da próxima sessão formatada em pt-BR, e atalho para notificações se houver pendentes;
  - [ ] `/campanhas/nova` alterna os ajustes conforme a escolha `SotDL` × `Livre`, exibe o aviso de trava após a primeira sessão, valida campos com feedback acessível e navega para `/campanhas/$campaignId` ao criar;
  - [ ] `pnpm check` verde.

---

### S1-09 · Web IV: `/campanhas/$campaignId`, `/notificacoes` e `/convite/$code`

- **Quem:** agente. **Porte:** G.
- **Branch / PR:** `feat/s1-09-campaign-detail-invites-notifications` · `feat(web): add campaign detail, session scheduling, invites and notifications screens`.
- **Depende de:** S1-04, S1-05, S1-07. **Em paralelo com:** S1-08.
- **Ler antes:** spec 6.5, 6.6, DP-11 e R04.
- **Objetivo:** entregar a tela da campanha (próxima sessão + botão condicionado + mestre + sair), a caixa de notificações e o aceite por link compartilhável.
- **Criar / alterar (`apps/web/src/`):**
  - `lib/session-entry.ts` + `session-entry.test.ts`: função pura `getSessionEntryState(session, now)` e utilitários de conversão `datetime-local` ⇄ ISO UTC.
  - `lib/api.ts`: clientes de detalhe/update/leave/sessions/invites/invite-links.
  - `routes/campanhas.$campaignId.tsx` (+ subcomponentes e testes): próxima sessão com relógio que reavalia a cada 15s, botão "Entrar na sessão" (ativo só quando `now >= scheduledFor && entryOpenedAt !== null`, abrindo `Modal` informativo da S2), controles do mestre (agendar/reagendar, liberar/fechar entrada, convite por e-mail + lista pendente + revogar, link compartilhável gerar/copiar/regenerar/revogar, editar ajustes), participantes, histórico vazio, e modal "Sair da campanha" (só para jogador).
  - `routes/notificacoes.tsx` (+ testes): aceitar/recusar convites por e-mail.
  - `routes/convite.$code.tsx` (+ testes): fluxo deslogado (`/auth/login?returnTo=/convite/$code`) e fluxo logado (prévia, expirado, já membro, aceitar).
  - `routeTree.gen.ts` regenerado.
- **Pronto quando:**
  - [ ] testes unitários cobrem todos os 5 estados de `getSessionEntryState` e conversão de timezone;
  - [ ] testes de tela cobrem visão do mestre × visão do jogador (jogador não vê painel do mestre e vê "Sair da campanha"; mestre não vê "Sair da campanha");
  - [ ] `/convite/$code` deslogado gera `<a href="/auth/login?returnTo=/convite/...">`;
  - [ ] `/notificacoes` aceita/recusa e atualiza a lista;
  - [ ] `pnpm check` verde.

---

### S1-10 · **[dono + agente]** Fundo em 4 camadas (parallax) na tela inicial

- **Quem:** dono (gerar e aprovar as 4 imagens) + agente (pipeline + integração). **Porte:** M.
- **Branch / PR:** `feat/s1-10-title-parallax-layers` · `feat(web): add layered parallax title scene from s1 art batch`.
- **Depende de:** S1-07 e o lote bruto salvo pelo dono em `docs/arte/s1/` (`camada-ceu.png`, `camada-colinas.png`, `camada-castelo.png`, `camada-frente.png`).
- **Ler antes:** spec 7 inteira, DP-12, DP-13, R02 e R03; `docs/runbooks/art-assets.md`, `tools/art/build_ui_assets.py`.
- **Passos [dono]:**
  1. Rodar os 4 prompts de `docs/arte/prompts-s1/`, conferindo no checklist da bíblia (seção 12).
  2. Salvar em `docs/arte/s1/` e informar modelo e data de geração.
- **Passos [agente]:**
  1. Atualizar `tools/art/build_ui_assets.py` para processar o lote S1 (keying `#FF00FF` + defringe nas camadas 2–4, resize 16:9 até 1920×1080, geração determinística dos 4 WebP em `apps/web/src/assets/scene/title-layer-{sky,hills,keep,foreground}.webp`).
  2. Gerar prévias sobre fundo claro, escuro e xadrez no scratchpad (fora do git) para validar ausência de halo e alinhamento do horizonte.
  3. Atualizar `apps/web/src/assets/provenance.json` e `apps/web/src/assets/assets.test.ts` (limites por camada e soma ≤ 420 KB; remover `title-background.webp` se não houver outro consumidor).
  4. Atualizar `TitleScene.{tsx,css,test.tsx}` para compor as 4 camadas em parallax (câmera lenta + ponteiro sutil em `graphicsQuality = 'high'`; estático com `prefers-reduced-motion` ou `graphicsQuality = 'low'`).
  5. Conferir tamanho do primeiro carregamento da `/` servido pelo Fastify (≤ 600 KB imagens+fontes, ≤ 900 KB total) e anotar no PR.
- **Pronto quando:**
  - [ ] 4 camadas sem halo, horizonte alinhado, dentro do orçamento (`assets.test.ts` verde) e nenhum PNG/JPEG bruto no git;
  - [ ] parallax respeita `prefers-reduced-motion` e `graphicsQuality`;
  - [ ] `pnpm check` e `check-no-sensitive.sh` verdes.

---

### S1-11 · **[dono + PR]** Aceite em produção e fechamento da S1

- **Quem:** dono (aceite com um amigo em `https://searud.vhmac.com`), depois agente (PR de fechamento). **Porte:** M.
- **Branch / PR:** `chore/s1-11-close-sprint` · `chore: close sprint s1 and record approved decisions`.
- **Depende de:** S1-08, S1-09, S1-10 (todas na `main` e publicadas em produção).
- **Ler antes:** spec 9 (A1 a A14) e Apêndice A.
- **Passos [dono]:**
  1. Em `https://searud.vhmac.com`: conferir a tela inicial em 4 camadas (computador e celular), alterar Opções (qualidade gráfica e áudio) e recarregar.
  2. Criar uma campanha (`SotDL`), convidar um amigo por **e-mail** e testar também o **link compartilhável**; o amigo aceita e os dois veem a campanha com a próxima sessão agendada.
  3. Testar o botão "Entrar na sessão" antes e depois de liberar a entrada; testar o amigo saindo da campanha e sendo reconvidado.
  4. Aprovar ou ajustar as decisões propostas (S1 DP-01 a DP-14).
- **Passos [PR]:**
  1. Promover as decisões aprovadas para `.specs/produto/grill.md`, `.specs/dominio/grill.md` e `.specs/fundacao/grill.md` (riscar a pendência de convites/whitelist no `roadmap.md` e em `produto/grill.md`).
  2. Marcar a S1 como concluída no `.specs/roadmap.md` e atualizar o "Estado atual" do `AGENTS.md`.
  3. Anexar as evidências de A1 a A14 na descrição do PR (sem dados pessoais nem e-mails).
- **Pronto quando:**
  - [x] A1 a A14 comprovados em produção;
  - [x] decisões promovidas, roadmap e `AGENTS.md` atualizados;
  - [x] `pnpm check` e `check-no-sensitive.sh` verdes.

---

## 5. Checklist de fechamento da S1 (resumo)

- [x] Console limpo de violações de CSP (Zod `jitless` ativo); mobile 320/360 px corrigido.
- [x] Opções salvas no servidor e qualidade gráfica com efeito imediato na cena.
- [x] Criar campanha (`SotDL` e `Livre`), convites por e-mail + link compartilhável, notificações e sair preservando vínculo validados com um amigo em produção.
- [x] Próxima sessão agendada e botão "Entrar na sessão" respeitando data/hora + liberação do mestre.
- [x] Fundo em 4 camadas com parallax aprovado em produção e dentro do orçamento de peso.
- [x] Decisões promovidas, roadmap e `AGENTS.md` atualizados.
