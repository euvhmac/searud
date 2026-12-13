# Runbook · Deploy (GitHub Actions → Cloud Run)

Como o Searud vai para o ar: o que o workflow `deploy` faz a cada merge na `main`, como ligar, pausar e reexecutar, como a trava de sessão ao vivo funciona, o que fazer quando uma migração falha, como voltar atrás e o roteiro do primeiro deploy (S0-18). Quem opera é **o dono**.

Fonte: `.specs/sprint-00/spec.md`, seções 2.8, 4.2, 4.3, 5.7, 5.8 e 7.4 a 7.6, riscos R01, R15 e R16, e a [ADR 0006](../adr/0006-deploy-live-session-lock.md). O código está em `.github/workflows/deploy.yml`, `.github/scripts/live-gate.sh`, `.github/scripts/smoke-test.sh` e `apps/server/src/internal/live-sessions.ts`.

**Regras que valem sempre**
- **Deploy só pelo CI** (fundação D7): nada de `docker push`, `gcloud run deploy` ou `terraform apply` para publicar o app. O Terraform criou o serviço e o job com uma imagem *placeholder* e não mexe mais na imagem (`ignore_changes`).
- **Sem deploy durante sessão ao vivo.** A trava (seção 4) **falha fechada**: na dúvida, o deploy não acontece.
- **`DEPLOY_ENABLED` é a chave geral** (seção 3). O workflow nasceu desligado.
- **Não há segredo no workflow.** As cinco variáveis do Environment são nomes e URLs. A única credencial é o token OIDC que o GitHub entrega ao job `deploy` e o Google troca (Workload Identity Federation) por uma identidade sem chave, a service account `searud-deploy`.
- **Reexecutar é seguro.** O deploy sempre publica a **ponta da `main`**, e uma migração já aplicada vira "nada a fazer".

Nos comandos abaixo, `PROJECT=rpg-mesa-prod` e `REGION=us-central1`.

## 1. O que o workflow faz

Dispara em `push` na `main` e por `workflow_dispatch` (manual). Só roda **um deploy por vez** (`concurrency: deploy-production`, sem cancelar o que já está rodando; se chegarem dois merges seguidos, o do meio é descartado e fica o mais novo).

| # | Passo | O que faz | Se falhar |
|---|---|---|---|
| 1 | `guard` | só roda com `DEPLOY_ENABLED=true`; descarta a execução **obsoleta** (a `main` já andou). O job `deploy` repete a conferência no primeiro passo (`Is this run still the tip of main?`), porque *Re-run failed jobs* não roda o `guard` de novo | seção 3 |
| 2 | Check the configuration | confere as cinco variáveis e que `PUBLIC_URL` é `https://host`, sem barra no fim | seção 2 |
| 3 | Build image | `docker build` com `GIT_SHA` = SHA do commit; a tag é o SHA, nunca `latest` | seção 8 (o mesmo build já roda em todo PR) |
| 4 | Authenticate | WIF: o GitHub prova quem é, o Google devolve credenciais da SA `searud-deploy` e um **ID token** (audiência = `PUBLIC_URL`) | seção 8 |
| 5 | Push image | envia a imagem para o Artifact Registry `searud` | seção 8 |
| 6 | Live-session lock (before migrations) | **trava nº 1**: pergunta ao serviço que está no ar se há sessão ao vivo | seção 4 |
| 7 | Point the job at the new image | `gcloud run jobs update searud-job --image …` | seção 8 |
| 8 | Run migrations | executa o `searud-job` com `migrate` e espera terminar | seção 5 |
| 9 | Fresh ID token | pede um ID token novo: o primeiro vale 10 minutos e a migração pode ter demorado | seção 8 |
| 10 | Live-session lock (right before the switch) | **trava nº 2**, logo antes da troca | seção 4 |
| 11 | Deploy service | `gcloud run services update searud --image …`. Com o probe ligado, a revisão nova só recebe tráfego depois de o `/readyz` dar 200 | seções 6, 7.3 e 8 |
| 12 | Smoke test | `/health` do endereço `run.app` tem de devolver o SHA do deploy e `/readyz` tem de dar 200; o domínio `searud.vhmac.com` só gera **aviso** | seção 8 |

Saber o que está no ar:

```bash
curl -s https://searud.vhmac.com/health     # {"status":"ok","version":"<SHA do commit>"}
gcloud run services describe searud --project "${PROJECT}" --region "${REGION}" \
  --format='value(spec.template.spec.containers[0].image)'
```

O "está vivo" é `/health`, e não `/healthz`: o front-end do Google (GFE) do Cloud Run reserva alguns caminhos terminados em `z` e responde `/healthz` com um 404 HTML dele, que nunca chega ao app ("Reserved URL paths", nos *known issues* do Cloud Run). O `/readyz` fica: foi verificado em produção (responde pelo app, no `run.app` e no domínio) e é o caminho do *startup probe* já aplicado pelo Terraform; como o deploy só troca a imagem e mantém o probe, renomeá-lo quebraria a revisão nova. Uma troca futura exigiria uma versão de transição que sirva os dois caminhos, antes de mudar o probe no Terraform.

## 2. Configuração no GitHub (uma vez, na S0-18)

O Environment `production` já existe (S0-11: só a `main` pode usá-lo). As variáveis dele vêm do Terraform (S0-10):

```bash
terraform -chdir=infra output github_environment_variables
gh variable set GCP_PROJECT_ID  --env production --body '<valor>'
gh variable set GCP_REGION      --env production --body '<valor>'
gh variable set WIF_PROVIDER    --env production --body '<valor>'
gh variable set DEPLOY_SA_EMAIL --env production --body '<valor>'
gh variable set PUBLIC_URL      --env production --body '<valor>'
gh variable list --env production
```

| Variável | Valor |
|---|---|
| `GCP_PROJECT_ID` | o ID do projeto (`rpg-mesa-prod`) |
| `GCP_REGION` | `us-central1` |
| `WIF_PROVIDER` | o nome **completo** do provider do WIF, no formato `projects/<número do projeto>/locations/global/workloadIdentityPools/searud-github/providers/github-actions` |
| `DEPLOY_SA_EMAIL` | o e-mail da service account `searud-deploy` (termina em `.iam.gserviceaccount.com`) |
| `PUBLIC_URL` | `https://searud.vhmac.com`, **sem barra no fim** |

Atenção:
- **`PUBLIC_URL` sem barra no fim.** Ela é a *audiência* do ID token, e o servidor compara com o `PUBLIC_URL` dele caractere a caractere: `https://searud.vhmac.com/` seria recusado (401). O workflow confere isso no começo.
- Variável não é segredo: qualquer pessoa com acesso de escrita ao repositório a lê, e o log público do passo de autenticação a mostra (o `WIF_PROVIDER` leva o número do projeto, que não é uma credencial).
- O serviço do Cloud Run precisa ter a variável `DEPLOY_SA_EMAIL` com o mesmo e-mail (o Terraform da S0-10 a define). Sem ela, `/internal/live-sessions` responde 503 e a trava bloqueia.
- A condição do WIF (S0-10) só aceita este repositório, a `main` e o Environment `production`. Se o repositório for renomeado ou recriado, o deploy para (risco R10, seção 5 de `docs/runbooks/terraform.md`).

## 3. Ligar, pausar e reexecutar

`DEPLOY_ENABLED` é uma variável do **repositório** (sem `--env`):

```bash
gh variable set DEPLOY_ENABLED --body true       # liga
gh variable set DEPLOY_ENABLED --body false      # pausa (vazia também pausa)
gh variable get DEPLOY_ENABLED
```

- Desligado, cada merge cria uma execução em que o `guard` aparece como **pulado**: nada é construído nem publicado. Os merges feitos durante a pausa **não** são publicados depois por si sós: ao religar, rode `gh workflow run deploy.yml` (publica a ponta da `main`).
- Antes de uma noite de jogo, desligue-o se alguém for mexer na `main`. (A trava também protege, mas a chave é a forma de "congelar".)
- **Execução obsoleta:** reexecutar uma execução antiga, quando a `main` já andou, termina com o aviso `main is now at …; this run … is superseded` e **não publica**. É de propósito: não existe "voltar" por reexecução. Para publicar a versão atual, dispare uma execução nova. Com *Re-run failed jobs* (ou reexecutando só o job `deploy`), o `guard` não roda de novo; quem barra é o primeiro passo do `deploy`, que termina **em vermelho** com a mesma mensagem, antes de construir ou publicar qualquer coisa.
- **Execução fora da `main`** (por exemplo `gh workflow run deploy.yml --ref <outra-branch>`): o `guard` deixa passar e o job `deploy` é **recusado** pela política do Environment (seção 7.4).
- Disparar à mão: `gh workflow run deploy.yml` (ou *Actions → Deploy → Run workflow*). Acompanhar: `gh run list --workflow deploy.yml --limit 5` e `gh run view <id> --log-failed`.
- Reexecutar uma execução que falhou: *Re-run all jobs* na página dela, ou `gh run rerun <id>`.

## 4. A trava de sessão ao vivo

Antes de migrar e de novo imediatamente antes da troca, o script `.github/scripts/live-gate.sh` pergunta ao serviço **que está no ar**: `GET /internal/live-sessions`, com o ID token da `searud-deploy` (o servidor só aceita esse e-mail, com essa audiência). Só passa com `200 {"live": []}`. Qualquer outra coisa **bloqueia o deploy**: sessão ao vivo, erro de rede, tempo esgotado, status diferente de 200, corpo de forma inesperada, token ausente. Nos erros transitórios (500, 502, 503, 504, 429, tempo esgotado, conexão recusada) a consulta se repete sozinha, até 6 vezes com 10 segundos entre elas; 401 e 403 não se repetem.

Na S0 não existem sessões de jogo, então a resposta é sempre vazia. A S2 troca só a fonte da resposta; o contrato e o workflow ficam como estão.

Exceções (a trava passa sem perguntar): o **primeiro deploy** (o serviço ainda roda a imagem *placeholder*) e a execução manual com `skip_live_check`.

O que o log diz e o que fazer:

| Mensagem no log | Causa | O que fazer |
|---|---|---|
| `N live session(s) in progress` | há sessão de jogo ao vivo | esperar o fim e **reexecutar** (seção 3). A `main` já tem o código; só a produção está atrasada |
| `HTTP 401` | o servidor recusou o token: a audiência não bate com o `PUBLIC_URL` dele (variável com barra no fim ou diferente), o token venceu, ou o Google trocou as chaves de assinatura há instantes (acontece raramente) | **reexecute uma vez**. Se repetir, confira `PUBLIC_URL` (seção 2) e o motivo exato no log do servidor (abaixo) |
| `HTTP 403` | o token é válido, mas não é da `searud-deploy` ou veio sem o campo `email` | confira `DEPLOY_SA_EMAIL` (no GitHub e no serviço) e que o passo de autenticação tem `id_token_include_email: true` |
| `HTTP 503` | a instância não subiu, ou o serviço não tem a variável `DEPLOY_SA_EMAIL` | reexecute; se persistir, `gcloud run services describe searud … --format='value(spec.template.spec.containers[0].env)'` e confira a variável |
| `HTTP 500` | o servidor não conseguiu buscar as chaves do Google (ou outro erro interno) | reexecute; se persistir, leia o log do serviço (abaixo) |
| `HTTP 404` | o serviço que está no ar não tem a rota: roda uma imagem anterior à trava, ou ainda a *placeholder* depois de um primeiro deploy que falhou no meio | depois de um primeiro deploy que falhou, reexecute **uma vez** com `skip_live_check` (seção 7.3). Uma imagem anterior à trava no ar, fora disso, é defeito: abra um PR |
| `did not answer 200 (HTTP 000…)` | o serviço não respondeu (partida a frio com Direct VPC leva um minuto ou mais, risco R16) | reexecute |
| `Unexpected answer` | o corpo não é `{"live": [...]}` | defeito do servidor: ver o log do serviço |
| `Could not read the service` | o `gcloud` falhou ao ler o serviço (permissão `run.developer`, nome ou região errados) | seção 8 |

**Por que o 401 pode ser passageiro e a trava não repete:** o servidor guarda as chaves do Google em cache e, quando vê uma chave nova, busca de novo. Se isso falhar ou estiver em espera, a primeira chamada pode dar 401. O script **aborta** (falha fechada) em vez de insistir; reexecutar basta. Como a migração já aplicada vira "nada a fazer", reexecutar depois da trava nº 2 também é seguro.

Para ver **por que** o servidor recusou (o motivo é um código, nunca o token):

```bash
gcloud logging read 'resource.type="cloud_run_revision" AND resource.labels.service_name="searud" AND jsonPayload.message="internal.denied"' \
  --project "${PROJECT}" --freshness=1h --limit=5 --format='value(timestamp,jsonPayload.reason)'
```

Motivos: `ERR_JWT_CLAIM_VALIDATION_FAILED (aud)` (audiência errada: confira `PUBLIC_URL`), `ERR_JWT_EXPIRED`, `ERR_JWKS_NO_MATCHING_KEY` (o Google trocou a chave de assinatura há instantes: reexecute), `wrong_identity` (o e-mail do token não é o `DEPLOY_SA_EMAIL`), `email_not_verified` (o token veio sem os campos `email` e `email_verified`: falta `id_token_include_email: true`), `no_bearer_token`.

**Janela de corrida:** entre a trava nº 2 e a troca de tráfego passam alguns minutos. Uma sessão que comece nessa janela não é vista. Por isso a segunda consulta fica **imediatamente** antes do `services update`, e por isso `DEPLOY_ENABLED=false` é a forma segura de congelar.

## 5. Migrações

O `searud-job` roda a **mesma imagem** do deploy, na mesma rede (Direct VPC), com `migrate`; o Drizzle aplica todas as migrações pendentes **numa só transação** (e não tem lock: um deploy por vez). `max_retries = 0`: uma migração que falha, falha uma vez e alto.

| Situação | Efeito | O que fazer |
|---|---|---|
| A migração falha | o job sai com erro, a transação desfaz tudo (esquema intacto) e o workflow **para antes** da troca; a revisão antiga segue servindo | ler o log do job (abaixo) e corrigir **com um PR novo** (uma migração nova, nunca editar uma já mergeada) |
| A migração passa e a revisão nova não sobe (probe `/readyz`) | o Cloud Run não promove a revisão nova; a antiga segue. O esquema já está à frente do código | por isso **toda migração é compatível com a revisão anterior** (primeiro adiciona; remove só numa migração posterior; veja o `CONTRIBUTING.md`) |
| Dois deploys ao mesmo tempo | impedido pelo `concurrency` | nada |

Ler o que o job fez:

```bash
gcloud run jobs executions list --job searud-job --project "${PROJECT}" --region "${REGION}" --limit 3
gcloud logging read 'resource.type="cloud_run_job" AND resource.labels.job_name="searud-job"' \
  --project "${PROJECT}" --freshness=1h --limit=50 --format='value(timestamp,severity,jsonPayload.message,textPayload)'
```

Erros típicos: senha do banco errada (`searud-db-password`; veja `docs/runbooks/database.md`), banco inalcançável (a VM `searud-db` parada, ou a rede), SQL recusado pelo Postgres. O mesmo job roda a CLI da whitelist (`docs/runbooks/whitelist.md`), com outros argumentos.

## 6. Voltar atrás

- **O jeito normal: reverter o PR.** `git revert` do commit (ou o botão *Revert* do PR), PR, merge e o deploy publica a versão anterior do código. **Não existe migração "desfazer"**: se a migração do PR revertido já rodou, ela continua no banco (por isso toda migração é compatível com a revisão anterior) e a correção do esquema vai para a frente, com outra migração.
- **Emergência** (o site está quebrado e a trava, ou o relógio, não deixa esperar): devolver o tráfego à revisão anterior, na hora:

  ```bash
  gcloud run revisions list --service searud --project "${PROJECT}" --region "${REGION}" --limit 5
  gcloud run services update-traffic searud --to-revisions=<REVISÃO-BOA>=100 --project "${PROJECT}" --region "${REGION}"
  ```

  **O próximo deploy e o Terraform desfazem isso** (o serviço está em `LATEST`). Desligue `DEPLOY_ENABLED` enquanto o problema não é corrigido, registre o motivo e faça o PR de correção ou de *revert*. Risco R15 da spec: este atalho é manual, e ele não desfaz migrações.
- **Revisão que não sobe depois do `services update`:** o Cloud Run não a promove, a antiga segue servindo. Olhe os logs antes de reverter qualquer coisa (seção 7.3).

## 7. Primeiro deploy (S0-18)

### 7.1 Antes de começar

- S0-08 aplicada (VM do banco no ar), S0-09 (OAuth e segredos), S0-10 aplicada (serviço `searud` com a imagem *hello*, job, WIF) e S0-11 executada (Environment `production` e a lista de actions permitidas).
- As cinco variáveis do Environment e `DEPLOY_ENABLED=true` (seções 2 e 3).
- No `terraform.tfvars` local (que não vai para o repositório), `enable_startup_probe = false`: a imagem *hello* não tem `/readyz`. O padrão do Terraform é `true`, e é esse o estado final.

### 7.2 O que esperar da execução

```bash
gh workflow run deploy.yml
gh run watch                       # ou: gh run list --workflow deploy.yml --limit 1
```

1. `guard` verde; `Check the configuration` verde.
2. Build e push da imagem: alguns minutos (é o passo mais longo).
3. As **duas travas** terminam com o aviso `First deploy (the service still runs the placeholder image): live-session lock skipped.` (a imagem ainda é a *hello*, que não tem a rota).
4. `Run migrations`: o job cria as tabelas (`users`, `sessions`, `allowed_emails`) no Postgres da VM, pela primeira vez.
5. `Deploy service`: a revisão nova sobe (sem probe, na primeira vez) e recebe o tráfego.
6. `Smoke test`: o `/health` do endereço `run.app` devolve o SHA, o `/readyz` dá 200 (prova que o Direct VPC alcança o banco) e, no fim, o aviso do domínio: se o certificado de `searud.vhmac.com` ainda não saiu, vem só um `::warning::` e o deploy fica verde.

Depois: `curl -s https://searud.vhmac.com/health` (versão = SHA), a whitelist (`docs/runbooks/whitelist.md`: `whitelist sync --prune` no job) e ligar o probe: no `terraform.tfvars` ponha `enable_startup_probe = true` (ou apague a linha `false`: o padrão é `true`) e rode `terraform plan`, que deve mostrar **só** o probe do serviço; depois `terraform apply`, e um novo `plan` tem de dizer "No changes". Se o `plan` acusar outras diferenças, em algo que o `gcloud` gravou no serviço ou no job (o `ignore_changes` de `infra/cloud_run.tf` já cobre `image`, `client` e `client_version`), não aplique: registre no PR e acrescente o campo ao `ignore_changes` (spec 4.3).

### 7.3 Se o primeiro deploy falhar no meio

| Onde parou | Causa provável | O que fazer |
|---|---|---|
| `Authenticate` | variável errada, ou a condição do WIF não aceitou | seção 8 |
| `Run migrations` | banco inalcançável (VM parada, Direct VPC), senha errada | seção 5; confira que a VM `searud-db` está de pé |
| `Deploy service` ou `Smoke test` (`/readyz` 503) | a revisão não sobe: segredo sem versão (`searud-oauth-client-secret`, `searud-cookie-secret`), variável de ambiente faltando, ou o banco inalcançável | `gcloud logging read 'resource.type="cloud_run_revision" AND resource.labels.service_name="searud"' --project "${PROJECT}" --freshness=1h --limit=30`; corrija a causa (Terraform ou segredo) |

**Armadilha da trava depois de um primeiro deploy que falhou em `Deploy service`:** o Cloud Run guarda a imagem nova no *template* do serviço, mas a revisão *hello* continua atendendo (a nova não ficou pronta). A trava lê o *template* (não é mais a *placeholder*), pergunta à revisão *hello*, que não tem a rota, e leva um `HTTP 404`: **bloqueia**. Como o primeiro deploy não tem sessão ao vivo para proteger, reexecute **uma vez** com a trava dispensada:

```bash
gh workflow run deploy.yml -f skip_live_check=true
```

`skip_live_check` é só para emergência: **nunca** use enquanto houver uma sessão de jogo ao vivo. Quem tem permissão de escrita no repositório pode disparar; no resto do tempo a trava vale.

### 7.4 Teste negativo: outra branch não faz deploy (aceite A11)

Com `DEPLOY_ENABLED=true`, crie uma branch qualquer a partir da `main`, faça push e dispare o workflow nela:

```bash
git switch -c teste-negativo-deploy && git push -u origin teste-negativo-deploy
gh workflow run deploy.yml --ref teste-negativo-deploy
gh run list --workflow deploy.yml --limit 1
```

Esperado: o `guard` termina com o aviso `This run is on refs/heads/teste-negativo-deploy, not on main` e o job `deploy` é **recusado**, sem executar passo algum, com uma mensagem como `Branch "teste-negativo-deploy" is not allowed to deploy to production due to environment protection rules` (política do Environment `production`). A segunda camada é a condição do WIF, que só aceita `refs/heads/main`. Se o `deploy` **começar a executar passos** numa branch que não é a `main`, apague a branch, desligue `DEPLOY_ENABLED` e confira a política do Environment (`bash .github/scripts/apply-settings.sh --verify`). Depois do teste, apague a branch (`git push origin --delete teste-negativo-deploy`).

## 8. Problemas comuns

| Sintoma | Causa provável | O que fazer |
|---|---|---|
| a execução do merge mostra `guard` pulado | `DEPLOY_ENABLED` vazio ou `false` | seção 3 |
| `The production Environment has no … variable` | variável não criada no Environment (e não no repositório) | seção 2 |
| `The PUBLIC_URL variable must be the bare origin` | barra no fim, caminho, ou `http://` | `gh variable set PUBLIC_URL --env production --body 'https://…'` |
| `Branch … is not allowed to deploy to production` | execução fora da `main` | esperado (seção 3); para publicar, use a `main` |
| `Authenticate`: erro ao trocar o token / `unauthorized_client` / `attribute condition` | a condição do WIF recusou: repositório renomeado (ou ID diferente em `github_repository_id`), ref fora da `main`, ou job sem o Environment `production` | confira `WIF_PROVIDER`; o repositório e o ID numérico (`gh api repos/euvhmac/searud --jq .id`); a seção 5 do `docs/runbooks/terraform.md` |
| `iam.serviceAccounts.getOpenIdToken` ou `Permission 'iam.serviceAccounts.…' denied` | falta o `roles/iam.workloadIdentityUser` na `searud-deploy` para o repositório | revisar `infra/wif.tf` (S0-10) |
| `Push image`: `denied: Permission "artifactregistry…" denied` | falta o papel `artifactregistry.writer` da `searud-deploy` no repositório `searud` | revisar `infra/` (spec 5.7) |
| `jobs update` ou `services update`: `Permission 'iam.serviceaccounts.actAs' denied` | falta o `serviceAccountUser` nas SAs `searud-run` e `searud-job` | revisar `infra/` (spec 5.7) |
| `USER_PROJECT_DENIED` | a API de uso de serviço exige um papel que a SA de deploy não tem | spec 5.7: acrescentar `roles/serviceusage.serviceUsageConsumer` à SA, com justificativa no PR; não antecipar |
| o build do `docker build` falha com `429 Too Many Requests` | cota do Docker Hub nos `FROM` | reexecutar; se persistir, PR com o espelho do ECR Público (spec 7.1) |
| `Smoke test`: aviso do domínio | certificado ainda não saiu, ou o *domain mapping* (risco R01) | o deploy está saudável; confira `https://searud.vhmac.com/health` depois |
| `Smoke test`: `/readyz answers 503` | o serviço não alcança o banco: Direct VPC, VM do banco, senha | `docs/runbooks/database.md`; logs do Cloud Run (seção 7.3) |

## 9. Forçar instâncias novas do Cloud Run

Depois de trocar um segredo que o serviço lê como variável de ambiente (a senha do banco, por exemplo, `docs/runbooks/database.md` seção 7.4), a instância que já estava de pé segue com o valor antigo até ser substituída. Um **commit novo na `main`** (qualquer um) cria uma revisão nova e, com ela, instâncias novas. Reexecutar o workflow do **mesmo** commit pode não criar revisão (a imagem e a configuração são as mesmas). Sem deploy, o serviço também zera as instâncias sozinho (`min = 0`; cerca de 15 minutos sem tráfego).

## 10. Referências

- Spec da S0, seções 7.4 (workflow), 7.5 (a trava), 7.6 (migrações), 2.8 (contrato do endpoint) e 5.8 (WIF); decisões propostas DP-25, DP-26, DP-29, DP-33 e DP-37.
- [ADR 0006](../adr/0006-deploy-live-session-lock.md) (deploy seguro) e [ADR 0004](../adr/0004-workload-identity-federation.md) (WIF).
- `docs/runbooks/terraform.md` (WIF e variáveis), `docs/runbooks/database.md` (banco e senha), `docs/runbooks/whitelist.md` (quem entra).
- Os testes dos scripts: `apps/server/src/test/scripts/` (`live-gate.test.ts` e `smoke-test.test.ts`).
