# 0004. GitHub Actions no GCP por Workload Identity Federation

- **Status:** aceita
- **Data:** 2026-12-13

## Contexto

Todo merge na `main` publica o site, e tudo roda em GitHub Actions + GCP (fundação D5, D7). O repositório é público e recebe PRs de amigos por fork (fundação D4), então a credencial que publica em produção precisa ser impossível de vazar e de ser usada fora do fluxo de deploy. A organização do Google Cloud do dono proíbe chave de service account, de modo que a autenticação por chave nem seria permitida (`AGENTS.md`). A `stack.md` exige que o acesso do GitHub ao GCP fique restrito ao repositório e à `main`, com GitHub Environment.

Esta ADR registra uma decisão que já foi tomada; não cria decisão nova.

## Decisão

- O GitHub Actions autentica no GCP **só por Workload Identity Federation (OIDC)**. Não existe chave de service account, nem criada nem guardada em segredo do GitHub.
- **Pool** `searud-github` e **provider** `github-actions`. A condição do provider (`attribute_condition`) só admite quem tiver, ao mesmo tempo: o repositório certo (pelo nome e pelo ID numérico, para que recriar um repositório com o mesmo nome não herde acesso), a branch `refs/heads/main` e o Environment `production`.
- A service account **`searud-deploy`** tem privilégio mínimo: escreve no repositório de imagens do app, tem `run.developer` só no serviço e no job do Cloud Run e `serviceAccountUser` nas contas que o app usa. Ela não tem nenhum papel de projeto.
- **PRs e forks nunca autenticam no GCP.** O CI de PR não recebe segredos nem credenciais de nuvem. Só o job de deploy, em `push` ou em execução manual na `main` e dentro do Environment `production`, pede o token OIDC.
- O **`terraform apply` segue local**, feito pelo dono. O CI só roda `fmt` e `validate`.

## Consequências

- **Os IDs do pool e do provider não podem ser reaproveitados por ~30 dias depois de apagados.** Nunca rodar `destroy` nem renomear em testes.
- Renomear ou transferir o repositório quebra a condição do provider: a mudança precisa ser feita de propósito, pelo Terraform.
- Não há segredo de nuvem no GitHub para vazar, mas o job de deploy passa a ser o ponto mais sensível. Por isso `.github/` e `infra/` têm o dono como code owner, as actions são fixadas por SHA e `pull_request_target` com checkout do código do PR é proibido.

## Alternativas consideradas

- **Chave JSON de service account guardada num segredo do GitHub:** a organização proíbe, e seria uma credencial de longa duração num repositório público.
- **Deploy manual, a partir do computador do dono:** contraria o "merge na `main` publica sozinho" (fundação D7).
- **Condição só com repositório e `main`:** é o mínimo da `stack.md`. Foi reforçada com o ID numérico do repositório e com o Environment `production` (DP-12 da spec da S0).

## Fontes

- Fundação D4 (repositório público), D5 (GCP) e D7 (merge publica), em `.specs/fundacao/grill.md`.
- `.specs/fundacao/stack.md`: seção "Segurança do repo público".
- `AGENTS.md`: seção "Segurança e repo público" (CI/CD e infra).
- Spec da S0 (`.specs/sprint-00/spec.md`): seções 5.7, 5.8 (DP-12) e 8.5, e risco R10.
