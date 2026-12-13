# 0005. A memória do servidor é cache, nunca a verdade

- **Status:** aceita
- **Data:** 2026-12-13

## Contexto

O servidor guarda o estado autoritativo da sessão e um log de eventos append-only (fundação D10, D11). O Cloud Run pode encerrar a instância a qualquer momento (SIGTERM, com ~10 s de carência) e, durante um deploy, duas revisões ficam no ar ao mesmo tempo; o limite de uma instância (`max = 1`) também não é estrito. Se a verdade morasse na memória, qualquer um desses eventos perderia ou duplicaria o que aconteceu na mesa.

Esta ADR registra o princípio técnico nº 1 da `stack.md`, que já foi aprovado (fundação D13); não cria decisão nova.

## Decisão

- **A memória do servidor é cache, nunca a verdade.** A verdade é o Postgres.
- **Cada evento é gravado no Postgres antes de ser transmitido.**
- **`UNIQUE (session_id, seq)`** garante um único escritor: se duas instâncias tentarem gravar o mesmo `seq` da mesma sessão, só uma consegue.
- **Ao subir, a instância se reidrata** a partir do snapshot mais recente e dos eventos posteriores a ele.
- O log nunca é editado: desfazer é um evento compensatório.

## Consequências

- **Nada de estado de jogo só em memória.** O que precisa sobreviver a um reinício fica no banco.
- **Cada evento custa um commit com `fsync` antes de ser transmitido**, então a latência de commit do disco do Postgres importa: a S0 mede o p95 ([ADR 0003](0003-postgres-on-vm.md)).
- **Testes de propriedade** (fast-check) verificam que "replay do log = mesmo estado".
- **Sem deploy durante sessão ao vivo:** trocar a revisão no meio de uma sessão abriria duas revisões com estados diferentes ([ADR 0006](0006-deploy-live-session-lock.md)).
- **Na S0 o princípio já vale:** as sessões de login moram no Postgres (cookie opaco, com só o hash do token no banco), não na memória. Derrubar uma revisão ou reiniciar a instância não desloga ninguém.

## Alternativas consideradas

- **Estado em memória como fonte da verdade, com persistência periódica:** perderia o que aconteceu desde a última gravação quando a instância fosse encerrada e divergiria entre as duas revisões durante um deploy.
- **Event sourcing puro:** descartado na fundação D11, para evitar versionar eventos antigos só para conseguir fazer replay. O estado é autoritativo no servidor, e o log serve para histórico, reconexão, replay e IA.

## Fontes

- `.specs/fundacao/stack.md`: princípio técnico nº 1 (e nº 2, sobre o deploy).
- Fundação D10 (arquitetura orientada a eventos), D11 (estado autoritativo + log append-only) e D13 (stack aprovada), em `.specs/fundacao/grill.md`.
- Roadmap (`.specs/roadmap.md`, S2) para a reidratação, o replay e os testes de propriedade; spec da S0 (`.specs/sprint-00/spec.md`), seções 2.4, 4.2 e 8.5, para as sessões de login e o comportamento do Cloud Run.
