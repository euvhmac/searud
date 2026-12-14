# Spec da S1 · Telas iniciais

Status: **aprovada pelo dono em 2026-12-14** (fundação D18: nenhum agente executa sem spec aprovada) · Atualizado em: 2026-12-14

Tarefas: `.specs/sprint-01/tarefas.md`. Prompts de arte da sprint: `docs/arte/prompts-s1/`.
Fontes lidas: `AGENTS.md`, `.specs/roadmap.md` (S1 e pendências), `.specs/produto/grill.md` (D5 a D9, D13, D14, D24 a D29), `.specs/dominio/grill.md` (D3, D7, D8, D14, D15), `.specs/fundacao/grill.md` (D3, D11, D13, D17, D18, D25, D28, D31, D32), `.specs/exploracao/grill.md` (D21, D28 a D31), `.specs/sprint-i2/spec.md`, `apps/server/src/` e `apps/web/src/`.

---

## 0. Contexto e convenções

### 0.1 Objetivo e "pronto quando" (roadmap S1)
A S1 transforma o esqueleto autenticado da S0 e o design system da I2 na **jornada inicial jogável do Searud**: o usuário entra pela tela inicial animada (com fundo em camadas e parallax), ajusta suas opções, cria campanhas (escolhendo **Regras** `SotDL` ou `Livre` e seus ajustes), convida amigos por **e-mail** ou por **link compartilhável**, aceita convites na **caixa de notificações**, acompanha a **tela da campanha** com a próxima sessão agendada e pode **sair da campanha** preservando seu vínculo (e futuro personagem) para uma eventual volta.

**Pronto quando** (roadmap): você cria uma campanha, convida um amigo, ele aceita pela notificação (e testamos também o link compartilhável) e os dois veem a campanha com a próxima sessão agendada, com o botão de entrar respeitando data/hora e liberação do mestre — tudo em produção com o fundo em camadas aprovado. Critérios verificáveis na seção 9.

### 0.2 Decisões do dono fechadas na preparação da S1 (2026-12-14)
1. **Convites de campanha × whitelist (fecha a pendência bloqueante da S1):** convite funciona por **e-mail** e por **link compartilhável** gerado pelo mestre. A whitelist de acesso ao site continua sob administração exclusiva do dono via CLI (`whitelist sync`). Quando `AUTH_OPEN_SIGNUP=false`, um convidado só consegue entrar no Searud se o e-mail dele estiver na whitelist; quando `AUTH_OPEN_SIGNUP=true` (fundação D32), qualquer conta Google verificada entra no site, mas só vê e acessa campanhas onde é membro ativo ou convidado.
2. **Canal de exclusão de cadastro (`/privacidade`):** mantém o texto atual ("fale com quem administra o Searud") sem autoexclusão na S1.
3. **Fundo em camadas da tela inicial (parallax):** prompts das 4 camadas criados agora em `docs/arte/prompts-s1/`; a integração das camadas (`S1-10`) aguarda o dono gerar e aprovar o lote antes do fechamento da S1 (`S1-11`), enquanto as demais tarefas (`S1-01` a `S1-09`) correm sem bloqueio sobre a cena atual da I2.
4. **Condução:** mesmo modo automático da S0/I2 (fundação D25 e D28): após aprovação desta spec, agentes executam em branches próprias, revisor independente revisa antes do PR, e a sessão principal abre os PRs e faz *squash merge*.

### 0.3 Convenções desta spec
- **Decisão proposta (S1 DP-nn):** escolha que os logs não definem em detalhe; todas listadas no Apêndice A com justificativa curta. Ao fechar a S1 (`S1-11`), o dono decide quais promover para `.specs/produto/grill.md` e `.specs/dominio/grill.md`.
- **Idioma (fundação D17):** código, rotas de API, nomes de colunas e identificadores em inglês (`campaigns`, `ruleset`, `sotdl`, `free`); rotas de tela em português (`/opcoes`, `/campanhas`, `/notificacoes`, `/convite/$code`) — coerente com `/privacidade` — e textos da interface em português do Brasil seguindo as 6 regras de voz e tom (produto D24).
- **Repo público:** nenhum e-mail real, segredo ou imagem PNG/JPEG bruta entra no git. Exemplos e testes usam apenas `example.com`.
- **Migrações seguras (S0 DP-29):** toda migração Drizzle da S1 é estritamente aditiva (compatível com a revisão anterior do Cloud Run durante o deploy).

### 0.4 Fora do escopo da S1
- Tempo real da sessão, protocolo de comandos/eventos, antessala conectada, log append-only e `liveSessions` real: **S2**. Na S1, clicar em "Entrar na sessão" (quando liberada) abre um modal claro avisando que a entrada está liberada e a antessala ao vivo entra na S2.
- Motor de regras executável, ficha de personagem, criação de personagem, bolsa/loadout: **S3 e S4**.
- Mapa, grid, névoa, dados e combate: **S5 a S7**.
- Biblioteca do mestre, tabelas de encontro e IA: **S8 e S9**.
- Envio real de e-mails (SMTP/Resend): convites por e-mail entregam direto na **caixa de notificações** dentro do Searud (e o link compartilhável cobre o envio por WhatsApp/Discord). Nenhum serviço de e-mail externo é provisionado (mantém o custo em ~US$ 0–3/mês).
- Motion (`motion`) e animações de layout complexas: não são necessários na S1; transições continuam em CSS puro com tokens (produto D25).

### 0.5 Decisões herdadas e como a S1 as cumpre
| Origem | Decisão | Onde a S1 cumpre |
|---|---|---|
| produto D5 a D8 | Três camadas; Regras `SotDL` ou `Livre` escolhidas ao criar; ajustes editáveis; Regras travadas após 1ª sessão | seções 2.2, 3.2, 4.3 e 6.4 |
| produto D13 | Jornada: tela inicial → Opções / Minhas campanhas / Criar campanha / Convites + Notificações / Tela da campanha / Sair preservando personagem | seção 6 |
| produto D24 a D29 | Tokens semânticos, CSS puro `ui-*`, 9-slice, `/design-system` viva, voz e tom | seções 5 e 6 |
| domínio D3, D7, D8 | Campanha contém sessões; ciclo `prepared` → `live` ⇄ `paused` → `completed` | seções 2.4 e 3.6 |
| domínio D14, D15 | Qualquer usuário cria campanha e vira mestre dela; sair não apaga o vínculo/personagem | seções 3.3 e 4.3 |
| fundação D32 | Login aberto por ora; **toda** autorização de campanha checa participação ativa | seção 1.3 e 4 |
| exploração D21 | Presets de qualidade gráfica no cliente (`low`/`medium`/`high`) | seções 2.1, 6.2 e 7.3 |
| exploração D28 a D31 | Pipeline `tools/art/build_ui_assets.py`, `provenance.json`, orçamento de peso, bruto fora do git | seção 7 |

---

## 1. Arquitetura e segurança

### 1.1 Visão geral
```text
apps/web (React 19 + TanStack Router + Design System I2/S1)
  ├── /                       TitleScreen (cena em camadas + menu completo logado)
  ├── /opcoes                 Áudio, qualidade gráfica (aplica na hora) e conta
  ├── /campanhas              Minhas campanhas (ativas) + atalho criar/notificações
  ├── /campanhas/nova         Criar campanha (SotDL ou Livre + ajustes)
  ├── /campanhas/$campaignId  Detalhe, próxima sessão, participantes, mestre (convites/ajustes), histórico, sair
  ├── /notificacoes           Convites por e-mail pendentes (aceitar/recusar)
  ├── /convite/$code          Prévia e aceite de link compartilhável (com retorno após login)
  ├── /privacidade            Pública (inalterada)
  └── /design-system          Pública (acrescenta demos dos novos primitivos da S1)
        │  fetch JSON (mesma origem, cookie de sessão + header Origin)
        ▼
apps/server (Fastify 5 + Drizzle + Postgres 17)
  ├── /auth/login?returnTo=…  OIDC + PKCE + retorno seguro só para /convite/…
  ├── /api/me                 Usuário atual (inalterado)
  ├── /api/preferences        GET / PUT preferências do usuário
  ├── /api/campaigns…         CRUD de campanha, sair e agendamento de sessão
  ├── /api/notifications      GET convites pendentes por e-mail
  ├── /api/invites…           Aceitar / recusar convite por e-mail
  └── /api/invite-links…      Prévia / aceite de link (com rate limit)
        ▲
packages/shared (Zod 4 com z.config({ jitless: true }))
  └── contratos HTTP compartilhados (parse nas duas pontas)
```

### 1.2 Mapa de arquivos (entre colchetes, a tarefa que cria ou altera)
```text
.gitignore                                       ignorar docs/arte/s1/ [S1-01]
packages/shared/src/
  zod.ts                                         z.config({ jitless: true }) [S1-01]
  index.ts                                       reexporta novos contratos [S1-01, S1-02]
  preferences.ts (+ .test.ts)                    [S1-02]
  campaigns.ts (+ .test.ts)                      [S1-02]
  invites.ts (+ .test.ts)                        [S1-02]
  game-sessions.ts (+ .test.ts)                  [S1-02]
apps/server/
  drizzle/0001_*.sql (+ meta/*)                  migração aditiva das 6 tabelas [S1-03]
  src/
    app.ts                                       registra novas rotas [S1-03, S1-04, S1-05]
    db/schema.ts                                 6 tabelas novas [S1-03]
    auth/
      guard.ts (+ .test.ts)                      helper requireSessionUser [S1-03]
      oidc.ts, routes.ts (+ testes)              returnTo seguro no login [S1-03]
    preferences/
      repo.ts, routes.ts (+ unit/int tests)      [S1-03]
    campaigns/
      repo.ts, routes.ts (+ unit/int tests)      [S1-04]
    invites/
      repo.ts, routes.ts (+ unit/int tests)      [S1-05]
apps/web/src/
  lib/
    auth-errors.ts (+ .test.ts)                  mensagens curtas para 320 px [S1-01]
    api.ts (+ .test.ts)                          fetchJson + clientes de API S1 [S1-07, S1-08, S1-09]
    preferences.ts (+ .test.ts)                  cache local + sincronia + qualidade gráfica [S1-07]
    session-entry.ts (+ .test.ts)                regra pura do botão "Entrar na sessão" [S1-09]
  assets/
    assets.test.ts                               aceita prompts-s1 e orçamento de camadas [S1-01, S1-10]
    provenance.json                              4 entradas das camadas [S1-10]
    scene/title-layer-{sky,hills,keep,foreground}.webp  [S1-10]
  components/ui/
    Badge.{tsx,css,test.tsx}                     [S1-06]
    TextArea.{tsx,css,test.tsx}                  [S1-06]
    Toggle.{tsx,css,test.tsx}                    [S1-06]
    RangeSlider.{tsx,css,test.tsx}               [S1-06]
    ChoiceCard.{tsx,css,test.tsx}                [S1-06]
    index.ts                                     exporta novos primitivos [S1-06]
  components/title/
    TitleMenu.tsx (+ testes)                     menu logado real + contador de notificações [S1-07]
    TitleScene.{tsx,css,test.tsx}                qualidade gráfica [S1-07] + 4 camadas parallax [S1-10]
  components/AppShell.tsx (+ .css, .test.tsx)    barra de navegação das telas internas [S1-07]
  design-system/
    design-system.css                            fix scroll horizontal 360 px [S1-01]
    demos/* e sections/Components.tsx            demos dos 5 novos primitivos [S1-06]
  routes/
    index.tsx                                    carrega notificações e passa ao menu [S1-07]
    opcoes.tsx                                   [S1-07]
    campanhas.index.tsx (ou campanhas/index.tsx) [S1-08]
    campanhas.nova.tsx                           [S1-08]
    campanhas.$campaignId.tsx                    [S1-09]
    notificacoes.tsx                             [S1-09]
    convite.$code.tsx                            [S1-09]
    routeTree.gen.ts                             regenerado e commitado [S1-07, S1-08, S1-09]
tools/art/build_ui_assets.py                     suporte às 4 camadas da S1 [S1-10]
```

### 1.3 Regras de segurança obrigatórias na S1
1. **Zod 4 `jitless` (S1 DP-01):** `packages/shared/src/zod.ts` executa `z.config({ jitless: true })` como primeiro import em todos os módulos de `@searud/shared` (e também no `apps/web/src/main.tsx` antes de importar rotas/contratos). Isso desativa a compilação JIT do Zod 4, eliminando a chamada `Function("")` que gerava aviso de violação de `script-src 'self'` no navegador.
2. **Autorização fechada por participação (fundação D32):**
   - Toda rota `/api/campaigns/*`, `/api/notifications`, `/api/invites/*`, `/api/invite-links/*` e `/api/preferences` exige sessão válida (`401` sem cookie válido).
   - Qualquer acesso a uma campanha por quem não é membro **`active`** (incluindo quem já saiu com `status = 'left'`) responde **`404`** (`{ error: 'not_found' }`) — nunca `403`, para não revelar se um UUID de campanha existe.
   - Ações exclusivas do mestre (editar campanha/ajustes, convidar, revogar convite, gerenciar link, agendar/liberar sessão) verificam `role === 'gm'` e `status === 'active'`, respondendo **`403`** para jogadores da mesma campanha e **`404`** para quem não pertence a ela.
   - Convite por e-mail só pode ser aceito/recusado se `normalizeEmail(user.email) === invite.email`.
3. **`returnTo` seguro no login (S1 DP-02):** `GET /auth/login?returnTo=/convite/<code_valido>` aceita **apenas** caminhos que casem com `/^\/convite\/[A-Za-z0-9_-]{16,64}$/` (qualquer outro valor é ignorado e vira `'/'`). O valor validado é guardado dentro do cookie assinado `OidcPending` (junto com `state`, `nonce` e `codeVerifier`), nunca lido de query string no `/auth/callback`. Zero risco de *open redirect*.
4. **CSRF:** `registerOriginCheck` já bloqueia qualquer `POST`, `PUT`, `PATCH` ou `DELETE` sem `Origin === PUBLIC_URL`. Nenhum endpoint de mutação pode usar `GET`.
5. **Rate limit nos links de convite (S1 DP-03):** `GET /api/invite-links/:code` e `POST /api/invite-links/:code/accept` ficam sob `@fastify/rate-limit` dedicado (`30` requisições/minuto por IP), somado aos 128 bits de entropia do `code`.
6. **Privacidade e logs:** e-mails de convites são sempre mascarados via `maskEmail()` antes de irem a qualquer log. O corpo de `/api/campaigns/:id` para **jogadores** não expõe a lista de e-mails de convites pendentes nem o link de convite (só o mestre vê). Na lista de participantes de uma campanha, exibe-se o nome de exibição (`name ?? 'Jogador'`) — e-mail dos membros só aparece para o próprio usuário ou para o mestre (S1 DP-04).

---

## 2. Contratos compartilhados (`packages/shared`)

Todos os schemas usam o `z` configurado com `jitless: true`.

### 2.1 Preferências (`preferences.ts`)
- `GraphicsQualitySchema = z.enum(['low', 'medium', 'high'])`
- `VolumeSchema = z.number().int().min(0).max(100)`
- `UserPreferencesSchema = z.object({ masterVolume: VolumeSchema, sfxVolume: VolumeSchema, musicVolume: VolumeSchema, muted: z.boolean(), graphicsQuality: GraphicsQualitySchema })`
- `DEFAULT_USER_PREFERENCES`: `{ masterVolume: 80, sfxVolume: 80, musicVolume: 60, muted: false, graphicsQuality: 'high' }`
- `UpdatePreferencesRequestSchema = UserPreferencesSchema` (PUT idempotente com o estado completo).

### 2.2 Campanhas e ajustes de Regras (`campaigns.ts`) — S1 DP-05
- `RulesetSchema = z.enum(['sotdl', 'free'])`
- `CampaignRoleSchema = z.enum(['gm', 'player'])`
- `SotdlSettingsSchema = z.strictObject({ startingLevel: z.number().int().min(0).max(3), useCorruption: z.boolean(), useInsanity: z.boolean(), startingEquipment: z.enum(['standard', 'gm_defined']), diagonalRule: z.enum(['one_square', 'alternating_1_2']) })`
  - `DEFAULT_SOTDL_SETTINGS`: `{ startingLevel: 0, useCorruption: true, useInsanity: true, startingEquipment: 'standard', diagonalRule: 'one_square' }`
  - Nota: os ajustes refletem escolhas reais de campanha sem invadir atributos fixos das Regras (produto D6). A regra de diagonal fica como ajuste de campanha (alinhada à pendência P36; a S5 lê esse campo). Usar `z.strictObject` sem `.default()` nos campos impede que um payload cruzado (`sotdl` × `free`) passe silenciosamente ou que `z.union` converta `free` em `sotdl`.
- `FreeSettingsSchema = z.strictObject({ allowPlayerFreeRolls: z.boolean() })`
  - `DEFAULT_FREE_SETTINGS`: `{ allowPlayerFreeRolls: true }`
- `CampaignRulesConfigSchema = z.discriminatedUnion('ruleset', [ z.object({ ruleset: z.literal('sotdl'), rulesetSettings: SotdlSettingsSchema }), z.object({ ruleset: z.literal('free'), rulesetSettings: FreeSettingsSchema }) ])`
- `CreateCampaignRequestSchema`:
  - `name`: `z.string().trim().min(2).max(80)`
  - `description`: `z.string().trim().max(500).default('')`
  - mais a união discriminada `ruleset` + `rulesetSettings` (`CampaignRulesConfigSchema`).
- `UpdateCampaignRequestSchema`:
  - `name`: opcional (`min(2).max(80)`)
  - `description`: opcional (`max(500)`)
  - `rulesetSettings`: `z.union([SotdlSettingsSchema, FreeSettingsSchema]).optional()` (validado no servidor contra o schema exato do `ruleset` atual da campanha; `ruleset` nunca muda neste endpoint — produto D7).
- `CampaignMemberSchema`: `{ userId: z.uuid(), displayName: z.string(), role: CampaignRoleSchema, joinedAt: z.iso.datetime(), email?: z.email() }` (`email` incluído só quando quem pede é o mestre ou o próprio membro).
- `CampaignSummarySchema`: `{ id: z.uuid(), name: z.string(), description: z.string(), ruleset: RulesetSchema, role: CampaignRoleSchema, memberCount: z.number().int().min(1), nextSession: GameSessionSummarySchema.nullable(), createdAt: z.iso.datetime() }`
- `CampaignListResponseSchema`: `{ campaigns: z.array(CampaignSummarySchema) }`
- `CampaignDetailSchema`: união discriminada por `ruleset` (`sotdl` → `SotdlSettingsSchema`, `free` → `FreeSettingsSchema`) combinada com os campos de resumo + `rulesetLocked: z.boolean()`, `members: z.array(CampaignMemberSchema)`, `completedSessions: z.array(GameSessionSummarySchema)`, e (somente para o mestre, `undefined` para jogador): `pendingInvites?: z.array(CampaignEmailInviteSchema)`, `activeInviteLink?: InviteLinkSchema.nullable()`.

### 2.3 Convites e notificações (`invites.ts`)
- `InviteStatusSchema = z.enum(['pending', 'accepted', 'declined', 'revoked'])`
- `CreateEmailInviteRequestSchema = z.object({ email: z.string().trim().max(254).pipe(z.email()) })`
- `CampaignEmailInviteSchema = z.object({ id: z.uuid(), email: z.email(), status: InviteStatusSchema, createdAt: z.iso.datetime() })`
- `NotificationInviteSchema = z.object({ id: z.uuid(), campaignId: z.uuid(), campaignName: z.string(), ruleset: RulesetSchema, gmDisplayName: z.string(), createdAt: z.iso.datetime() })`
- `NotificationsResponseSchema = z.object({ invites: z.array(NotificationInviteSchema) })`
- `InviteLinkSchema = z.object({ code: z.string().min(16).max(64), expiresAt: z.iso.datetime().nullable(), createdAt: z.iso.datetime() })`
- `CreateInviteLinkRequestSchema = z.object({ expiresInDays: z.number().int().min(1).max(30).nullable().default(7) })` (S1 DP-06: padrão de 7 dias, podendo ser sem expiração se o mestre escolher `null`).
- `InviteLinkPreviewSchema = z.object({ code: z.string(), campaignId: z.uuid(), campaignName: z.string(), ruleset: RulesetSchema, gmDisplayName: z.string(), alreadyMember: z.boolean(), expired: z.boolean() })`
- `AcceptInviteResponseSchema = z.object({ campaignId: z.uuid(), rejoined: z.boolean() })`

### 2.4 Sessões agendadas (`game-sessions.ts`)
- `GameSessionStatusSchema = z.enum(['prepared', 'live', 'paused', 'completed'])`
- `GameSessionSummarySchema = z.object({ id: z.uuid(), number: z.number().int().min(1), title: z.string(), status: GameSessionStatusSchema, scheduledFor: z.iso.datetime().nullable(), entryOpenedAt: z.iso.datetime().nullable() })`
- `ScheduleSessionRequestSchema = z.object({ title: z.string().trim().max(100).default(''), scheduledFor: z.iso.datetime() })`
- `UpdateSessionRequestSchema = z.object({ title: z.string().trim().max(100).optional(), scheduledFor: z.iso.datetime().nullable().optional(), entryOpen: z.boolean().optional() })`

---

## 3. Banco de dados e migrações (`apps/server/src/db/`)

Migração `0001_s1_campaigns_and_prefs.sql` gerada via `drizzle-kit generate` e commitada. Todas as tabelas novas são aditivas (nenhuma coluna existente em `users`, `sessions` ou `allowed_emails` muda).

### 3.1 `user_preferences`
| Coluna | Tipo | Regra |
|---|---|---|
| `user_id` | `uuid` PK FK → `users.id` ON DELETE CASCADE | 1 linha por usuário |
| `master_volume` | `integer` NOT NULL DEFAULT 80 | `CHECK (0..100)` |
| `sfx_volume` | `integer` NOT NULL DEFAULT 80 | `CHECK (0..100)` |
| `music_volume` | `integer` NOT NULL DEFAULT 60 | `CHECK (0..100)` |
| `muted` | `boolean` NOT NULL DEFAULT false | |
| `graphics_quality` | `text` NOT NULL DEFAULT `'high'` | `CHECK (IN ('low','medium','high'))` |
| `updated_at` | `timestamptz` NOT NULL DEFAULT now() | |

### 3.2 `campaigns`
| Coluna | Tipo | Regra |
|---|---|---|
| `id` | `uuid` PK DEFAULT random | |
| `name` | `text` NOT NULL | `CHECK (char_length(name) BETWEEN 2 AND 80)` |
| `description` | `text` NOT NULL DEFAULT `''` | |
| `ruleset` | `text` NOT NULL | `CHECK (IN ('sotdl','free'))` |
| `ruleset_settings` | `jsonb` NOT NULL DEFAULT `'{}'` | validado por Zod na entrada/saída |
| `ruleset_locked` | `boolean` NOT NULL DEFAULT false | trava na S2 ao abrir a 1ª sessão |
| `gm_user_id` | `uuid` NOT NULL FK → `users.id` | criador da campanha |
| `created_at` | `timestamptz` NOT NULL DEFAULT now() | |
| `updated_at` | `timestamptz` NOT NULL DEFAULT now() | |

### 3.3 `campaign_members`
| Coluna | Tipo | Regra |
|---|---|---|
| `campaign_id` | `uuid` NOT NULL FK → `campaigns.id` ON DELETE CASCADE | PK composta `(campaign_id, user_id)` |
| `user_id` | `uuid` NOT NULL FK → `users.id` ON DELETE CASCADE | índice `campaign_members_user_status_idx (user_id, status)` |
| `role` | `text` NOT NULL | `CHECK (IN ('gm','player'))` |
| `status` | `text` NOT NULL DEFAULT `'active'` | `CHECK (IN ('active','left'))` |
| `joined_at` | `timestamptz` NOT NULL DEFAULT now() | |
| `left_at` | `timestamptz` NULL | preenchido ao sair; limpo ao reentrar |

**Preservação do vínculo (domínio D15):** sair da campanha **nunca** faz `DELETE` em `campaign_members`. Atualiza `status = 'left', left_at = now()`. Quando o jogador aceita um novo convite (e-mail ou link), a mesma linha volta para `status = 'active', left_at = null`, mantendo `campaign_id + user_id` intacto para os personagens que a S4 vai anexar a esse par.

### 3.4 `campaign_invites` (convites por e-mail)
| Coluna | Tipo | Regra |
|---|---|---|
| `id` | `uuid` PK DEFAULT random | |
| `campaign_id` | `uuid` NOT NULL FK → `campaigns.id` ON DELETE CASCADE | |
| `invited_by_user_id` | `uuid` NOT NULL FK → `users.id` | |
| `email` | `text` NOT NULL | `CHECK (email = lower(email))` |
| `status` | `text` NOT NULL DEFAULT `'pending'` | `CHECK (IN ('pending','accepted','declined','revoked'))` |
| `created_at` | `timestamptz` NOT NULL DEFAULT now() | |
| `responded_at` | `timestamptz` NULL | |

Índices:
- `campaign_invites_pending_unique` (UNIQUE parcial em `(campaign_id, email) WHERE status = 'pending'`) — impede convites pendentes duplicados.
- `campaign_invites_email_status_idx (email, status)` — leitura rápida da caixa de notificações.

### 3.5 `campaign_invite_links` (links compartilháveis — S1 DP-06)
| Coluna | Tipo | Regra |
|---|---|---|
| `id` | `uuid` PK DEFAULT random | |
| `campaign_id` | `uuid` NOT NULL FK → `campaigns.id` ON DELETE CASCADE | índice `(campaign_id, revoked_at)` |
| `created_by_user_id` | `uuid` NOT NULL FK → `users.id` | |
| `code` | `text` NOT NULL UNIQUE | 16 bytes `randomBytes` em `base64url` (22 chars, 128 bits de entropia) |
| `expires_at` | `timestamptz` NULL | padrão `+7 dias` |
| `revoked_at` | `timestamptz` NULL | ao gerar novo link, revoga o ativo anterior |
| `created_at` | `timestamptz` NOT NULL DEFAULT now() | |

**Por que guardar `code` e não hash (S1 DP-06):** diferente do cookie de sessão, um link de convite é um código revogável que o mestre precisa consultar e copiar de novo na tela da campanha (ex.: para mandar a outro amigo no Discord). Um índice parcial único `campaign_invite_links_one_active_idx` em `(campaign_id) WHERE revoked_at IS NULL` garante no banco no máximo 1 link não revogado por campanha; ao gerar um novo ou revogar, o anterior deixa de valer imediatamente.

### 3.6 `game_sessions`
| Coluna | Tipo | Regra |
|---|---|---|
| `id` | `uuid` PK DEFAULT random | |
| `campaign_id` | `uuid` NOT NULL FK → `campaigns.id` ON DELETE CASCADE | |
| `number` | `integer` NOT NULL | `CHECK (number >= 1)`; UNIQUE `(campaign_id, number)` |
| `title` | `text` NOT NULL DEFAULT `''` | |
| `status` | `text` NOT NULL DEFAULT `'prepared'` | `CHECK (IN ('prepared','live','paused','completed'))` |
| `scheduled_for` | `timestamptz` NULL | data e hora da próxima sessão |
| `entry_opened_at` | `timestamptz` NULL | não nulo quando o mestre liberou a entrada |
| `created_at` | `timestamptz` NOT NULL DEFAULT now() | |
| `updated_at` | `timestamptz` NOT NULL DEFAULT now() | |

Índice parcial `game_sessions_one_prepared_idx` UNIQUE em `(campaign_id) WHERE status = 'prepared'` (S1 DP-07: na S1 existe no máximo 1 próxima sessão `prepared` por campanha, simplificando a tela da campanha; a S8 pode remover essa restrição se o mestre preparar várias sessões adiantadas).

---

## 4. API HTTP (`apps/server`)

Todas as rotas sob `/api/*` devolvem `Cache-Control: no-store` e corpo JSON validado com `@searud/shared`. Erros seguem `ApiErrorSchema`.

### 4.1 Preferências
| Rota | Resposta | Regras |
|---|---|---|
| `GET /api/preferences` | `200 UserPreferences` | Se ainda não houver linha, devolve `DEFAULT_USER_PREFERENCES` sem escrever no banco. |
| `PUT /api/preferences` | `200 UserPreferences` | Valida com `UpdatePreferencesRequestSchema`, faz upsert em `user_preferences`. |

### 4.2 Campanhas e sessões
| Rota | Resposta | Regras |
|---|---|---|
| `GET /api/campaigns` | `200 CampaignListResponse` | Lista só campanhas com `campaign_members.status = 'active'`, ordenadas pela próxima sessão mais próxima (ou `created_at DESC`). |
| `POST /api/campaigns` | `201 CampaignDetail` | Em transação: cria `campaigns` (`gm_user_id = user.id`) e `campaign_members` (`role = 'gm', status = 'active'`). |
| `GET /api/campaigns/:campaignId` | `200 CampaignDetail` | `404` se UUID inválido, campanha inexistente ou usuário não for membro `active`. Inclui `pendingInvites` (`status = 'pending'`) e `activeInviteLink` (`revoked_at IS NULL` e não expirado, ou `null`) **apenas** se `role === 'gm'`. |
| `PATCH /api/campaigns/:campaignId` | `200 CampaignDetail` | Só `gm` ativo (`403` para jogador, `404` para fora). Valida `rulesetSettings` contra o `ruleset` da campanha. |
| `POST /api/campaigns/:campaignId/leave` | `204` | Só `player` ativo. Se for `gm`, responde `409 { error: 'gm_cannot_leave', message: '...' }`. Marca `status = 'left', left_at = now()`. |
| `POST /api/campaigns/:campaignId/sessions` | `201 GameSessionSummary` | Só `gm` ativo. Cria a próxima sessão `prepared` (`number = max(number) + 1`, começando em `1`) com `title` e `scheduledFor`. Se já existe uma `prepared`, responde `409 { error: 'session_already_scheduled' }` (usar `PATCH`). |
| `PATCH /api/campaigns/:campaignId/sessions/:sessionId` | `200 GameSessionSummary` | Só `gm` ativo. Só edita sessão com `status = 'prepared'`. Atualiza `title`, `scheduledFor` e/ou `entryOpen` (`true` → `entryOpenedAt = now()`, `false` → `entryOpenedAt = null`). |

### 4.3 Convites e notificações
| Rota | Resposta | Regras |
|---|---|---|
| `GET /api/notifications` | `200 NotificationsResponse` | Lista `campaign_invites` com `email = normalizeEmail(user.email)` e `status = 'pending'`, mais recentes primeiro. |
| `POST /api/campaigns/:campaignId/invites` | `201 CampaignEmailInvite` | Só `gm` ativo. Normaliza e-mail. Recusa com `409` se já houver membro `active` com esse e-mail (`already_member`) ou convite `pending` (`already_invited`). Se o e-mail pertencer a um ex-membro (`left`), **permite** convidar novamente (domínio D15). Loga com `maskEmail`. |
| `DELETE /api/campaigns/:campaignId/invites/:inviteId` | `204` | Só `gm` ativo. Marca `status = 'revoked', responded_at = now()` se `pending`; `404` caso contrário. |
| `POST /api/invites/:inviteId/accept` | `200 AcceptInviteResponse` | Só destinatário (`invite.email === normalizeEmail(user.email)` e `status === 'pending'`; `404` se não for dele, `409` se já respondido/revogado). Em transação: marca convite `accepted`, faz upsert em `campaign_members` (`role = 'player', status = 'active', left_at = null`); `rejoined = true` se a linha já existia como `'left'`. |
| `POST /api/invites/:inviteId/decline` | `204` | Só destinatário e `pending`. Marca `declined, responded_at = now()`. |
| `POST /api/campaigns/:campaignId/invite-link` | `201 InviteLink` | Só `gm` ativo. Em transação: revoga link ativo anterior da campanha (`revoked_at = now()`) e cria novo `code` de 16 bytes base64url. |
| `DELETE /api/campaigns/:campaignId/invite-link` | `204` | Só `gm` ativo. Revoga o link ativo (idempotente). |
| `GET /api/invite-links/:code` | `200 InviteLinkPreview` | Autenticado + rate limit (30/min). `404` se `code` não existe ou `revoked_at != null`. Se expirado, retorna `expired: true` (a UI mostra aviso claro). Indica `alreadyMember: true` se usuário já é membro `active`. |
| `POST /api/invite-links/:code/accept` | `200 AcceptInviteResponse` | Autenticado + rate limit (30/min). `404` se inexistente/revogado; `410` (`invite_expired`) se expirado. Em transação: se já for membro `active`, retorna `200` idempotente (`rejoined: false`); senão faz upsert em `campaign_members` (`player`, `active`, `left_at = null`) e marca eventuais convites `pending` por e-mail desse usuário nessa campanha como `accepted`. |

---

## 5. Novos primitivos de UI (`apps/web/src/components/ui/`) — S1 DP-08

Seguindo `AGENTS.md` e produto D25: CSS puro com prefixo `ui-`, variantes por `data-*`, só tokens semânticos (`tokens.css`), sem CSS-in-JS nem `<style>` injetado, foco visível por teclado e `prefers-reduced-motion`. Todos entram no `components/ui/index.ts` e na seção Componentes da `/design-system`.

| Componente | Uso na S1 | Detalhes de design e acessibilidade |
|---|---|---|
| `Badge` | Contador de notificações no menu, selo `SotDL`/`Livre`, papel `Mestre`/`Jogador`, status de sessão | `data-tone="neutral \| ember \| success \| danger"`. Borda de ferro (`--surface-raised`) ou acento `--accent`. Contraste ≥ 4,5:1 garantido pelos tokens. |
| `TextArea` | Descrição da campanha | Mesmo visual/acessibilidade do `TextField` (rótulo ligado, `aria-describedby`, `aria-invalid`, contador opcional de caracteres), borda em ferro escuro com foco em `--accent`. |
| `Toggle` | Mudo de áudio, ajustes booleanos de Regras (corrupção, insanidade, rolagens livres) | `<button role="switch" aria-checked>` (ou Base UI `Switch`), rótulo e descrição opcional, teclado (`Space`/`Enter`), estado ligado em brasa (`--accent`). |
| `RangeSlider` | Volumes em Opções (geral, música, efeitos) | `<input type="range">` nativo estilizado com tokens (trilha `--surface-raised`, preenchimento `--accent`, indicador tabular-nums `0%–100%`), rótulo ligado por `id`. |
| `ChoiceCard` | Escolha de Regras (`SotDL` × `Livre`) e presets de qualidade gráfica (`Baixa` / `Média` / `Alta`) | Grupo com `role="radiogroup"` e botões/radios estilizados como placas de ferro escuro com seleção em anel/brilho `--accent` e título curto. |

---

## 6. Telas e fluxos (`apps/web`)

### 6.1 Estrutura de navegação (`AppShell`) — S1 DP-09
- A tela inicial (`/`) continua tela cheia (`TitleScreen`, sem barra superior).
- As telas internas autenticadas (`/opcoes`, `/campanhas`, `/campanhas/nova`, `/campanhas/$campaignId`, `/notificacoes`, `/convite/$code`) usam um `AppShell` limpo sobre `--surface-page`: cabeçalho compacto com o letreiro pequeno clicável (volta para `/`), navegação direta (`Campanhas`, `Notificações` com `Badge` quando > 0, `Opções`) e botão `Sair`, com o conteúdo principal dentro de `Frame` / `Panel`.
- **Proteção de rotas autenticadas:** loader das telas internas chama `fetchMe()`; se `null`, redireciona para `/` (exceto `/convite/$code`, que mostra a tela de entrada com `<a href="/auth/login?returnTo=/convite/...">Entrar com Google para aceitar</a>`).

### 6.2 Tela inicial (`/`)
- **Deslogado:** mantém a composição da I2 ("Entrar com Google" e "Política de privacidade"), com mensagens de `?auth_error=` corrigidas para 320 px.
- **Logado:** o menu no terço esquerdo sobre a cena animada passa a exibir:
  1. Saudação (`Olá, {nome}`) + `ConnectionIndicator` discreto
  2. **Minhas campanhas** → `/campanhas`
  3. **Criar campanha** → `/campanhas/nova`
  4. **Notificações** (com `Badge` em brasa quando há convites pendentes) → `/notificacoes`
  5. **Opções** → `/opcoes`
  6. **Sair** (ação de logout)
- **Importante (orçamento de bundle):** o menu da `/` continua importando direto dos arquivos (`components/ui/Button`, `Badge`, `Notification`), sem importar o barrel `components/ui/index.ts`, para não puxar Base UI (`Modal`/`Tooltip`) no primeiro carregamento da `/` (decisão da I2).

### 6.3 Opções (`/opcoes`)
Três blocos claros dentro da janela:
1. **Áudio:** `Toggle` "Silenciar tudo" + `RangeSlider` para Volume geral, Música e Efeitos sonoros (com aviso discreto: *"Salvo na sua conta; será aplicado quando a trilha e os efeitos sonoros entrarem nas sessões"*).
2. **Qualidade gráfica:** `ChoiceCard` com **Baixa** (sem névoa, sem brasas e sem parallax — ideal para máquinas mais fracas), **Média** (parallax suave e menos brasas) e **Alta** (efeito completo). **Tem efeito imediato** no atributo `data-graphics-quality` do `document.documentElement` (lido por `TitleScene`), além de salvar no servidor e no `localStorage` (`searud.preferences.v1`).
3. **Conta:** nome, e-mail mascarado ou completo da própria conta, link para `/privacidade` e botão **Sair**.
- Salvamento automático com debounce (ou botão "Salvar alterações" com feedback via `Notification`) — **S1 DP-10:** salvamento explícito ao clicar "Salvar opções" + aplicação imediata da prévia de qualidade gráfica, com `Notification` de confirmação ("Opções salvas.") ou erro claro se falhar. Simples, previsível e sem race condition de debounce.

### 6.4 Minhas campanhas (`/campanhas`) e Criar campanha (`/campanhas/nova`)
- **Minhas campanhas:**
  - Grade/lista de cartões (`Panel`) para cada campanha ativa: nome, descrição curta, `Badge` das Regras (`SotDL` ou `Livre`), `Badge` do papel (`Mestre` ou `Jogador`), contagem de participantes e status da próxima sessão (data/hora formatada em `pt-BR` no fuso do navegador, ou "Sem sessão agendada").
  - Estado vazio com botão **Criar campanha** e, se houver convites pendentes, banner de atalho para **Notificações**.
- **Criar campanha:**
  - `TextField` Nome da campanha (obrigatório, 2–80 chars), `TextArea` Descrição (opcional, até 500 chars).
  - `ChoiceCard` **Regras:** **Shadow of the Demon Lord** (automação de regras a partir da S3) × **Livre** (sem automação de regras; o mestre decide os resultados na mão).
  - Aviso visível abaixo do seletor: *"As Regras não podem ser trocadas depois da primeira sessão. Os ajustes continuam editáveis."* (produto D7).
  - Bloco dinâmico **Ajustes das Regras**:
    - Para `SotDL`: Nível inicial (0 a 3), Usar Corrupção (`Toggle`), Usar Insanidade (`Toggle`), Equipamento inicial (`Padrão` / `Definido pelo mestre`), Diagonais no grid (`1 casa` / `Alternar 1-2`).
    - Para `Livre`: Permitir rolagens livres dos jogadores fora de pedido do mestre (`Toggle`).
  - Ao criar, navega para `/campanhas/$campaignId`.

### 6.5 Tela da campanha (`/campanhas/$campaignId`)
1. **Cabeçalho:** nome, descrição, `Badge` das Regras, `Badge` do papel (`Mestre` / `Jogador`) e botão voltar para Minhas campanhas.
2. **Próxima sessão (bloco principal):**
   - Regra pura em `apps/web/src/lib/session-entry.ts` (`getSessionEntryState(session, now)` — **S1 DP-11**):
     - Sem sessão agendada (ou `scheduledFor === null`) → `'none'`
     - `scheduledFor` no futuro e `entryOpenedAt === null` → `'waiting_time_and_gm'` ("Falta chegar o horário e o mestre liberar a entrada.")
     - `scheduledFor` no futuro mas `entryOpenedAt !== null` → `'waiting_time'` ("O mestre já liberou; o botão ativa no horário marcado.")
     - `scheduledFor <= now` e `entryOpenedAt === null` → `'waiting_gm'` ("Horário atingido. Aguardando o mestre liberar a entrada.")
     - `scheduledFor <= now` e `entryOpenedAt !== null` → `'open'` (botão **Entrar na sessão** **ativo**!)
   - A tela reavalia o relógio a cada 15 segundos (e no `visibilitychange`) para o botão ativar sozinho quando bater a hora.
   - Clicar em **Entrar na sessão** (quando `'open'`) abre um `Modal`: *"Entrada liberada! A antessala em tempo real chega na próxima etapa (S2)."*
   - **Controles do mestre no bloco da próxima sessão:**
     - Se não houver sessão agendada: formulário "Agendar próxima sessão" (título opcional + `<input type="datetime-local">`, convertido para ISO UTC no envio).
     - Se houver: botão **Liberar entrada** / **Fechar entrada** e botão **Reagendar** (edita data/hora/título).
3. **Participantes:** lista de membros ativos (mestre destacado primeiro).
4. **Painel do Mestre (só para `role === 'gm'`):**
   - **Convidar por e-mail:** `TextField` + botão "Enviar convite" + lista de convites pendentes com botão "Revogar".
   - **Link de convite compartilhável:** botão "Gerar link de convite" (ou exibe o link atual `${window.location.origin}/convite/${code}` com botão **Copiar link**, validade, botão **Gerar novo** e **Revogar**).
   - **Ajustes da campanha:** formulário para editar nome, descrição e `rulesetSettings` (com o `ruleset` exibido como leitura).
5. **Histórico de sessões:** seção pronta com estado vazio na S1 (*"Nenhuma sessão concluída ainda. Quando a primeira terminar, o histórico aparece aqui."*).
6. **Sair da campanha (só para `role === 'player'`):**
   - Botão discreto no rodapé abre `Modal` de confirmação: *"A campanha vai sumir da sua lista, mas o seu personagem continua salvo. Se voltar um dia com um novo convite, você retoma de onde parou."* (produto D13(4), domínio D15). Ao confirmar, chama `POST /api/campaigns/:id/leave` e volta para `/campanhas`.

### 6.6 Caixa de notificações (`/notificacoes`) e Link de convite (`/convite/$code`)
- **`/notificacoes`:** lista os convites pendentes por e-mail; cada cartão tem **Aceitar** (entra na campanha e oferece/navega para `/campanhas/$campaignId`, com aviso se foi retorno: *"Você voltou para a campanha."*) e **Recusar**. Estado vazio: *"Nenhuma notificação pendente."*
- **`/convite/$code`:**
  - Deslogado: `PageShell` com título "Convite de campanha", explicação curta e `<LinkButton href={`/auth/login?returnTo=${encodeURIComponent(`/convite/${code}`)}`}>Entrar com Google</LinkButton>`.
  - Logado: consulta `GET /api/invite-links/:code`:
    - Link inválido/revogado → aviso claro + botão para voltar ao início.
    - Link expirado → *"Este link de convite expirou. Peça um novo ao mestre."*
    - Já é membro → *"Você já participa desta campanha."* + botão **Abrir campanha**.
    - Válido → mostra nome da campanha, mestre, Regras e botão **Aceitar convite** (chama `POST /api/invite-links/:code/accept` e navega para `/campanhas/$campaignId`).

---

## 7. Fundo em camadas da tela inicial (parallax) e trilha de arte

### 7.1 Fluxo dos assets (`docs/arte/prompts-s1/` → `apps/web/src/assets/scene/`)
- Os 4 prompts já estão em `docs/arte/prompts-s1/` (`01-camada-ceu.md` a `04-camada-frente.md`).
- O dono gera as 4 imagens (anexando `v1-cena-gemini.png` e `title-background.webp` / `tela-inicial.jpeg`), valida no checklist da bíblia (seção 12) e salva os brutos em `docs/arte/s1/` (ignorado pelo `.gitignore`), informando modelo e data.
- Na tarefa `S1-10`, `tools/art/build_ui_assets.py` processa o lote da S1 (remoção de magenta `#FF00FF` + limpeza de franja nas camadas 2, 3 e 4; resize 16:9 até 1920×1080; WebP otimizado) e gera:
  - `scene/title-layer-sky.webp` (opaco, qualidade ~80, teto **110 KB**)
  - `scene/title-layer-hills.webp` (alfa, qualidade ~82, teto **80 KB**)
  - `scene/title-layer-keep.webp` (alfa, qualidade ~84, teto **150 KB**)
  - `scene/title-layer-foreground.webp` (alfa, qualidade ~84, teto **130 KB**)
- `title-background.webp` é substituído pelas 4 camadas (ou removido se não houver outro consumidor, mantendo a soma das 4 camadas ≤ **420 KB** para preservar o orçamento da `/` da exploração D30: imagens + fontes ≤ 600 KB, total ≤ 900 KB, e total de `src/assets/` ≤ 1,2 MB — **S1 DP-12**).

### 7.2 Movimento em parallax (`TitleScene`)
- Cada camada recebe seu plano de profundidade (CSS puro, só `transform` e `opacity`, sem canvas):
  - **Céu (`sky`):** deriva lentíssima (escala 1.03, deslocamento mínimo) + névoa de fundo entre `hills` e `keep`.
  - **Colinas (`hills`):** deslocamento lento.
  - **Castelo e vila (`keep`):** deslocamento intermediário + névoa do vale à frente dele.
  - **Primeiro plano (`foreground`):** deslocamento mais amplo + lanterna tremendo + até 14 brasas.
- Resposta opcional e sutil ao ponteiro no desktop (máx. ±10 px no primeiro plano, amortecido por CSS custom properties `--px`/`--py`, sem re-render do React — **S1 DP-13**), somada à câmera lenta autônoma.

### 7.3 Interação com `prefers-reduced-motion` e Qualidade gráfica
| Modo | Camadas estáticas | Parallax/câmera | Névoa | Brasas |
|---|---|---|---|---|
| `prefers-reduced-motion: reduce` | 4 camadas visíveis | desligado | estática/desligada | não montadas |
| `graphicsQuality = 'low'` | 4 camadas visíveis | desligado | desligada | não montadas |
| `graphicsQuality = 'medium'` | 4 camadas visíveis | câmera lenta (sem ponteiro) | 1 faixa | até 6 brasas |
| `graphicsQuality = 'high'` | 4 camadas visíveis | câmera lenta + ponteiro sutil | 2 faixas | até 14 brasas |

Nota: `prefers-reduced-motion: reduce` sempre vence sobre `graphicsQuality`.

---

## 8. Itens herdados da I2 (executados na S1-01)
1. **Zod 4 `jitless` (CSP):** configurar `z.config({ jitless: true })` em `@searud/shared` (e confirmar no `apps/web`), validando com build servido pelo Fastify que o console não emite nenhuma violação de `script-src 'self'`.
2. **Mensagens `?auth_error=` a 320 px:** ajustar os textos em `apps/web/src/lib/auth-errors.ts` (reduzir o limite testado de 76 para ≤ 56 caracteres — **S1 DP-14**) para caberem integralmente em 2 linhas dentro da `Notification` mesmo na largura mínima de 320 px, mantendo voz e tom (dizem o que houve e o que fazer).
3. **Scroll horizontal a 360 px na seção Marca do `/design-system`:** ajustar `.ds-favicon-zoom` / `.ds-favicon-tabs` em `apps/web/src/design-system/design-system.css` (`max-inline-size: 100%; block-size: auto;` na imagem ampliada) para que o quadro de 48 px × 800% (384 px) não estoure telas de 360 px.

---

## 9. Critérios de aceite (A1 a A14) e riscos

### 9.1 Aceite da S1
| ID | Critério | Como verificar |
|---|---|---|
| A1 | Nenhuma violação de CSP na `/` nem nas telas da S1 (inclusive sonda do Zod 4 eliminada) | Build servido pelo Fastify + console do navegador |
| A2 | `?auth_error=` (todos os 5 códigos) cabe em 2 linhas a 320 px; `/design-system` sem scroll horizontal a 360 px | Inspeção visual + testes |
| A3 | Opções salvam no servidor, persistem ao recarregar e `Qualidade gráfica` altera a cena da `/` na hora | Teste de integração + verificação em produção |
| A4 | Criar campanha com `SotDL` e com `Livre`, com ajustes salvos e aviso de trava das Regras | Teste de integração + UI |
| A5 | Convite por e-mail aparece na caixa de notificações do convidado; aceitar adiciona em "Minhas campanhas" | Teste com 2 contas (dono + amigo em produção) |
| A6 | Link compartilhável funciona tanto logado quanto deslogado (passa pelo login Google e volta para `/convite/$code`); revogar invalida na hora | Teste de integração + verificação em produção |
| A7 | Isolamento de acesso (fundação D32): conta logada fora da campanha recebe `404` na API e na tela; jogador recebe `403` em ações do mestre | Testes de integração contra Postgres real |
| A8 | Próxima sessão agendada: botão "Entrar na sessão" só ativa quando `now >= scheduledFor` **e** mestre liberou a entrada | Testes unitários da função pura + UI + produção |
| A9 | Sair da campanha remove da lista do jogador, preserva linha em `campaign_members` (`status = 'left'`), e aceitar novo convite reativa a mesma linha (`rejoined: true`) | Teste de integração contra Postgres real |
| A10 | Novos componentes UI (`Badge`, `TextArea`, `Toggle`, `RangeSlider`, `ChoiceCard`) têm testes, foco por teclado, contraste ≥ 4,5:1 e demos na `/design-system` | `pnpm test` + inspeção na `/design-system` |
| A11 | Fundo em 4 camadas com parallax aprovado pelo dono em produção, sem halo, respeitando `prefers-reduced-motion` e `graphicsQuality` | Aprovação do dono + `assets.test.ts` |
| A12 | Orçamento de peso mantido: `/` ≤ 600 KB de imagens+fontes, ≤ 900 KB no total; `src/assets/` ≤ 1,2 MB; nenhum PNG/JPEG bruto no git | `assets.test.ts` + medição no build servido pelo Fastify |
| A13 | Migração `0001_*` compatível com revisão anterior, `pnpm check` e todos os 5 gates do CI verdes | CI verde em todos os PRs |
| A14 | Nenhum e-mail real nem segredo em código, testes ou logs (`check-no-sensitive.sh` verde; logs de convite mascaram e-mail) | `check-no-sensitive.sh` + testes do servidor |

### 9.2 Riscos
| ID | Risco | Mitigação |
|---|---|---|
| R01 | `z.config({ jitless: true })` não rodar antes de algum schema ser compilado se importado fora de ordem | Centralizar a exportação de `z` em `packages/shared/src/zod.ts` e importar `z` só dali em `packages/shared`, além de chamar no `main.tsx` da web; validar com Fastify + CSP real |
| R02 | Recorte das 3 camadas de parallax sobre `#FF00FF` deixar franja magenta ou cortar galhos finos | Pipeline `build_ui_assets.py` já tem defringe; gerar prévias sobre fundo claro/escuro/xadrez (checklist 6 da bíblia) antes de commitar |
| R03 | Peso somado das 4 camadas ultrapassar o orçamento de 600 KB da `/` | Limites individuais em `assets.test.ts` (soma ≤ 420 KB) e qualidade WebP ajustável por camada |
| R04 | Fuso horário errado no agendamento da sessão (`datetime-local` × UTC) | Sempre trafegar e persistir ISO 8601 com timezone (`timestamptz`), convertendo na borda do input `datetime-local` com teste unitário explícito |
| R05 | Vazamento de e-mail em logs ou para outros jogadores da campanha | Mascarar e-mail em todo log de convite (`maskEmail`); ocultar lista de convites e e-mails de outros membros para quem tem `role === 'player'` |
| R06 | Open redirect via `returnTo` no `/auth/login` | Regex estrita `/^\/convite\/[A-Za-z0-9_-]{16,64}$/` + persistência no cookie assinado `OidcPending` |
| R07 | Barrel `components/ui/index.ts` puxado na `/` engordando o bundle inicial | Manter imports diretos na `TitleMenu`/`TitleScreen` e conferir tamanho gzip no build da S1-07 e S1-10 |
| R08 | Atraso na geração das 4 imagens de parallax travar o resto da S1 | `S1-01` a `S1-09` rodam independentes com a cena atual da I2; só `S1-10` e `S1-11` aguardam as imagens |

---

## Apêndice A · Decisões propostas (para aprovação do dono)

| ID | Tema | Proposta | Justificativa |
|---|---|---|---|
| S1 DP-01 | CSP + Zod 4 | `z.config({ jitless: true })` centralizado em `packages/shared/src/zod.ts` e no boot do web | Elimina `Function("")` sem relaxar `script-src 'self'` |
| S1 DP-02 | Retorno pós-login de link de convite | `GET /auth/login?returnTo=/convite/<code>` validado por regex estrita e guardado no cookie assinado `OidcPending` | Faz link compartilhável funcionar para quem está deslogado sem risco de open redirect |
| S1 DP-03 | Rate limit nos links | 30 req/min por IP em `/api/invite-links/*` | Proteção em profundidade além dos 128 bits de entropia |
| S1 DP-04 | E-mail de membros na tela da campanha | Jogadores veem só o nome de exibição dos outros; mestre vê o e-mail dos membros e dos convites | Evita expor e-mails entre participantes sem atrapalhar o mestre |
| S1 DP-05 | Ajustes iniciais de Regras (`SotDL` e `Livre`) | Conjunto enxuto validado por Zod (`startingLevel`, `useCorruption`, `useInsanity`, `startingEquipment`, `diagonalRule` no SotDL; `allowPlayerFreeRolls` no Livre) | Entrega a tela "Criar campanha" real hoje e já alimenta S3 e S5 sem inventar atributos |
| S1 DP-06 | Links de convite compartilháveis | 1 link ativo por campanha, `code` de 16 bytes base64url salvo em texto, padrão 7 dias (ou sem expiração), revogável/regenerável | O mestre precisa copiar o link novamente quando convida mais amigos; revogação é instantânea |
| S1 DP-07 | Sessões agendadas na S1 | No máximo 1 sessão `prepared` por campanha na S1 (índice parcial único) | Mantém a tela da campanha direta; S8 pode relaxar se houver preparo múltiplo |
| S1 DP-08 | Novos primitivos UI | `Badge`, `TextArea`, `Toggle`, `RangeSlider`, `ChoiceCard` em CSS puro com tokens | Evita dependências novas e cobre todos os formulários da S1 mantendo a `/design-system` viva |
| S1 DP-09 | `AppShell` nas telas internas | Barra superior compacta nas rotas internas; `/` continua tela cheia sem barra | Preserva a cara de menu de jogo na `/` e dá navegação rápida entre telas internas |
| S1 DP-10 | Salvamento em Opções | Botão explícito "Salvar opções" + prévia imediata de qualidade gráfica + cache `localStorage` | Sem race condition de debounce e efeito imediato na cena da `/` |
| S1 DP-11 | Botão "Entrar na sessão" | Ativa só com `now >= scheduledFor && entryOpenedAt !== null`; na S1 abre modal informando que a antessala chega na S2 | Cumpre produto D13(5) com feedback claro antes da S2 existir |
| S1 DP-12 | Orçamento das 4 camadas de parallax | `sky` ≤ 110 KB, `hills` ≤ 80 KB, `keep` ≤ 150 KB, `foreground` ≤ 130 KB (soma ≤ 420 KB) | Preserva o limite da `/` (≤ 600 KB imagens+fontes, ≤ 900 KB total) da exploração D30 |
| S1 DP-13 | Parallax com ponteiro | Deslocamento sutil (±10 px máx.) só em `graphicsQuality = 'high'` e sem `prefers-reduced-motion`, via custom properties CSS | Sensação viva de jogo sem re-render React nem custo de GPU |
| S1 DP-14 | Limite de `?auth_error=` | Máximo 56 caracteres por mensagem (testado em `auth-errors.test.ts`) | Garante caber em 2 linhas dentro da `Notification` até a 320 px |
