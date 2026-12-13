# 0001. Stack do Searud

- **Status:** aceita
- **Data:** 2026-12-13

## Contexto

O Searud é uma mesa virtual de RPG que roda no navegador, para um único grupo de amigos (fundação D2, D9). O diferencial é o motor de regras: o mesmo código precisa dar o mesmo resultado no cliente (UI otimista) e no servidor (a fonte da verdade). O projeto também tem meta de custo de ~US$ 0–3/mês e a regra de "sem over-engineering", no código e no que se provisiona (fundação D8).

A proposta de stack foi revisada e aprovada em 2026-12-12 (fundação D13). A versão do Node passou para a 26, LTS ativo, em vez da 24, que já está em manutenção (fundação D19). Esta ADR registra uma decisão que já foi tomada; não cria decisão nova.

## Decisão

- **TypeScript em tudo**, no navegador, no servidor e nos pacotes compartilhados, num monorepo com **pnpm workspaces** e **Node 26**. O Turborepo só entra se o CI ficar lento.
- **Pacotes compartilhados:** `rules` (motor de regras), `shared` (protocolo e schemas do Conteúdo) e `vision` (visão e névoa), usados pelo cliente e pelo servidor.
- **Cliente:** React 19 com Vite (sem Next.js) e TanStack Router. O HUD é DOM; o mapa é **PixiJS 8 imperativo**.
- **Servidor:** Fastify 5 com WebSocket próprio ([ADR 0002](0002-custom-realtime.md)).
- **Banco:** Postgres 17 com Drizzle (0.45 fixado) ([ADR 0003](0003-postgres-on-vm.md)).
- **Schemas:** Zod 4, que também gera o JSON Schema usado como documentação do Conteúdo para o mestre e para a IA.
- **Qualidade:** Biome (lint e formato), Vitest e Playwright só como teste de fumaça.

A tabela completa, com versões e alternativas, vive em `.specs/fundacao/stack.md`. Esta ADR guarda o porquê. Trocar uma peça da stack exige uma decisão registrada.

## Consequências

- Um só idioma entre cliente, servidor e motor de regras: `packages/rules` e `packages/vision` são escritos uma vez e rodam nos dois lados, sem reescrever nem divergir.
- Sem Next.js, o app é uma SPA que o próprio servidor Fastify serve. Não há renderização no servidor: para um grupo só, é uma camada a menos para manter.
- O desenho é single-tenant (uma instância, um grupo): "escalável" quer dizer arquitetura bem pensada, não volume de usuários (fundação D9).

## Alternativas consideradas

- **Next.js:** rejeitado. O servidor (tempo real, login, API) é um Fastify próprio e o app é uma SPA para um único grupo; um framework full-stack com renderização no servidor não acrescentaria o que precisamos.
- **ESLint com typescript-eslint:** rejeitado em favor do Biome, que cobre lint e formatação numa ferramenta só.
- **`@pixi/react`:** a stack prefere o PixiJS imperativo, com um `MapRenderer` montado por um componente React; o `@pixi/react` ficou registrado como alternativa.
- **Turborepo:** adiado; entra só se o CI ficar lento.
- **Cloud SQL em São Paulo:** estava na proposta inicial e foi trocado pelo Postgres numa VM (fundação D15; [ADR 0003](0003-postgres-on-vm.md)).

Os logs registram essas alternativas, mas não detalham todos os motivos. Os motivos acima são a leitura mais direta do contexto (fundação D8, D9) e o dono pode corrigi-los.

## Fontes

- Fundação D13 (stack v2 aprovada), D19 (Node 26), D8 e D9 (sem over-engineering; single-tenant) e D15 (Postgres numa VM), em `.specs/fundacao/grill.md`.
- `.specs/fundacao/stack.md`: tabela da stack e princípios técnicos.
- Spec da S0 (`.specs/sprint-00/spec.md`): seção 8.5 (esta ADR) e seção 1.2 (versões fixadas).
