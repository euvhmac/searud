# Spec da S2 · Núcleo de tempo real (Marco M2 · Mesa aberta)

Status: **aprovada pelo dono em 2026-12-22** (fundação D18: nenhum agente executa sem spec aprovada) · Atualizado em: 2026-12-22

Tarefas: `.specs/sprint-02/tarefas.md`.
Fontes lidas: `AGENTS.md`, `.specs/roadmap.md` (S2 e M2), `.specs/fundacao/stack.md`, `.specs/fundacao/grill.md` (D6 a D13, D17, D18, D20, D21, D25, D28, D32), `.specs/dominio/grill.md` (D3, D7, D8, D10, D14, D15), `.specs/sessao-ao-vivo/grill.md` (D1, D6, D13, D18, D19, D20), `.specs/produto/grill.md` (D5, D7, D10, D11, D13, D24 a D29), `.specs/sprint-01/spec.md`, `docs/adr/0002-custom-realtime.md`, `docs/adr/0005-memory-is-cache.md`, `docs/adr/0006-deploy-live-session-lock.md`, `packages/shared/src/`, `apps/server/src/` e `apps/web/src/`.

---

## 0. Contexto e convenções

### 0.1 Objetivo e "pronto quando" (roadmap S2 → Marco M2)
A S2 substitui o modal provisório do botão **"Entrar na sessão"** da S1 pelo **núcleo real de tempo real do Searud** e entrega o marco **M2 · Mesa aberta**: jogadores e mestre entram juntos na **antessala** da sessão agendada, veem uns aos outros conectados em tempo real, marcam prontidão, o mestre prepara a ambientação de abertura e clica em **"Abrir sessão"**, levando todos sincronizados pela transição para a **mesa ao vivo** — com protocolo validado por Zod (`comando ≠ evento`), log de eventos *append-only* no Postgres (`UNIQUE (session_id, seq)`), **persistência antes de transmissão**, snapshots (incluindo o snapshot imutável de abertura), reidratação automática após reinício do Cloud Run, reconexão por `seq` com *replay*, *heartbeat*, regra de custo de 5 minutos em segundo plano, projeção por jogador no servidor, eventos efêmeros (cursor e régua), desfazer como evento compensatório, ciclo completo da sessão (`prepared` → `live` ⇄ `paused` → `completed`) e trava real de deploy em `/internal/live-sessions`.

**Pronto quando** (roadmap): 5 abas abertas simultaneamente na antessala e na mesa ao vivo; derrubar/reiniciar a instância do Cloud Run no meio não perde nenhum estado persistido e todas as abas reconectam sozinhas por `seq`; a trava `/internal/live-sessions` reflete sessões `live` reais; e os testes de propriedade com `fast-check` ("replay do log = mesmo estado", equivalência de snapshot + tail, projeção sem vazamento e desfazer compensatório) passam no CI. Critérios verificáveis na seção 9.

### 0.2 Convenções desta spec
- **Decisão proposta (`S2 DP-nn`):** escolha que os logs vigentes não fecham em detalhe; todas estão reunidas no Apêndice A com justificativa curta. Ao aprovar a spec (ou no fechamento `S2-08`), o dono decide quais promover aos logs `.specs/*/grill.md`.
- **Idioma (fundação D17):** código, schemas, tipos, comandos, eventos, colunas do banco e commits em inglês (`session.opened`, `game_session_events`, `ruleset_locked`); rotas de tela em português (`/sessao/$sessionId`, coerente com `/convite/$code` e `/campanhas/$campaignId`) e textos de interface em português do Brasil seguindo as 6 regras de voz e tom (produto D24).
- **Repo público:** nenhum e-mail real, segredo, ID sensível ou imagem bruta entra no git. Exemplos e testes usam exclusivamente `example.com`.
- **Migrações seguras (S0 DP-29 e ADR 0006):** a migração Drizzle `0002_*` da S2 é **estritamente aditiva** e compatível com a revisão anterior do Cloud Run durante o deploy (nenhuma coluna ou índice existente da S0/S1 é removido ou renomeado).
- **TypeScript estrito (`tsconfig.base.json`):** `erasableSyntaxOnly: true`, `noUncheckedIndexedAccess: true` e `verbatimModuleSyntax: true` — usar uniões discriminadas e tipos explícitos (sem `enum` do TypeScript).

### 0.3 Fora do escopo da S2
- Motor de regras executável, AST de fórmulas, atributos, fichas, boons/banes e campanha de demonstração (seed JSON): **S3**.
- Criação de personagem, boneco 2D em partes, loadout e bolsa: **S4**.
- Upload de battlemap, PixiJS (`MapRenderer`, `pixi-viewport`), grid calibrado, paredes, cálculo geométrico de visão e névoa (`packages/vision`): **S5**. Na S2, os eventos efêmeros (`cursor` e `ruler`) já operam sobre o **Quadro da Mesa** em DOM/SVG usando o contrato definitivo de coordenadas lógicas.
- Rolagem de dados 2D animada, pedido de rolagem do mestre ("Baldo, rola 1d20") e tique de efeitos por turno: **S6** (a projeção `public` / `gm_only` / `participants` da S2 já deixa a infraestrutura de visibilidade pronta para rolagens secretas e pedidos individuais).
- Encontros de combate e ordem de turnos: **S7**.
- Linha do tempo interativa de replay de sessões concluídas e botão "Rejogar sessão": **S10** (a S2 já grava e preserva o **snapshot de abertura** exigido pelo domínio D8/D10).
- Zustand e Motion: **fora da S2** (`S2 DP-12`). Apenas `/sessao/$sessionId` consome o estado ao vivo nesta sprint; `useSyncExternalStore` do React 19 sobre um controlador puro em `apps/web/src/lib/session-ws.ts` evita novas dependências de runtime no bundle até o `MapRenderer` PixiJS entrar na S5.

### 0.4 Decisões herdadas e como a S2 as cumpre
| Origem | Decisão | Onde a S2 cumpre |
|---|---|---|
| fundação D10, D11 | Estado autoritativo no servidor + log append-only; `comando ≠ evento`; `seq` monotônico; persistentes × efêmeros; filtro por jogador; UI otimista | seções 1, 2, 4 e 5 |
| fundação D13, stack 1 e 2, ADR 0005 e 0006 | Memória é cache; **persistir no Postgres antes de transmitir**; `UNIQUE (session_id, seq)`; reidratar por snapshot + eventos; trava de deploy sem sessão `live` | seções 1.4, 3, 4.1, 5.2 e 5.3 |
| fundação D20, D21, ADR 0002 | WebSocket próprio com `Origin` no upgrade, heartbeat 30 s / timeout 90 s e fechamento após 5 min oculto em segundo plano | seções 1.3, 5.4 e 6.1 |
| fundação D32 | Login aberto por ora; toda autorização checa membro `active` na campanha (`404` para quem está de fora ou `left`) | seções 1.3, 5.1 e 5.4 |
| domínio D7, D8, D10 | Ciclo `prepared` → `live` ⇄ `paused` → `completed`; `paused` retoma na mesma sessão; `completed` é imutável; snapshot no instante da abertura para futuro Rejogar | seções 2.3, 3.1, 3.3, 4.2 e 4.4 |
| produto D7 | As Regras (`sotdl` / `free`) travam (`ruleset_locked = true`) ao abrir a primeira sessão; ajustes continuam editáveis | seções 4.2 e 5.2 |
| produto D13(5–6), D24–D29 | Entrada condicionada na campanha → transição com cara de jogo dark fantasy; só tokens semânticos, CSS puro, Pirata One + Crimson Pro `tabular-nums`, `prefers-reduced-motion` | seção 6 |
| sessão ao vivo D6, D19, D20 | Tudo reversível pelo mestre via **Desfazer** compensatório (sem editar o log); conteúdo **só mestre** invisível aos jogadores; modal de confirmação **apenas** para ação irreversível (`Concluir sessão`) | seções 2.4, 4.3, 4.5 e 6.4 |

---

## 1. Arquitetura e segurança

### 1.1 Visão geral
```text
apps/web (React 19 + TanStack Router + Design System I2/S1)
  ├── /                         TitleScreen (mantém GET /ws diagnóstico no ConnectionIndicator)
  ├── /campanhas                Lista campanhas ativas (nextSession inclui prepared | live | paused)
  ├── /campanhas/$campaignId    Botão "Entrar na sessão" navega para /sessao/$sessionId; histórico lista completed
  └── /sessao/$sessionId        Antessala (prepared) → Cortina sincronizada → Mesa ao vivo (live ⇄ paused) → Resumo (completed)
        │  1) Loader HTTP: GET /api/sessions/:sessionId (estado projetado inicial no seq N)
        │  2) Upgrade WS:  GET /ws/sessions/:sessionId?afterSeq=N (comandos, replay, presença, efêmeros)
        ▼
apps/server (Fastify 5 + @fastify/websocket + Drizzle + Postgres 17)
  ├── GET  /internal/live-sessions          Lista sessões com status = 'live' no Postgres (trava real de deploy)
  ├── GET  /api/sessions/:sessionId         Bootstrap autenticado e projetado por papel/usuário
  ├── POST /api/campaigns/:id/leave         Ao sair, derruba sockets abertos do ex-membro na campanha (4003)
  ├── GET  /ws                              Canal diagnóstico da S0 (preservado sem regressão)
  └── GET  /ws/sessions/:sessionId          Canal autoritativo da sessão:
        │                                     preValidation (Origin + cookie + membro active)
        │                                     → SessionRoomManager (mutex por sessão + single-flight hydration)
        │                                     → transação Postgres (FOR UPDATE + INSERT evento + snapshot)
        │                                     → COMMIT (fsync) → projeção por destinatário → broadcast WS
        ▲
packages/shared (Zod 4 com z.config({ jitless: true }))
  ├── realtime.ts                           Contratos de comandos, eventos, audiências, efêmeros e frames WS
  └── session-engine.ts                     Decisor puro, redutor determinístico, projeção e desfazer (testados com fast-check)
```

### 1.2 Mapa de arquivos (entre colchetes, a tarefa que cria ou altera)
```text
package.json                                         adiciona devDependency fast-check@5.0.1 [S2-01]
pnpm-lock.yaml                                       atualizado pelo pnpm install [S2-01]
packages/shared/src/
  index.ts                                           reexporta realtime e session-engine [S2-01, S2-02]
  game-sessions.ts (+ .test.ts)                      acrescenta GameSessionDetailSchema (mantém Summary intacto) [S2-01]
  realtime.ts (+ .test.ts)                           schemas Zod de comandos, eventos, audiências, efêmeros e WS [S2-01]
  session-engine.ts (+ .test.ts, .prop.test.ts)      redutor puro, decisor, projeção, undo e 5 propriedades fast-check [S2-02]
apps/server/
  drizzle/0002_*.sql (+ meta/*)                      migração aditiva (colunas em game_sessions + 2 tabelas) [S2-03]
  src/
    app.ts                                           liveSessions real por padrão + rotas /api/sessions e /ws/sessions [S2-03, S2-04, S2-05]
    db/schema.ts                                     evolui game_sessions + cria game_session_events e game_session_snapshots [S2-03]
    test/app.ts                                      mantém fallback noLiveSessions quando database não é injetado [S2-03]
    internal/
      live-sessions.ts (+ .int.test.ts)              createDbLiveSessionProvider consultando status = 'live' [S2-03]
    campaigns/
      repo.ts, routes.ts (+ routes.int.test.ts)      nextSession cobre prepared|live|paused; PATCH aceita paused; leave desconecta WS [S2-03, S2-04]
    sessions/
      repo.ts (+ .int.test.ts)                       transação FOR UPDATE, append-only, snapshots e reidratação [S2-04]
      room-manager.ts (+ .test.ts, .int.test.ts)     cache de salas, mutex, persist-before-broadcast, projeção, SIGTERM [S2-04]
      routes.ts (+ .int.test.ts)                     GET /api/sessions/:sessionId [S2-04]
    ws/
      diagnostic.ts                                  sobe WS_MAX_PAYLOAD_BYTES para 16 KiB mantendo /ws intacto [S2-05]
      session-channel.ts (+ .test.ts, .int.test.ts)  GET /ws/sessions/:sessionId (replay, presença, efêmeros, heartbeat) [S2-05]
apps/web/src/
  lib/
    api.ts (+ .test.ts)                              fetchSessionBootstrap [S2-06]
    session-entry.ts (+ .test.ts)                    estados 'live' e 'paused' em getSessionEntryState [S2-06]
    session-ws.ts (+ .test.ts)                       cliente WS com replay por seq, regra de 5 min, otimismo e canal efêmero [S2-06]
  components/
    campaign/
      NextSessionCard.tsx (+ .test.tsx)              navega para /sessao/$sessionId em vez do modal da S1 [S2-06]
    session/
      SessionHeader.tsx                              cabeçalho compacto com status, seq e ConnectionBadge [S2-07]
      LobbyView.tsx                                  antessala: lista de presença/prontidão, botão Estou pronto e cena [S2-07]
      OpeningCurtain.tsx                             cortina sincronizada ao receber session.opened [S2-07]
      LiveTableView.tsx                              layout da mesa ao vivo e estado pausado [S2-07]
      StageBoard.tsx                                 quadro da cena + cursores remotos + régua SVG acessível [S2-07]
      ChroniclePanel.tsx                             log filtrado pela projeção + selo "Só mestre" + formulário de nota [S2-07]
      GmControlsBar.tsx                              Abrir, Pausar, Retomar, Desfazer e Modal irreversível de Concluir [S2-07]
      CompletedSessionView.tsx                       visão final imutável sem abrir WebSocket [S2-07]
  routes/
    sessao.$sessionId.tsx (+ .css, .test.tsx)        rota autenticada integrando bootstrap HTTP + cliente WS [S2-07]
  routeTree.gen.ts                                   regenerado pelo build e commitado [S2-07]
```

### 1.3 Regras de segurança obrigatórias na S2
1. **Upgrade WebSocket blindado (`GET /ws/sessions/:sessionId`):**
   - `preValidation` verifica, **nesta ordem**:
     1. `request.ws === true` (`426 upgrade_required` em requisições HTTP comuns, sem tocar no banco);
     2. `request.headers.origin === new URL(config.publicUrl).origin` (`403 forbidden`, defesa CSRF idêntica a `diagnostic.ts`, antes de ler cookie ou banco);
     3. Cookie de sessão válido (`__Host-searud_sid` em produção, `searud_sid` em dev) via `findSessionUser` (`401 unauthenticated`);
     4. `sessionId` UUID válido e participação **`status = 'active'`** do usuário na campanha dona da sessão (`404 not_found` para UUID inválido, sessão inexistente, usuário de fora ou ex-membro `status = 'left'` — fundação D32: nunca revela se o UUID existe).
2. **Revogação imediata ao sair da campanha:** quando um jogador chama `POST /api/campaigns/:campaignId/leave`, além de marcar `status = 'left'`, o servidor fecha imediatamente eventuais WebSockets abertos daquele `userId` nas sessões daquela campanha com código `4003` (`forbidden`) e atualiza a presença dos demais.
3. **Projeção estrita no servidor (`stack.md` princípio 5, sessão D19, `S2 DP-04` e `DP-05`):**
   - Nenhum evento ou estado autoritativo bruto sai pela rede. Tudo passa por `projectSessionState(state, viewer)` ou `projectSessionEvent(event, viewer)` no servidor.
   - Eventos cuja `audience` não inclui o destinatário (`gm_only` para jogadores, ou `participants` destinado a outro `userId`) produzem `null` e **não enviam nenhum frame** àquele socket (nem mesmo um envelope vazio/"redacted", evitando vazar que o mestre anotou ou rolou algo em segredo).
4. **Anti-spoofing e limites de recursos (DoS / contrapressão — `S2 DP-02` e `DP-10`):**
   - O `actorUserId`, `displayName` e `role` de qualquer comando ou mensagem efêmera vêm **exclusivamente** da sessão autenticada no servidor — o payload do cliente jamais informa quem ele é.
   - `WS_MAX_PAYLOAD_BYTES = 16_384` (16 KiB; mensagens maiores são cortadas pelo `ws` com `1009`).
   - Limite de conexões simultâneas no canal de sessão: `MAX_SESSION_SOCKETS_PER_USER = 8` por `userId` (`4002` ao exceder).
   - Contrapressão de saída: se `socket.bufferedAmount > WS_MAX_BUFFERED_BYTES` (`262_144` bytes = 256 KiB), o servidor fecha aquele socket lento com `4008` (`slow consumer`) para não reter memória na instância; o cliente reconecta e se atualiza por replay/snapshot.
   - Throttle de efêmeros no servidor: máximo **20 mensagens/s** (intervalo mínimo de `50 ms`) por `(sessionId, userId)`; excesso é descartado silenciosamente em memória, sem logar o conteúdo e sem tocar no Postgres.
5. **Privacidade nos logs e na sala:** logs do servidor registram apenas `sessionId`, `campaignId`, `userId`, `seq`, `eventType` e códigos de erro — **nunca** texto de notas, nomes, e-mails ou tokens. Na sala `/sessao/$sessionId`, a lista de presença expõe `userId`, `displayName` e `role`, nunca o e-mail dos participantes.
6. **Zod 4 `jitless`:** todos os schemas novos importam `z` de `packages/shared/src/zod.ts` (`jitless: true`), mantendo zero violação de `script-src 'self'`.

### 1.4 Garantia "a memória é cache, persistir antes de transmitir" (ADR 0005)
1. **Ordem invariável de escrita:** para todo comando aceito, o servidor abre uma transação Postgres, trava a linha de `game_sessions` com `SELECT ... FOR UPDATE`, grava o evento em `game_session_events` (protegido por `UNIQUE (session_id, seq)` e `UNIQUE (session_id, command_id)`), atualiza `game_sessions` (e `campaigns.ruleset_locked` + `game_session_snapshots` quando aplicável) e aguarda o **`COMMIT`**.
2. **Só após o `COMMIT`:** o servidor atualiza `room.state` em memória, responde `command_ack` ao remetente e transmite o `ProjectedSessionEvent` aos assinantes. Se a transação falhar, `room.state` permanece intacto e **nenhum** cliente recebe o evento.
3. **Imutabilidade do log:** o código do repositório não expõe nem executa `UPDATE` ou `DELETE` em `game_session_events`. Desfazer é sempre um `INSERT` de evento compensatório `action.undone`.
4. **Reidratação single-flight:** se a sala não estiver em memória (ex.: após *cold start* ou reinício da revisão no Cloud Run), a primeira requisição/conexão reconstrói `room.state` lendo o snapshot mais recente em `game_session_snapshots` + os eventos `seq > snapshot.seq` em `game_session_events`. Chamadas concorrentes para o mesmo `sessionId` compartilham a mesma `Promise` (`inflightHydrations`), evitando tempestade de queries quando 5 abas reconectam ao mesmo tempo.

---

## 2. Contratos compartilhados (`packages/shared`)

Todos os módulos importam `z` de `./zod` (`jitless: true`).

### 2.1 Extensão de `game-sessions.ts` (preservando S1 intacta)
- **`GameSessionSummarySchema`** permanece **exatamente** com os 6 campos da S1 (`id`, `number`, `title`, `status`, `scheduledFor`, `entryOpenedAt`) para não quebrar contratos nem testes existentes.
- **`GameSessionDetailSchema`** estende `GameSessionSummarySchema` com os marcos do ciclo de tempo real:
  - `campaignId: z.uuid()`
  - `startedAt: z.iso.datetime().nullable()`
  - `pausedAt: z.iso.datetime().nullable()`
  - `completedAt: z.iso.datetime().nullable()`
  - `lastSeq: z.number().int().min(0)`

### 2.2 Audiência e visibilidade (`realtime.ts` — `S2 DP-05`)
```ts
export const EventAudienceSchema = z.discriminatedUnion('scope', [
  z.strictObject({ scope: z.literal('public') }),
  z.strictObject({ scope: z.literal('gm_only') }),
  z.strictObject({
    scope: z.literal('participants'),
    userIds: z.array(z.uuid()).min(1).max(16),
  }),
]);
```
- `public`: todos os membros ativos da campanha veem.
- `gm_only`: exclusivo do mestre (`role === 'gm'`).
- `participants`: visível ao mestre e apenas aos jogadores cujo `userId` consta em `userIds`.

### 2.3 Comandos do cliente (`SessionCommandSchema` — `comando ≠ evento`)
Todo comando enviado pelo cliente é uma união discriminada por `type` acompanhada de `commandId: z.uuid()` (gerado com `crypto.randomUUID()` no navegador para correlação de `ack`/`error` e idempotência em retries):

| `type` | Quem pode | Estados aceitos | Campos adicionais | Efeito |
|---|---|---|---|---|
| `participant.set_ready` | `player` e `gm` | `prepared`, `paused` | `ready: z.boolean()` | Atualiza prontidão persistente do participante na antessala. |
| `stage.set_scene` | `gm` | `prepared`, `live`, `paused` | `title: z.string().trim().max(100)`, `subtitle: z.string().trim().max(280).default('')` | Define/atualiza o cabeçalho e a ambientação do Quadro da Mesa (reversível via `session.undo`). |
| `chronicle.add_entry` | `gm` | `prepared`, `live`, `paused` | `text: z.string().trim().min(1).max(600)`, `audience: EventAudienceSchema` | Registra marco público, sussurro direcionado ou nota secreta `gm_only` na Crônica (reversível via `session.undo`). |
| `session.open` | `gm` | `prepared` | — | Abre a sessão (`prepared` → `live`), trava `campaigns.ruleset_locked = true` na 1ª sessão, grava o **snapshot de abertura** (`kind = 'opening'`) e dispara a transição sincronizada em todas as abas. |
| `session.pause` | `gm` | `live` | — | Pausa a sessão (`live` → `paused`), grava snapshot `checkpoint` e libera a trava de deploy. |
| `session.resume` | `gm` | `paused` | — | Retoma a mesma sessão de onde parou (`paused` → `live`). |
| `session.complete` | `gm` | `live`, `paused` | — | Conclui definitivamente a sessão (`→ completed`), grava snapshot `closing`, encerra os sockets com `4005` e move a sessão para o histórico da campanha. |
| `session.undo` | `gm` | `prepared`, `live`, `paused` | — | Desfaz a ação reversível mais recente da pilha LIFO emitindo `action.undone` (sem editar o log). |

### 2.4 Eventos persistentes (`SessionEventSchema` e `ProjectedSessionEventSchema`)
Envelope comum de todo evento persistido:
- `id: z.uuid()`
- `sessionId: z.uuid()`
- `seq: z.number().int().min(1)`
- `type`: discriminador abaixo
- `actorUserId: z.uuid().nullable()`
- `actorDisplayName: z.string()`
- `audience: EventAudienceSchema`
- `createdAt: z.iso.datetime()`
- `payload`: objeto estrito específico por `type`:
  1. `session.opened`: `{ startedAt: z.iso.datetime(), rulesetLocked: z.literal(true) }` (`audience: public`)
  2. `session.paused`: `{ pausedAt: z.iso.datetime() }` (`audience: public`)
  3. `session.resumed`: `{ resumedAt: z.iso.datetime() }` (`audience: public`)
  4. `session.completed`: `{ completedAt: z.iso.datetime() }` (`audience: public`)
  5. `participant.ready_changed`: `{ userId: z.uuid(), displayName: z.string(), ready: z.boolean() }` (`audience: public`)
  6. `stage.scene_updated`: `{ scene: StageSceneSchema, previousScene: StageSceneSchema }` (`audience: public`)
  7. `chronicle.entry_added`: `{ entryId: z.uuid(), text: z.string(), entryKind: z.enum(['public', 'gm_only', 'whisper']) }` (`audience`: a escolhida pelo mestre)
  8. `action.undone`: `{ targetSeq: z.number().int().min(1), targetType: z.enum(['stage.scene_updated', 'chronicle.entry_added']), compensation: UndoCompensationSchema }` (`audience`: **idêntica** à do evento `targetSeq` — `S2 DP-07`)
     - `UndoCompensationSchema`: união discriminada `{ kind: 'restore_scene', scene: StageSceneSchema } | { kind: 'retract_chronicle_entry', entryId: z.uuid() }`.

**Projeção do evento (`ProjectedSessionEventSchema`):** tem a mesma forma dos itens visíveis, exceto que `stage.scene_updated` não precisa expor metadados internos de pilha, e `audience` de `participants` projetada para um jogador comum filtra `userIds` para conter apenas o próprio `viewer.userId` (não revelando quais outros colegas também receberam um sussurro múltiplo; o mestre vê a lista completa).

### 2.5 Estado autoritativo × estado projetado (`S2 DP-05` e `DP-06`)
- **`AuthoritativeSessionStateSchema`** (`stateVersion: z.literal(1)` — persistido em `game_session_snapshots.state`):
  - `stateVersion: 1`
  - `sessionId: z.uuid()`, `campaignId: z.uuid()`, `number: z.number().int().min(1)`, `title: z.string()`
  - `status: GameSessionStatusSchema` (`'prepared' | 'live' | 'paused' | 'completed'`)
  - `lastSeq: z.number().int().min(0)`
  - `startedAt`, `pausedAt`, `completedAt`: `z.iso.datetime().nullable()`
  - `readyByUserId: z.record(z.uuid(), z.boolean())`
  - `scene: StageSceneSchema` (`{ title: string, subtitle: string, updatedAt: string | null }`)
  - `chronicle: z.array(ChronicleEntrySchema)` (entradas com `entryId`, `seq`, `actorUserId`, `actorDisplayName`, `text`, `audience`, `createdAt`, `undoneAtSeq: z.number().int().nullable()`)
  - `undoStack: z.array(UndoFrameSchema)` (pilha LIFO das ações reversíveis ainda ativas: `seq`, `type`, `audience` e `compensation` pronta para reverter em $O(1)$)
- **`ProjectedSessionStateSchema`** (enviado ao cliente no HTTP bootstrap e no `welcome` com `mode: 'snapshot'`):
  - Mesmos campos públicos (`sessionId`, `campaignId`, `number`, `title`, `status`, `lastSeq`, `startedAt`, `pausedAt`, `completedAt`, `readyByUserId`, `scene`), mais:
  - `chronicle`: **apenas** entradas onde `canViewerSeeAudience(entry.audience, viewer)` é `true` e `entry.undoneAtSeq === null` (com `audience` sanitizada para jogadores);
  - `canUndo: z.boolean()` (`true` somente para `viewer.role === 'gm'` quando `undoStack.length > 0` e `status !== 'completed'`);
  - `nextUndoLabel: z.string().nullable()` (apenas para `role === 'gm'`, ex.: `"Desfazer atualização de cena"` ou `"Desfazer nota na crônica"`, `null` para jogadores).

### 2.6 Eventos efêmeros (`cursor` e `ruler` — `S2 DP-10`)
Coordenadas lógicas finitas `CoordSchema = z.number().finite().min(-100_000).max(100_000)` (na S2 o Quadro da Mesa usa coordenadas normalizadas `0..100` em unidades de quadro; na S5 o `MapRenderer` usa o mesmo contrato em coordenadas do mapa):
- Cliente → Servidor (`EphemeralClientPayloadSchema`):
  - `{ kind: 'cursor.move', x: CoordSchema, y: CoordSchema }`
  - `{ kind: 'cursor.leave' }`
  - `{ kind: 'ruler.update', startX: CoordSchema, startY: CoordSchema, endX: CoordSchema, endY: CoordSchema }`
  - `{ kind: 'ruler.clear' }`
- Servidor → Clientes (`EphemeralServerEventSchema`):
  - Acrescenta `userId: z.uuid()`, `displayName: z.string()`, `role: CampaignRoleSchema` (carimbados pelo servidor) + o payload acima.

### 2.7 Envelopes do WebSocket (`GET /ws/sessions/:sessionId`) e códigos de fechamento
- **Cliente → Servidor (`WsSessionClientMessageSchema`):**
  - `{ type: 'ping' }`
  - `{ type: 'command', command: SessionCommandSchema }`
  - `{ type: 'ephemeral', payload: EphemeralClientPayloadSchema }`
- **Servidor → Cliente (`WsSessionServerMessageSchema`):**
  - `{ type: 'welcome', protocolVersion: z.literal(1), mode: z.literal('snapshot'), seq: z.number().int().min(0), state: ProjectedSessionStateSchema, presence: z.array(SessionPresenceMemberSchema) }`
  - `{ type: 'welcome', protocolVersion: z.literal(1), mode: z.literal('replay'), seq: z.number().int().min(0), events: z.array(ProjectedSessionEventSchema), presence: z.array(SessionPresenceMemberSchema) }`
  - `{ type: 'pong' }`
  - `{ type: 'command_ack', commandId: z.uuid(), seq: z.number().int().min(1), duplicate: z.boolean().optional() }`
  - `{ type: 'command_error', commandId: z.uuid().optional(), code: SessionCommandErrorCodeSchema, message: z.string() }`
  - `{ type: 'event', event: ProjectedSessionEventSchema }`
  - `{ type: 'presence', presence: z.array(SessionPresenceMemberSchema) }`
  - `{ type: 'ephemeral', event: EphemeralServerEventSchema }`
- **Códigos de fechamento WebSocket padronizados (`packages/shared/src/realtime.ts`):**
  - `1012` (`CLOSE_SERVICE_RESTART`): servidor encerrando graciosamente (`SIGTERM`) → **recuperável** (reconecta).
  - `4001` (`CLOSE_HEARTBEAT_TIMEOUT`): 90 s sem mensagens → **recuperável** (reconecta).
  - `4002` (`CLOSE_TOO_MANY_SOCKETS`): acima de `MAX_SESSION_SOCKETS_PER_USER` (`8`) → **terminal** (exibe aviso sem loop).
  - `4003` (`CLOSE_FORBIDDEN`): vínculo com a campanha encerrado → **terminal**.
  - `4004` (`CLOSE_ENTRY_CLOSED`): entrada fechada pelo mestre enquanto `prepared`/`paused` → **terminal** (orienta a voltar à campanha).
  - `4005` (`CLOSE_SESSION_COMPLETED`): sessão concluída (`completed`) → **terminal** (mantém visão final imutável).
  - `4008` (`CLOSE_SLOW_CONSUMER`): buffer de saída excedido → **recuperável** (reconecta e ressincroniza).

---

## 3. Banco de dados e migrações (`apps/server/src/db/`)

Migração `0002_s2_realtime_sessions.sql` gerada via `pnpm --filter @searud/server run db:generate` e commitada com `drizzle/meta/*`. Estritamente aditiva (S0 DP-29): `0000_init` e `0001_s1_campaigns_and_prefs` continuam funcionando com a revisão anterior durante o *rollout*.

### 3.1 Evolução aditiva de `game_sessions`
Novas colunas adicionadas à tabela `game_sessions` existente:
| Coluna | Tipo | Regra |
|---|---|---|
| `started_at` | `timestamptz NULL` | Preenchida na 1ª transição `prepared` → `live` |
| `paused_at` | `timestamptz NULL` | Preenchida em `live` → `paused`; limpa (`NULL`) em `paused` → `live` |
| `completed_at` | `timestamptz NULL` | Preenchida em `live` \| `paused` → `completed` |
| `last_seq` | `integer NOT NULL DEFAULT 0` | `CHECK (last_seq >= 0)`; avança na mesma transação de cada `INSERT` em `game_session_events` |

Novos índices parciais em `game_sessions` (mantendo `game_sessions_one_prepared_idx` intacto para compatibilidade de *rollout*):
- `game_sessions_one_open_idx`: `UNIQUE` parcial em `(campaign_id) WHERE status IN ('prepared', 'live', 'paused')` — garante no banco no máximo **uma sessão aberta (não concluída)** por campanha (`S2 DP-11`).
- `game_sessions_live_idx`: índice parcial em `(id) WHERE status = 'live'` — leitura instantânea para `GET /internal/live-sessions`.

### 3.2 Nova tabela `game_session_events` (log *append-only*)
| Coluna | Tipo | Regra |
|---|---|---|
| `id` | `uuid` PK DEFAULT random | Identificador único do evento |
| `session_id` | `uuid` NOT NULL FK → `game_sessions.id` ON DELETE CASCADE | Sessão dona do log |
| `seq` | `integer` NOT NULL | `CHECK (seq >= 1)` |
| `type` | `text` NOT NULL | Tipo do evento (`session.opened`, `action.undone`, etc.) |
| `actor_user_id` | `uuid` NULL FK → `users.id` ON DELETE SET NULL | Autor autenticado; `SET NULL` preserva o log se conta sumir |
| `actor_display_name` | `text` NOT NULL | Nome congelado no momento do evento para exibição histórica fiel |
| `command_id` | `uuid` NULL | `commandId` enviado pelo cliente |
| `audience` | `jsonb` NOT NULL | Validado por `EventAudienceSchema` |
| `payload` | `jsonb` NOT NULL | Validado pelo schema do `type` em `SessionEventSchema` |
| `created_at` | `timestamptz` NOT NULL DEFAULT `now()` | Carimbo autoritativo do servidor |

Constraints e índices:
- `game_session_events_session_seq_unique`: **`UNIQUE (session_id, seq)`** — invariante central da `stack.md` e da ADR 0005 (garante escritor único e serve como índice B-tree ordenado para replay `WHERE session_id = $1 AND seq > $2 ORDER BY seq ASC`).
- `game_session_events_command_id_unique`: `UNIQUE` parcial em `(session_id, command_id) WHERE command_id IS NOT NULL` — garante idempotência de comandos no nível do banco.

### 3.3 Nova tabela `game_session_snapshots`
| Coluna | Tipo | Regra |
|---|---|---|
| `id` | `uuid` PK DEFAULT random | |
| `session_id` | `uuid` NOT NULL FK → `game_sessions.id` ON DELETE CASCADE | |
| `seq` | `integer` NOT NULL | `CHECK (seq >= 0)`; `seq` exato já refletido em `state.lastSeq` |
| `kind` | `text` NOT NULL | `CHECK (kind IN ('opening', 'checkpoint', 'closing'))` |
| `state_version` | `integer` NOT NULL DEFAULT `1` | `CHECK (state_version >= 1)` |
| `state` | `jsonb` NOT NULL | Validado por `AuthoritativeSessionStateSchema` |
| `created_at` | `timestamptz` NOT NULL DEFAULT `now()` | |

Constraints e índices (`S2 DP-08`):
- `game_session_snapshots_session_seq_unique`: `UNIQUE (session_id, seq)` — impede snapshots duplicados no mesmo `seq` e indexa a busca `WHERE session_id = $1 ORDER BY seq DESC LIMIT 1` na reidratação.
- `game_session_snapshots_one_opening_idx`: `UNIQUE` parcial em `(session_id) WHERE kind = 'opening'` — garante exatamente um snapshot imutável de abertura por sessão aberta, preservado para o futuro **"Rejogar"** da S10 (domínio D8 e D10).

---

## 4. Máquina de estado, projeção, desfazer e testes de propriedade (`fast-check`)

### 4.1 Redutor determinístico e reidratação
Todo o núcleo de domínio da sessão vive como código puro (sem I/O, sem relógio global, sem mutação in-place) em `packages/shared/src/session-engine.ts`:
- `createInitialSessionState(meta)` constrói o estado inicial (`lastSeq = 0`, `readyByUserId = {}`, `scene = { title: meta.title, subtitle: '', updatedAt: null }`, `chronicle = []`, `undoStack = []`).
- `decideSessionCommand(state, actor, command, now)` valida papel (`gm` × `player`), estado do ciclo de vida e pré-condições, devolvendo `{ ok: true, draftEvent }` ou `{ ok: false, code, message }`.
- `applySessionEvent(state, event)` recebe `AuthoritativeSessionState` com `state.lastSeq === event.seq - 1` e devolve um **novo** `AuthoritativeSessionState` com `lastSeq === event.seq`.
- **Reidratação:** dado o snapshot mais recente `S_k` (`S_0` se não houver snapshot) e a cauda ordenada de eventos `E = [e_{k+1}, ..., e_n]`, o estado autoritativo é `E.reduce(applySessionEvent, S_k)`.

### 4.2 Ciclo de vida da sessão e trava das Regras (domínio D8, produto D7)
```text
             session.open (mestre)
  prepared ─────────────────────────► live ◄─────────────────────────┐
  (antessala)   • snapshot 'opening'    │    session.resume (mestre) │
                • ruleset_locked=true   │                            │
                • trava de deploy ON    │ session.pause (mestre)     │
                                        ▼   • snapshot 'checkpoint'  │
                                      paused ────────────────────────┘
                                        │   • trava de deploy OFF
               session.complete (mestre)│
               (em live ou paused,      ▼
                com Modal na UI)    completed (imutável; snapshot 'closing'; vai ao Histórico)
```
- **Regra de entrada (`canEnterSession(session, role, now)`):**
  - `status === 'live'`: entrada **sempre aberta** para mestre e jogadores ativos (`'live'`).
  - `status === 'prepared'` ou `'paused'`: entrada aberta quando `entryOpenedAt !== null` e (`scheduledFor === null` ou `Date.parse(scheduledFor) <= now.getTime()`).
  - `status === 'completed'`: sala em tempo real encerrada (HTTP devolve resumo somente leitura; WS fecha com `4005`).

### 4.3 Projeção por jogador (`projectSessionState` e `projectSessionEvent`)
- `canViewerSeeAudience(audience, viewer)`:
  - Se `viewer.role === 'gm'`: retorna `true` para qualquer `scope` (o mestre enxerga toda a mesa).
  - Se `audience.scope === 'public'`: retorna `true`.
  - Se `audience.scope === 'gm_only'`: retorna `false`.
  - Se `audience.scope === 'participants'`: retorna `audience.userIds.includes(viewer.userId)`.
- `applyProjectedSessionEvent(projectedState, projectedEvent)`:
  - Se `projectedEvent.seq <= projectedState.lastSeq`: retorna `projectedState` inalterado (idempotência contra duplicatas na fronteira de reconexão).
  - Caso contrário (`projectedEvent.seq > projectedState.lastSeq`): aplica a transição visível e avança `projectedState.lastSeq = projectedEvent.seq`.

### 4.4 Snapshots (`S2 DP-08`)
- **`opening`:** gravado obrigatoriamente na transação de `session.open` (`prepared` → `live`). Nunca é sobrescrito nem apagado.
- **`checkpoint`:** gravado quando `nextSeq - lastSnapshotSeq >= 50` (`SNAPSHOT_INTERVAL_EVENTS = 50`) e em todo `session.pause`.
- **`closing`:** gravado na transação de `session.complete`.

### 4.5 Desfazer como evento compensatório (`session.undo` — sessão D6/D20, `S2 DP-07`)
- Apenas ações de mesa reversíveis empilham um `UndoFrame` em `state.undoStack`:
  - `stage.scene_updated` empilha `{ seq, type: 'stage.scene_updated', audience: { scope: 'public' }, compensation: { kind: 'restore_scene', scene: previousScene } }`.
  - `chronicle.entry_added` empilha `{ seq, type: 'chronicle.entry_added', audience: event.audience, compensation: { kind: 'retract_chronicle_entry', entryId } }`.
- Ao receber `session.undo` do mestre:
  - Se `undoStack.length === 0`, rejeita com `command_error` (`code: 'nothing_to_undo'`), sem gravar evento.
  - Caso contrário, desempilha o topo (`top`) e emite `action.undone` em `nextSeq = state.lastSeq + 1` com `targetSeq: top.seq`, `audience: top.audience` e `compensation: top.compensation`.
  - O redutor aplica a compensação (restaura `state.scene` ou preenche `entry.undoneAtSeq = event.seq` na crônica) **sem jamais remover `action.undone` da história e sem re-empilhar o próprio `action.undone`** (permitindo desfazer múltiplas ações seguidas em ordem LIFO: Ctrl+Z, Ctrl+Z…).
  - Como `action.undone` herda `top.audience`, desfazer uma nota `gm_only` permanece 100% invisível aos jogadores.

### 4.6 Testes de propriedade com `fast-check` (`5.0.1`)
Instalado como `devDependency` exata (`"fast-check": "5.0.1"`) na raiz do monorepo. O arquivo `packages/shared/src/session-engine.prop.test.ts` executa no `pnpm test` (mínimo de 200 execuções geradas por propriedade):
1. **Determinismo e pureza do replay:** para qualquer sequência gerada de comandos válidos, `fold(S_0, E)` não muta entradas intermediárias, `lastSeq === E.length` e duas execuções independentes produzem estados idênticos.
2. **Equivalência `snapshot + tail === replay completo`:** para qualquer sequência `E` de tamanho $n$ e quaisquer pontos de corte $0 \le k_1 \le k_2 \le n$, serializar o snapshot em JSON e revalidar com `AuthoritativeSessionStateSchema.parse(JSON.parse(JSON.stringify(S_k)))` (simulando o `jsonb` do Postgres) antes de aplicar os eventos seguintes produz estado **idêntico** a aplicar `E` desde `S_0`.
3. **Idempotência de replay por `seq` no cliente:** aplicar qualquer fatia `(afterSeq, n]` sobre o estado projetado em `afterSeq`, inclusive com duplicatas intercaladas (`seq <= lastSeq`), converge exatamente para o mesmo `ProjectedSessionState`.
4. **Comutatividade da projeção e vazamento zero:** para qualquer sequência `E` (misturando eventos `public`, `gm_only` e `participants`) e qualquer espectador `v` (`gm`, jogador destinatário ou jogador não destinatário), `foldProjected(projectState(S_0, v), projectEvents(E, v))` é **idêntico** a `projectState(fold(S_0, E), v)`, e nenhum texto `gm_only` ou de sussurro alheio aparece em estado ou evento projetado para `v`.
5. **Invariante de Desfazer LIFO:** qualquer sequência de $m$ comandos reversíveis seguida de $m$ comandos `session.undo` avança `lastSeq` em $2m$, mantém o log monotônico e restaura `scene` e a crônica visível exatamente ao estado anterior aos $m$ comandos.

---

## 5. API HTTP, trava de deploy e protocolo WebSocket (`apps/server`)

### 5.1 Rotas HTTP novas e ajustadas
Todas sob `/api/*` continuam exigindo sessão válida (`401`), `Cache-Control: no-store` e `Origin === PUBLIC_URL` em mutações.

| Rota | Resposta | Regras na S2 |
|---|---|---|
| `GET /api/sessions/:sessionId` | `200 SessionBootstrapResponse` | `404` se UUID inválido, sessão inexistente ou usuário não for membro `active` da campanha. Se `role === 'player'`, `status` for `'prepared'` ou `'paused'` e `!canEnterSession(session, 'player', now())`, responde `403 { error: 'entry_closed', message: '...' }`. Caso contrário (incluindo `completed` em modo leitura), devolve metadados da campanha/sessão, membros ativos e `state: projectSessionState(authoritativeState, viewer)`. |
| `GET /api/campaigns` e `GET /api/campaigns/:campaignId` | `200` (contratos da S1 mantidos) | `nextSession` passa a retornar a sessão aberta atual da campanha (`status IN ('prepared', 'live', 'paused')`), não apenas `'prepared'`. Sessões `'completed'` aparecem em `completedSessions`. |
| `POST /api/campaigns/:campaignId/sessions` | `201` ou `409` | Retorna `409 { error: 'session_already_scheduled' }` se já existir qualquer sessão aberta (`prepared`, `live` ou `paused`) na campanha. |
| `PATCH /api/campaigns/:campaignId/sessions/:sessionId` | `200` ou `409` | Permite reagendar `scheduledFor`, editar `title` e alternar `entryOpen` quando `status IN ('prepared', 'paused')` (viabilizando retomar sessão pausada noutra data — domínio D8). Para `'live'` ou `'completed'`, mantém `409 { error: 'session_not_prepared' }`. Se editar `title` de sessão sem sockets ativos em cache, invalida/atualiza a entrada do `SessionRoomManager`. |
| `POST /api/campaigns/:campaignId/leave` | `204` | Após marcar `status = 'left'`, chama `sessionRooms.disconnectMember(campaignId, user.id)` fechando sockets abertos do ex-membro com `4003`. |

### 5.2 Trava real de deploy (`GET /internal/live-sessions` — ADR 0006, `S2 DP-11`)
- `createDbLiveSessionProvider(orm)` em `apps/server/src/internal/live-sessions.ts` executa:
  `SELECT id FROM game_sessions WHERE status = 'live' ORDER BY started_at ASC, id ASC`.
- `buildApp` (`apps/server/src/app.ts`) passa a usar `deps.liveSessions ?? createDbLiveSessionProvider(database.orm)` por padrão (assim `main.ts` em produção nunca corre o risco de esquecer de injetar o provedor real).
- Em `apps/server/src/test/app.ts`, quando um teste unitário cria o app **sem** banco (`options.database === undefined`), `createTestApp` injeta `noLiveSessions` por padrão, mantendo 100% dos testes unitários da S0 (`live-sessions.test.ts`) verdes sem alteração.
- **Comportamento operacional:** sessão `prepared`, `paused` ou `completed` → `{"live": []}` (deploy liberado). Sessão `live` → `{"live": [{"id": "..."}]}` (`live-gate.sh` bloqueia o deploy com segurança).

### 5.3 `SessionRoomManager` (reidratação, serialização e desligamento gracioso)
- Mantém em memória `Map<sessionId, SessionRoom>` apenas como cache acelerador.
- Cada `SessionRoom` possui uma fila assíncrona serializada (`enqueue`): `joinSocket` (handshake + replay) e `executeCommand` (validação + transação Postgres + broadcast) passam pela mesma fila daquela sessão, eliminando qualquer janela de corrida entre ler eventos perdidos do banco e inscrever o socket para eventos futuros.
- Quando o último socket de uma sala desconecta, um timer de limpeza (`ROOM_IDLE_EVICT_MS = 60_000`) remove a sala da memória; se alguém reconectar depois, ela reidrata do Postgres em milissegundos.
- No hook `onClose` do Fastify (`SIGTERM` do Cloud Run), o `SessionRoomManager` fecha todos os sockets ativos com código `1012` (`Service Restart`) antes de encerrar o pool do Postgres (`shutdown.ts`).

### 5.4 Canal WebSocket `GET /ws/sessions/:sessionId`
1. **Admissão (`preValidation`):** `426` se não for WS; `403` se `Origin !== PUBLIC_URL`; `401` sem cookie válido; `404` se `sessionId` inválido ou usuário não for membro `active` da campanha.
2. **Limites e elegibilidade pós-upgrade:**
   - Adquire vaga em `sessionSocketCounter` (`MAX_SESSION_SOCKETS_PER_USER = 8`); se lotado, fecha com `4002`.
   - Reidrata/obtém a sala. Se `session.status === 'completed'`, fecha com `4005`. Se `role === 'player'` e `!canEnterSession(session, 'player', now())`, fecha com `4004`.
3. **Handshake e Replay (`?afterSeq=<n>`, padrão `0` — `S2 DP-03`):**
   - Dentro da fila serializada da sala:
     - Se `afterSeq > 0`, `afterSeq <= room.state.lastSeq` e `room.state.lastSeq - afterSeq <= MAX_REPLAY_GAP` (`250`): busca os eventos `(afterSeq, room.state.lastSeq]` (do ring buffer em memória ou de `game_session_events` no Postgres), projeta cada um para o `viewer` (`filter(nonNull)`), inscreve o socket na sala, atualiza a presença e envia `welcome` (`mode: 'replay'`, `seq: room.state.lastSeq`, `events`, `presence`).
     - Caso contrário (`afterSeq === 0`, `afterSeq > room.state.lastSeq` ou diferença > `250`): inscreve o socket, atualiza a presença e envia `welcome` (`mode: 'snapshot'`, `seq: room.state.lastSeq`, `state: projectSessionState(room.state, viewer)`, `presence`).
   - Notifica os demais sockets da sala com `{ type: 'presence', presence }` quando o estado `connected` daquele `userId` muda (`0 → 1` conexões na sala).
4. **Heartbeat:** igual ao canal diagnóstico (`HEARTBEAT_TIMEOUT_MS = 90_000`; qualquer frame válido ou `ping` reinicia o prazo e `ping` responde `pong`; silêncio > 90 s fecha com `4001`).
5. **Ao fechar o socket:** libera o contador do usuário; se era a última conexão daquele `userId` na sala, limpa eventual cursor/régua ativo dele (transmitindo `cursor.leave` e `ruler.clear` aos demais) e transmite `{ type: 'presence', presence }` atualizado.

---

## 6. Experiência e telas (`apps/web`)

### 6.1 Cliente de tempo real e regra de custo (`apps/web/src/lib/session-ws.ts`)
- Controlador puro sem dependência de React (testável com `FakeSocket` e `FakeVisibility`, nos mesmos moldes de `apps/web/src/lib/ws.ts`), exposto à rota via `useSyncExternalStore`.
- **Regra de custo do Cloud Run (fundação D21):** reutiliza `shouldHoldSocket`, `HIDDEN_CLOSE_DELAY_MS` (`5 * 60_000`), `HEARTBEAT_INTERVAL_MS` (`30_000`) e `reconnectDelayMs` (`1 s → 30 s`) de `lib/ws.ts`. Quando a aba fica oculta por 5 minutos, fecha o WebSocket com `1000`, para os `ping`s e entra em status `'paused'`; quando o jogador volta à aba (`visibilitychange → visible`), reconecta imediatamente passando `?afterSeq=${lastSeq}` e recupera tudo por replay sem recarregar a página!
- **Separação de canais de renderização:**
  - `getSnapshot()` / `subscribe()` entregam estado de conexão, `ProjectedSessionState`, `presence`, erros de comando e flag de transição `justOpened`.
  - `subscribeEphemeral()` entrega o mapa vivo de cursores e réguas remotos diretamente ao componente `StageBoard`, evitando re-renderizar a Crônica, o cabeçalho e a lista de participantes a 20 Hz.
- **UI otimista:** ao clicar em **"Estou pronto"**, o estado local reflete a troca na hora; se o servidor responder `command_error`, reverte o valor otimista e exibe `Notification` de erro clara.
- **Códigos terminais:** se o servidor fechar com `4002`, `4003`, `4004` ou `4005`, o cliente **não** agenda reconexão e exibe o estado correspondente na interface.

### 6.2 Atualização da tela da campanha (`/campanhas/$campaignId`)
- `getSessionEntryState(session, now)` em `apps/web/src/lib/session-entry.ts` ganha suporte explícito ao ciclo completo:
  - `session === null` → `'none'`
  - `session.status === 'live'` → `'live'` (`Badge` `"Ao vivo"` em `tone="ember"`, mensagem *"Sessão ao vivo agora. Entre para juntar-se à mesa."*, botão **"Entrar na sessão"** sempre ativo!)
  - `session.status === 'paused'` ou `'prepared'` → aplica a regra de `scheduledFor` + `entryOpenedAt` (`'waiting_time_and_gm'`, `'waiting_time'`, `'waiting_gm'` ou `'open'`, com rótulo adaptado quando pausada: `"Sessão pausada · Entrada liberada"`).
- Em `NextSessionCard.tsx`, quando `entryState === 'open' || entryState === 'live'`, o botão **"Entrar na sessão"** navega para `/sessao/$sessionId` (removendo o `Modal` provisório da S1). Quando `session.status === 'live'`, os botões "Fechar entrada" e "Reagendar" ficam ocultos na tela da campanha (o controle passa para a barra do mestre dentro da sessão).

### 6.3 Antessala e transição sincronizada (`/sessao/$sessionId` quando `status === 'prepared'`)
- Envelopada em `AppShell` (`wide`), mantendo identidade "inferno forjado" (ferro enegrecido, couro, runas em brasa, Pirata One nos títulos e Crimson Pro `tabular-nums` nos contadores).
- **Cabeçalho (`SessionHeader`):** link `← Voltar à campanha`, `Sessão #N · {título}`, `Badge` das Regras (`SotDL` / `Livre`), `Badge` do estado (`Antessala`), `ConnectionBadge` (`Conectado` / `Reconectando…` / `Em pausa`) e marcador discreto `Marco #seq`.
- **Painel "À volta da mesa" (`LobbyView`):**
  - Cartões de presença de todos os membros ativos da campanha (Mestre primeiro): nome, papel (`Mestre` / `Jogador`), indicador `Na sala` × `Offline` e, para jogadores, selo `Pronto` (`success`) × `Aguardando` (`neutral`).
  - Contagem resumida (`tabular-nums`): `"{conectados} de {total} na sala · {prontos} de {jogadores} prontos"`.
  - Botão do participante **"Estou pronto" / "Aguardar"** (`participant.set_ready`).
- **Bloco de Ambientação de Abertura:**
  - Mostra o título e subtítulo de cena atuais (`state.scene`).
  - Para o mestre: edição rápida da cena (`stage.set_scene`), aviso de trava definitiva das Regras na 1ª sessão (`!rulesetLocked` — produto D7) e botão principal **"Abrir sessão"** (`session.open` — nunca bloqueado caso algum jogador falte, respeitando o princípio "Não truncar o jogo").
- **Cortina sincronizada (`OpeningCurtain`):**
  - Ao chegar o evento `session.opened` (ao vivo pelo WS), todas as abas exibem uma cortina de abertura de capítulo em CSS puro (`transform` e `opacity`, ~1 s, com `Sessão #N` e o título da cena sobre `--surface-overlay` e brilho `--glow-active`), revelando a **Mesa ao vivo**.
  - Com `prefers-reduced-motion: reduce` ou `graphicsQuality === 'low'`, a troca é imediata sem movimento de escala/deslocamento.

### 6.4 Mesa ao vivo (`live`), Sessão pausada (`paused`) e Sessão concluída (`completed`)
1. **Quadro da Mesa (`StageBoard`):**
   - Moldura principal exibindo a cena atual (`state.scene.title` e `subtitle`) e uma superfície tática 2D proporcional (16:10) que antecipa o espaço do battlemap da S5.
   - **Cursores ao vivo (`status === 'live'`):** mover o ponteiro sobre o quadro envia `cursor.move` (com throttle local de `50 ms`) e `cursor.leave` ao sair; cursores dos demais participantes aparecem com etiqueta de nome e cor semântica (`--accent` para o mestre, `--text-body` sobre `--surface-overlay` para jogadores).
   - **Régua compartilhada (`status === 'live'`):** ativável tanto por `Shift + arrastar` no mouse quanto pelo botão **`Toggle` "Modo régua"** (acessível em telas de toque e com atalho de teclado para limpar com `Escape`). Renderiza em `<svg>` (atributos puros, zero `<style>` injetado) a linha tracejada e a etiqueta de distância (`tabular-nums`, ex.: `"12,4 u"`) para todos na sala em tempo real.
   - Quando `status === 'paused'`, um banner de destaque informa *"Sessão pausada pelo mestre. Vocês voltarão exatamente deste ponto."* e desativa o envio de efêmeros até a retomada.
2. **Crônica da Sessão (`ChroniclePanel`):**
   - Lista cronológica reversa ou rolável dos marcos visíveis (`state.chronicle`), com horário curto (`tabular-nums`) e origem.
   - Entradas com `scope === 'gm_only'` aparecem **apenas** para o mestre com `Badge tone="ember"` **"Só mestre"** (sessão D19). Sussurros (`scope === 'participants'`) exibem `Badge` **"Sussurro"**.
   - Para o mestre (enquanto `status !== 'completed'`): formulário rápido para publicar na crônica escolhendo audiência via `ChoiceCard` compacto (`Público` · `Só mestre` · `Sussurro` com seleção do jogador) e edição da cena atual.
3. **Barra de comando do Mestre (`GmControlsBar` — só `role === 'gm'`):**
   - **Desfazer** (`session.undo`, mostra `nextUndoLabel` em dica/aria-label; clique direto sem modal — sessão D20).
   - **Pausar sessão** (`live` → `paused`, clique direto sem modal) ou **Retomar sessão** (`paused` → `live`).
   - **Concluir sessão…** (abre `Modal` de confirmação explícito — sessão D20: *"Concluir encerra esta noite de jogo em definitivo. A crônica fica salva no histórico da campanha e não será possível reabrir esta sessão."* → botões **Cancelar** e **Concluir em definitivo**).
4. **Visão concluída (`CompletedSessionView`):**
   - Exibida quando `status === 'completed'` (sem abrir WebSocket), mostrando o selo `"Sessão concluída"`, os marcos visíveis da crônica e o botão **"Voltar para a campanha"**.

---

## 7. Performance, custo e orçamentos

- **Custo Cloud Run (~US$ 0–3/mês — fundação D8, D15 e D21):**
  - Nenhum WebSocket de sessão é aberto fora de `/sessao/$sessionId`, nem quando `status === 'completed'` ou `entry_closed`.
  - Aba em segundo plano fecha o socket após 5 min (`HIDDEN_CLOSE_DELAY_MS`) e zera o tráfego até voltar ao foco.
  - Salas sem conexões ativas saem da memória do servidor após 60 s (`ROOM_IDLE_EVICT_MS`), mantendo o consumo de RAM tranquilo numa instância pequena.
- **Orçamento do bundle da `/` (exploração D30 e S1 R07):**
  - `/sessao/$sessionId` é dividida automaticamente por código pelo `@tanstack/router-plugin` (`autoCodeSplitting: true`). Nenhum arquivo de `session-ws.ts` ou `components/session/*` é importado na `/`, preservando intacto o peso do carregamento inicial da tela de título.
- **Postgres na e2-micro (`searud-db-data` 10 GB):**
  - Efêmeros (`cursor`, `ruler`) e presença (`connected`) geram **zero** escritas em disco.
  - Uma sessão típica de 4 h gera poucas centenas de linhas em `game_session_events` e ~5–10 snapshots compactos em `jsonb` (< 200 KB por sessão).

---

## 8. Matriz de testes exigida na S2

1. **Propriedade (`fast-check` em `packages/shared`):** as 5 propriedades da seção 4.6 (replay determinístico, snapshot + tail via JSON round-trip, idempotência de `seq` no cliente, comutatividade e sigilo da projeção, desfazer compensatório LIFO).
2. **Unitários (`packages/shared`, `apps/server`, `apps/web`):**
   - Validação Zod positiva e negativa de todos os comandos, eventos, audiências, efêmeros e envelopes WS (`jitless: true` ativo).
   - `SessionRoomManager` com falha simulada de banco provando que **nada é transmitido nem alterado em memória** quando a transação falha.
   - Throttle de efêmeros (20 msg/s), contrapressão (`bufferedAmount > 256 KiB` → `4008`) e códigos terminais × recuperáveis em `session-ws.ts` (incluindo regra de 5 min em segundo plano e reconexão com `?afterSeq=`).
   - Componentes de `/sessao/$sessionId` (visão mestre × jogador, cortina com `prefers-reduced-motion`, modal apenas em Concluir sessão, régua por botão/teclado).
3. **Integração contra Postgres 17 real (`*.int.test.ts` em `apps/server`):**
   - Migração `0002_*` limpa e idempotente; violação de `UNIQUE (session_id, seq)` em escrita concorrente; idempotência de `command_id`.
   - `GET /internal/live-sessions` refletindo `prepared` (`[]`) → `live` (`[{ id }]`) → `paused` (`[]`) → `completed` (`[]`).
   - Trava `campaigns.ruleset_locked = true` ao abrir a 1ª sessão.
   - **Cenário ponta a ponta M2 (5 clientes + queda de instância):** 5 conexões WS simultâneas na antessala (`1 mestre + 4 jogadores`), prontidão + nota `gm_only` + atualização de cena + desfazer; fechamento completo da instância Fastify (`app1.close()`, simulando `SIGTERM` do Cloud Run); subida de uma **nova** instância (`app2`) sobre o mesmo Postgres; reconexão dos 5 clientes com `afterSeq`; verificação de zero perda de dados, zero vazamento da nota `gm_only` para os 4 jogadores e transição sincronizada `session.opened` para todos os 5!

---

## 9. Critérios de aceite (A1 a A15) e riscos

### 9.1 Aceite da S2
| ID | Critério | Como verificar |
|---|---|---|
| A1 | Contratos de comandos, eventos, audiências e efêmeros validam com Zod (`jitless: true`), sem nenhuma violação de CSP no navegador | Testes unitários + build servido pelo Fastify |
| A2 | Log *append-only* com `UNIQUE (session_id, seq)` e idempotência por `(session_id, command_id)` no Postgres; nenhum `UPDATE`/`DELETE` em `game_session_events` | Inspeção do código + testes de integração contra Postgres 17 |
| A3 | **Persistir antes de transmitir:** falha na transação do Postgres não altera o cache em memória nem envia evento a nenhum WebSocket | Teste unitário/integração com falha injetada no repositório |
| A4 | Snapshot imutável de abertura (`kind = 'opening'`) gravado em `prepared` → `live`, snapshots de `checkpoint`/`closing` gravados, e `campaigns.ruleset_locked = true` travado ao abrir a 1ª sessão | Teste de integração contra Postgres 17 |
| A5 | Reidratação após reinício: derrubar a instância do servidor (e no aceite, a revisão/instância do Cloud Run) e reconectar reconstrói exatamente o mesmo estado via snapshot + tail | Teste de integração `app1` → `app2` + aceite em produção |
| A6 | **5 abas simultâneas na antessala:** presença e prontidão aparecem em tempo real; ao clicar em "Abrir sessão", todas as 5 passam juntas pela transição para a mesa ao vivo | Teste de integração com 5 clientes WS + aceite em produção |
| A7 | Reconexão automática por `seq` com replay recupera eventos perdidos sem recarregar a página; lacunas acima de `MAX_REPLAY_GAP` caem em `snapshot` automaticamente | Testes unitários/integração do canal WS |
| A8 | Regra de custo (fundação D21): aba oculta por 5 min fecha o socket de sessão, para o heartbeat e reconecta com `?afterSeq=` ao voltar a ficar visível | Teste unitário com timers falsos em `session-ws.test.ts` |
| A9 | Projeção estrita por jogador: notas/eventos `gm_only` e sussurros destinados a outro jogador não geram nenhum frame WS nem aparecem no snapshot de jogadores não autorizados | Propriedade `fast-check` + teste de integração multi-usuário |
| A10 | Eventos efêmeros (`cursor` e `ruler`) propagam em tempo real entre as abas na mesa `live`, sofrem throttle de 20 msg/s, limpam ao desconectar e **nunca** gravam no banco | Teste de integração verificando `count(*)` inalterado em `game_session_events` |
| A11 | **Desfazer** (`session.undo`) reverte cena e notas da crônica em LIFO emitindo `action.undone` (respeitando a `audience` original), sem editar linhas anteriores do log | Propriedade `fast-check` + teste de integração + UI |
| A12 | Ciclo completo `prepared` → `live` ⇄ `paused` → `completed` funcional; confirmação por `Modal` **apenas** em `Concluir sessão`; sessão concluída vai para `Histórico de sessões` da campanha e libera novo agendamento | Testes de integração + UI + produção |
| A13 | `GET /internal/live-sessions` retorna as sessões com `status = 'live'` no banco (bloqueando `live-gate.sh` durante sessão ao vivo e liberando quando `paused` ou `completed`) | `live-sessions.int.test.ts` + verificação em produção |
| A14 | Todos os 5 testes de propriedade com `fast-check` passam no `pnpm test`, e todos os testes existentes da S0, I2 e S1 permanecem verdes | CI verde (`checks`, `codeql`, `dependency-review`, `terraform`) |
| A15 | Autorização fechada e repo público limpo: `403` sem `Origin` válido no upgrade WS, `401` sem cookie, `404` para não-membro/ex-membro, zero e-mail real ou dado sensível (`check-no-sensitive.sh` verde) | Testes de segurança WS/HTTP + `check-no-sensitive.sh` |

### 9.2 Riscos
| ID | Risco | Mitigação |
|---|---|---|
| R01 | Corrida entre replay de eventos do Postgres no handshake WS e um novo evento sendo transmitido ao vivo no mesmo milissegundo | Fila assíncrona serializada por sessão (`room.enqueue`) cobrindo `joinSocket` e `executeCommand` + deduplicação idempotente `event.seq <= lastSeq` no cliente |
| R02 | Tempestade de consultas ao Postgres (*thundering herd*) quando a instância do Cloud Run reinicia e 5 abas reconectam juntas | Reidratação *single-flight* (`inflightHydrations` por `sessionId`) compartilhando uma única leitura de snapshot + tail entre todas as conexões concorrentes |
| R03 | O dono abrir 5 abas na antessala na **mesma** conta Google durante o aceite (mais 1 aba na `/`) e bater no limite antigo de 5 sockets do canal diagnóstico | Contador próprio `MAX_SESSION_SOCKETS_PER_USER = 8` para `/ws/sessions/:sessionId`, separado do contador de 5 conexões de `/ws` (`S2 DP-02`) |
| R04 | Jogador descobrir que o mestre fez uma ação secreta porque o `seq` subiu num frame "redacted" vazio | Eventos invisíveis ao jogador retornam `null` na projeção e não emitem nenhum frame WS; o cliente aceita `event.seq > lastSeq` sobre a conexão TCP ordenada (`S2 DP-04`) |
| R05 | Desfazer uma nota secreta (`gm_only`) emitir `action.undone` público e revelar a existência ou o texto da nota aos jogadores | `action.undone` herda obrigatoriamente a `audience` exata do evento desfeito (`S2 DP-07`), coberto por propriedade `fast-check` |
| R06 | Sessão `paused` entre duas sextas-feiras bloquear deploys a semana inteira em `/internal/live-sessions` | Trava de deploy consulta exclusivamente `status = 'live'`; pausar grava snapshot e libera deploys (`S2 DP-11`) |
| R07 | Sessão `live` ou `paused` sumir de `campaign.nextSession` na `/campanhas` (que na S1 filtrava só `status = 'prepared'`) | Atualizar `campaigns/repo.ts` para buscar a sessão aberta `status IN ('prepared', 'live', 'paused')` protegida por `game_sessions_one_open_idx` |
| R08 | Testes unitários antigos da S0 (`live-sessions.test.ts`, `channel.test.ts`) quebrarem ao ligar o banco real em `buildApp` ou ao subir `maxPayload` | `test/app.ts` mantém `noLiveSessions` quando `options.database === undefined`; `channel.test.ts` já lê `WS_MAX_PAYLOAD_BYTES` por constante importada |
| R09 | Inundação de eventos efêmeros (`cursor.move` a 120 Hz de mouse gamer) degradar CPU do servidor ou re-renderizar a tela React inteira | Throttle de 50 ms (20 msg/s) nas duas pontas + canal `subscribeEphemeral` isolado do estado principal no React |
| R10 | Navegador esconder o status HTTP em rejeições de upgrade WebSocket (`1006` opaco), causando loop infinito de reconexão em sessão concluída ou entrada fechada | Bootstrap prévio via `GET /api/sessions/:sessionId` + códigos de fechamento WS explícitos `4002..4005` tratados como terminais no cliente |

---

## Apêndice A · Decisões propostas (para aprovação do dono)

| ID | Tema | Proposta | Justificativa |
|---|---|---|---|
| S2 DP-01 | Endereçamento da sala e do WebSocket | Rota web `/sessao/$sessionId` e canal `GET /ws/sessions/:sessionId`, preservando `GET /ws` para o `ConnectionIndicator` da `/` | Escopo claro por sessão na URL, compatível com o proxy `/ws` do Vite e zero regressão nos testes da S0 e da tela inicial |
| S2 DP-02 | Limites do WebSocket de sessão | `MAX_SESSION_SOCKETS_PER_USER = 8`, `WS_MAX_PAYLOAD_BYTES = 16_384` (16 KiB) e corte de consumidor lento em `256 KiB` (`4008`) | Permite testar 5 abas na mesma conta sem falso `4002`, comporta comandos/notas reais e protege a memória da instância |
| S2 DP-03 | Handshake e replay por `seq` | `?afterSeq=<n>` no upgrade WS; até `250` eventos perdidos respondem `mode: 'replay'`, acima disso (ou `afterSeq = 0`) respondem `mode: 'snapshot'` | Reconexão leve em quedas curtas e recuperação em $O(1)$ após longas ausências |
| S2 DP-04 | Semântica de `seq` com eventos secretos | `seq` único por sessão no banco; eventos invisíveis ao jogador não enviam nenhum frame WS, e o cliente aceita `event.seq > lastSeq` | Impede vazar até o instante/existência de uma ação secreta do mestre sem criar loops falsos de ressincronização |
| S2 DP-05 | Vocabulário de audiência (`public` · `gm_only` · `participants`) | União discriminada `EventAudienceSchema` aplicada igualmente em snapshot, replay e broadcast ao vivo | Resolve visibilidade da S2 e já serve sem retrabalho para visão/névoa (S5) e rolagens secretas/individuais (S6 e S8) |
| S2 DP-06 | Estado de mesa exercitado na S2 | Prontidão persistente (`participant.set_ready`), cena (`stage.set_scene`) e crônica com visibilidade (`chronicle.add_entry`) | Exercita protocolo, projeção e desfazer com ferramentas reais de mesa no M2, sem antecipar motor da S3 nem PixiJS da S5 |
| S2 DP-07 | Escopo do Desfazer (`session.undo`) na S2 | Exclusivo do mestre, em pilha LIFO sobre `stage.scene_updated` e `chronicle.entry_added`, herdando a `audience` do alvo | Cumpre sessão D6 e D20 sem risco de vazar notas `gm_only` ao desfazer; ciclo de vida usa `pause`/`resume` explícitos |
| S2 DP-08 | Política de snapshots | `opening` único e imutável em `prepared → live`; `checkpoint` a cada 50 eventos e em `pause`; `closing` em `complete` | Garante o ponto de partida do futuro "Rejogar" (domínio D8/D10) e limita a cauda de reidratação a no máximo 50 eventos |
| S2 DP-09 | Presença de conexão × prontidão | `connected` é efêmero em memória (`presence`); `ready` ("Estou pronto") é evento persistente no log | Evita poluir o log histórico com oscilações de rede/abas em segundo plano, mas preserva quem está pronto se o Cloud Run reiniciar |
| S2 DP-10 | Cursores e régua na S2 | Mensagens `ephemeral` (throttle 20 msg/s, sem banco) renderizadas sobre o Quadro da Mesa em DOM/SVG, com modo Régua também por botão/teclado | Entrega e valida o canal efêmero completo já no M2 (inclusive mobile/teclado) antes do canvas PixiJS da S5 |
| S2 DP-11 | Uma sessão aberta por campanha e trava de deploy | Índice parcial único para `prepared \| live \| paused` em `campaign.nextSession`; reagendamento liberado em `prepared` e `paused`; `/internal/live-sessions` filtra só `status = 'live'` | Conecta o ciclo completo à tela da campanha e evita que uma sessão pausada entre semanas bloqueie deploys |
| S2 DP-12 | Gerenciamento de estado no cliente na S2 | Controlador puro em `lib/session-ws.ts` + `useSyncExternalStore` (sem instalar Zustand na S2); `fast-check@5.0.1` como única dependência nova (`devDependencies`) | Evita dependência de runtime antes do PixiJS (`MapRenderer` na S5), mantendo o bundle enxuto e sem over-engineering |
