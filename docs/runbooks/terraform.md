# Runbook · Terraform (`infra/`)

Como operar o Terraform do Searud: preparar o ambiente, criar o bucket de estado, preencher o `terraform.tfvars`, aplicar em etapas e o que fazer quando algo dá errado. Quem opera é **o dono**. Agentes escrevem o código, mas não rodam `apply`, `import` nem `gcloud` que cria, altera ou apaga (regra 4 de `.specs/sprint-00/tarefas.md`).

Fonte: `.specs/sprint-00/spec.md`, seções 5 e 6, riscos R02, R03, R10 e R11 e Apêndice C.

**Regras que valem sempre**
- Um módulo só (`infra/`), sem workspaces nem ambientes. O estado fica no bucket `rpg-mesa-prod-tfstate`, com `prefix = "terraform/state"`.
- O `apply` é **local**, feito pelo dono, **depois do merge e a partir da `main` atualizada** (`git switch main && git pull`), nunca de uma branch de PR. O CI só valida formatação e sintaxe: não tem credenciais nem acesso ao estado.
- `infra/terraform.tfvars` nunca vai para o git (o `.gitignore` já o ignora). IDs de faturamento e de organização, e-mails e segredos também não.
- Cada tarefa de Terraform termina com um `apply` pequeno e um `terraform plan` que mostra **"No changes"**. Se o `apply` falhar, a correção vem em novo PR pequeno.
- Nunca `terraform destroy` e nunca renomear o pool nem o provider do WIF (seção 5).

## 1. Ferramentas e conta

| Preciso de | Versão | Conferir |
|---|---|---|
| Terraform | 1.11 ou mais novo (o CI usa 1.17.3: prefira a mesma) | `terraform version` |
| Google Cloud CLI | recente | `gcloud version` |
| GitHub CLI | recente, autenticado | `gh auth status` |
| Git Bash (Windows) ou um shell Linux | qualquer | `bash --version` |

**Conta Google:** a que é Owner do projeto `rpg-mesa-prod` **e** verificou o domínio `vhmac.com`. A verificação do domínio é por conta (risco R03): se o `apply` rodar com outra conta, o mapeamento de domínio da S0-10 falha.

## 2. Primeira vez (S0-06)

Tudo a partir da raiz do repositório, no Git Bash, depois do merge e com a `main` atualizada.

### 2.1 Verificações prévias (somente leitura)

Nenhum destes comandos altera nada. Se algum pedir para ativar uma API, **responda `n`**, anote e siga em frente. O que bloquear (riscos R02 e R03) você anota e leva ao PR da tarefa seguinte. A lista completa está no Apêndice C da spec; aqui estão as que importam para a S0-06.

```bash
gcloud auth list --filter=status:ACTIVE --format='value(account)'   # conta que vai rodar o Terraform
gcloud domains list-user-verified                                    # vhmac.com precisa aparecer para essa conta
for c in iam.allowedPolicyMemberDomains iam.disableServiceAccountKeyCreation \
         run.managed.requireInvokerIam compute.requireOsLogin \
         compute.skipDefaultNetworkCreation compute.vmExternalIpAccess storage.uniformBucketLevelAccess; do
  echo "== ${c}"; gcloud org-policies describe "${c}" --effective --project rpg-mesa-prod 2>&1 | head -20
done
gcloud compute instances list --project rpg-mesa-prod --format='table(name,zone.basename(),machineType.basename(),status)'
gcloud compute disks list --project rpg-mesa-prod --format='table(name,zone.basename(),type.basename(),sizeGb)'
gcloud services list --enabled --project rpg-mesa-prod --format='value(config.name)'
terraform version; node -v; docker --version; gcloud version
```

Como ler o resultado:

| Verificação | O que esperar | Se for diferente |
|---|---|---|
| `domains list-user-verified` | `vhmac.com` na lista, para a conta ativa | Troque para a conta que verificou o domínio (`gcloud auth login`). Sem isso a S0-10 falha (R03). |
| `iam.allowedPolicyMemberDomains` | não imposta (verificado em 2026-12-12) | Se imposta, não dá para abrir o serviço a `allUsers`. A S0-10 já usa `invoker_iam_disabled = true`, mas essa política também pode recusar o vínculo `workloadIdentityUser` do WIF: avise antes da S0-10 (R02). |
| `run.managed.requireInvokerIam` | não imposta | Se imposta, o Cloud Run recusa `invoker_iam_disabled = true` e o `apply` da S0-10 falha. Não há saída dentro da spec: a decisão volta ao dono (R02). A spec não pede para mudar a organização. |
| `iam.disableServiceAccountKeyCreation` | imposta | Nada a fazer: o projeto não usa chave de service account. |
| `compute.skipDefaultNetworkCreation` | se **não** imposta, ativar o Compute cria a rede `default` | Ver seção 2.6. |
| `compute.requireOsLogin`, `compute.vmExternalIpAccess` | tanto faz | Nada a fazer: a VM do banco não terá IP externo e o acesso a ela é por IAP com OS Login. |
| `storage.uniformBucketLevelAccess` | imposta | O script de bootstrap já cria o bucket com acesso uniforme. |
| VMs e discos | a faixa gratuita é de 30 GB de disco padrão por conta de faturamento; uma VM parada de outro projeto do dono usa 10 GB; o Searud usa até 20 GB | Rode também nos outros projetos da mesma conta de faturamento, se houver. |

### 2.2 Autenticar

```bash
gcloud auth login
gcloud auth application-default login
gcloud auth list --filter=status:ACTIVE --format='value(account)'
```

O primeiro login serve ao `gcloud` (o script de bootstrap); o segundo serve ao Terraform (credencial padrão da aplicação). **Os dois com a conta da seção 1.** Confira a conta ativa no último comando.

### 2.3 Criar o bucket de estado

```bash
bash infra/scripts/bootstrap-state.sh
```

O script é idempotente: pode rodar de novo sem estragar nada. Ele:
1. ativa as APIs `serviceusage`, `cloudresourcemanager`, `iam` e `storage`, que o próprio Terraform precisa para começar;
2. cria `gs://rpg-mesa-prod-tfstate` em `us-central1` (classe Standard, acesso uniforme, prevenção de acesso público), se ainda não existir;
3. liga o versionamento;
4. aplica a regra de ciclo de vida que guarda só as 20 versões mais novas de cada objeto de estado.

O bucket **não** é gerenciado pelo Terraform: ele precisa existir antes do primeiro `terraform init` (o ovo e a galinha, DP-14). Use os valores padrão (`rpg-mesa-prod` e `us-central1`): o nome do bucket também está escrito em `infra/versions.tf`.

Conferir:

```bash
gcloud storage buckets describe gs://rpg-mesa-prod-tfstate --project rpg-mesa-prod
```

A saída deve mostrar o bucket em `us-central1`, com versionamento ligado, acesso uniforme ao bucket ligado e prevenção de acesso público `enforced`.

### 2.4 Preencher o `terraform.tfvars`

```bash
cp infra/terraform.tfvars.example infra/terraform.tfvars
```

Abra `infra/terraform.tfvars` e troque os valores falsos pelos reais. **Este arquivo nunca é commitado.** Confira que o git o ignora:

```bash
git check-ignore -v infra/terraform.tfvars   # deve apontar a regra *.tfvars do .gitignore
git status --short                           # o arquivo não pode aparecer
```

Onde achar cada valor (todos os comandos são somente leitura):

| Variável | O que é | Como achar |
|---|---|---|
| `billing_account_id` | conta de faturamento do projeto | `gcloud billing accounts list` (coluna `ACCOUNT_ID`, formato `XXXXXX-XXXXXX-XXXXXX`) |
| `budget_id` | UUID do alerta de orçamento que já existe | `gcloud billing budgets list --billing-account=<ID_DE_FATURAMENTO>`. O campo `name` vem como `billingAccounts/<ID>/budgets/<UUID>`: copie **só o UUID**. |
| `budget_display_name` | nome de exibição desse mesmo orçamento | o mesmo comando, campo `displayName`, **exatamente** como aparece (a importação da S0-10 não pode gerar diferença) |
| `github_repository_id` | ID numérico do repositório | `gh api repos/euvhmac/searud --jq .id` |
| `google_oauth_client_id` | Client ID do OAuth (não é segredo) | deixe `""` até a S0-09 criar o cliente; depois cole o valor que termina em `.apps.googleusercontent.com`, do console (Google Auth Platform, Clientes) |
| `enable_startup_probe` | liga o probe de inicialização do Cloud Run | `false` até o primeiro deploy (S0-18); depois `true` e um novo `apply` |

As demais variáveis (`project_id`, `region`, `zone`, `domain_name`, `github_owner`, `github_repo`, `budget_amount_brl`, `db_deletion_protection` e `postgres_image`) têm valor padrão público em `infra/variables.tf` e não entram no arquivo. O `terraform plan` recusa valores com formato errado, como um ID de faturamento com `billingAccounts/` na frente.

### 2.5 `init`, `plan` e `apply` das APIs

```bash
terraform -chdir=infra init
terraform -chdir=infra plan
```

O `init` usa o backend `gcs`, então precisa do bucket da seção 2.3 e da credencial da 2.2. O `plan` desta etapa traz **só as APIs**:

```text
Plan: 17 to add, 0 to change, 0 to destroy.

Changes to Outputs:
  + project_number = "..."
```

São 17 recursos `google_project_service.enabled[...]`. As APIs que já estavam ativas (as quatro do bootstrap e as que o projeto já tinha) aparecem como "a adicionar", mas o Terraform só as adota, sem mudar nada no projeto. **Se o plano mostrar qualquer outra coisa** (outros recursos, algo a mudar ou a destruir), pare e avise antes de aplicar.

Depois:

```bash
terraform -chdir=infra apply
terraform -chdir=infra plan
```

O segundo `plan` precisa terminar com `No changes. Your infrastructure matches the configuration.` Se o `apply` reclamar de API desativada (`SERVICE_DISABLED` ou "API not enabled"), espere um minuto e repita: a ativação demora para propagar, principalmente a do Compute.

### 2.6 Rede `default`

```bash
gcloud compute networks list --project rpg-mesa-prod
```

Ativar o Compute pode criar a rede `default` (depende da política `compute.skipDefaultNetworkCreation`). Ela vem com regras de firewall abertas: SSH, RDP e ICMP de qualquer origem. O Searud **não usa** essa rede, porque a VPC dele é a `searud`, criada na S0-07. Se a `default` existir, anote no PR da próxima tarefa. Apagá-la é **decisão do dono**: nenhum agente a apaga. Antes de apagar, confira que nada a usa (`gcloud compute instances list --project rpg-mesa-prod`).

### 2.7 Registro

Ao terminar, anote na descrição do PR seguinte (ou num comentário) o que fez e o que decidiu, **sem IDs nem segredos** (regra 10 do mesmo `tarefas.md`): o resultado das verificações prévias, a situação da rede `default` e o "No changes".

## 3. Os próximos `apply` (S0-07 a S0-10)

| Tarefa | O que o `apply` cria | Antes de aplicar |
|---|---|---|
| S0-06 | as 17 APIs | seção 2 |
| S0-07 | VPC, Artifact Registry, segredos e service accounts | repetir as checagens de política da organização (R02) |
| S0-08 | VM do Postgres, discos e backups | pré-checagem do espelho do Artifact Registry (spec 3.4); o `docs/runbooks/database.md` nasce nessa tarefa |
| S0-09 (manual, sem Terraform) | cliente OAuth e dois segredos | o Client ID entra em `google_oauth_client_id` no `terraform.tfvars` |
| S0-10 | Cloud Run, domínio, WIF e orçamento | S0-09 pronta e **`apply` da S0-08 já feito**; começar com `enable_startup_probe = false` |

Cada etapa segue o mesmo roteiro, sempre a partir da `main` atualizada:

```bash
git switch main && git pull
terraform -chdir=infra init     # barato: pode rodar sempre
terraform -chdir=infra plan     # leia o plano inteiro
terraform -chdir=infra apply
terraform -chdir=infra plan     # tem de dizer "No changes"
```

Ao ler o plano: só podem aparecer os recursos da tarefa. Nada a destruir ou recriar sem que você entenda o motivo (principalmente disco de dados, VM, pool e provider do WIF). Nenhum IP externo, NAT ou chave de service account (S0-07). Ao colar um plano num PR, tire os IDs (faturamento, organização e número do projeto).

Fechamento da sprint (S0-19): `terraform plan` local em "No changes" (aceite A10).

## 4. Orçamento: `import` (a completar na S0-10)

O alerta de R$ 150/mês (50%, 90%, 100% e previsão de 100%) já existe: foi criado por `gcloud` quando o projeto nasceu (fundação D14). O Terraform o **adota por `import`** (spec 5.9), sem recriar.

Pronto desde a S0-06: as variáveis `budget_id` e `budget_display_name` (seção 2.4) e a saída `project_number`.

**Esta seção será completada na S0-10**, que escreve o `budget.tf` e fecha os detalhes. O roteiro previsto:
1. ler o orçamento existente (somente leitura): `gcloud billing budgets describe <BUDGET_ID> --billing-account=<ID_DE_FATURAMENTO>`;
2. passar os campos (filtro de projeto, período, tratamento de créditos, regras de notificação) para que o HCL **espelhe** o que existe;
3. o `terraform plan` precisa mostrar `google_billing_budget.monthly` como `will be imported`, **sem nenhum atributo a mudar**; se houver diferença, não aplicar sem entender de onde ela vem;
4. depois do primeiro `apply` bem-sucedido, o bloco `import` e a variável `budget_id` saem do código (S0-19).

O orçamento só **avisa**, não corta o faturamento (R18): quem reage ao alerta é o dono.

## 5. WIF: os IDs não são reaproveitáveis (R10)

A S0-10 cria o pool `searud-github` e o provider `github-actions` (Workload Identity Federation: o jeito de o GitHub Actions entrar no GCP sem chave). Duas armadilhas:

1. **IDs de pool e de provider não podem ser reaproveitados por cerca de 30 dias depois de apagados.** Um pool ou provider apagado fica em *soft-delete*, e nesse prazo nenhum pool novo pode usar o mesmo ID. Por isso: **nunca `terraform destroy`**, nunca renomear esses IDs no código e nenhum teste de "apagar e recriar" com eles. Se apagar por engano, dá para restaurar dentro do prazo (`gcloud iam workload-identity-pools undelete` e o equivalente para providers); recriar com o mesmo ID, não.
2. **A condição do provider amarra o repositório pelo nome e pelo ID numérico** (`github_repository_id`), além de `refs/heads/main` e do Environment `production`. Se o repositório for **renomeado, transferido ou apagado e recriado com o mesmo nome** (o ID muda), o GitHub Actions deixa de autenticar e o deploy para. A correção é atualizar `github_owner`, `github_repo` e/ou `github_repository_id` no `terraform.tfvars` e rodar o `apply`. O provider costuma ser atualizado no lugar; se o plano mostrar `must be replaced`, pare e peça ajuda antes de aplicar (o ID do provider ficaria preso).

## 6. Estado remoto

- **Onde:** `gs://rpg-mesa-prod-tfstate/terraform/state/default.tfstate`. A trava (*lock*) é o objeto `default.tflock` na mesma pasta.
- **Versões antigas:** o bucket é versionado e guarda as 20 mais novas. Para listar: `gcloud storage ls --all-versions gs://rpg-mesa-prod-tfstate/terraform/state/`. Para restaurar uma versão (só se souber o que está fazendo): `gcloud storage cp "gs://rpg-mesa-prod-tfstate/terraform/state/default.tfstate#<GERACAO>" gs://rpg-mesa-prod-tfstate/terraform/state/default.tfstate`.
- **Trava presa** (`Error acquiring the state lock`): confirme que **nenhum** `terraform` está rodando (outro terminal, outro computador) e só então use `terraform -chdir=infra force-unlock <LOCK_ID>`, com o ID que a mensagem de erro mostra.
- O estado pode guardar valores sensíveis. Por isso o bucket é privado, de acesso uniforme e com prevenção de acesso público. **Nunca** copie o estado para dentro do repositório (o `.gitignore` ignora `*.tfstate`).

## 7. Problemas comuns

| Sintoma | Causa provável | O que fazer |
|---|---|---|
| `Failed to get existing workspaces` / "bucket doesn't exist" | o bootstrap não rodou, ou a credencial é de outra conta | seções 2.3 e 2.2 |
| `could not find default credentials` | falta a credencial padrão da aplicação | `gcloud auth application-default login` |
| `invalid_grant`, `Reauthentication required` | credencial expirada | repetir os dois logins da seção 2.2 |
| `USER_PROJECT_DENIED` ou "requires a quota project" | a conta não tem `serviceusage.services.use` no projeto, ou a credencial não tem projeto de cota | confirmar que é a conta Owner; `gcloud auth application-default set-quota-project rpg-mesa-prod` |
| `SERVICE_DISABLED` / "API not enabled" no `apply` | a ativação da API ainda não propagou | esperar um minuto e repetir |
| `Backend initialization required` | você rodou `init -backend=false` (como o CI) e depois um `plan` | `terraform -chdir=infra init` |
| `Invalid value for variable` | formato errado no `terraform.tfvars` | ler a mensagem e conferir a tabela da seção 2.4 |
| `$'\r': command not found` ao rodar um `.sh` | o arquivo ficou com fim de linha do Windows (CRLF) | o `.gitattributes` força LF: restaure o arquivo com `git checkout -- infra/scripts/bootstrap-state.sh` |
| `terraform init` reclama do checksum de um provedor | o `.terraform.lock.hcl` não tem o hash da sua plataforma | seção 8 |

## 8. Atualizar Terraform ou provedores

1. Ajuste a versão em `infra/versions.tf` (e a do Terraform no job `terraform` do `.github/workflows/ci.yml`).
2. `terraform -chdir=infra init -upgrade`
3. `terraform -chdir=infra providers lock -platform=linux_amd64 -platform=windows_amd64 -platform=darwin_amd64 -platform=darwin_arm64`
4. Commite o `infra/.terraform.lock.hcl` inteiro: ele precisa dos hashes das quatro plataformas (o CI roda em Linux, o dono usa Windows e os amigos podem usar Mac).

Troca de versão **major** de provedor (por exemplo `google` 9.x) é decisão registrada, não rotina.

## 9. O que o CI valida (e como rodar igual)

O job `terraform` do CI faz `fmt`, `init -backend=false`, `validate` e `shellcheck`. Para rodar o mesmo antes de abrir o PR:

```bash
terraform -chdir=infra fmt -check -recursive -diff
terraform -chdir=infra init -backend=false -input=false
terraform -chdir=infra validate
shellcheck infra/scripts/*.sh          # pip install shellcheck-py, se não tiver
```

Se o `fmt` reclamar, `terraform -chdir=infra fmt -recursive` corrige. O CI nunca faz `plan` nem `apply` (spec 5.11). Depois de um `init -backend=false`, rode `terraform -chdir=infra init` de novo antes de um `plan` de verdade.
