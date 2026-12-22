# Tarefas da S2 · Núcleo de tempo real (Marco M2 · Mesa aberta)

Status: **aprovada pelo dono em 2026-12-22** · Atualizado em: 2026-12-22 · Spec: `.specs/sprint-02/spec.md` (todas as seções citadas aqui são dela)

São **8 tarefas ordenadas**. Cada uma cabe em **um PR revisável** (ou combina aceite do dono em produção com PR de fechamento, marcado **[dono + PR]**). Nenhuma tarefa começa antes de o dono aprovar a spec (fundação D18).

## 1. Regras comuns (valem para toda tarefa)

1. **Ler antes de escrever:** `AGENTS.md`, as seções da spec citadas na tarefa e a seção 9 (aceite e riscos). A spec manda; se surgir escolha de detalhe fora dela, registrar como "decisão proposta" na descrição do PR com justificativa de uma linha.
2. **Uma tarefa = um PR.** Branch a partir da `main` atualizada (`feat/s2-NN-slug`, `fix/s2-NN-slug` ou `chore/s2-NN-slug`). Commits e título do PR em **Conventional Commits, em inglês**; descrição do PR e documentação em português do Brasil, com o checklist do template. O agente executor faz push, grava a descrição em `.pr-body-s2-NN.md` (fora do git) e **para**: a branch passa por revisão independente (fundação D25) antes da abertura e *squash merge* do PR.
3. **Antes do push:** `pnpm check` verde (`lint` + `typecheck` + `test` + `build`) e `bash .github/scripts/check-no-sensitive.sh` verde. Em tarefas de servidor com banco, todos os `*.int.test.ts` precisam rodar e passar contra Postgres 17.12 real (`pnpm db:up` local e serviço Postgres no CI).
4. **Segurança e repo público:** nenhum e-mail real (usar exclusivamente `example.com`), nenhum segredo, nenhum texto de nota ou token nos logs do servidor.
5. **Migrações Drizzle:** alterou `apps/server/src/db/schema.ts`? Rodar `pnpm --filter @searud/server run db:generate` e commitar o SQL novo + `drizzle/meta/*` (o passo `"Generated files are committed"` do CI falha se houver divergência). Toda migração deve ser estritamente aditiva (S0 DP-29 e ADR 0006).
6. **Rotas TanStack Router:** criou ou alterou rota em `apps/web/src/routes/`? Rodar `pnpm --filter @searud/web run build` e commitar `apps/web/src/routeTree.gen.ts` atualizado.
7. **Interface:** só tokens semânticos (`apps/web/src/styles/tokens.css`), CSS puro, foco por teclado visível, respeito a `prefers-reduced-motion` e `graphicsQuality`, sem CSS-in-JS nem `<style>` injetado (CSP `style-src 'self'`). Nunca importar o barrel `components/ui/index.ts` na rota `/`.
8. **TypeScript estrito:** respeitar `erasableSyntaxOnly: true` (sem `enum` TS nem propriedades de construtor), `noUncheckedIndexedAccess: true` e `verbatimModuleSyntax: true`.
9. **Arquivos compartilhados** (seção 3.3): alterar apenas o trecho da tarefa; quem entrar depois faz `rebase` na `main`. Nunca editar `pnpm-lock.yaml` à mão.
10. **Testes existentes permanecem verdes** (S0, I2 e S1) sem alterar asserções existentes sem justificativa explícita no PR.

---

## 2. Visão geral

Porte: P = pequeno, M = médio, G = grande (referência de revisão, não de prazo).

| ID | Título | Quem | Porte | Depende de | Ação do dono? |
|---|---|---|---|---|---|
| S2-01 | Dependência `fast-check` e contratos de tempo real em `packages/shared` | agente | M | aprovação da spec | não |
| S2-02 | Motor puro da sessão (decisor, redutor, projeção, desfazer) + propriedades `fast-check` | agente | M | S2-01 | não |
| S2-03 | Servidor I: esquema Drizzle `0002_*`, `/internal/live-sessions` real e ciclo aberto em `campaigns` | agente | G | S2-01 | não |
| S2-04 | Servidor II: repositório *append-only*, snapshots, reidratação, `SessionRoomManager` e `GET /api/sessions/:sessionId` | agente | G | S2-02, S2-03 | não |
| S2-05 | Servidor III: canal WebSocket `GET /ws/sessions/:sessionId` (replay por `seq`, presença, efêmeros e heartbeat) | agente | G | S2-04 | não |
| S2-06 | Web I: cliente WS `session-ws.ts` (replay + regra de 5 min) e entrada real na tela da campanha | agente | M | S2-01, S2-02 | não |
| S2-07 | Web II: tela `/sessao/$sessionId` (antessala, cortina sincronizada, mesa ao vivo, cursores/régua, crônica e controles do mestre) | agente | G | S2-04, S2-05, S2-06 | não |
| S2-08 | **[dono + PR]** Aceite do Marco M2 em produção (5 abas + queda do Cloud Run + trava de deploy) e fechamento da S2 | dono + agente | M | S2-07 | **sim** (aceite) |

---

## 3. Ordem e paralelismo

### 3.1 Dependências
```text
S2-01 ─┬─► S2-02 ─┬──────────────────────► S2-04 ─► S2-05 ─┐
       │          └─► S2-06 ───────────────────────────────┼─► S2-07 ─► S2-08 [dono + PR]
       └─► S2-03 ────────────────────────► (entra em S2-04)┘
```

### 3.2 Ondas
| Onda | Tarefas | Observação |
|---|---|---|
| 1 | `S2-01` | Instala `fast-check@5.0.1` e fixa todos os schemas Zod (`jitless: true`) em `@searud/shared` |
| 2 | `S2-02`, `S2-03` | **Em paralelo** (zero arquivo em comum): núcleo puro + propriedades `fast-check` (`packages/shared`) e migração `0002_*` + trava de deploy + ajuste de `campaigns` (`apps/server`) |
| 3 | `S2-04`, `S2-06` | **Em paralelo** (zero arquivo em comum): `SessionRoomManager` + persistência + `GET /api/sessions/:sessionId` (`apps/server`) e cliente WS + `NextSessionCard` (`apps/web`) |
| 4 | `S2-05` | Canal `GET /ws/sessions/:sessionId` + teste de integração completo com 5 clientes simultâneos e reinício de instância |
| 5 | `S2-07` | Rota `/sessao/$sessionId` completa (antessala, cortina, mesa ao vivo, cursores/régua SVG, crônica projetada e controles do mestre) |
| 6 | `S2-08` | Aceite de M2 em `https://searud.vhmac.com` pelo dono + amigo e PR de fechamento |

### 3.3 Arquivos compartilhados
| Arquivo | Tarefas | Regra |
|---|---|---|
| `packages/shared/src/index.ts` | S2-01, S2-02 | Só acrescentar exportações em ordem alfabética |
| `apps/server/src/app.ts` | S2-03, S2-04, S2-05 | S2-03 liga `createDbLiveSessionProvider`; S2-04 instancia `SessionRoomManager` e registra `/api/sessions`; S2-05 registra `/ws/sessions/:sessionId` |
| `apps/server/src/campaigns/routes.ts` | S2-03, S2-04 | S2-03 ajusta `repo.ts` + testes; S2-04 conecta `disconnectMember` no handler de `/leave` |
| `apps/web/src/lib/api.ts` | S2-06 | Só S2-06 altera na S2 |
| `apps/web/src/routeTree.gen.ts` | S2-07 | Regenerado pelo build na S2-07 |

---

## 4. Tarefas

---

### S2-01 · Dependência `fast-check` e contratos de tempo real em `packages/shared`

- **Quem:** agente. **Porte:** M.
- **Branch / PR:** `feat/s2-01-realtime-contracts` · `feat(shared): add realtime session protocol schemas and fast-check dev dependency`.
- **Depende de:** aprovação da spec.
- **Ler antes:** spec 1.3 (itens 4 e 6), 2 inteira, DP-01 a DP-07 e DP-10; `package.json`, `pnpm-workspace.yaml`, `packages/shared/src/zod.ts`, `packages/shared/src/game-sessions.ts`, `packages/shared/src/ws.ts`.
- **Objetivo:** instalar `fast-check` na raiz do workspace e disponibilizar todos os schemas Zod e constantes do protocolo de tempo real da S2 sem quebrar nenhum contrato da S1.
- **Criar / alterar:**
  - `package.json` e `pnpm-lock.yaml`: adicionar `"fast-check": "5.0.1"` em `devDependencies` (versão exata, compatível com `saveExact: true`, `minimumReleaseAge: 4320` e `strictDepBuilds: true`).
  - `packages/shared/src/game-sessions.ts` (+ `game-sessions.test.ts`): manter `GameSessionSummarySchema` intacto com seus 6 campos e acrescentar `GameSessionDetailSchema` (`campaignId`, `startedAt`, `pausedAt`, `completedAt`, `lastSeq`).
  - `packages/shared/src/realtime.ts` (+ `realtime.test.ts`):
    - Constantes do protocolo: `SESSION_PROTOCOL_VERSION = 1`, `MAX_REPLAY_GAP = 250`, `SNAPSHOT_INTERVAL_EVENTS = 50`, `EPHEMERAL_MIN_INTERVAL_MS = 50`, códigos de fechamento WS (`CLOSE_SERVICE_RESTART = 1012`, `CLOSE_HEARTBEAT_TIMEOUT = 4001`, `CLOSE_TOO_MANY_SOCKETS = 4002`, `CLOSE_FORBIDDEN = 4003`, `CLOSE_ENTRY_CLOSED = 4004`, `CLOSE_SESSION_COMPLETED = 4005`, `CLOSE_SLOW_CONSUMER = 4008`).
    - Schemas e tipos: `EventAudienceSchema`, `StageSceneSchema`, `ChronicleEntrySchema`, `UndoCompensationSchema`, `UndoFrameSchema`, `SessionCommandSchema`, `SessionCommandErrorCodeSchema`, `SessionEventSchema`, `ProjectedSessionEventSchema`, `AuthoritativeSessionStateSchema`, `ProjectedSessionStateSchema`, `SessionPresenceMemberSchema`, `EphemeralClientPayloadSchema`, `EphemeralServerEventSchema`, `WsSessionClientMessageSchema`, `WsSessionServerMessageSchema`, `SessionBootstrapResponseSchema`.
  - `packages/shared/src/index.ts`: reexportar `./realtime` e os novos itens de `./game-sessions`.
- **Pronto quando:**
  - [ ] `pnpm install --frozen-lockfile` limpo e `fast-check` importável em testes;
  - [ ] todos os schemas usam `z` de `./zod` (`z.config().jitless === true`) e objetos estritos onde indicado;
  - [ ] testes unitários cobrem payloads válidos e inválidos de cada comando, evento, audiência (`participants` vazio ou > 16 rejeitado), coordenada efêmera (`NaN`, `Infinity`, fora da faixa rejeitados) e frame WS;
  - [ ] todos os testes da S1 que validam `GameSessionSummarySchema` seguem verdes sem alteração;
  - [ ] `pnpm check` e `check-no-sensitive.sh` verdes.

---

### S2-02 · Motor puro da sessão + propriedades `fast-check`

- **Quem:** agente. **Porte:** M.
- **Branch / PR:** `feat/s2-02-session-engine-properties` · `feat(shared): add pure session state engine, player projection, undo and fast-check properties`.
- **Depende de:** S2-01. **Em paralelo com:** S2-03.
- **Ler antes:** spec 4 inteira, DP-04 a DP-07 e R04, R05; `packages/shared/src/realtime.ts`.
- **Objetivo:** implementar toda a lógica pura da sessão (decisão de comandos, redutor determinístico, elegibilidade de entrada, projeção por espectador e desfazer compensatório LIFO) e provar suas 5 invariantes com `fast-check`.
- **Criar / alterar (`packages/shared/src/`):**
  - `session-engine.ts`:
    - `createInitialSessionState(meta)`
    - `canEnterSession(session, role, now)`
    - `decideSessionCommand(state, actor, command, now)` (valida papel `gm` × `player`, transições `prepared → live ⇄ paused → completed`, limites e pilha LIFO de `session.undo` herdando `audience` do evento alvo)
    - `applySessionEvent(state, event)` (puro, imutável, valida `event.seq === state.lastSeq + 1`)
    - `canViewerSeeAudience(audience, viewer)`, `projectSessionState(state, viewer)`, `projectSessionEvent(event, viewer)` (retornando `null` quando invisível e filtrando `participants.userIds` para jogadores)
    - `applyProjectedSessionEvent(projectedState, projectedEvent)` (ignora `seq <= lastSeq` e aplica `seq > lastSeq`)
  - `session-engine.test.ts`: casos determinísticos explícitos de ciclo de vida, rejeições por papel/status, visibilidade `public` / `gm_only` / `participants` e múltiplos `session.undo` consecutivos.
  - `session-engine.prop.test.ts`: as **5 propriedades `fast-check`** da seção 4.6 (`numRuns: 250` cada).
  - `index.ts`: reexportar `./session-engine`.
- **Pronto quando:**
  - [ ] as 5 propriedades `fast-check` (determinismo de replay, snapshot JSON round-trip + tail em cortes simples e múltiplos, idempotência de `seq` no cliente, comutatividade + sigilo absoluto da projeção e desfazer LIFO) passam;
  - [ ] teste explícito prova que criar uma nota `gm_only` e em seguida executar `session.undo` produz `projectSessionEvent === null` em ambos os eventos para qualquer `player`;
  - [ ] `pnpm check` verde.

---

### S2-03 · Servidor I: esquema Drizzle `0002_*`, `/internal/live-sessions` real e ciclo aberto em `campaigns`

- **Quem:** agente. **Porte:** G.
- **Branch / PR:** `feat/s2-03-db-schema-and-live-lock` · `feat(server): add s2 event log and snapshot schema, real live-sessions lock and open session queries`.
- **Depende de:** S2-01. **Em paralelo com:** S2-02.
- **Ler antes:** spec 0.2, 3 inteira, 5.1, 5.2, DP-08, DP-11, R06, R07 e R08; `docs/adr/0006-deploy-live-session-lock.md`, `apps/server/src/db/schema.ts`, `apps/server/src/internal/live-sessions.ts`, `apps/server/src/internal/live-sessions.test.ts`, `apps/server/src/test/app.ts`, `apps/server/src/campaigns/repo.ts`, `apps/server/src/campaigns/routes.int.test.ts`.
- **Objetivo:** criar a migração aditiva `0002_*` (colunas de ciclo em `game_sessions`, `game_session_events` e `game_session_snapshots`), ativar o provedor real de sessões `live` na trava de deploy e adaptar `campaigns` para enxergar sessões `prepared`, `live` e `paused` sem quebrar nenhum teste da S0/S1.
- **Criar / alterar (`apps/server/`):**
  - `src/db/schema.ts`:
    - acrescentar `startedAt`, `pausedAt`, `completedAt`, `lastSeq` (`notNull().default(0)` + `CHECK (last_seq >= 0)`), `game_sessions_one_open_idx` (`UNIQUE (campaign_id) WHERE status IN ('prepared', 'live', 'paused')`) e `game_sessions_live_idx` (`(id) WHERE status = 'live'`) em `gameSessions` (preservando `game_sessions_one_prepared_idx`);
    - criar `gameSessionEvents` (`UNIQUE (session_id, seq)`, `UNIQUE` parcial `(session_id, command_id) WHERE command_id IS NOT NULL`, `CHECK (seq >= 1)`);
    - criar `gameSessionSnapshots` (`UNIQUE (session_id, seq)`, `UNIQUE` parcial `(session_id) WHERE kind = 'opening'`, `CHECK (seq >= 0)`, `CHECK (kind IN ('opening', 'checkpoint', 'closing'))`, `CHECK (state_version >= 1)`).
  - Gerar `drizzle/0002_*.sql` e atualizar `drizzle/meta/*` com `pnpm --filter @searud/server run db:generate`.
  - `src/internal/live-sessions.ts`: implementar `createDbLiveSessionProvider(orm)` consultando apenas `status = 'live'` ordenado por `started_at ASC, id ASC`.
  - `src/app.ts` e `src/test/app.ts`: em `buildApp`, usar `deps.liveSessions ?? createDbLiveSessionProvider(database.orm)`; em `createTestApp`, passar `options.liveSessions ?? (options.database === undefined ? noLiveSessions : undefined)` para preservar todos os testes unitários sem banco de `live-sessions.test.ts` (R08).
  - `src/internal/live-sessions.int.test.ts`: testar `GET /internal/live-sessions` com ID token assinado contra Postgres real cobrindo `prepared` (`[]`), `live` (`[{ id }]`), múltiplas campanhas `live`, `paused` (`[]`) e `completed` (`[]`).
  - `src/campaigns/repo.ts` (+ novos casos em `src/campaigns/routes.int.test.ts`):
    - `listUserCampaigns` e `getCampaignDetail` carregam a sessão aberta (`status IN ('prepared', 'live', 'paused')`) em `nextSession`;
    - `scheduleNextSession` bloqueia com `session_already_scheduled` (`409`) enquanto houver sessão em `'prepared'`, `'live'` ou `'paused'`;
    - `updatePreparedSession` permite editar `title`, `scheduledFor` e `entryOpen` quando `status IN ('prepared', 'paused')`, mantendo `409 session_not_prepared` para `'live'` e `'completed'`.
- **Pronto quando:**
  - [ ] `drizzle-kit generate` limpo e migração `0002_*` estritamente aditiva (sem `DROP`);
  - [ ] testes provam no Postgres `UNIQUE (session_id, seq)`, `UNIQUE` parcial de `command_id`, `UNIQUE` parcial de `opening` snapshot e `game_sessions_one_open_idx`;
  - [ ] `live-sessions.test.ts` (unitário S0) e `live-sessions.int.test.ts` (Postgres real) ambos verdes;
  - [ ] `campaigns/routes.int.test.ts` cobre `nextSession` quando `live`/`paused`, reagendamento de `paused` e bloqueio de novo agendamento antes de `completed`;
  - [ ] `pnpm check` verde.

---

### S2-04 · Servidor II: persistência transacional, snapshots, reidratação, `SessionRoomManager` e `GET /api/sessions/:sessionId`

- **Quem:** agente. **Porte:** G.
- **Branch / PR:** `feat/s2-04-session-persistence-and-rooms` · `feat(server): add append-only session repository, snapshot rehydration, room manager and bootstrap endpoint`.
- **Depende de:** S2-02, S2-03. **Em paralelo com:** S2-06.
- **Ler antes:** spec 1.3 (item 2), 1.4, 4.1 a 4.5, 5.1, 5.3, DP-08, R01 e R02; `docs/adr/0005-memory-is-cache.md`, `apps/server/src/shutdown.ts`.
- **Objetivo:** construir a camada autoritativa de persistência e cache de salas no servidor, garantindo **persistir antes de transmitir**, reidratação *single-flight* por snapshot + tail e o endpoint HTTP de bootstrap da sessão.
- **Criar / alterar (`apps/server/src/`):**
  - `sessions/repo.ts` (+ `sessions/repo.int.test.ts`):
    - `loadSessionContext(db, sessionId, userId)`: valida participação `active` na campanha (`undefined` para inexistente/fora/`left`);
    - `hydrateSessionState(db, sessionId)`: carrega metadados da sessão, último snapshot (`ORDER BY seq DESC LIMIT 1`) e eventos `seq > snapshot.seq ORDER BY seq ASC`, reconstruindo `AuthoritativeSessionState` e validando `state.lastSeq === session.lastSeq`;
    - `loadSessionEventsAfterSeq(db, sessionId, afterSeq, upToSeq)`: leitura ordenada para replay;
    - `commitSessionCommand(db, params)`: em `db.transaction` com `SELECT ... FROM game_sessions WHERE id = $1 FOR UPDATE`, trata idempotência por `command_id`, insere em `game_session_events` (sem jamais expor `update`/`delete`), atualiza `game_sessions` (`status`, `started_at`, `paused_at`, `completed_at`, `last_seq`, `updated_at`), trava `campaigns.ruleset_locked = true` em `session.opened`, e grava snapshots (`opening` em `session.opened`, `checkpoint` a cada 50 eventos e em `session.paused`, `closing` em `session.completed`).
  - `sessions/room-manager.ts` (+ `sessions/room-manager.test.ts` e `sessions/room-manager.int.test.ts`):
    - cache de salas com fila serializada por `sessionId` (`enqueue`), reidratação *single-flight* (`inflightHydrations`) e despejo de sala ociosa (`ROOM_IDLE_EVICT_MS = 60_000`);
    - garantia **persist-before-broadcast**: teste com erro injetado no commit prova que `room.state` não muda e zero assinantes recebem evento;
    - `disconnectMember(campaignId, userId)` fechando sockets ativos com `4003`;
    - fechamento gracioso (`1012`) de todos os sockets no hook `onClose` do Fastify.
  - `sessions/routes.ts` (+ `sessions/routes.int.test.ts`): `GET /api/sessions/:sessionId` (`401`, `404` não-membro/`left`, `403 entry_closed` para jogador antes da liberação, `200 SessionBootstrapResponse` com estado projetado por `viewer`).
  - `campaigns/routes.ts` e `app.ts`: instanciar `SessionRoomManager`, registrar `/api/sessions/:sessionId`, acionar `disconnectMember` no `/leave` e invalidar sala ociosa ao editar título no `PATCH` de sessão.
- **Pronto quando:**
  - [ ] nenhum método em `sessions/repo.ts` faz `UPDATE` ou `DELETE` em `game_session_events`;
  - [ ] `session.open` grava na mesma transação o evento `session.opened`, `game_sessions.status = 'live'`, `campaigns.ruleset_locked = true` e o snapshot `kind = 'opening'`;
  - [ ] reidratação após > 50 eventos reconstrói estado idêntico lendo apenas o último snapshot + tail;
  - [ ] 5 chamadas concorrentes a `getOrHydrateRoom(sessionId)` disparam apenas 1 hidratação no banco;
  - [ ] falha na transação Postgres deixa `room.state` intacto e não emite broadcast;
  - [ ] `GET /api/sessions/:sessionId` filtra notas `gm_only` do bootstrap de jogadores e devolve `404` para quem saiu da campanha;
  - [ ] `pnpm check` verde com Postgres real.

---

### S2-05 · Servidor III: canal WebSocket `GET /ws/sessions/:sessionId`

- **Quem:** agente. **Porte:** G.
- **Branch / PR:** `feat/s2-05-session-ws-channel` · `feat(server): add realtime session websocket channel with seq replay, presence and ephemerals`.
- **Depende de:** S2-04.
- **Ler antes:** spec 1.3, 2.6, 2.7, 5.4, 8 (item 3), DP-01 a DP-04, DP-09, DP-10, R01, R03, R04 e R09; `apps/server/src/ws/diagnostic.ts`, `apps/server/src/ws/channel.test.ts`.
- **Objetivo:** abrir o canal WebSocket real por sessão com segurança de upgrade, replay por `seq`, presença em tempo real, eventos efêmeros com throttle, contrapressão e teste ponta a ponta de 5 clientes sobrevivendo a reinício do servidor.
- **Criar / alterar (`apps/server/src/`):**
  - `ws/diagnostic.ts`: ajustar `WS_MAX_PAYLOAD_BYTES` para `16_384` (16 KiB), mantendo `MAX_SOCKETS_PER_USER = 5`, `HEARTBEAT_TIMEOUT_MS = 90_000` e todo o comportamento/testes de `GET /ws` intactos.
  - `ws/session-channel.ts`:
    - `preValidation` (`426` não-WS, `403` `Origin !== PUBLIC_URL` sem tocar no banco, `401` cookie inválido, `404` `sessionId` inválido ou não-membro `active`);
    - contador próprio `MAX_SESSION_SOCKETS_PER_USER = 8` (`4002`), checagem de elegibilidade (`4004` `entry_closed`, `4005` `session_completed`), heartbeat de 90 s (`4001`) e corte de consumidor lento `bufferedAmount > 262_144` (`4008`);
    - handshake `?afterSeq=<n>` dentro da fila serializada da sala (`welcome` em `mode: 'replay'` até `MAX_REPLAY_GAP = 250` eventos projetados, ou `mode: 'snapshot'`);
    - processamento de `ping` → `pong`, `command` → `roomManager.executeCommand` (`command_ack` / `command_error` + broadcast projetado pós-commit), e `ephemeral` (`cursor.*` e `ruler.*` com throttle de `50 ms` por `(sessionId, userId)`, carimbo de identidade autenticada, sem tocar no banco e com limpeza automática `cursor.leave` + `ruler.clear` ao desconectar a última aba do usuário);
    - ao concluir a sessão (`session.completed`), transmite o evento final `session.completed` a todos e encerra os sockets da sala com `4005`.
  - `app.ts`: registrar `registerSessionChannel`.
  - `ws/session-channel.test.ts` (unitário: upgrade 426/403/401/404, limite de 8 sockets, heartbeat 90 s, throttle de efêmeros, backpressure 4008, mensagens inválidas ignoradas sem derrubar conexão).
  - `ws/session-channel.int.test.ts` (integração Postgres 17 real):
    - **cenário M2 completo:** 1 mestre + 4 jogadores (5 sockets) na antessala → presença e prontidão → mestre atualiza cena, cria nota pública, nota `gm_only` e sussurro para jogador 1, desfaz e refaz → 100 eventos efêmeros enviados sem criar linha em `game_session_events` → `app1.close()` (simulando `SIGTERM` do Cloud Run, clientes recebem `1012`) → `app2` novo sobe no mesmo Postgres → os 5 clientes reconectam com `?afterSeq=` → estado intacto, zero vazamento de `gm_only` aos 4 jogadores → mestre envia `session.open` → todos os 5 recebem `session.opened`, snapshot `opening` existe e `campaigns.ruleset_locked === true` → mestre pausa, retoma e conclui (`4005`).
- **Pronto quando:**
  - [ ] todos os testes antigos de `diagnostic.test.ts` e `channel.test.ts` permanecem verdes sem mudar asserções;
  - [ ] todos os testes novos de segurança, replay, projeção, efêmeros e reinício com 5 clientes passam contra Postgres real;
  - [ ] logs de conexão/erro não contêm e-mail, nome, token nem texto de nota;
  - [ ] `pnpm check` e `check-no-sensitive.sh` verdes.

---

### S2-06 · Web I: cliente WS `session-ws.ts` e atualização da entrada na campanha

- **Quem:** agente. **Porte:** M.
- **Branch / PR:** `feat/s2-06-web-session-client-and-entry` · `feat(web): add realtime session websocket client and wire campaign session entry`.
- **Depende de:** S2-01, S2-02. **Em paralelo com:** S2-04, S2-05.
- **Ler antes:** spec 6.1, 6.2, 7, DP-01, DP-03, DP-11, DP-12, R08 e R10; `apps/web/src/lib/ws.ts`, `apps/web/src/lib/ws.test.ts`, `apps/web/src/lib/session-entry.ts`, `apps/web/src/components/campaign/NextSessionCard.tsx`.
- **Objetivo:** criar o cliente de tempo real da sessão no front-end (com reconexão por `seq`, regra de custo de 5 min em segundo plano, UI otimista e canal efêmero separado) e ligar o botão **"Entrar na sessão"** da tela da campanha à rota `/sessao/$sessionId`.
- **Criar / alterar (`apps/web/src/`):**
  - `lib/api.ts` (+ `api.test.ts`): acrescentar `fetchSessionBootstrap(sessionId)` (`GET /api/sessions/:sessionId`, retornando resultado tipado para `ok`, `not_found` em `404` e `entry_closed` em `403`).
  - `lib/session-entry.ts` (+ `session-entry.test.ts`): estender `getSessionEntryState`, `getSessionEntryBadge` e `getSessionEntryMessage` para `status === 'live'` (`'live'`, sempre ativo, selo `"Ao vivo"`) e `status === 'paused'` (respeitando `scheduledFor` + `entryOpenedAt`, selo `"Sessão pausada"` / `"Entrada liberada"`), preservando 100% do comportamento de `'prepared'`.
  - `lib/session-ws.ts` (+ `session-ws.test.ts`):
    - `sessionSocketUrl(location, sessionId, afterSeq)`;
    - `createSessionClient(options)` com `getSnapshot()`, `subscribe()`, `getEphemeralSnapshot()`, `subscribeEphemeral()`, `sendCommand()`, `sendCursorMove()` (com throttle de `50 ms`), `sendCursorLeave()`, `sendRulerUpdate()` (com throttle de `50 ms`), `sendRulerClear()` e `stop()`;
    - reutiliza `shouldHoldSocket`, `HIDDEN_CLOSE_DELAY_MS`, `HEARTBEAT_INTERVAL_MS` e `reconnectDelayMs` de `lib/ws.ts`;
    - aplica `welcome` (`snapshot` e `replay`) e `event` via `applyProjectedSessionEvent` de `@searud/shared`;
    - UI otimista em `participant.set_ready` com reversão automática em `command_error`;
    - para reconexão em códigos terminais (`4002`, `4003`, `4004`, `4005`).
  - `components/campaign/NextSessionCard.tsx` (+ `NextSessionCard.test.tsx`): quando `entryState === 'open' || entryState === 'live'`, navegar para `/sessao/${session.id}` (removendo o modal provisório da S1); ocultar "Fechar entrada" e "Reagendar" enquanto `session.status === 'live'`.
- **Pronto quando:**
  - [ ] testes unitários de `session-ws.ts` (com `FakeSocket`, timers falsos e `VisibilitySource` falso) cobrem handshake `snapshot`, reconexão `replay` com `?afterSeq=`, pausa após 5 min oculto + retomada imediata ao voltar à aba, reversão de UI otimista em erro, throttle de efêmeros e parada em `4002..4005`;
  - [ ] testes de `session-entry.ts` e `NextSessionCard.tsx` cobrem `prepared`, `live` e `paused`;
  - [ ] nenhuma dependência nova de runtime adicionada em `apps/web/package.json`;
  - [ ] `pnpm check` verde.

---

### S2-07 · Web II: tela `/sessao/$sessionId` (antessala, transição, mesa ao vivo e controles do mestre)

- **Quem:** agente. **Porte:** G.
- **Branch / PR:** `feat/s2-07-live-session-screen` · `feat(web): add realtime session lobby, synchronized opening curtain and live table screen`.
- **Depende de:** S2-04, S2-05, S2-06.
- **Ler antes:** spec 6.3, 6.4, 7, DP-06, DP-07, DP-10 e R09; `apps/web/src/styles/tokens.css`, `apps/web/src/components/AppShell.tsx`, `apps/web/src/components/ConnectionIndicator.tsx`, `apps/web/src/components/ui/*`.
- **Objetivo:** entregar a experiência completa da Antessala e da Mesa ao vivo em `/sessao/$sessionId`, com visual dark fantasy "inferno forjado", transição sincronizada de abertura, cursores e régua compartilhada, crônica filtrada e controles do mestre.
- **Criar / alterar (`apps/web/src/`):**
  - `components/session/SessionHeader.tsx`: cabeçalho com link para `/campanhas/$campaignId`, título `Sessão #N`, selos de Regras e status (`Antessala` / `Ao vivo` / `Pausada` / `Concluída`), `ConnectionBadge` e `Marco #seq` (`tabular-nums`).
  - `components/session/LobbyView.tsx`: grade de presença ao vivo (`Na sala` × `Offline`) e prontidão (`Pronto` × `Aguardando`), contadores em `tabular-nums`, botão **"Estou pronto" / "Aguardar"**, quadro da ambientação inicial, aviso de trava das Regras na 1ª sessão e botão **"Abrir sessão"** para o mestre.
  - `components/session/OpeningCurtain.tsx`: cortina sincronizada em CSS puro (`transform` + `opacity`) disparada ao receber `session.opened`, respeitando `prefers-reduced-motion` e `graphicsQuality`.
  - `components/session/StageBoard.tsx`: superfície 16:10 com título/subtítulo da cena, renderização isolada dos cursores remotos (`subscribeEphemeral`) e régua em `<svg>` ativável tanto por `Shift + arrastar` quanto pelo `Toggle` **"Modo régua"** (limpável com `Escape` ou botão **"Limpar régua"**), congelada quando `status === 'paused'`.
  - `components/session/ChroniclePanel.tsx`: lista de marcos visíveis com selos **"Só mestre"** (`ember`) e **"Sussurro"**, mais formulário do mestre para publicar entrada (`ChoiceCard`: `Público` · `Só mestre` · `Sussurro` + seletor de destinatário) e editar cena.
  - `components/session/GmControlsBar.tsx`: botões **Desfazer** (direto, sem modal, com `nextUndoLabel`), **Pausar sessão** / **Retomar sessão** (diretos, sem modal) e **Concluir sessão…** (único com `Modal` de confirmação irreversível — sessão D20).
  - `components/session/CompletedSessionView.tsx`: visão imutável de sessão concluída (sem abrir WebSocket) com botão para voltar à campanha.
  - `routes/sessao.$sessionId.tsx`, `routes/sessao.$sessionId.css`, `routes/sessao.$sessionId.test.tsx` e `routeTree.gen.ts` regenerado.
- **Pronto quando:**
  - [ ] `tokens.test.ts` verde (nenhuma cor primitiva fora de `tokens.css`, nenhum `<style>` injetado, zero violação de CSP);
  - [ ] testes de tela cobrem: redirecionamento deslogado para `/`, estado `404`, estado `entry_closed` (`403`), antessala na visão do jogador × visão do mestre, transição sincronizada ao chegar `session.opened`, visibilidade do selo "Só mestre", modo Régua por botão/teclado, Desfazer sem modal e Concluir com `Modal` obrigatório;
  - [ ] layout responsivo sem quebrar em mobile (≥ 360 px) e desktop, respeitando `prefers-reduced-motion`;
  - [ ] bundle inicial da `/` inalterado (rota `/sessao/$sessionId` em chunk separado);
  - [ ] `pnpm check` e `check-no-sensitive.sh` verdes.

---

### S2-08 · **[dono + PR]** Aceite do Marco M2 em produção e fechamento da S2

- **Quem:** dono (aceite em `https://searud.vhmac.com`, preferencialmente com pelo menos um amigo), depois agente (PR de fechamento). **Porte:** M.
- **Branch / PR:** `chore/s2-08-close-sprint-m2` · `chore: close sprint s2 and record m2 milestone decisions`.
- **Depende de:** S2-07 mesclada na `main` e publicada em produção.
- **Ler antes:** spec 9.1 (A1 a A15) e Apêndice A (`S2 DP-01` a `S2 DP-12`).
- **Passos [dono]:**
  1. Em `https://searud.vhmac.com`, abrir uma campanha, agendar sessão, liberar entrada e abrir **5 abas** na antessala (`/sessao/$sessionId` — combinando conta do dono, janelas/perfis e amigo convidado).
  2. Testar presença ao vivo, alternar **"Estou pronto"**, editar cena, clicar em **"Abrir sessão"** e confirmar que todas as 5 abas atravessam juntas a cortina para a mesa ao vivo e que `ruleset` ficou travado na campanha.
  3. Na mesa ao vivo: mover cursores e a **Régua** entre abas; criar uma nota **"Só mestre"** e um **Sussurro** (confirmando que não aparecem para quem não deve ver); clicar em **Desfazer**.
  4. Com a sessão `live`, confirmar que a trava `/internal/live-sessions` reporta 1 sessão ativa (e bloqueia tentativa de deploy / checagem).
  5. Testar resiliência (A5/A7): pausar ou forçar reinício da instância do Cloud Run e confirmar que as 5 abas reconectam sozinhas sem perder prontidão, cena nem crônica.
  6. Clicar em **Concluir sessão…**, confirmar no modal e verificar que a sessão aparece em **Histórico de sessões** na tela da campanha.
  7. Aprovar ou ajustar as decisões propostas `S2 DP-01` a `S2 DP-12`.
- **Passos [PR]:**
  1. Promover as decisões aprovadas para `.specs/fundacao/grill.md`, `.specs/dominio/grill.md` e `.specs/sessao-ao-vivo/grill.md`.
  2. Marcar a **S2** e o marco **M2 · Mesa aberta** como concluídos em `.specs/roadmap.md` e atualizar o "Estado atual" do `AGENTS.md`.
  3. Registrar o resumo das evidências de A1 a A15 na descrição do PR (sem e-mails nem dados pessoais).
- **Pronto quando:**
  - [ ] A1 a A15 comprovados em produção;
  - [ ] decisões promovidas, `roadmap.md` e `AGENTS.md` atualizados;
  - [ ] `pnpm check` e `check-no-sensitive.sh` verdes.

---

## 5. Checklist de fechamento da S2 (resumo)

- [ ] Protocolo de comandos ≠ eventos validado com Zod (`jitless: true`) e sem violação de CSP.
- [ ] Log *append-only* (`UNIQUE (session_id, seq)`), persistência antes de transmissão, snapshot de abertura e reidratação validados contra Postgres 17 real.
- [ ] Os 5 testes de propriedade com `fast-check` passando no CI.
- [ ] `/internal/live-sessions` refletindo sessões `live` reais na trava de deploy.
- [ ] 5 abas na antessala → transição sincronizada → mesa ao vivo (cursores, régua, projeção sem vazamento, desfazer compensatório, pausar/retomar e concluir com modal) sobrevivendo a reinício do Cloud Run em produção.
- [ ] Marco **M2 · Mesa aberta** registrado em `.specs/roadmap.md` e `AGENTS.md`.
