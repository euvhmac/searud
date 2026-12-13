# 0002. Tempo real próprio sobre WebSocket

- **Status:** aceita
- **Data:** 2026-12-13

## Contexto

Tudo o que acontece numa sessão (mover um token, rolar um dado, mudar o HP) é um evento propagado em tempo real para todos (fundação D10). O estado é autoritativo no servidor, com um log de eventos append-only (não é event sourcing puro), e valem estes princípios (fundação D11): comando ≠ evento, o servidor filtra por jogador antes de enviar, eventos numerados em sequência, eventos persistentes × efêmeros e UI otimista. O RNG e a visibilidade existem só no servidor: o cliente nunca recebe o que o jogador não pode ver (`stack.md`).

Esta ADR registra uma decisão que já foi tomada (fundação D13); não cria decisão nova.

## Decisão

Usamos **WebSocket com protocolo próprio**, sobre Fastify 5 e `@fastify/websocket`, e não uma biblioteca de tempo real pronta. O protocolo terá:

- **Comandos e eventos separados.** O cliente envia comandos; o servidor valida e emite eventos numerados por `seq`. Cada evento é gravado no Postgres antes de ser transmitido ([ADR 0005](0005-memory-is-cache.md)).
- **Reconexão por `seq`, com replay** do que o cliente perdeu.
- **Heartbeat de 30 s.**
- **Checagem de `Origin` no upgrade** do WebSocket.
- **Projeção por jogador:** cada jogador recebe só o que pode ver.
- **Eventos persistentes e efêmeros.** Os persistentes entram no log; os efêmeros (cursor, régua) só são transmitidos.

O contrato (comandos e eventos, validados com Zod) vive em `packages/shared`.

**Escopo na S0:** só o canal de diagnóstico `/ws` (`hello`, `ping` e `pong`, heartbeat e limite de conexões por usuário). Ele prova cedo o caminho domínio → Cloud Run → WebSocket e será substituído pelo protocolo real na S2.

## Consequências

- O app passa a ser dono da reconexão, da contrapressão (o que fazer quando um cliente não dá conta de receber) e do formato das mensagens. É mais código nosso, em troca de controle total sobre persistir antes de transmitir, filtrar por jogador e repetir eventos por `seq`.
- **Custo no Cloud Run:** um WebSocket aberto mantém a instância ativa e cobrando (~US$ 45/mês se ficar aberto o dia todo). Por isso o cliente fecha o socket e para de pingar quando a aba fica oculta por mais de 5 minutos, e reconecta quando ela volta (fundação D21).
- O Cloud Run derruba o WebSocket quando a requisição atinge o `timeout` (no máximo 60 min). O cliente reconecta sozinho, e a reconexão por `seq` com replay cobre o intervalo.
- O WebSocket por trás do domínio mapeado do Cloud Run (recurso em Preview) não tem documentação oficial. A S0 testa esse caminho com o canal de diagnóstico (fundação D20); se falhar, a escolha entre a URL `run.app` e um balanceador volta para o dono.

## Alternativas consideradas

- **Socket.IO e Colyseus:** resolvem a conexão, mas persistir antes de transmitir, filtrar por jogador e reconectar com replay por `seq` não vêm prontos: exigiriam adaptação, e passaríamos a depender do modelo da biblioteca.
- **SSE + POST** (eventos do servidor por SSE e comandos por POST): ficou registrada na `stack.md` como alternativa. O log não detalha por que foi preterida; a decisão vigente é o WebSocket (fundação D13).

## Fontes

- Fundação D10 (arquitetura orientada a eventos), D11 (estado autoritativo + log append-only), D13 (stack aprovada), D20 (domain mapping testado na S0) e D21 (regra de custo do WebSocket), em `.specs/fundacao/grill.md`.
- `.specs/fundacao/stack.md`: linha "Back" da tabela e princípios técnicos 1, 4 e 5.
- Roadmap (`.specs/roadmap.md`, S2) para o protocolo; spec da S0 (`.specs/sprint-00/spec.md`), seções 2.9, 4.2 e 8.5, para o canal de diagnóstico e o `timeout`.
