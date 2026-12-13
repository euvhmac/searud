# 0003. Postgres 17 numa VM e2-micro (opção B)

- **Status:** aceita
- **Data:** 2026-12-13

## Contexto

O Searud tem meta de custo de ~US$ 0–3/mês e roda tudo em `us-central1` (fundação D8, D15). A proposta inicial usava o Cloud SQL em São Paulo. O dono trocou conscientemente por uma VM `e2-micro` na faixa Always Free (a "opção B"), aceitando mais latência e a responsabilidade de cuidar do banco (fundação D15).

A faixa gratuita da `e2-micro` vale só em `us-central1`, `us-west1` e `us-east1`, com disco `pd-standard` e 30 GB por conta. Como 10 GB dessa cota já são de uma VM antiga do dono (parada), o Searud usa no máximo 20 GB. Esta ADR registra uma decisão que já foi tomada; não cria decisão nova.

## Decisão

- **Postgres 17 em contêiner Docker** numa VM `e2-micro` (Always Free) com Container-Optimized OS (COS), em `us-central1`. O COS já traz o Docker; um Debian com Docker pediria `apt` e, portanto, internet de saída.
- **Disco `pd-standard`, 20 GB no total:** 10 GB de boot e 10 GB de dados, em discos separados. É o disco de dados que recebe o snapshot.
- **Rede privada:** a VM não tem IP externo e não há Cloud NAT. O Cloud Run chega ao banco por **Direct VPC egress** (sem conector Serverless VPC Access, que teria custo contínuo), e o dono entra na VM por SSH via IAP.
- **Imagem do Postgres** puxada de um repositório remoto do Artifact Registry que espelha o Docker Hub, alcançável pelo Private Google Access (sem internet de saída).
- **Backups:** snapshot diário do disco de dados (guardado por 7 dias) e `pg_dump` diário para um bucket do GCS (guardado por 30 dias). A perda máxima aceita (RPO) é de 24 h. O dono testa a restauração antes de dar a S0 por pronta.
- Tudo provisionado por Terraform (fundação D12).

## Consequências

- **Custo** de ~US$ 0–3/mês, dentro da faixa Always Free. A vaga gratuita da `e2-micro` é do Searud: religar a outra VM do dono geraria cobrança (~US$ 6/mês).
- **Latência** de ~150 ms para os jogadores (o servidor fica nos EUA), aceitável num jogo por turnos com UI otimista.
- **O Postgres fica sob nossa responsabilidade:** atualização, backup e restauração. O COS não se atualiza sozinho (para não reiniciar no meio de uma sessão), então o dono recria a VM a cada ~3 meses; o disco de dados sobrevive à recriação. Trocar a versão major do Postgres é um dump/restore planejado.
- **Backup sem alerta na S0:** se o backup parar em silêncio, ninguém é avisado. A checagem é manual.
- **Desempenho do disco:** o `pd-standard` de 10 GB entrega poucas operações por segundo e cada evento é um commit com `fsync` ([ADR 0005](0005-memory-is-cache.md)). A S0 mede o p95 do commit (alvo: ~50 ms ou menos). Se não passar, a troca para `pd-balanced` sai da faixa gratuita e volta para o dono decidir.
- **Gatilhos para rever esta decisão:** latência incômoda para os jogadores, perda de dados e carga operacional alta (tempo demais cuidando da VM).
- **Caminho de saída:** `pg_dump` e troca da URL de conexão para o Cloud SQL.

## Alternativas consideradas

- **Cloud SQL em São Paulo:** a proposta inicial. Tem menos latência e é gerenciado, mas custa mais; foi revogada pela fundação D15, e o caminho de volta está descrito acima.
- **Debian com Docker na VM:** exigiria internet de saída (IP externo ou Cloud NAT) só para instalar pacotes.
- **Cloud NAT para puxar a imagem:** custa ~US$ 4,70/mês mesmo ocioso e quebra a regra "sem NAT". Fica só como último plano reserva, caso o espelho do Artifact Registry não funcione.
- **Conector Serverless VPC Access:** evitado pelo custo contínuo; o Direct VPC egress cumpre o mesmo papel.

## Fontes

- Fundação D15 (opção B de infra), D14 (projeto e alerta de orçamento), D12 (Terraform) e D8 (custo e simplicidade), em `.specs/fundacao/grill.md`.
- `.specs/fundacao/stack.md`: linha "Banco" da tabela e "Custo estimado".
- Spec da S0 (`.specs/sprint-00/spec.md`): seção 3 (DP-02, DP-03, DP-04 e DP-06), riscos R04, R06, R07 e R09, e seção 8.5.
