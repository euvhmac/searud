# Stack técnica (proposta v2)
Atualizado em: 2026-12-12 · status: **aprovada pelo usuário em 2026-12-12** (aderiu ao parecer do Fable). Região e banco: ver `grill.md`

Origem: proposta do Claude (v1) revisada pelo Fable, com consulta às versões no npm em 12/12/2026. Versões marcadas com "?" não foram verificadas.

## Princípios técnicos que saíram da revisão
1. **A memória do servidor é cache, nunca a verdade.** Cada evento é persistido no Postgres **antes** de ser transmitido. `UNIQUE (session_id, seq)` garante um único escritor. Ao subir, a instância se reidrata por snapshot + eventos. O Cloud Run pode matar a instância a qualquer momento (SIGTERM com ~10 s), e um deploy durante a sessão abriria duas revisões com estados diferentes.
2. **Não fazer deploy durante sessão ao vivo** (o workflow de deploy checa se há sessão ao vivo, ou o deploy é agendado).
3. **Motor de regras com vocabulário fechado:** efeitos e gatilhos são uma união discriminada de primitivas (`modificar_atributo`, `dano_periodico`, `conceder_boon`, gatilhos `fim_de_turno`, `ao_ser_atingido`…). Fórmulas são strings, convertidas em AST por gramática própria. A IA gera JSON **dentro desse vocabulário**, que é validado com Zod e testado a seco antes de ser salvo.
4. **RNG só no servidor.** O evento já carrega o resultado; o dado na tela apenas anima até ele.
5. **Visibilidade imposta no servidor:** o cliente nunca recebe a posição de um token oculto nem o resultado de uma rolagem secreta. O cálculo de visão é código compartilhado entre servidor e cliente.

## Stack
| Camada | Escolha | Alternativa |
|---|---|---|
| Monorepo | pnpm workspaces, TypeScript, Node 26 (LTS; fundação D19) | Turborepo, se o CI ficar lento |
| Pacotes | `rules` (motor) · `shared` (protocolo + schemas de conteúdo) · `vision` (visão/névoa) | — |
| Schemas | Zod 4 (4.6) + `z.toJSONSchema()` nativo → doc para o mestre e para a IA | — |
| Motor de regras | Gramática própria (Peggy ou Chevrotain?), AST, RNG injetado, primitivas fechadas, Immer 11 (`produceWithPatches` para desfazer) | `@dice-roller/rpg-dice-roller` 5.5 só no protótipo |
| IA (regra em português → JSON) | `@anthropic-ai/sdk` com saída estruturada, `claude-opus-5-5`, prompt caching do schema; endpoint só do mestre, com limite de taxa e teto de gasto | Sonnet 5.5 / Haiku 5.5 |
| Front | React 19 + Vite + TanStack Router 1.171 + Zustand 5.1 | — |
| Mapa | PixiJS 8.23 **imperativo** (`MapRenderer` montado por um componente React, lendo o Zustand via `subscribe`) + `pixi-viewport` 7.1 | `@pixi/react` 9 |
| Visão e névoa | Implementação própria (varredura angular, Red Blob Games; referência: `ClockwiseSweepPolygon` do Foundry) | `visibility-polygon` (parado desde 2020) |
| Animação de personagem | MVP: sprites com tweens por código (respiração, tranco, avanço). Depois: **Spine** (`@esotericsoftware/spine-pixi-v8` 4.3, editor pago) | Rive só no HUD |
| Efeitos de magia | Spritesheets (`AnimatedSprite`) + `revolt-fx` 1.3 + `pixi-filters` 6.1 | `custom-pixi-particles` 8.19 |
| Dado | 2D animado no Pixi, mostrando o resultado do servidor. 3D fica para depois | fork de `dice-box-threejs` |
| HUD | React DOM + CSS + Motion 15 · Base UI 1.9 (tooltip, menu, diálogo) · Floating UI 0.27 · dnd-kit (inventário) | pragmatic-drag-and-drop |
| Back | Fastify 5.12 + `@fastify/websocket` 11.3, protocolo próprio (seq, replay, heartbeat 30 s, checagem de `Origin` no upgrade) | SSE + POST |
| Banco | **Postgres 17 em Docker numa VM e2-micro Always Free** (`us-central1`, disco pd-standard 20 GB), acesso só por IP privado (Cloud Run com Direct VPC egress), backup por snapshot agendado + `pg_dump` diário no GCS · Drizzle 0.45 fixado | Cloud SQL em São Paulo (migração = `pg_dump` + troca de URL) |
| Auth | `openid-client` 6.9 + tabela de sessão própria + PKCE + `email_verified` + whitelist no banco | Better Auth 1.7; IAP |
| Assets | Servidos pelo próprio app com cookie de sessão (bucket privado; sem URL assinada, que exigiria `signBlob`) | `signBlob` via IAM |
| Qualidade | Biome 2.6 · Vitest 5.1 · fast-check (replay do log = mesmo estado) · Playwright 1.66 só como teste de fumaça | ESLint 10 + typescript-eslint |
| Infra | Terraform · **tudo em `us-central1`** · Cloud Run (max 1, min 0) · VM do Postgres · GCS · Secret Manager · Artifact Registry (com limpeza) · WIF restrito ao repo e à `main` · budget alert | — |

## Segurança do repo público
WIF restrito por `repository` e `ref == refs/heads/main`, com GitHub Environment · nunca `pull_request_target` com checkout do PR · actions fixadas por SHA · CODEOWNERS em `.github/` e `infra/` · secret scanning com push protection · tfvars, e-mails, assets de terceiros e dados do Spine fora do repo.

## Custo estimado
**~US$ 0–3/mês** (opção B, escolhida em 2026-12-12): a VM e2-micro e 30 GB de disco padrão estão na faixa Always Free (o disco de 10 GB do `chatbot-db` + 20 GB nossos = 30 GB). O Cloud Run com ~16 h de jogo por mês cabe na faixa gratuita. Custos residuais: snapshots, egress e eventual IP/NAT. Latência para os jogadores ~150 ms, aceitável num jogo por turnos com UI otimista.
