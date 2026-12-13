# Runbook · Banco de dados (VM `searud-db`)

Como operar o Postgres do Searud: conferir o espelho da imagem antes do `apply`, validar a VM, medir o disco, fazer e restaurar backups, reiniciar, recriar a VM a cada ~3 meses e trocar a senha. Quem opera é **o dono**. Agentes escrevem o código, mas não rodam `apply` nem `gcloud` que cria, altera ou apaga (regra 4 de `.specs/sprint-00/tarefas.md`).

Fonte: `.specs/sprint-00/spec.md`, seção 3 (DP-03 a DP-06), riscos R04 a R07 e R09, e `docs/adr/0003-postgres-on-vm.md`. O roteiro do `apply` (sempre a partir da `main` atualizada) está em `docs/runbooks/terraform.md`, seção 3.

**Regras que valem sempre**
- A VM **não tem IP externo nem Cloud NAT**, e assim deve ficar: um IP externo custa ~US$ 3,65/mês e um NAT ~US$ 4,70/mês, mesmo parados. O dono entra por SSH via IAP; o Cloud Run chega pela rede privada (`10.20.0.10:5432`).
- **Nunca `terraform destroy`.** O disco de dados (`searud-db-data`) tem `prevent_destroy`. Só se apaga um disco de dados quando existe um backup que já foi restaurado pelo menos uma vez.
- **Nada que reinicie ou recrie a VM durante uma sessão de jogo.** Reiniciar derruba as conexões, e o Postgres leva alguns minutos para voltar.
- O COS (o sistema da VM) **não se atualiza sozinho**, para não reiniciar no meio de uma sessão: a VM é recriada a cada ~3 meses (seção 7.3).
- **Não religue a VM `chatbot-db`** (de outro projeto do dono): ela ocuparia a vaga gratuita da e2-micro e a cobrança passaria de ~US$ 6/mês (risco R09).
- Mexeu em algo de `infra/cloud-init/`? O `apply` só troca o metadado da VM; o cloud-init roda no **próximo boot** (seção 7.2).

## 1. Como é montado

| Peça | Nome | Detalhe |
|---|---|---|
| VM | `searud-db` | e2-micro (Always Free), `us-central1-a`, Container-Optimized OS, sem IP externo, IP interno fixo `10.20.0.10`, proteção contra exclusão ligada |
| Discos | `searud-db` (boot) e `searud-db-data` (dados) | 10 GB `pd-standard` cada, 20 GB no total; o de dados aparece na VM como `/dev/disk/by-id/google-searud-data` e é montado em `/mnt/disks/data` |
| Postgres | contêiner `searud-postgres` | imagem oficial 17.12 pelo espelho do Artifact Registry (`dockerhub`), dados em `/mnt/disks/data/postgres/pgdata`, usuário e banco `searud` (usuário único, superusuário, sem TLS interno: DP-05) |
| Configuração da VM | `infra/cloud-init/` | `db.yaml.tftpl` embute os scripts (`scripts/*.sh`) e as unidades systemd (`units/*`); o cloud-init os grava a cada boot, porque o `/etc` do COS é volátil |
| Backup lógico | `searud-pgdump.timer` | todo dia às 07:00 UTC (04:00 em Brasília): `pg_dump -Fc` para `gs://rpg-mesa-prod-backups/pg/`, mantido por 30 dias |
| Snapshot | política `searud-db-daily` | todo dia às 08:00 UTC (05:00 em Brasília) no disco de dados, mantido por 7 dias |

O que acontece a cada boot: o cloud-init regrava `/etc/searud/*` e as unidades; `searud-data-disk.service` monta o disco (e só o formata se estiver **sem sistema de arquivos e zerado**, como sai um disco novo); `searud-postgres.service` sobe o contêiner (na **primeira** vez, com o diretório de dados vazio, lê a senha do Secret Manager e a imagem cria o usuário `searud`; nas seguintes **não** depende do Secret Manager); `searud-pgdump.timer` agenda o backup. `Restart=always` faz o Postgres subir de novo sozinho se o contêiner cair, e insistir se o primeiro `pull` da imagem falhar.

## 2. Acesso e diagnóstico

### 2.1 SSH por IAP

```bash
gcloud compute ssh searud-db --project rpg-mesa-prod --zone us-central1-a --tunnel-through-iap
```

Não há IP externo: o túnel do IAP é o único caminho (e o firewall só deixa o IAP chegar à porta 22). A conta é a do dono (Owner do projeto; em princípio isso já cobre IAP e OS Login, o que não foi verificado). Se o `gcloud` recusar por permissão, anote a mensagem e avise antes de mexer em papéis: papel novo entra por Terraform, em PR. Precisa do cliente `ssh` (o Git Bash traz um).

Na VM, os comandos de Docker pedem `sudo`.

### 2.2 `psql`

Dentro da VM (o jeito mais simples; o soquete local do contêiner não pede senha):

```bash
sudo docker exec -it searud-postgres psql -U searud -d searud
```

Do seu computador, para uma ferramenta gráfica ou um `psql` local: um túnel **SSH** sobre o IAP (a regra de firewall do IAP só abre a porta 22, de propósito, então `gcloud compute start-iap-tunnel searud-db 5432` **não** funciona). Em um terminal:

```bash
gcloud compute ssh searud-db --project rpg-mesa-prod --zone us-central1-a --tunnel-through-iap -- -N -L 15432:localhost:5432
```

Em outro (a senha vem do Secret Manager e nunca vai para arquivo):

```bash
PGPASSWORD="$(gcloud secrets versions access latest --secret searud-db-password --project rpg-mesa-prod)" \
  psql -h localhost -p 15432 -U searud -d searud
```

### 2.3 Estado e logs (na VM)

```bash
sudo systemctl status searud-data-disk searud-postgres searud-pgdump.timer --no-pager
sudo systemctl list-timers searud-pgdump.timer --no-pager     # próximo e último backup
sudo journalctl -u searud-postgres -n 200 --no-pager          # saída do contêiner e dos scripts
sudo docker logs --tail 200 searud-postgres
sudo docker ps
```

Se as unidades `searud-*` nem existirem, o cloud-init não rodou ou falhou. Conferir o que a VM recebeu e procurar a causa no boot (onde o COS grava os logs do cloud-init não foi verificado; estes comandos servem em qualquer caso):

```bash
curl -s -H 'Metadata-Flavor: Google' http://metadata.google.internal/computeMetadata/v1/instance/attributes/user-data | head -20
systemctl list-units 'cloud-*' --all --no-pager
sudo journalctl -b --no-pager | grep -i cloud-init | tail -50
```

## 3. Antes do primeiro `apply`: o caminho da imagem no espelho (risco R05)

A VM não tem internet: ela baixa o Postgres de um repositório do Artifact Registry (`dockerhub`) que espelha o Docker Hub. A documentação do Google não diz se a imagem oficial fica em `library/postgres` ou em `postgres`. **Descubra antes de aplicar** (só leitura, no seu computador, com a conta Owner):

```bash
TOKEN="$(gcloud auth print-access-token)"
for path in library/postgres postgres; do
  code="$(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer ${TOKEN}" \
    -H 'Accept: application/vnd.oci.image.index.v1+json, application/vnd.docker.distribution.manifest.list.v2+json' \
    "https://us-central1-docker.pkg.dev/v2/rpg-mesa-prod/dockerhub/${path}/manifests/17.12-trixie")"
  echo "${path} -> ${code}"
done
unset TOKEN
```

| Resultado | O que fazer |
|---|---|
| `library/postgres -> 200` | nada: é o padrão do código. **Plano A.** |
| só `postgres -> 200` | acrescente ao `infra/terraform.tfvars` (nunca commitado): `postgres_image = "us-central1-docker.pkg.dev/rpg-mesa-prod/dockerhub/postgres:17.12-trixie"`. **Plano A**, com o caminho trocado. |
| `401` ou `403` | a conta ativa não pode ler o repositório: confira `gcloud auth list` (tem de ser a Owner). |
| `404` nos dois | o espelho ainda não buscou a imagem ou o caminho é outro: espere um minuto e repita; se persistir, anote a saída e volte ao agente. |
| `429` ou erro do upstream | a cota anônima do Docker Hub (100 pulls a cada 6 h por IP, e o Artifact Registry sai de IPs compartilhados): espere algumas horas ou siga para o plano B. |

O papel `roles/artifactregistry.reader` da `searud-db` no repositório `dockerhub` já existe (S0-07). Se ele basta para o **primeiro** `pull` (o que dispara a busca no Docker Hub) só se sabe na VM: veja a seção 4. Anote na seção 10 qual plano foi usado.

### 3.1 Se não der: planos B, C e D (decisão do dono, em ordem de preferência)

Todos mudam o que é aplicado: o plano B entra por **PR** (código em `infra/`), e `var.postgres_image` aponta para o caminho certo. Nenhum foi testado: use só se a pré-checagem ou o primeiro `pull` falhar.

**Plano B · credencial do Docker Hub no espelho.** Cria uma identidade para o Artifact Registry buscar com cota própria:
1. Numa conta gratuita do Docker Hub, crie um token de acesso **somente leitura**.
2. Guarde-o no Secret Manager sem deixar rastro: `gcloud secrets create searud-dockerhub-pat --replication-policy=user-managed --locations=us-central1 --project rpg-mesa-prod`, depois `read -rs DH_PAT`, `printf '%s' "${DH_PAT}" | gcloud secrets versions add searud-dockerhub-pat --data-file=- --project rpg-mesa-prod` e `unset DH_PAT`.
3. Dê `roles/secretmanager.secretAccessor` nesse segredo ao agente de serviço do Artifact Registry (`service-<NUMERO_DO_PROJETO>@gcp-sa-artifactregistry.iam.gserviceaccount.com`; o número sai de `terraform -chdir=infra output -raw project_number`).
4. Em um PR, acrescente o bloco `upstream_credentials { username_password_credentials { username = "<usuário do Docker Hub>", password_secret_version = "projects/rpg-mesa-prod/secrets/searud-dockerhub-pat/versions/1" } }` dentro de `remote_repository_config` do repositório `dockerhub` (`infra/artifact_registry.tf`). Nunca volte para o acesso anônimo depois.

**Plano C · espelho manual, uma vez.** No seu computador, com Docker:
```bash
docker pull postgres:17.12-trixie
docker tag postgres:17.12-trixie us-central1-docker.pkg.dev/rpg-mesa-prod/searud/postgres:17.12-trixie
gcloud auth configure-docker us-central1-docker.pkg.dev
docker push us-central1-docker.pkg.dev/rpg-mesa-prod/searud/postgres:17.12-trixie
```
Depois, `postgres_image = "us-central1-docker.pkg.dev/rpg-mesa-prod/searud/postgres:17.12-trixie"` no `terraform.tfvars` e, em um PR, `roles/artifactregistry.reader` da `searud-db` no repositório `searud`. **Cuidado com a limpeza automática:** o repositório `searud` apaga versões com tag após 14 dias, mas a regra `keep-recent` (`infra/artifact_registry.tf`) guarda as 5 mais recentes; se ela vale por pacote, a imagem `postgres`, com uma só versão, fica protegida, mas isso não foi verificado. Confira com `gcloud artifacts docker images list us-central1-docker.pkg.dev/rpg-mesa-prod/searud --include-tags` depois de 15 dias e, se a imagem tiver sumido, acrescente em PR uma regra `KEEP` para ela (por exemplo, com `package_name_prefixes = ["postgres"]`).

**Plano D · Cloud NAT temporário, só para o primeiro `pull`** (~US$ 4,70/mês enquanto existir; quebra a regra "sem NAT"). Com `postgres_image = "postgres:17.12-trixie"` (direto do Docker Hub), crie o NAT, espere o contêiner subir e **remova o NAT em seguida**:
```bash
gcloud compute routers create searud-tmp-router --network searud --region us-central1 --project rpg-mesa-prod
gcloud compute routers nats create searud-tmp-nat --router searud-tmp-router --region us-central1 \
  --auto-allocate-nat-external-ips --nat-custom-subnet-ip-ranges=searud-db --project rpg-mesa-prod
# ... espere o Postgres subir na VM ...
gcloud compute routers nats delete searud-tmp-nat --router searud-tmp-router --region us-central1 --project rpg-mesa-prod
gcloud compute routers delete searud-tmp-router --region us-central1 --project rpg-mesa-prod
```
O plano D **não resolve a recriação trimestral** (a imagem está no disco de boot, que é refeito): cada recriação pediria outro NAT. Prefira B ou C.

## 4. `apply` e validação da VM

Roteiro (docs/runbooks/terraform.md, seção 3), a partir da `main` atualizada e com a pré-checagem da seção 3 feita:

```bash
git switch main && git pull
terraform -chdir=infra init
terraform -chdir=infra plan
```

O `plan` desta tarefa traz **só** estes 6 recursos, e nada a mudar nem a destruir (cole-o no PR seguinte **sem IDs**):

```text
Plan: 6 to add, 0 to change, 0 to destroy.
  + google_compute_disk.data
  + google_compute_instance.db
  + google_compute_resource_policy.daily_snapshot
  + google_compute_disk_resource_policy_attachment.data
  + google_storage_bucket.backups
  + google_storage_bucket_iam_member.db_backup_writer
Changes to Outputs: + backups_bucket, + db_instance_name, + db_internal_ip (10.20.0.10), + db_zone
```

Se aparecer qualquer outra coisa (principalmente algo a recriar ou destruir), pare. Depois:

```bash
terraform -chdir=infra apply
terraform -chdir=infra plan      # tem de dizer "No changes"
```

O primeiro boot leva alguns minutos (cloud-init, formatação do disco e o `pull` da imagem pelo espelho). Se o `apply` reclamar de API desativada, espere um minuto e repita. Se reclamar do nome do bucket (`rpg-mesa-prod-backups`, que é global), avise: a troca do nome entra por PR.

### 4.1 Conferir a VM

Sem IP externo (a saída tem de ser vazia):

```bash
gcloud compute instances describe searud-db --project rpg-mesa-prod --zone us-central1-a \
  --format='value(networkInterfaces[0].accessConfigs)'
```

A política de snapshot tem de estar anexada ao disco de dados (a saída cita `searud-db-daily`):

```bash
gcloud compute disks describe searud-db-data --project rpg-mesa-prod --zone us-central1-a \
  --format='value(resourcePolicies)'
```

Por SSH (seção 2.1), na VM:

```bash
# 1) as ferramentas que os scripts usam (risco R07): todas têm de imprimir um caminho (como root, que é quem as roda)
sudo bash -c 'command -v curl sed tr wc head base64 date blkid mountpoint mkfs.ext4 sleep chown docker docker-credential-gcr'
# 2) as unidades e o contêiner
sudo systemctl status searud-data-disk searud-postgres searud-pgdump.timer --no-pager
sudo docker ps
sudo docker port searud-postgres          # 5432/tcp -> 0.0.0.0:5432
df -h /mnt/disks/data                     # o disco de dados de ~10 GB montado
sudo docker exec searud-postgres psql -U searud -d searud -c 'select version();'
sudo docker exec searud-postgres psql -U searud -d searud -c '\conninfo'
sudo docker exec searud-postgres pg_isready -h 10.20.0.10 -p 5432      # opcional, veja a nota abaixo
```

- Se faltar alguma ferramenta do item 1, **pare**: a spec tem o plano B (rodar os mesmos scripts dentro da imagem `gcr.io/google.com/cloudsdktool/google-cloud-cli:595.0.0-alpine`). Anote qual faltou e volte ao agente.
- Se o contêiner não subiu, veja `sudo journalctl -u searud-postgres -n 100 --no-pager`. Erro `401`, `403` ou `404` no `pull`: volte à seção 3 (e anote se o papel `reader` bastou ou não). `429`: cota do Docker Hub, o serviço insiste a cada 15 s; espere ou use o plano B.
- O `pg_isready` pelo IP interno só prova que a porta publicada responde de dentro da própria VM; se falhar por causa do hairpin do Docker, não conclua nada: o teste real, vindo da sub-rede do Cloud Run, é o da S0-18.
- O PostgreSQL tem de ser o **17.12**. Se quiser conferir o digest da imagem (a spec 1.2 lista o `sha256:97fb5337...`): `sudo docker image inspect --format '{{index .RepoDigests 0}}' <imagem do POSTGRES_IMAGE>`.

### 4.2 Reiniciar sozinho e sem o Secret Manager

Antes, anote o identificador do cluster (é o que prova, depois, que o cluster **não** foi recriado):

```bash
sudo docker exec searud-postgres psql -U searud -d searud -Atc 'select system_identifier from pg_control_system()'
```

Reinicie a VM (no seu computador):

```bash
gcloud compute instances reset searud-db --project rpg-mesa-prod --zone us-central1-a
```

Espere 2 a 3 minutos, entre de novo por SSH e confira: `sudo docker ps` mostra o contêiner `Up`, o mesmo comando `select system_identifier ...` devolve **o mesmo número**, e

```bash
sudo journalctl -u searud-postgres -b --no-pager | grep -E 'existing cluster|first start'
```

mostra **`existing cluster found: starting without Secret Manager`** (e não `first start`). É a prova de que o reboot não dependeu do Secret Manager.

## 5. Benchmark do disco (risco R04)

O `pd-standard` de 10 GB não tem piso de desempenho: a fórmula da documentação dá ~7,5 IOPS de leitura e ~15 de escrita, e cada evento do jogo é um commit com `fsync`. **Meça antes de seguir** (na VM, por SSH). Alvo: **p95 do commit ≤ ~50 ms**.

**1) Latência bruta de `fsync` do disco** (o `pg_test_fsync` acompanha a imagem do Postgres; leva ~1 minuto):

```bash
sudo docker exec searud-postgres pg_test_fsync -f /var/lib/postgresql/data/pg_test_fsync.tmp
sudo docker exec searud-postgres rm -f /var/lib/postgresql/data/pg_test_fsync.tmp
```

Anote as linhas `fdatasync` e `open_datasync` (operações por segundo e microssegundos por operação).

**2) `pgbench` com 5 clientes, um `INSERT` por transação (uma transação = um commit), num banco descartável:**

```bash
sudo docker exec searud-postgres createdb -U searud pgbench_test
sudo docker exec searud-postgres psql -U searud -d pgbench_test \
  -c 'create table bench_events (id bigserial primary key, payload text not null)'
sudo docker exec searud-postgres sh -c "echo \"insert into bench_events (payload) values (md5(random()::text));\" > /tmp/insert.sql"
sudo docker exec -w /tmp searud-postgres pgbench -U searud -n -c 5 -j 1 -T 60 -P 10 -l -f /tmp/insert.sql pgbench_test
```

O `pgbench` imprime o TPS e a latência média; o `-l` grava um registro por transação (`pgbench_log.*`, em `/tmp` do contêiner). O p95 sai deles (a 3ª coluna é a latência em microssegundos):

```bash
sudo docker exec -it -w /tmp searud-postgres bash
# dentro do contêiner:
cat pgbench_log.* | awk '{print $3}' | sort -n | awk '{a[NR]=$1} END {printf "n=%d  p50=%.1f ms  p95=%.1f ms  p99=%.1f ms\n", NR, a[int(NR*0.50)+1]/1000, a[int(NR*0.95)+1]/1000, a[int(NR*0.99)+1]/1000}'
rm -f pgbench_log.* insert.sql
exit
```

**3) Limpar:**

```bash
sudo docker exec searud-postgres dropdb -U searud pgbench_test
```

**Decisão sobre o R04** (anote na seção 10):
- **p95 ≤ ~50 ms:** segue como está.
- **Acima disso:** a opção da spec é o `pd-balanced` de 10 GB no disco de dados (~US$ 1/mês, **sai da faixa gratuita**, contra a D15). Decida **antes** de seguir para a S0-12 e a S0-18. Trocar o tipo recria o disco, e o `prevent_destroy` impede: o PR precisa tirar a trava, e só vale fazer isso enquanto o banco ainda está vazio (depois, seria dump e restauração, seção 6.2). `synchronous_commit = off` **não** é opção sem decisão sua: a regra "persistir antes de transmitir" depende de commit durável.

## 6. Backups

Dois mecanismos independentes (spec 3.7): o `pg_dump` diário no bucket e o snapshot diário do disco. A perda máxima aceita na S0 (RPO) é de **24 h**. **Nada avisa se um backup parar** (risco R06): a checagem é sua, uma vez por mês (seção 6.4).

### 6.1 Rodar um backup agora

```bash
# na VM
sudo systemctl start searud-pgdump.service
sudo journalctl -u searud-pgdump -n 20 --no-pager      # procure: backup ok: pg/searud-<data>.dump (<n> bytes)
```

```bash
# no seu computador
gcloud storage ls -l gs://rpg-mesa-prod-backups/pg/
```

A VM só tem `objectCreator` no bucket: ela **cria** objetos com nome datado e nunca sobrescreve nem apaga. Quem apaga é a regra do bucket, depois de 30 dias. Se os backups pararem por 30 dias, não sobra nada.

### 6.2 Restaurar um `.dump` num banco de teste (faça isto na S0-08 e de novo antes do aceite, na S0-19)

Na S0-08 o banco `searud` ainda não tem tabelas (elas nascem com as migrações, na S0-12 e na S0-18). Para a conferência ter o que conferir, crie uma tabela **descartável** e apague-a no fim; na S0-19, repita com as tabelas reais.

```bash
# 1) na VM: uma tabela de teste, e um backup que a inclua
sudo docker exec searud-postgres psql -U searud -d searud \
  -c "create table restore_check as select g as n from generate_series(1, 1000) g"
sudo systemctl start searud-pgdump.service
sudo journalctl -u searud-pgdump -n 5 --no-pager
```

```bash
# 2) no seu computador: baixar o dump mais novo e levá-lo à VM
gcloud storage ls gs://rpg-mesa-prod-backups/pg/
gcloud storage cp gs://rpg-mesa-prod-backups/pg/<ARQUIVO>.dump .
gcloud compute scp ./<ARQUIVO>.dump searud-db:~/ --project rpg-mesa-prod --zone us-central1-a --tunnel-through-iap
```

```bash
# 3) na VM: restaurar num banco de teste, conferir e limpar
sudo docker exec searud-postgres createdb -U searud searud_restore_test
sudo docker exec -i searud-postgres pg_restore -U searud -d searud_restore_test < ~/<ARQUIVO>.dump
sudo docker exec searud-postgres psql -U searud -d searud_restore_test -c '\dt' -c 'select count(*) from restore_check'   # 1000
sudo docker exec searud-postgres dropdb -U searud searud_restore_test
sudo docker exec searud-postgres psql -U searud -d searud -c 'drop table restore_check'
rm ~/<ARQUIVO>.dump
```

Apague também o arquivo baixado no seu computador. Se algum passo falhar, **o backup não é confiável**: não siga adiante sem entender o motivo.

### 6.3 Restaurar a partir de um snapshot do disco de dados

Para quando os dados do disco ficaram corrompidos e o `pg_dump` não basta ou está velho. O snapshot é tirado com a VM ligada (consistente em caso de queda, não coordenado com o Postgres): ao subir, o Postgres refaz o que faltar a partir do WAL. O roteiro **copia** o diretório de dados de um disco temporário em vez de trocar o disco de dados, para não desencontrar o estado do Terraform (o disco `searud-db-data` é dele).

```bash
# no seu computador
gcloud compute snapshots list --project rpg-mesa-prod --filter='sourceDisk~searud-db-data' \
  --sort-by=~creationTimestamp --format='table(name,creationTimestamp,status,diskSizeGb)'
gcloud compute disks create searud-db-restore --project rpg-mesa-prod --zone us-central1-a \
  --type pd-standard --source-snapshot <SNAPSHOT>
gcloud compute instances attach-disk searud-db --project rpg-mesa-prod --zone us-central1-a \
  --disk searud-db-restore --device-name searud-restore
```

```bash
# na VM
sudo systemctl stop searud-postgres
sudo mkdir -p /mnt/disks/restore
sudo mount -o ro /dev/disk/by-id/google-searud-restore /mnt/disks/restore
sudo mv /mnt/disks/data/postgres/pgdata /mnt/disks/data/postgres/pgdata.old      # guarda o que existia
sudo cp -a /mnt/disks/restore/postgres/pgdata /mnt/disks/data/postgres/pgdata
sudo umount /mnt/disks/restore
sudo systemctl start searud-postgres
sudo docker exec searud-postgres psql -U searud -d searud -c '\dt'                # conferir
```

```bash
# no seu computador, depois de conferir (o disco temporário NÃO pode ficar anexado: o Terraform o trataria como diferença no próximo `plan`)
gcloud compute instances detach-disk searud-db --project rpg-mesa-prod --zone us-central1-a --disk searud-db-restore
gcloud compute disks delete searud-db-restore --project rpg-mesa-prod --zone us-central1-a
```

A senha do banco volta a ser a do momento do snapshot: se ela foi trocada depois (seção 7.4), aplique de novo o `ALTER ROLE` com a senha do `latest`. Quando o banco estiver certo, apague `pgdata.old` na VM (`sudo rm -rf /mnt/disks/data/postgres/pgdata.old`). Se o **disco inteiro** se perdeu, o caminho é restaurar um `.dump` (seção 6.2) num disco novo; não improvise com o estado do Terraform: peça ajuda.

### 6.4 Checagem mensal (R06)

```bash
gcloud storage ls -l gs://rpg-mesa-prod-backups/pg/
gcloud compute snapshots list --project rpg-mesa-prod --filter='sourceDisk~searud-db-data' \
  --sort-by=~creationTimestamp --format='table(name,creationTimestamp,status,diskSizeGb)'
```

O `.dump` mais novo tem de ter menos de ~24 h; o snapshot mais novo, também (a lista guarda até 7 snapshots, um por dia). Se o último passou de 2 dias, entre na VM e veja `sudo systemctl status searud-pgdump.service` e `sudo journalctl -u searud-pgdump -n 50 --no-pager`.

## 7. Operação

### 7.1 Reiniciar a VM

Programado e sem sessão de jogo: pare o Postgres com calma e reinicie.

```bash
# na VM
sudo systemctl stop searud-postgres      # desligamento limpo (até 60 s)
# no seu computador
gcloud compute instances reset searud-db --project rpg-mesa-prod --zone us-central1-a
```

Depois confira a seção 2.3. O Cloud Run tolera a queda do banco: o `/readyz` volta a 200 quando o Postgres sobe, e o pool de conexões reabre sozinho.

### 7.2 Mudar o cloud-init (scripts, unidades, parâmetros do Postgres)

1. O PR muda `infra/cloud-init/` e o CI valida (`shellcheck`, `validate`).
2. Depois do merge, `terraform apply` troca o metadado `user-data` **no lugar** (a VM não reinicia).
3. O novo cloud-init só roda no próximo boot: reinicie como na seção 7.1, **fora de uma sessão de jogo**.

### 7.3 Recriar a VM a cada ~3 meses (risco R07)

O COS está com a atualização automática desligada (`cos-update-strategy = update_disabled`), então a imagem envelhece. A cada ~3 meses (ou quando o Google anunciar uma correção de segurança importante), recrie a VM; **o disco de dados sobrevive** e o cloud-init remonta tudo. Compare a imagem em uso com a mais nova:

```bash
# na VM
grep -E '^(NAME|VERSION|VERSION_ID|BUILD_ID)=' /etc/os-release
# no seu computador
gcloud compute images describe-from-family cos-stable --project cos-cloud --format='value(name)'
```

Roteiro (fora de uma sessão de jogo):
1. Faça um backup agora (seção 6.1) e confira que o `.dump` subiu.
2. Na VM: `sudo systemctl stop searud-postgres`.
3. No `infra/terraform.tfvars`, acrescente `db_deletion_protection = false`, depois `terraform -chdir=infra apply` (só muda a proteção, no lugar).
4. `terraform -chdir=infra apply -replace=google_compute_instance.db`. O plano tem de mostrar **só** a VM sendo recriada (`Plan: 1 to add, 0 to change, 1 to destroy.`), com o disco `searud-db-data` intacto; se aparecer o disco, pare.
5. Tire a linha do `terraform.tfvars` (volta ao padrão `true`) e rode `terraform -chdir=infra apply` de novo. `terraform -chdir=infra plan` precisa dizer "No changes".
6. Valide como nas seções 4.1 e 4.2: no boot, a mensagem tem de ser `existing cluster found` (o cluster do disco foi reaproveitado).

### 7.4 Trocar a senha do banco

Quando: suspeita de vazamento, ou rotina. Faça fora de uma sessão de jogo: depois do passo 2, as instâncias do Cloud Run que já estavam de pé (com a senha antiga na memória) falham ao abrir conexões novas, até serem substituídas (passo 4).

```bash
# 1) gerar a senha (só letras e dígitos: sem escapes em lugar nenhum); fica só nesta variável
NEW_PW="$(openssl rand -base64 48 | tr -dc 'A-Za-z0-9' | head -c 32)"
# 2) aplicar no banco: a senha viaja pelo túnel SSH, nunca na linha de comando da VM. O `SET` desliga,
#    só nesta conexão, o log de comandos lentos (`log_min_duration_statement`): sem ele, um ALTER ROLE
#    lento iria com a senha para o log do contêiner e, dali, para o Cloud Logging
printf "SET log_min_duration_statement = -1;\nALTER ROLE searud PASSWORD '%s';\n" "${NEW_PW}" | \
  gcloud compute ssh searud-db --project rpg-mesa-prod --zone us-central1-a --tunnel-through-iap \
  --command 'sudo docker exec -i searud-postgres psql -U searud -d searud'
# 3) nova versão do segredo (o Cloud Run lê `latest`)
printf '%s' "${NEW_PW}" | gcloud secrets versions add searud-db-password --data-file=- --project rpg-mesa-prod
unset NEW_PW
```

4. Force uma instância nova do Cloud Run para ela ler a senha nova (o serviço e o job usam a versão `latest`, resolvida quando a instância sobe): um deploy qualquer (veja `docs/runbooks/deploy.md`, que nasce na S0-17) ou esperar o serviço zerar as instâncias (`min = 0`; cerca de 15 min sem tráfego). O job (`searud-job`) pega a senha nova na próxima execução.
5. Confira que o `/readyz` do serviço volta a 200 depois do passo 4, e que o `psql` do túnel da seção 2.2 entra com a senha nova (`latest`).

**Nunca destrua nem desabilite a versão 1** do segredo: ela é do Terraform. Ele a recriaria com uma senha aleatória nova, e `latest` passaria a diferir do banco. Nas rotações seguintes, destrua só as versões que você mesmo criou (a 2, depois a 3...), quando houver uma mais nova: cada versão ativa a mais que 6 na conta custa US$ 0,06/mês.

### 7.5 Trocar de versão maior do Postgres

Não é rotina (o 18 muda o layout de `/var/lib/postgresql`): é uma migração planejada por `pg_dump` e restauração, com PR e ADR próprios (`docs/adr/0003-postgres-on-vm.md`).

## 8. Quanto custa e o que vigiar

- Dentro da faixa gratuita: 1 VM e2-micro e até 30 GB de disco padrão por conta de faturamento (os 10 GB da `chatbot-db` parada já contam; sobram 20 GB, que o Searud usa). O que cobra: os snapshots (incrementais, uns poucos centavos por mês com um banco pequeno) e o bucket, que só passa dos 5 GB gratuitos se os dumps crescerem muito.
- IP externo, NAT, `min-instances` no Cloud Run e a `chatbot-db` ligada são os caminhos para uma conta inesperada (spec 9.1). O alerta de orçamento só **avisa**.

## 9. Problemas comuns

| Sintoma | Causa provável | O que fazer |
|---|---|---|
| `terraform apply` diz que o bucket já existe (409) | o nome é global e já é de outra pessoa | avise: o nome muda por PR |
| `searud-data-disk` falha com `blkid failed ... not formatting` | o `blkid` devolveu algo diferente de "disco vazio" ou "formatado" (ou não existe) | **não formate à mão** antes de entender: `sudo blkid /dev/disk/by-id/google-searud-data; echo $?` e `command -v blkid`; avise |
| `searud-data-disk` falha com `not blank or could not be read: not formatting` | o `blkid` não reconheceu sistema de arquivos, mas o disco não lê como zeros (sistema de arquivos danificado) ou não pôde ser lido; o `blkid` devolve o mesmo código nos dois casos, por isso o script também confere se o disco está zerado | **não formate à mão**: `sudo blkid -p /dev/disk/by-id/google-searud-data; echo $?` e `sudo dmesg | tail -50`; avise. Se o sistema de arquivos estiver danificado, o caminho é o `fsck` ou o snapshot (seção 6.3), nunca o `mkfs` |
| `searud-data-disk` falha com `not found` | o disco de dados não foi anexado (`gcloud compute instances describe searud-db --zone us-central1-a` mostra `disks`) | conferir o `apply`; a VM não pode subir o Postgres sem o disco |
| `searud-postgres` reinicia a cada 15 s com erro no `pull` | `401`, `403`, `404` ou `429` no espelho | seção 3 e 4.1 |
| `searud-postgres` falha antes do `docker run` com erro do `docker-credential-gcr` | `HOME` ou o binário não existem como a documentação do COS diz | `sudo journalctl -u searud-postgres -n 50 --no-pager`; avise |
| O Cloud Run (ou um `psql` por TCP) leva `password authentication failed` | a senha do segredo `latest` difere da do banco (rotação feita pela metade, ou versão 1 destruída) | seção 7.4: aplicar no banco a senha do `latest` com `ALTER ROLE` |
| `searud-pgdump.service` falha com `403` no upload | falta `objectCreator` da `searud-db` no bucket, ou o nome do bucket do `/etc/searud/env` está errado | `sudo cat /etc/searud/env`; `terraform plan` deve estar em "No changes" |
| `searud-pgdump.service` falha com `no such container` | o Postgres não está de pé | seção 2.3 |
| `Permission denied` ou `failed to connect to backend` no SSH por IAP | falta de papel de IAP ou OS Login na sua conta, ou VM desligada ou ainda subindo | seção 2.1; `gcloud compute instances list --project rpg-mesa-prod` mostra o estado |
| `$'\r': command not found` num script da VM | fim de linha do Windows (CRLF) dentro de um arquivo de `infra/cloud-init/` | não deveria acontecer: o `.gitattributes` força LF e o Terraform converte CRLF em LF ao ler esses arquivos. Se aparecer, avise, com a saída de `sudo journalctl -u searud-postgres -n 50 --no-pager` |

## 10. Registro da S0-08 (preencher depois de executar)

Sem IDs nem segredos. Cole o resultado na descrição do PR seguinte (regra 10 de `tarefas.md`).

| Item | Resultado |
|---|---|
| Data do `apply` | |
| Plano da imagem (A, B, C ou D) e caminho no espelho (`library/postgres` ou `postgres`) | |
| O papel `reader` da `searud-db` bastou para o primeiro `pull`? | |
| Ferramentas do COS (`command -v`): todas presentes? | |
| `terraform plan` depois do `apply` | |
| `pg_test_fsync`: `fdatasync` (ops/s e µs/op) | |
| `pgbench`, 5 clientes, 60 s: TPS, p50, p95 e p99 do commit | |
| Decisão sobre o R04 (`pd-standard` ou `pd-balanced`) | |
| `reset` da VM: Postgres voltou sozinho, com `existing cluster found`? | |
| Backup manual e restauração em banco de teste conferidos? | |
| Snapshot do dia seguinte visto em `gcloud compute snapshots list`? | |
