# 0006. Deploy seguro: trava de sessão ao vivo e migrações compatíveis

- **Status:** aceita (DP-37 da spec da S0, aprovada com a spec na fundação D23)
- **Data:** 2026-12-13

## Contexto

O merge na `main` publica o site sozinho (fundação D7), mas a `stack.md` pede que **não haja deploy durante uma sessão ao vivo**: trocar a revisão no meio da mesa abriria duas revisões com estados diferentes ([ADR 0005](0005-memory-is-cache.md)). A `stack.md` deixa em aberto como fazer isso: o workflow checa se há sessão ao vivo, ou o deploy é agendado. O deploy também aplica migrações no banco, e o Drizzle não tem lock e roda as migrações pendentes numa só transação.

Na S0 ainda não existem sessões de jogo (elas chegam na S2), mas o contrato da trava precisa existir desde já, para que a S2 só troque a fonte da resposta.

Esta ADR registra a decisão **DP-37**, proposta na spec da S0 (seções 7.4 a 7.6 e 8.5), que concretiza o princípio técnico nº 2 da `stack.md`.

## Decisão

1. **Trava de sessão ao vivo.** O endpoint `GET /internal/live-sessions` responde `{"live": [{"id": "..."}]}`. O workflow de deploy o consulta com um ID token do Google da service account de deploy (a audiência é a URL pública, e só essa identidade passa) e **aborta se a lista não estiver vazia**.
2. **Falha fechada.** Qualquer dúvida bloqueia o deploy: chamada que falha (401, 403, 5xx ou rede), resposta com forma inesperada ou token ausente.
3. **Duas consultas:** antes das migrações e de novo imediatamente antes da troca de revisão, a segunda com um ID token novo (o primeiro vale poucos minutos).
4. **Exceções explícitas:** o primeiro deploy (a imagem ainda é o *placeholder*) e a execução manual com `skip_live_check`, só para emergência, quando o próprio endpoint estiver quebrado (só quem tem permissão de escrita dispara).
5. **`DEPLOY_ENABLED`:** variável do repositório que funciona como chave geral. Vazia ou `false`, o deploy é pulado (o dono a desliga antes de uma noite de jogo). Uma guarda também descarta uma execução obsoleta, se a `main` já andou.
6. **Migrações antes da troca de revisão.** Depois da trava, o workflow aponta o Cloud Run Job para a imagem nova e executa `migrate` (mesma imagem, mesma rede). O Drizzle aplica as migrações pendentes numa só transação: se uma falhar, o esquema fica intacto e o deploy para antes de trocar a revisão.
7. **Migrações sempre compatíveis com a revisão anterior** (expandir/contrair): adicionar antes de usar e remover só numa migração posterior, porque o esquema pode ficar à frente do código se a revisão nova não subir.
8. **A revisão nova só recebe tráfego depois do probe `/readyz`**, que consulta o banco e, com isso, exercita a rede até ele. Se o probe falhar, a revisão antiga segue servindo.
9. **Rollback = reverter o PR** (um commit novo) e deixar o deploy rodar. Não existe migração "desfazer": corrige-se para a frente. Em emergência, mover o tráfego de volta para a revisão antiga com `gcloud` funciona na hora, mas o Terraform e o próximo deploy o desfazem.
10. **Um deploy por vez:** o workflow usa um grupo de concorrência que não cancela o deploy em andamento.

## Consequências

- Deploys podem atrasar durante sessões: é o custo de atrito aceito. Quem esbarrar na trava reexecuta o workflow depois da sessão (é seguro: o deploy sempre aplica a ponta da `main`).
- Na S0 o endpoint responde sempre vazio. A S2 troca só a fonte da resposta, por uma consulta ao banco, **sem mudar o contrato nem o workflow**.
- Como a trava falha fechada, um endpoint quebrado bloqueia os deploys; o `skip_live_check` existe para destravar.
- Sobra uma janela de poucos minutos entre a última consulta e a troca de tráfego. A segunda consulta a reduz, mas não a elimina.
- O dono pode "congelar" os deploys com `DEPLOY_ENABLED=false`, por exemplo antes de uma noite de jogo.
- A regra expandir/contrair passa a ser requisito de revisão de toda migração (ver [`CONTRIBUTING.md`](../../CONTRIBUTING.md)).

## Alternativas consideradas

- **Agendar o deploy** fora do horário de jogo: segue em aberto na `stack.md`. A trava funciona sem depender de um horário fixo e pode ser somada a um agendamento no futuro.
- **Falhar aberto** (publicar quando a consulta falha): rejeitado, porque a spec prefere falhar fechado, de modo que qualquer dúvida bloqueie o deploy.
- **Ambiente de homologação:** fora da S0 (DP-40), por custo e simplicidade (fundação D8). A proteção vem dos gates, do probe e do *revert*.

## Fontes

- `.specs/fundacao/stack.md`: princípio técnico nº 2 (sem deploy durante sessão ao vivo).
- Fundação D7 (merge na `main` publica) e D8 (custo e simplicidade), em `.specs/fundacao/grill.md`.
- Spec da S0 (`.specs/sprint-00/spec.md`): seções 2.8 (contrato do endpoint), 7.4 (workflow de deploy), 7.5 (a trava), 7.6 (migrações) e 8.5; decisões propostas DP-25, DP-26, DP-29, DP-37 e DP-40.
