# Spec P5 · Spec da sprint S0 (fundação técnica)
Status: aprovada em 2026-12-12 · executor: agente Sonnet (esforço máximo)

## Objetivo
Escrever a spec executável da **S0**, a primeira sprint de código do Searud, detalhada o bastante para que agentes implementem tarefa por tarefa, cada uma num PR, sem precisar redescobrir decisões. **Este pacote só escreve documentos:** nada de criar repo, rodar Terraform, `gcloud` ou instalar pacotes.

## Entregas
- `.specs/sprint-00/spec.md`: arquitetura da S0, decisões, estrutura, configurações-chave e critérios de aceite.
- `.specs/sprint-00/tarefas.md`: lista ordenada de tarefas, cada uma com objetivo, arquivos tocados, dependências, critério de pronto e se exige **ação manual do dono** (ex.: criar o OAuth client no console, configurar rulesets no GitHub, `terraform apply` local).

Ambos em português do Brasil com acentuação correta. Código, nomes de arquivos e identificadores em inglês.

## Fontes (ler por completo)
- `.specs/fundacao/stack.md`: a stack aprovada, com versões e princípios técnicos
- `.specs/fundacao/grill.md`: decisões de fundação (D1–D18), incluindo região, VM do Postgres, domínio e convenções
- `.specs/roadmap.md`: escopo e "pronto quando" da S0 e marco M1
- `.specs/produto/grill.md`: whitelist e convites (pendências)

Caminhos relativos a `C:\Users\Windows\Desktop\prj-rpg-mesa\`.

## Fatos do ambiente (usar como estão)
- Projeto GCP já criado: `rpg-mesa-prod` (nome de exibição "RPG Mesa"), com faturamento ligado e alerta de orçamento de R$ 150/mês criado via `gcloud`, que deve ser **importado** no Terraform. Região: `us-central1`.
- APIs já ativas: Cloud Run, Site Verification, Billing Budgets, Cloud Billing. As demais devem ser ativadas pelo Terraform.
- A org proíbe criar chave de service account: GitHub Actions → GCP **só via Workload Identity Federation**. Bucket com acesso uniforme é obrigatório.
- Domínio: `searud.vhmac.com` já tem CNAME para `ghs.googlehosted.com`, e `vhmac.com` já é verificado no Google. Falta o `google_cloud_run_domain_mapping`.
- A VM e2-micro Always Free da conta está livre para o Searud. Ela só é grátis em `us-central1`, `us-west1` e `us-east1`, com disco `pd-standard` (30 GB no total da conta; 10 GB já são de outra VM parada, então o Searud usa até 20 GB).
- Repo: `searud`, público, na conta GitHub do dono (`euvhmac`). O `gh` CLI está autenticado.
- **IDs de organização e de faturamento NÃO entram no repo**: vão como variáveis num `*.tfvars` ignorado pelo git, com um `*.tfvars.example` comentado.

## O que a spec.md deve cobrir
1. **Estrutura do monorepo** (pnpm workspaces, sem Turborepo): `apps/web` (React 19 + Vite + TanStack Router), `apps/server` (Fastify 5 + `@fastify/websocket`), `packages/shared`, `packages/rules`, `packages/vision` (os dois últimos podem nascer vazios, com o esqueleto e um teste), `infra/`. Inclua `tsconfig` base estrito, Biome, Vitest, scripts raiz (`dev`, `build`, `test`, `lint`, `typecheck`), versões fixadas e `.gitignore` (`node_modules`, `dist`, `.env*`, `*.tfvars`, `.terraform/`, `.playwright-mcp/`).
2. **Servidor esqueleto:** Fastify servindo o SPA estático e `/healthz`; Drizzle com migrações; tabelas `users`, `sessions` (de login) e `allowed_emails` (whitelist); `openid-client` com Google OIDC, PKCE, checagem de `email_verified` e da whitelist; sessão em cookie `HttpOnly`, `Secure`, `SameSite=Lax`; rota "quem sou eu"; logout. Como o dono gerencia a whitelist sem os e-mails irem para o repo (ex.: um script CLI que lê de variável de ambiente ou do Secret Manager e grava no banco).
3. **Banco na VM:** como a VM roda o Postgres (ex.: Container-Optimized OS ou Debian com Docker), disco, sem IP externo, acesso só pela rede privada, firewall mínimo (incluindo SSH via IAP para o dono), como a VM baixa a imagem do Postgres **sem IP externo e sem Cloud NAT** se possível (ex.: Private Google Access + repositório remoto do Artifact Registry espelhando o Docker Hub; se não der, justifique o NAT e o custo dele), `resource_policy` de snapshot diário com retenção, `pg_dump` diário para um bucket com lifecycle, e como a senha do banco vai para o Secret Manager.
4. **Cloud Run:** um serviço, `max-instances=1`, `min-instances=0`, timeout de 3600 s, afinidade de sessão, Direct VPC egress (só faixas privadas) para chegar na VM, segredos montados do Secret Manager, service account própria com privilégio mínimo, `google_cloud_run_domain_mapping` para `searud.vhmac.com`, e o acesso público.
5. **Terraform:** bootstrap do bucket de estado (o ovo e a galinha: documentar o passo manual ou o script), organização em arquivos ou módulos simples, `google_project_service`, Artifact Registry com política de limpeza, Secret Manager, WIF (pool + provider GitHub com `attribute_condition` restrita ao repositório `euvhmac/searud` e à `refs/heads/main`), service account de deploy com papéis mínimos, `import` do alerta de orçamento, outputs. O `terraform apply` da S0 é **local, pelo dono**; o CI roda só `fmt` e `validate`.
6. **Passos manuais do dono**, explícitos: tela de consentimento OAuth + criar o OAuth client do Google no console (o Terraform não cria OAuth client comum) e gravar o segredo no Secret Manager; criar o repo e configurar rulesets da `main` (PR obrigatório, checks obrigatórios, sem force push), secret scanning com push protection e Dependabot; primeiro `terraform apply`.
7. **CI/CD (GitHub Actions):**
   - `ci.yml` em `pull_request`: install com cache, lint, typecheck, test, build, `terraform fmt -check` e `validate`;
   - `codeql.yml`, `dependency-review.yml`, `dependabot.yml`;
   - `deploy.yml` em `push` na `main`: autenticar por WIF, build e push da imagem, rodar migrações, deploy no Cloud Run, com **trava de sessão ao vivo** (na S0 não existem sessões: defina o contrato, ex. um endpoint `/internal/live-sessions` que responde vazio, e o passo do workflow que aborta se houver sessão ao vivo);
   - regras duras: nunca `pull_request_target` com checkout do PR; actions fixadas por SHA; `permissions` mínimas por job; GitHub Environment `production` para o deploy.
   - Como as migrações rodam com segurança (ex.: Cloud Run Job ou passo antes do deploy) e o que acontece se falharem.
8. **Arquivos do repo:** `CODEOWNERS` (`.github/` e `infra/` exigem o dono), template de PR, `README.md` mínimo apontando para `docs/visao.md`, `CONTRIBUTING.md` curto, ADRs iniciais em `docs/adr/` (liste os títulos e o conteúdo resumido de cada um: stack, tempo real próprio, Postgres na VM, WIF, memória como cache).
9. **Custos** esperados da S0, item a item, e o que pode gerar cobrança inesperada.
10. **Critérios de aceite da S0** (do roadmap): o dono e um amigo logam em `https://searud.vhmac.com`; um e-mail fora da whitelist é barrado; um PR de teste de um amigo passa nos gates; o merge publica sozinho; derrubar a revisão e subir de novo não quebra nada.
11. **Riscos e pontos a validar** antes de executar, para o dono decidir.

## O que a tarefas.md deve cobrir
- 10 a 20 tarefas, em ordem, cada uma do tamanho de **um PR revisável** (ou de um passo manual).
- Para cada tarefa: id (`S0-01`…), título, objetivo, arquivos/recursos, dependências, critério de pronto, e a marca **[manual]** quando o dono precisa agir.
- Indicar quais tarefas podem rodar em paralelo por agentes diferentes.

## Critérios de aceite deste pacote
- Nenhuma escolha contradiz a `stack.md` ou a fundação; quando a spec precisar decidir algo que os logs não decidem, a escolha fica marcada como **"decisão proposta"**, com justificativa curta.
- Nenhum ID de faturamento ou de organização, nem e-mail, aparece nos arquivos.
- Um agente consegue pegar a tarefa `S0-03`, por exemplo, e executar sem perguntar nada sobre arquitetura.

## Restrições
- Criar só `.specs/sprint-00/spec.md` e `.specs/sprint-00/tarefas.md`. Não editar outros arquivos.
- Não rodar comandos que alterem estado (git, gh, gcloud, terraform, pnpm, npm). Leitura e pesquisa na web para confirmar detalhes de APIs (ex.: Direct VPC egress, domain mapping, attribute_condition do WIF, repositório remoto do Artifact Registry) são bem-vindas: cite os links.

## Relatório final do agente
Caminhos, contagem de linhas, a lista das **decisões propostas** (as que os logs não cobriam) e os riscos que o dono precisa validar.
