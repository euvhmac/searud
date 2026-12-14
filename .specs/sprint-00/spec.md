# Spec da S0 · Fundação técnica
Status: **proposta para aprovação do dono** (fundação D18: nenhum agente executa sem spec aprovada) · Atualizado em: 2026-12-12 · Origem: `.specs/planejamento/p5-spec-s0.md`

Tarefas: `.specs/sprint-00/tarefas.md`. Fontes lidas por completo: `.specs/fundacao/stack.md`, `.specs/fundacao/grill.md` (D1–D18), `.specs/roadmap.md`, `.specs/produto/grill.md` e `AGENTS.md`.

## 0. Contexto e convenções

### 0.1 Objetivo e "pronto quando" (roadmap S0)
A S0 entrega a fundação técnica do Searud, marco **M1 · No ar**: URL pública, login Google com whitelist, PR de amigo passando nos gates e deploy automático com trava de sessão ao vivo. **Pronto quando:** o dono e um amigo logam em `https://searud.vhmac.com`; um e-mail fora da whitelist é barrado; um PR de teste de um amigo passa nos gates e o merge publica sozinho. Os critérios verificáveis estão na seção 10.

### 0.2 Convenções desta spec
- **Decisão proposta (DP-nn):** escolha que os logs não tomam. Cada uma tem justificativa curta aqui e está listada no Apêndice A. Ao aprovar a spec, o dono pode promovê-las a decisões em `.specs/fundacao/grill.md` (D19 em diante).
- **Versões** foram conferidas nos registros (npm, Docker Hub, GitHub, HashiCorp) em **2026-12-12**. Um agente que execute depois pode subir **patch/minor da mesma linha** se `pnpm install` recusar uma versão por `minimumReleaseAge`; troca de major exige decisão registrada.
- **SHAs de actions** da seção 7.9 foram resolvidos na API pública do GitHub na mesma data; o agente deve **reconferir** cada um (`gh api repos/<dono>/<repo>/git/ref/tags/<tag>`) antes de commitar.
- **Código, nomes de arquivos e identificadores em inglês; documentação em português do Brasil** com acentuação correta (D17). Commits em Conventional Commits, em inglês.
- Nenhum ID de faturamento, ID de organização ou e-mail de pessoa aparece nesta spec nem pode aparecer no repo: eles vivem em `infra/terraform.tfvars` (ignorado pelo git) e no Secret Manager.

### 0.3 Fora do escopo da S0
Tabelas e protocolo de tempo real da sessão de jogo (S2), PixiJS e mapa (S5), design system (I2) e telas (S1), motor de regras (S3), IA, bucket de assets, Playwright, fast-check, Zustand, Turborepo, ambiente de homologação (só existe `rpg-mesa-prod`; DP-40), monitoramento e alertas além do alerta de orçamento, Cloud Armor/CDN/load balancer, `terraform plan/apply` dentro do CI. O `packages/rules` e o `packages/vision` nascem só com esqueleto e um teste (DP-17).

### 0.4 Fatos do ambiente (usados como estão)
| Fato | Valor |
|---|---|
| Projeto GCP | `rpg-mesa-prod` (exibição "RPG Mesa"), faturamento ligado, região `us-central1` |
| Alerta de orçamento | R$ 150/mês (50%, 90%, 100% e previsão de 100%), criado por `gcloud`; **será importado** no Terraform |
| APIs já ativas | Cloud Run, Site Verification, Billing Budgets, Cloud Billing; as demais o Terraform ativa |
| Org | proíbe chave de service account (só WIF) e exige acesso uniforme em buckets |
| Domínio | `searud.vhmac.com` já tem CNAME para `ghs.googlehosted.com`; `vhmac.com` já é verificado no Google; falta o `google_cloud_run_domain_mapping` |
| VM grátis | e2-micro Always Free livre para o Searud; grátis só em `us-central1`/`us-west1`/`us-east1`, disco `pd-standard`, 30 GB por conta (10 GB já são da VM parada `chatbot-db`), logo **Searud ≤ 20 GB** |
| Repo | `searud`, público, conta GitHub `euvhmac`; `gh` autenticado |
| Dono | aplica o Terraform **localmente** (Windows, Git Bash); CI só roda `fmt` e `validate` |

### 0.5 Decisões herdadas e como a S0 as cumpre
| Origem | Decisão | Onde a S0 cumpre |
|---|---|---|
| D3 | Login Google + whitelist de e-mails | seção 2.4 e 2.5 |
| D4 | Repo público; amigos contribuem por PR | seções 7.7 e 8 |
| D5, D12 | GCP, Terraform com estado no GCS | seção 5 |
| D6 | Gate vermelho bloqueia o PR | seções 7.1 a 7.3 e rulesets (7.7) |
| D7 | Merge na `main` publica; tudo em GitHub Actions + GCP | seção 7.4 |
| D8, D9 | Sem over-engineering; single-tenant | seção 0.3 (nada de staging, NAT, balanceador) |
| D13 | Stack v2 aprovada | seção 1.2 (versões da `stack.md`) |
| D14 | Projeto `rpg-mesa-prod` + alerta de orçamento importado | seções 5.1 a 5.4 e 5.9 |
| D15 | Opção B: Postgres 17 em Docker na e2-micro, `us-central1` | seção 3 |
| D16 | `searud.vhmac.com` por domain mapping | seção 4.6 |
| D17, D18 | Idioma; plano → spec → agente | convenções acima |
| stack, princípio 1 | Memória é cache; persistir antes de transmitir | ADR 0005; na S0 sessões de login vivem no Postgres, nada só em memória |
| stack, princípio 2 | Sem deploy durante sessão ao vivo | seção 7.5 (trava) |

**Pendências dos logs que a S0 fecha como decisão proposta:** regras de PR (1 aprovação, `CODEOWNERS`; DP-31 e DP-32) e quem administra a whitelist (na S0 só o dono, por CLI; DP-23; a UI/convites é decisão da S1).

### 0.6 Arquitetura
```text
                          GitHub  euvhmac/searud (público)
        PR ───► ci · codeql · dependency-review          main ───► deploy.yml (Environment production)
                                                                      │ OIDC → WIF (sem chave)
                                                                      ▼
 Navegador ──HTTPS/WSS──► searud.vhmac.com ──► Cloud Run service `searud` (min 0 · max 1 · 3600 s)
 (dono e amigos)          (domain mapping)           │  Direct VPC egress (só faixas privadas)
                                                     ▼
                           VPC `searud`  ·  sub-rede `searud-run` 10.20.1.0/26
                                                     │  tcp:5432 (firewall: só essa sub-rede)
                                                     ▼
                           sub-rede `searud-db` 10.20.0.0/28 (Private Google Access)
                           VM `searud-db` e2-micro COS · sem IP externo · sem NAT
                             ├─ Postgres 17 (container) ─ disco `searud-db-data` 10 GB
                             ├─ snapshot diário 08:00 UTC (7 dias)
                             └─ pg_dump diário 07:00 UTC ─► gs://rpg-mesa-prod-backups/pg/ (30 dias)

 Cloud Run Job `searud-job` (migrate · whitelist sync): mesma imagem, mesma rede
 Secret Manager: searud-db-password · searud-cookie-secret · searud-oauth-client-secret · searud-allowed-emails
 Artifact Registry: `searud` (imagens do app) · `dockerhub` (espelho remoto: a VM puxa o Postgres daqui)
```

### 0.7 Nomes dos recursos (usar exatamente estes)
| Recurso | Nome |
|---|---|
| Projeto · região · zona | `rpg-mesa-prod` · `us-central1` · `us-central1-a` (DP-01) |
| Bucket de estado (fora do Terraform) | `rpg-mesa-prod-tfstate` |
| Bucket de backups | `rpg-mesa-prod-backups` |
| VPC · sub-redes | `searud` · `searud-db` (`10.20.0.0/28`, PGA ligado) e `searud-run` (`10.20.1.0/26`) |
| IP interno da VM | `searud-db-ip` = `10.20.0.10` |
| Firewall | `searud-allow-iap-ssh`, `searud-allow-run-to-db` |
| VM · tag de rede | `searud-db` · `searud-db` |
| Discos | `searud-db` (boot, 10 GB) · `searud-db-data` (dados, 10 GB, `device_name = searud-data`) |
| Política de snapshot | `searud-db-daily` |
| Artifact Registry | `searud` (app, `DOCKER`) · `dockerhub` (`REMOTE_REPOSITORY`) |
| Imagem do app | `us-central1-docker.pkg.dev/rpg-mesa-prod/searud/app:<git sha>` |
| Cloud Run | serviço `searud` · job `searud-job` |
| Segredos | `searud-db-password`, `searud-cookie-secret`, `searud-oauth-client-secret`, `searud-allowed-emails` |
| Service accounts | `searud-run`, `searud-job`, `searud-db`, `searud-deploy` |
| WIF | pool `searud-github` · provider `github-actions` |
| GitHub | Environment `production`; variáveis `GCP_PROJECT_ID`, `GCP_REGION`, `WIF_PROVIDER`, `DEPLOY_SA_EMAIL`, `PUBLIC_URL`; variável de repositório `DEPLOY_ENABLED` |

---

## 1. Estrutura do monorepo

### 1.1 Árvore (criada ao longo das tarefas; entre colchetes, a tarefa)
```text
.
├── .github/
│   ├── CODEOWNERS                    [S0-04]
│   ├── dependabot.yml                [S0-05]
│   ├── pull_request_template.md      [S0-04]
│   ├── rulesets/                     [S0-11]  main-integrity.json · main-review.json
│   ├── scripts/                      check-no-sensitive.sh [S0-03] · apply-settings.sh [S0-11] · live-gate.sh [S0-17]
│   └── workflows/                    ci.yml [S0-03] · codeql.yml, dependency-review.yml [S0-05] · deploy.yml [S0-17]
├── .specs/  docs/  .claude/  AGENTS.md  CLAUDE.md         (importados em S0-01)
├── apps/
│   ├── server/   package.json · tsconfig.json · vitest.config.ts · drizzle.config.ts · drizzle/ · scripts/build.mjs · src/   [S0-02, S0-12 a S0-14]
│   └── web/      package.json · tsconfig.json · vite.config.ts · vitest.config.ts · index.html · src/                          [S0-02, S0-15]
├── packages/
│   ├── shared/   contratos HTTP/WS (Zod)        [S0-02]
│   ├── rules/    esqueleto + 1 teste            [S0-02]
│   └── vision/   esqueleto + 1 teste            [S0-02]
├── infra/        *.tf · cloud-init/ · scripts/ · terraform.tfvars.example · .terraform.lock.hcl   [S0-06 a S0-10]
├── docs/         visao.md · adr/ [S0-04] · runbooks/ (cada tarefa cria o seu)
├── .dockerignore · Dockerfile   [S0-16]      docker-compose.yml · .env.example   [S0-02]
├── .gitattributes · .gitignore [S0-01] · .nvmrc · biome.jsonc · package.json · pnpm-workspace.yaml · tsconfig.base.json · vitest.config.ts   [S0-02]
├── CONTRIBUTING.md · README.md   [S0-04]
```

### 1.2 Versões fixadas (exatas; `saveExact: true`)
Conferidas em 2026-12-12. Onde a versão mais nova tinha menos de 3 dias, ficou a anterior (por causa do `minimumReleaseAge`, DP-20).

| Peça | Versão | Nota |
|---|---|---|
| Node | **26.15.0** (`.nvmrc`; `engines`: `>=26.15.0 <27`) | LTS ativo desde out/2026; o 24 está em manutenção (fundação D19, resolve o R14) |
| pnpm | **12.29.0** (`packageManager`) | sem Turborepo |
| TypeScript | **7.0.2** | DP-18: se alguma ferramenta quebrar por falta da API programática, fixar `6.0.3` e registrar |
| `@types/node` | 26.6.12 | acompanha o Node 26 |
| Biome | 2.6.10 | `stack.md`: 2.6 (a 2.6.11 saiu hoje) |
| Vitest | 5.1.2 | `projects` na raiz |
| Vite | 8.4.2 · `@vitejs/plugin-react` 6.3.1 | |
| React · React DOM | 19.3.1 · `@types/react` 19.3.3 · `@types/react-dom` 19.3.0 | |
| TanStack Router | `@tanstack/react-router` 1.171.0 · `@tanstack/router-plugin` 1.170.1 | |
| Zod | 4.6.7 | `stack.md`: 4.6 |
| Fastify | 5.12.8 · `@fastify/websocket` 11.3.8 · `@fastify/static` 11.0.0 · `@fastify/cookie` 11.1.5 · `@fastify/helmet` 13.2.1 · `@fastify/rate-limit` 11.3.0 | a 5.12.9 tem 1 dia |
| Drizzle | `drizzle-orm` 0.45.4 · `drizzle-kit` 0.31.11 | `stack.md`: 0.45 fixado |
| Postgres (cliente) | `pg` 8.23.1 · `@types/pg` 8.23.1 | |
| Auth | `openid-client` 6.9.1 · `jose` 6.3.1 | `stack.md`: 6.9 |
| Logs | `pino` 10.4.0 | |
| Build do servidor | `esbuild` 0.28.2 · `tsx` 4.23.15 | DP-17 |
| Testes de UI | `happy-dom` 21.0.4 · `@testing-library/react` 16.3.3 · `@testing-library/dom` 10.4.2 | DP-21 |
| Postgres (servidor) | imagem `postgres:17.12-trixie` (digest `sha256:97fb53376be3e4fb1a8a61421daa69dcc3bf2fa39bda3259f5245f9a455af1a9`) | 17.12 é a última 17.x |
| Imagem base do app | `node:26.15.0-trixie-slim@sha256:d1bc497dd8ceb2b022365a924f667bca16d1cfe64079911ede70f426a8346818` | fixada por digest |
| Terraform | CLI 1.17.3 no CI; `required_version = ">= 1.11.0"` (atributos write-only) | |
| Providers | `hashicorp/google` `~> 8.12` (lock em 8.12.0) · `hashicorp/random` `~> 3.9` (3.9.1) | |

### 1.3 Arquivos de raiz

`package.json`:
```json
{
  "name": "searud",
  "private": true,
  "type": "module",
  "packageManager": "pnpm@12.29.0",
  "engines": { "node": ">=26.15.0 <27" },
  "scripts": {
    "dev": "pnpm --parallel --filter \"./apps/*\" run dev",
    "build": "pnpm -r run build",
    "test": "vitest run",
    "test:watch": "vitest",
    "lint": "biome check .",
    "lint:fix": "biome check --write .",
    "typecheck": "pnpm -r run typecheck",
    "check": "pnpm lint && pnpm typecheck && pnpm test && pnpm build",
    "db:up": "docker compose up -d db",
    "db:down": "docker compose down"
  },
  "devDependencies": {
    "@biomejs/biome": "2.6.10",
    "@types/node": "26.6.12",
    "typescript": "7.0.2",
    "vite": "8.4.2",
    "vitest": "5.1.2"
  }
}
```
Contrato dos scripts raiz: `pnpm dev` sobe Vite (5173) e o servidor (8080); `pnpm build` gera `apps/web/dist` e `apps/server/dist`; `pnpm test` roda todos os projetos Vitest; `pnpm lint`, `pnpm typecheck` e `pnpm check` como acima. A flag `--parallel` e a sintaxe de `--filter` devem ser conferidas com `pnpm --help` no pnpm 12; manter o efeito, ajustar a sintaxe.

`pnpm-workspace.yaml` (no pnpm 12 as configurações moram aqui, não em `.npmrc` nem em `package.json#pnpm`; fonte: https://pnpm.io/settings):
```yaml
packages:
  - apps/*
  - packages/*

saveExact: true            # exact versions in package.json (DP-20)
minimumReleaseAge: 4320    # minutes: refuse versions published < 3 days ago (supply chain)
strictDepBuilds: true      # fail on unreviewed postinstall scripts (ERR_PNPM_IGNORED_BUILDS)
blockExoticSubdeps: true   # no git/tarball transitive deps
allowBuilds:
  esbuild: true            # only package allowed to run a build script; add others with a PR comment
```
`.nvmrc`: `26.15.0`. Um `.npmrc` só aparece se houver registry privado (não há).

### 1.4 TypeScript estrito
`tsconfig.base.json` (compatível com TS 6.0 e 7.0; sem `baseUrl`, sem `moduleResolution: node`, sem `target: es5`, e `types` explícito porque o TS 7 muda o padrão para `[]`; fonte: https://devblogs.microsoft.com/typescript/announcing-typescript-7.0/):
```json
{
  "compilerOptions": {
    "target": "ES2023",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "moduleDetection": "force",
    "lib": ["ES2023"],
    "types": [],
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "noImplicitOverride": true,
    "noImplicitReturns": true,
    "noFallthroughCasesInSwitch": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "verbatimModuleSyntax": true,
    "isolatedModules": true,
    "erasableSyntaxOnly": true,
    "resolveJsonModule": true,
    "skipLibCheck": true,
    "noEmit": true
  }
}
```
Cada pacote tem `tsconfig.json` próprio com `"extends": "../../tsconfig.base.json"`:
- `apps/server`: `"types": ["node"]`, `"include": ["src", "scripts", "drizzle.config.ts", "vitest.config.ts"]`.
- `apps/web`: `"lib": ["ES2023", "DOM", "DOM.Iterable"]`, `"jsx": "react-jsx"`, `"types": ["vite/client"]`, `"include": ["src", "vite.config.ts", "vitest.config.ts"]`.
- `packages/*`: `"include": ["src"]`.

Pacotes internos são **"just-in-time"**: `exports` aponta para `./src/index.ts`, sem etapa de build; Vite, Vitest, `tsx` e esbuild compilam a fonte. Se o `tsc` acusar TS6059 (arquivo fora de `rootDir`), definir `"rootDir": "../.."` no `tsconfig` do app e anotar no PR.

### 1.5 Biome (lint e formato)
`biome.jsonc` na raiz. O Biome fica **restrito a código**: não formata Markdown, YAML, HTML nem SQL (os docs em português não podem ser reescritos por ferramenta). Estilo: DP-19.
```jsonc
{
  "$schema": "./node_modules/@biomejs/biome/configuration_schema.json",
  "vcs": { "enabled": true, "clientKind": "git", "useIgnoreFile": true, "defaultBranch": "main" },
  "files": {
    "includes": [
      "apps/**", "packages/**", "*.{ts,mjs,json,jsonc}", ".github/**/*.json",
      "!**/dist", "!**/coverage", "!**/routeTree.gen.ts", "!**/drizzle",
      "!**/*.html", "!**/*.md", "!**/*.{yml,yaml}", "!**/*.sql"
    ]
  },
  "formatter": { "enabled": true, "indentStyle": "space", "indentWidth": 2, "lineWidth": 100, "lineEnding": "lf" },
  "javascript": { "formatter": { "quoteStyle": "single", "semicolons": "always", "trailingCommas": "all" } },
  "linter": { "enabled": true, "rules": { "preset": "recommended" } },
  "assist": { "enabled": true, "actions": { "source": { "organizeImports": "on" } } }
}
```
Se o Biome 2.6.10 reclamar de alguma chave, rodar `pnpm exec biome migrate --write` e manter o efeito equivalente (o schema local manda; `rules.recommended` está obsoleto em favor de `rules.preset`). Fonte: https://biomejs.dev/reference/configuration/.

### 1.6 Vitest
`vitest.config.ts` na raiz (fonte: https://vitest.dev/guide/projects):
```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { projects: ['apps/*', 'packages/*'] },
});
```
- `apps/server/vitest.config.ts`: `defineProject({ test: { name: 'server', environment: 'node', include: ['src/**/*.test.ts'] } })`.
- `apps/web/vitest.config.ts`: `mergeConfig(viteConfig, defineProject({ test: { name: 'web', environment: 'happy-dom', include: ['src/**/*.test.{ts,tsx}'] } }))`.
- `packages/*` sem arquivo de config: cada pasta vira um projeto, ambiente `node`.
- **Testes de integração com banco** (`*.int.test.ts`, só no servidor) usam Postgres 17 real via `DATABASE_URL` (DP-21): no CI, um service container; local, `pnpm db:up`. Um helper `src/test/db.ts` cria **um banco novo por arquivo de teste** (`CREATE DATABASE searud_test_<uuid>`), roda as migrações nele e o remove no fim. Sem `DATABASE_URL` localmente, esses testes são pulados (`describe.skipIf`); **no CI (`process.env.CI`) a ausência da variável é uma falha** (um teste-guarda falha), para que "pulado" nunca vire "verde".

### 1.7 Pacotes
- **`@searud/shared`** (dependência: `zod`). `src/index.ts` exporta os contratos que ligam servidor e web, definidos já na S0-02 para que S0-12 a S0-15 corram em paralelo sem conflito: `HealthResponseSchema` (`{status:'ok', version}`), `ReadyResponseSchema` (`{status:'ready'}`), `MeResponseSchema` (`{user:{id: uuid, email, name|null}}`), `ApiErrorSchema` (`{error, message?}`), `AuthErrorCodeSchema` (`not_allowed | unverified_email | invalid_state | cancelled | oidc_error`), `LiveSessionsResponseSchema` (`{live: {id}[]}`), e `WsDiagnosticMessageSchema` (união discriminada por `type`: `hello {version}`, `ping`, `pong`). Teste: aceita exemplos válidos e rejeita inválidos.
- **`@searud/rules`** e **`@searud/vision`**: `src/index.ts` com `export const PACKAGE_NAME = '@searud/rules' as const;` (idem `vision`) e um teste que o importa, só para provar a fiação do workspace. O S3 e o S5 trocam o conteúdo; nenhuma API é prometida aqui.
- Os apps listam `@searud/*` em `devDependencies` (são embutidos no bundle do servidor e no build do web), nunca em `dependencies`.

### 1.8 Arquivos de higiene
`.gitignore` (S0-01):
```gitignore
node_modules/
dist/
coverage/
*.tsbuildinfo
.vite/
*.log

# environment (the example is committed)
.env
.env.*
!.env.example

# terraform
.terraform/
*.tfstate
*.tfstate.*
*.tfvars
*.tfvars.json
crash.log
override.tf
override.tf.json
*_override.tf
*.tfplan

# local tools
.playwright-mcp/
.claude/settings.local.json
.DS_Store
Thumbs.db
*.local.txt
```
`.terraform.lock.hcl` **é commitado** (com hashes `linux_amd64`, `windows_amd64`, `darwin_amd64`, `darwin_arm64`). `terraform.tfvars.example` não casa com `*.tfvars` e também é commitado.

`.gitattributes` (o dono usa Windows): `* text=auto eol=lf`, `*.sh text eol=lf`, `pnpm-lock.yaml linguist-generated`, e `binary` para imagens.

`.dockerignore`: `.git`, `.github`, `.specs`, `.claude`, `.playwright-mcp`, `docs`, `infra`, `**/node_modules`, `**/dist`, `coverage`, `.env*`, `*.md`.

### 1.9 Desenvolvimento local
- `docker-compose.yml`: serviço `db` com `postgres:17.12-trixie`, usuário/senha/banco `searud` (credenciais só de desenvolvimento), porta 5432, volume nomeado, `healthcheck` com `pg_isready`.
- `.env.example` (variáveis da seção 2.1, valores de desenvolvimento, e-mails apenas em `example.com`); o `.env` real é ignorado pelo git. Servidor e CLI carregam o arquivo com `node --env-file-if-exists=../../.env` (sem dependência `dotenv`).
- Vite em `localhost:5173` com proxy de `/api`, `/auth`, `/healthz` (HTTP) e `/ws` (WebSocket, `ws: true`) para `http://localhost:8080`. O servidor calcula o redirect do OAuth a partir de `PUBLIC_URL`, não do `Host`; em desenvolvimento `PUBLIC_URL=http://localhost:5173`.
- Para logar de verdade em desenvolvimento, o desenvolvedor coloca o **próprio** e-mail em `ALLOWED_EMAILS` no `.env` local e roda `pnpm --filter @searud/server job whitelist sync`. O e-mail real nunca vai para o git.

---

## 2. Servidor esqueleto (`apps/server`) e SPA mínimo (`apps/web`)

### 2.1 Configuração por variáveis de ambiente
Validada com Zod na subida (`src/config.ts`); falta ou valor inválido derruba o processo com uma mensagem que lista **só os nomes** das variáveis, nunca os valores.

| Variável | Produção (origem) | Desenvolvimento | Nota |
|---|---|---|---|
| `NODE_ENV` | Terraform | `development` | |
| `PORT` | injetada pelo Cloud Run (8080) | `8080` | |
| `PUBLIC_URL` | Terraform: `https://searud.vhmac.com` | `http://localhost:5173` | origem canônica; base do redirect OAuth, do `Origin` aceito e do host canônico |
| `APP_VERSION` | `ENV` da imagem = git sha | `dev` | devolvida em `/healthz` |
| `PUBLIC_DIR` | `/app/public` (Dockerfile) | vazio | vazio = não serve o SPA (o Vite serve) |
| `MIGRATIONS_DIR` | `/app/drizzle` | `./drizzle` | |
| `DATABASE_URL` | não usada | `postgres://searud:searud@localhost:5432/searud` | alternativa às partes abaixo |
| `DB_HOST` `DB_PORT` `DB_NAME` `DB_USER` | Terraform | n/a | em produção o app monta a conexão por **partes** (sem URL, sem escapar senha) |
| `DB_PASSWORD` | segredo `searud-db-password` | n/a | |
| `GOOGLE_CLIENT_ID` | Terraform (variável) | `.env` | não é segredo |
| `GOOGLE_CLIENT_SECRET` | segredo `searud-oauth-client-secret` | `.env` | |
| `COOKIE_SECRET` | segredo `searud-cookie-secret` | `.env` | ≥ 32 caracteres; assina só o cookie do fluxo OIDC |
| `DEPLOY_SA_EMAIL` | Terraform | opcional | autoriza `/internal/*`; ausente = rota responde 503 |
| `ALLOWED_EMAILS` | segredo `searud-allowed-emails` (só no job) | `.env` | usada só pela CLI |
| `LOG_LEVEL` | `info` | `debug` | |

**Dois conjuntos de variáveis (`config.ts` exporta dois carregadores):** `loadServerConfig()` exige todas as variáveis acima (a conexão com o banco por `DB_*` ou, só em desenvolvimento, por `DATABASE_URL`), menos `ALLOWED_EMAILS`; `loadJobConfig()`, usado por `job.ts` (migrações e CLI da whitelist), exige apenas `NODE_ENV`, `MIGRATIONS_DIR`, `LOG_LEVEL`, a conexão com o banco (`DB_*` + `DB_PASSWORD`, ou `DATABASE_URL` em desenvolvimento) e, só para os comandos `whitelist`, `ALLOWED_EMAILS`. O job **nunca** exige `GOOGLE_*`, `COOKIE_SECRET` nem `PUBLIC_URL`, porque o Cloud Run Job só recebe o que a 4.3 lista.

### 2.2 Layout de `apps/server/src`
```text
main.ts                 entry do serviço: config → buildApp → listen; SIGTERM → app.close() (limite 8 s)
job.ts                  entry da CLI (Cloud Run Job): migrate | whitelist sync|list
config.ts  logger.ts    env validado · pino com severidade do Cloud Logging
app.ts                  buildApp(deps): monta o Fastify com dependências injetadas (db, oidc, relógio, jwks) para testar sem rede
db/                     client.ts (Pool + drizzle) · schema.ts · migrate.ts
auth/                   oidc.ts · session.ts · routes.ts · origin.ts
whitelist/              parse.ts · repo.ts · cli.ts
internal/               live-sessions.ts (provedor + verificação do ID token)
ws/                     diagnostic.ts
http/                   health.ts · static.ts · security.ts (helmet, host canônico)
test/                   db.ts (banco por arquivo) · fakes
```
Registrar `@fastify/websocket` **antes** das rotas. Logger do Fastify = pino JSON com `severity` (trace/debug → `DEBUG`, info → `INFO`, warn → `WARNING`, error → `ERROR`, fatal → `CRITICAL`) e `messageKey: 'message'`; `redact` para `req.headers.cookie`, `req.headers.authorization` e `res.headers["set-cookie"]`; o serializador de requisição **não registra a query string** de `/auth/callback` (carrega `code` e `state`). E-mails só aparecem **mascarados** (`jo***@gm***.com`).

### 2.3 Superfície HTTP
| Método e caminho | Autenticação | Resposta |
|---|---|---|
| `GET /healthz` | nenhuma | `200 {status:'ok', version}` (vivo; não toca no banco) |
| `GET /readyz` | nenhuma | `200 {status:'ready'}` se `select 1` responde em até 3 s; senão `503` (usada como startup probe) |
| `GET /auth/login` | nenhuma | `302` para o Google; grava o cookie do fluxo OIDC |
| `GET /auth/callback` | cookie do fluxo OIDC | `302 /` (sucesso) ou `302 /?auth_error=<código>` |
| `POST /auth/logout` | cookie de sessão + `Origin` | `204`, apaga a sessão e o cookie |
| `GET /api/me` | cookie de sessão | `200 {user:{id,email,name}}` ou `401 {error:'unauthenticated'}` |
| `GET /ws` (upgrade) | cookie de sessão + `Origin` | canal de diagnóstico (2.9) |
| `GET /internal/live-sessions` | ID token do Google da SA de deploy | `200 {live: []}` (2.8) |
| `GET /*` | nenhuma | arquivos estáticos do SPA; fallback para `index.html` (2.7) |

Todos os corpos de resposta usam os schemas de `@searud/shared`. Rotas `/api`, `/auth`, `/internal` e `/ws` **nunca** caem no fallback do SPA (404 em JSON).

### 2.4 Login Google (OIDC, PKCE, `email_verified`, whitelist)
Biblioteca: `openid-client` v6 (API funcional; fonte: https://github.com/panva/openid-client). Escopos `openid email profile`; emissor `https://accounts.google.com`. `discovery` é memoizado de forma preguiçosa (se falhar, tenta de novo na próxima requisição). Ficam atrás de uma interface `OidcClient` (`buildLoginRedirect()` e `exchange(callbackUrl, pending)`) para os testes usarem um fake.

1. **`GET /auth/login`**: gera `state`, `nonce` e `code_verifier` (`randomState`, `randomNonce`, `randomPKCECodeVerifier`), grava `{state, nonce, codeVerifier}` no cookie **`__Host-searud_oidc`** (assinado com `COOKIE_SECRET`; `HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=600`), monta a URL com `redirect_uri = PUBLIC_URL + /auth/callback`, `code_challenge_method=S256`, `prompt=select_account` e responde `302`. `SameSite=Lax` é obrigatório: o retorno do Google é uma navegação cruzada de topo por GET.
2. **`GET /auth/callback`**: lê e **apaga** o cookie do fluxo; se `error=access_denied` → `?auth_error=cancelled`; se o cookie falta ou é inválido → `invalid_state`; troca o código com `authorizationCodeGrant(config, currentUrl, {pkceCodeVerifier, expectedState, expectedNonce})`, onde `currentUrl = new URL(request.raw.url, PUBLIC_URL)` (atrás do proxy o `Host` não é o público); falha na troca → `oidc_error` (detalhe só no log).
3. **Checagens, nesta ordem, antes de qualquer escrita:** `claims.email_verified === true` (senão `unverified_email`); e-mail normalizado (`trim` + minúsculas) **está em `allowed_emails`** (senão `not_allowed`, com log `auth.denied` e e-mail mascarado). Quem é barrado **não cria linha em `users` nem em `sessions`**.
4. **Sucesso:** upsert em `users` por `google_sub` (atualiza `email`, `name`, `last_login_at`); cria a sessão (2.6); remove sessões expiradas (limpeza oportunista, pois o Cloud Run não dá CPU entre requisições); grava o cookie e responde `302 /`.

**Sessão (DP-22):** token opaco de 32 bytes aleatórios em base64url; no banco fica só o **SHA-256 em hex** (um vazamento do banco não entrega sessões válidas); expiração **absoluta de 30 dias**, sem renovação deslizante; `last_seen_at` é atualizado no máximo a cada 10 minutos. Cookie **`__Host-searud_sid`** com `HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=2592000`, sem `Domain`. Em desenvolvimento, nomes sem o prefixo `__Host-` e sem `Secure` (Safari rejeita `Secure` em `http://localhost`). `secure` é fixo por `NODE_ENV`, nunca `'auto'`.

**Defesas em volta:**
- **CSRF:** `SameSite=Lax` + hook que, em métodos não seguros (`POST`, `PUT`, `PATCH`, `DELETE`), exige `Origin` igual à origem de `PUBLIC_URL`; sem `Origin` → `403`.
- **Limite de taxa:** `@fastify/rate-limit` em `/auth/*` (20 requisições/min por IP; armazenamento em memória basta com `max-instances = 1`).
- **Cabeçalhos:** `@fastify/helmet` com CSP `default-src 'self'; img-src 'self' data: blob:; style-src 'self'; script-src 'self'; connect-src 'self' <PUBLIC_URL em ws/wss>; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`; **HSTS sem `includeSubDomains` e sem `preload`**, porque `vhmac.com` hospeda outros subdomínios. Se algo legítimo quebrar na CSP, ajustar a CSP no PR com justificativa.
- **Proxy:** `trustProxy: 1` (um salto: o front-end do Google). Conferir na S0-19 que `request.ip` sai o IP do cliente e não o do Google.

### 2.5 Whitelist (D3) sem e-mails no repo (DP-23)
A lista vive em `allowed_emails` no banco; a **fonte de verdade operacional é o segredo `searud-allowed-emails`** (um e-mail por linha; linhas começadas por `#` são comentários). Quem administra, na S0: **só o dono**, por CLI; a interface e os convites são decisão da S1 (pendência do `produto/grill.md`).

CLI (`apps/server/src/job.ts`, executada no Cloud Run Job ou local com `pnpm --filter @searud/server job ...`):
- `migrate`: aplica as migrações (2.6).
- `whitelist sync [--prune] [--dry-run]`: lê `ALLOWED_EMAILS`, normaliza (minúsculas, `trim`, deduplica), valida o formato (`^[^@\s]+@[^@\s]+\.[^@\s]+$`; qualquer entrada inválida aborta com código 2 e os **números das linhas**, nunca o texto), insere os novos (`ON CONFLICT DO NOTHING`) e imprime só contagens (`added`, `existing`, `total`). Com `--prune`: remove os que saíram da lista e **revoga as sessões** dos usuários removidos; **recusa** (código 2) se a lista estiver vazia ou contiver só comentários. `--dry-run` calcula e imprime sem gravar.
- `whitelist list`: imprime a contagem e os e-mails **mascarados**.
- Códigos de saída: `0` ok, `1` falha de execução, `2` uso/entrada inválida.

Fluxo do dono (runbook `docs/runbooks/whitelist.md`, S0-14): (1) gravar nova versão do segredo a partir de um arquivo local ignorado pelo git (`*.local.txt`): `gcloud secrets versions add searud-allowed-emails --data-file=allowed.local.txt`; (2) `gcloud run jobs execute searud-job --region us-central1 --args=whitelist,sync,--prune --wait`; (3) destruir a versão anterior do segredo (cada versão ativa conta no preço do Secret Manager). O segredo é lido como `latest` no início da execução do job.

### 2.6 Banco, Drizzle e migrações
Cliente: `pg` (`Pool` com `max: 5`, `idleTimeoutMillis: 30000`, `connectionTimeoutMillis: 5000`, `keepAlive: true`) e `drizzle-orm/node-postgres`. **`pool.on('error')` registra e segue** (manutenção de rede do Direct VPC pode resetar conexões; o pool reabre sozinho). Sem TLS na S0 (DP-05).

`src/db/schema.ts` (nomes de tabela fixados pela spec; a tabela de login se chama `sessions` e as sessões de jogo futuras serão `game_sessions`, DP-24):
```ts
import { sql } from 'drizzle-orm';
import { check, index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  googleSub: text('google_sub').notNull().unique(),
  email: text('email').notNull(), // lowercased
  name: text('name'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
});

export const sessions = pgTable(
  'sessions',
  {
    id: text('id').primaryKey(), // hex SHA-256 of the cookie token, never the token itself
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('sessions_user_id_idx').on(t.userId), index('sessions_expires_at_idx').on(t.expiresAt)],
);

export const allowedEmails = pgTable(
  'allowed_emails',
  {
    email: text('email').primaryKey(), // lowercased
    addedAt: timestamp('added_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check('allowed_emails_lowercase', sql`${t.email} = lower(${t.email})`)],
);
```
`drizzle.config.ts`: `defineConfig({ dialect: 'postgresql', schema: './src/db/schema.ts', out: './drizzle' })` (sem `dbCredentials`: `generate` não precisa; a migração roda pelo código). Scripts do pacote: `db:generate` = `drizzle-kit generate --name init` na primeira vez e `drizzle-kit generate` depois. SQL e `meta/` gerados **são commitados**.

**Como as migrações rodam:** `migrate` usa `migrate()` do `drizzle-orm/node-postgres/migrator` com `migrationsFolder = MIGRATIONS_DIR`. A tabela de controle fica em `drizzle.__drizzle_migrations`. O Drizzle aplica **todas as migrações pendentes numa única transação** (tudo ou nada; fonte: `dialect.ts` do `drizzle-orm`) e **não usa advisory lock**, então dois `migrate` simultâneos são evitados pelo `concurrency` do deploy (7.4). Consequências: nada de `CREATE INDEX CONCURRENTLY` nem de comandos proibidos em transação; e **toda migração precisa ser compatível com a revisão anterior do app** (expandir → migrar → contrair; DP-29), porque o deploy aplica o esquema antes de trocar a revisão.

### 2.7 SPA estático, `/healthz` e host canônico
- `@fastify/static` com `root = PUBLIC_DIR`, `wildcard: false`; arquivos em `/assets/*` (nomes com hash do Vite) saem com `Cache-Control: public, max-age=31536000, immutable`; `index.html` com `no-cache`. Sem `PUBLIC_DIR` o plugin não é registrado.
- `setNotFoundHandler`: `GET` com `Accept: text/html`, fora dos prefixos reservados, devolve `index.html` com status 200; o resto, `404` em JSON.
- **Host canônico (DP-09):** o serviço também responde na URL `*.run.app`. Requisições para outro host que não o de `PUBLIC_URL` recebem `308` para a URL canônica, **exceto** `/healthz`, `/readyz` e `/internal/*` (o deploy e o smoke test usam a URL `run.app`). Isso evita o login começado num host e terminado em outro (cookie `__Host-` é por host).

### 2.8 Contrato da trava de sessão ao vivo (`/internal/live-sessions`, DP-25)
`GET /internal/live-sessions` com `Authorization: Bearer <ID token do Google>` responde `200 {"live": []}` na S0 (`Cache-Control: no-store`). O provedor é uma interface (`listLive(): Promise<{id: string}[]>`); na S0 devolve `[]`, e a S2 troca por uma implementação sobre o banco sem mudar o contrato nem o workflow.

Verificação do token (`jose`: `createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'))` + `jwtVerify`): emissor `https://accounts.google.com`, **`aud` = `PUBLIC_URL`**, `email === DEPLOY_SA_EMAIL` e `email_verified === true`. Sem token ou token inválido → `401`; token válido de outra identidade → `403`; `DEPLOY_SA_EMAIL` ausente → `503`. O JWKS é injetável nos testes (`createLocalJWKSet`). Tokens do Google duram 10 minutos no máximo, o que cobre o workflow.

### 2.9 Canal `/ws` de diagnóstico (DP-27)
Existe para provar cedo o caminho **domain mapping → Cloud Run → WebSocket** (risco R01) e a afinidade de sessão, **não é o protocolo da S2** e será substituído por ele. `GET /ws` com `{ websocket: true }`: no `preValidation`, exige `Origin` igual à origem pública e cookie de sessão válido (senão `401/403` antes do upgrade). Ao conectar envia `{"type":"hello","version":APP_VERSION}`; responde `ping` com `pong`; mensagens inválidas pelo Zod são ignoradas e logadas. **Heartbeat de 30 s** do cliente; o servidor fecha com código `4001` se não receber nada por 90 s. No máximo 5 sockets por usuário.

**Regra de custo (vale também para o protocolo da S2):** no Cloud Run com cobrança por requisição, **um WebSocket aberto mantém a instância ativa e cobrando**; uma aba esquecida que reconecta sem parar custaria da ordem de **US$ 45/mês** (seção 9). Portanto o cliente **fecha o socket e para de pingar quando a aba fica oculta por mais de 5 minutos**, e só reconecta quando a aba volta a ficar visível (`visibilitychange`), com backoff exponencial de 1 s a 30 s.

### 2.10 Build do servidor
`apps/server/scripts/build.mjs` (esbuild direto; DP-17). Os pacotes `@searud/*` são `devDependencies` e por isso entram no bundle; as dependências de runtime ficam externas e vêm do `node_modules` que o `pnpm deploy --prod` monta na imagem:
```js
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

await build({
  entryPoints: { main: 'src/main.ts', job: 'src/job.ts' },
  outdir: 'dist',
  outExtension: { '.js': '.mjs' },
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node24',
  sourcemap: true,
  external: Object.keys(pkg.dependencies ?? {}),
  logLevel: 'info',
});
```
`apps/server/package.json` declara `"files": ["dist", "drizzle"]` (o `pnpm deploy` copia só isso, mais o `package.json` e o `node_modules` de produção). Scripts de `apps/server/package.json`: `dev` = `tsx watch --env-file-if-exists=../../.env src/main.ts`; `build` = `node scripts/build.mjs`; `start` = `node dist/main.mjs`; `typecheck` = `tsc --noEmit`; `job` = `tsx --env-file-if-exists=../../.env src/job.ts`; `db:generate` = `drizzle-kit generate`. Dependências de runtime: `fastify`, `@fastify/websocket`, `@fastify/static`, `@fastify/cookie`, `@fastify/helmet`, `@fastify/rate-limit`, `drizzle-orm`, `pg`, `openid-client`, `jose`, `zod`, `pino`. Dev: `@searud/shared`, `drizzle-kit`, `esbuild`, `tsx`, `@types/pg`.

### 2.11 Testes mínimos exigidos
Vitest, sem rede (OIDC e JWKS são fakes injetados): configuração válida e inválida; normalização, máscara e *parse* de e-mails (comentários, vírgulas, quebras de linha, entradas inválidas); sessão (token único, hash de 64 hex, criação, expiração, revogação); rotas de login com fake OIDC (cookie, `302`, flags do cookie; barrado sem criar linhas; `email_verified=false`; estado inválido; `/api/me` 401 e 200; logout; `Origin` ausente → 403); CLI da whitelist (`sync`, deduplicação, `--prune` revogando sessões, recusa com lista vazia, `--dry-run`); `/internal/live-sessions` (401, 403, 200); `/ws` (sem cookie, `Origin` errado, `hello`, `ping/pong`, fechamento por heartbeat com timers falsos); `/healthz`, `/readyz` (503 com banco indisponível); SPA (fallback, 404 JSON, `308` do host); migrações (aplicam num banco novo e reaplicar é no-op).

### 2.12 SPA mínimo (`apps/web`, S0-15)
**Provisório (DP-28):** a UI da S0 é funcional e sem design; a cara de jogo (pele dark fantasy, animação) nasce na I2/S1. Só o necessário, em português:
- Vite com `tanstackRouter({ target: 'react', autoCodeSplitting: true })` **antes** de `react()` (fonte: https://tanstack.com/router/latest/docs/framework/react/installation/with-vite); rotas por arquivo em `src/routes` (`__root.tsx`, `index.tsx`); `src/routeTree.gen.ts` **commitado** e fora do Biome.
- `index.tsx` valida `?auth_error=` com Zod (`AuthErrorCodeSchema`): sem sessão mostra o título "Searud", um botão **"Entrar com Google"** que é um `<a href="/auth/login">`, e, se houver `auth_error`, uma mensagem (`not_allowed`: "Este e-mail não tem acesso. Peça ao dono do servidor para liberar."; `unverified_email`; `cancelled`; `invalid_state`; `oidc_error`). Com sessão mostra "Olá, {nome}", o indicador de conexão e **"Sair"** (`POST /auth/logout`).
- `src/lib/api.ts` (`fetchMe` com `MeResponseSchema`), `src/lib/ws.ts` (cliente do `/ws` com a regra de custo da 2.9) e um indicador "Conectado/Reconectando" que valida o WebSocket pela URL pública.
- Testes: botão de login renderiza o link; mensagem de erro por código; `fetchMe` mapeia 401 em "sem sessão"; lógica de visibilidade do `ws` como função pura.

---

## 3. Banco de dados na VM (D15, opção B)

### 3.1 Escolha do sistema operacional (DP-03)
**Container-Optimized OS (COS)** com Postgres 17 em contêiner Docker. Por quê: o COS já traz Docker e o `docker-credential-gcr`; o Debian com Docker exigiria `apt` e portanto internet de saída (IP externo ou Cloud NAT), justamente o que queremos evitar. A VM é `e2-micro` (Always Free), `us-central1-a`, **sem IP externo**, só alcançável pela rede privada e, para o dono, por **SSH via IAP**.

### 3.2 Rede (DP-02)
`infra/network.tf`. Sem Cloud NAT, sem conector Serverless VPC Access (evita o custo contínuo das instâncias do conector), sem rota extra: a rota padrão para a internet do VPC existe, mas sem IP externo a VM só alcança os serviços do Google pelo **Private Google Access** (fonte: https://docs.cloud.google.com/vpc/docs/configure-private-google-access; os "domínios padrão" cobrem `*.pkg.dev`, `gcr.io` e `*.googleapis.com` sem mexer em DNS).
```hcl
resource "google_compute_network" "searud" {
  name                    = "searud"
  auto_create_subnetworks = false
}

resource "google_compute_subnetwork" "db" {
  name                     = "searud-db"
  region                   = var.region
  network                  = google_compute_network.searud.id
  ip_cidr_range            = "10.20.0.0/28"
  private_ip_google_access = true # the DB VM has no external IP
}

resource "google_compute_subnetwork" "run" {
  name          = "searud-run"
  region        = var.region
  network       = google_compute_network.searud.id
  ip_cidr_range = "10.20.1.0/26" # Direct VPC egress needs /26 or larger (see 4.7)
}

resource "google_compute_address" "db" {
  name         = "searud-db-ip"
  region       = var.region
  subnetwork   = google_compute_subnetwork.db.id
  address_type = "INTERNAL"
  address      = "10.20.0.10"
}

resource "google_compute_firewall" "iap_ssh" {
  name          = "searud-allow-iap-ssh"
  network       = google_compute_network.searud.name
  direction     = "INGRESS"
  source_ranges = ["35.235.240.0/20"] # IAP TCP forwarding
  target_tags   = ["searud-db"]

  allow {
    protocol = "tcp"
    ports    = ["22"]
  }
}

resource "google_compute_firewall" "run_to_db" {
  name          = "searud-allow-run-to-db"
  network       = google_compute_network.searud.name
  direction     = "INGRESS"
  source_ranges = [google_compute_subnetwork.run.ip_cidr_range] # Cloud Run IPs are ephemeral: allow the subnet
  target_tags   = ["searud-db"]

  allow {
    protocol = "tcp"
    ports    = ["5432"]
  }
}
```
Redes personalizadas não trazem regras de entrada padrão, então tudo que não está acima é negado. **Etiquetas de rede não servem como alvo de entrada vindo do Cloud Run** (só de regras de saída), por isso a origem é o CIDR da sub-rede (fonte: https://docs.cloud.google.com/run/docs/configuring/vpc-direct-vpc). SSH exige as APIs `iap.googleapis.com` e `oslogin.googleapis.com` ativas; o dono (Owner do projeto) já tem os papéis necessários (fonte: https://docs.cloud.google.com/iap/docs/using-tcp-forwarding). Comando: `gcloud compute ssh searud-db --project rpg-mesa-prod --zone us-central1-a --tunnel-through-iap`.

### 3.3 A VM e os discos
`infra/database_vm.tf`. Disco de boot e disco de dados separados, **20 GB no total** (cabem nos 20 GB livres da faixa gratuita). O disco de dados é o que importa: tem `prevent_destroy` e é ele que recebe o snapshot.
```hcl
resource "google_compute_disk" "data" {
  name = "searud-db-data"
  zone = var.zone
  type = "pd-standard"
  size = 10

  lifecycle {
    prevent_destroy = true
  }
}

resource "google_compute_instance" "db" {
  name                      = "searud-db"
  zone                      = var.zone
  machine_type              = "e2-micro"
  tags                      = ["searud-db"]
  deletion_protection       = var.db_deletion_protection # default true
  allow_stopping_for_update = true

  boot_disk {
    initialize_params {
      image = "cos-cloud/cos-stable"
      size  = 10
      type  = "pd-standard"
    }
  }

  attached_disk {
    source      = google_compute_disk.data.id
    device_name = "searud-data" # appears as /dev/disk/by-id/google-searud-data
    mode        = "READ_WRITE"
  }

  network_interface {
    subnetwork = google_compute_subnetwork.db.id
    network_ip = google_compute_address.db.address
    # no access_config block: no external IP
  }

  service_account {
    email  = google_service_account.db.email
    scopes = ["cloud-platform"]
  }

  shielded_instance_config {
    enable_secure_boot          = true
    enable_vtpm                 = true
    enable_integrity_monitoring = true
  }

  scheduling {
    automatic_restart   = true
    on_host_maintenance = "MIGRATE"
    preemptible         = false # Always Free needs a standard (non-preemptible) VM
    provisioning_model  = "STANDARD"
  }

  metadata = {
    enable-oslogin         = "TRUE"
    block-project-ssh-keys = "TRUE"
    cos-update-strategy    = "update_disabled" # predictable: no surprise reboot during a session
    google-logging-enabled = "true"
    user-data              = local.db_cloud_init
  }

  lifecycle {
    ignore_changes = [boot_disk[0].initialize_params[0].image] # cos-stable moves; replace on purpose
  }

  depends_on = [google_artifact_registry_repository.dockerhub]
}
```
**Atualização do COS (DP-03):** desde o marco 117 a atualização automática vem desligada. Mantê-la desligada evita reinicializações no meio de uma sessão; em troca, o dono **recria a VM de tempos em tempos (a cada ~3 meses)**: `db_deletion_protection=false`, `terraform apply -replace=google_compute_instance.db`, voltar a `true`. O disco de dados sobrevive e o cloud-init remonta tudo (fonte: https://docs.cloud.google.com/container-optimized-os/docs/concepts/auto-update). O procedimento vai para o runbook `docs/runbooks/database.md`.

### 3.4 Como a VM baixa o Postgres sem IP externo e sem NAT (DP-04)
**Repositório remoto do Artifact Registry que espelha o Docker Hub** (fontes: https://docs.cloud.google.com/artifact-registry/docs/repositories/remote-repo e https://docs.cloud.google.com/artifact-registry/docs/repositories/create-dockerhub-remote-repository). A VM fala só com `us-central1-docker.pkg.dev` (alcançável por PGA); o AR busca do Docker Hub e guarda a cópia (que continua disponível se o Docker Hub cair).
```hcl
resource "google_artifact_registry_repository" "dockerhub" {
  location      = var.region
  repository_id = "dockerhub"
  format        = "DOCKER"
  mode          = "REMOTE_REPOSITORY"
  description   = "Docker Hub mirror: the DB VM pulls the Postgres image from here"

  remote_repository_config {
    description = "Docker Hub"
    docker_repository {
      public_repository = "DOCKER_HUB"
    }
  }
  # no cleanup policy here (DP-15): the cached image is the fallback if Docker Hub is down
}
```
Imagem usada: `${region}-docker.pkg.dev/${project}/dockerhub/library/postgres:17.12-trixie` (tag exata; o digest da seção 1.2 serve de conferência). **Pré-checagem obrigatória na S0-08** (a documentação do Google usa `busybox` sem `library/`; um guia de terceiros usa `library/nginx`; o prefixo correto para imagens oficiais não está documentado). Antes do `apply` da VM, o dono roda:
```bash
TOKEN="$(gcloud auth print-access-token)"
for path in library/postgres postgres; do
  code="$(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer ${TOKEN}" \
    -H 'Accept: application/vnd.oci.image.index.v1+json, application/vnd.docker.distribution.manifest.list.v2+json' \
    "https://us-central1-docker.pkg.dev/v2/rpg-mesa-prod/dockerhub/${path}/manifests/17.12-trixie")"
  echo "${path} -> ${code}"
done
```
O caminho que devolver `200` entra em `var.postgres_image` (a variável existe justamente para virar essa chave sem editar o cloud-init). O papel `roles/artifactregistry.reader` da SA `searud-db`, no repositório `dockerhub`, basta para o pull; **validar** que o primeiro pull (que dispara a busca no upstream) funciona com esse papel.

**Se não der, em ordem de preferência (todas documentadas no runbook):**
1. **Credencial do Docker Hub no espelho.** A cota anônima é de 100 pulls/6 h por IP, e o AR sai de IPs compartilhados do Google (fonte: https://docs.docker.com/docker-hub/usage/pulls/). Criar um token **somente leitura** numa conta gratuita, guardá-lo no Secret Manager (`searud-dockerhub-pat`, criado à mão) e acrescentar `upstream_credentials { username_password_credentials { username, password_secret_version } }` ao `remote_repository_config`, dando `secretAccessor` ao agente de serviço do Artifact Registry. Nunca voltar atrás para anônimo.
2. **Espelho manual único:** no computador do dono, `docker pull postgres:17.12-trixie`, `docker tag` e `docker push` para `us-central1-docker.pkg.dev/rpg-mesa-prod/searud/postgres:17.12-trixie`; apontar `var.postgres_image` para lá e dar `reader` à SA `searud-db` no repo `searud`.
3. **Cloud NAT temporário**, só para o primeiro pull: **~US$ 4,70/mês** (US$ 0,0014/h por VM + US$ 0,005/h do IP do NAT) mais US$ 0,045/GiB; criar, puxar, remover. Justificativa de ser o último recurso: quebra a regra "sem NAT" e cobra mesmo ocioso (fontes: https://cloud.google.com/nat/pricing e https://cloud.google.com/vpc/network-pricing).

### 3.5 cloud-init da VM
`infra/cloud-init/` guarda os scripts e unidades como **arquivos reais** (lintáveis com `shellcheck`); `infra/cloud-init/db.yaml.tftpl` só os embute com `indent()`, e `local.db_cloud_init = templatefile(...)` os passa como variáveis (assim o `$` do shell não precisa de escape). Modelo do COS (fontes: https://docs.cloud.google.com/container-optimized-os/docs/how-to/create-configure-instance, `.../run-container-instance` e `.../concepts/disks-and-filesystem`): o cloud-init **roda a cada boot** e `/etc` é volátil, então tudo é regravado a cada boot e os serviços são iniciados com `systemctl start` (o `systemctl enable` não persiste); `/etc` e `/mnt/disks` são executáveis, `/home`, `/var` e `/tmp` não.
```yaml
#cloud-config
write_files:
  - path: /etc/searud/env
    permissions: "0644"
    content: |
      ${indent(6, env_file)}
  - path: /etc/searud/mount-data-disk.sh
    permissions: "0755"
    content: |
      ${indent(6, mount_script)}
  # ...idem: fetch-db-password.sh, start-postgres.sh, pg-dump.sh (0755)
  # ...idem: /etc/systemd/system/searud-data-disk.service, searud-postgres.service,
  #          searud-pgdump.service, searud-pgdump.timer (0644)
runcmd:
  - systemctl daemon-reload
  - systemctl start searud-data-disk.service
  - systemctl start searud-postgres.service
  - systemctl start searud-pgdump.timer
```
`env_file` (gerado pelo Terraform, sem segredos):
```ini
PROJECT_ID=rpg-mesa-prod
REGISTRY_HOST=us-central1-docker.pkg.dev
POSTGRES_IMAGE=us-central1-docker.pkg.dev/rpg-mesa-prod/dockerhub/library/postgres:17.12-trixie
POSTGRES_USER=searud
POSTGRES_DB=searud
DB_SECRET_ID=searud-db-password
BACKUP_BUCKET=rpg-mesa-prod-backups
```
**`mount-data-disk.sh`** (formata **só se o disco não tiver sistema de arquivos**; o padrão `fsck || mkfs` da documentação foi evitado porque formataria um disco com erro recuperável):
```sh
#!/bin/sh
set -eu
DEV=/dev/disk/by-id/google-searud-data
MNT=/mnt/disks/data
if ! blkid "$DEV" >/dev/null 2>&1; then
  echo "no filesystem on $DEV: creating ext4"
  mkfs.ext4 -m 0 -E lazy_itable_init=0,lazy_journal_init=0,discard "$DEV"
fi
mkdir -p "$MNT"
mountpoint -q "$MNT" || mount -o discard,noatime,defaults "$DEV" "$MNT"
mkdir -p "$MNT/postgres" "$MNT/backups"
```
**`fetch-db-password.sh`** (lê o segredo com o token da SA da VM; só é chamado na **primeira inicialização**, ver `start-postgres.sh`):
```sh
#!/bin/sh
set -eu
. /etc/searud/env
META=http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token
TOKEN="$(curl -fsS -H 'Metadata-Flavor: Google' "$META" | sed -n 's/.*"access_token":"\([^"]*\)".*/\1/p')"
[ -n "$TOKEN" ] || { echo "no access token" >&2; exit 1; }
RESP="$(curl -fsS -H "Authorization: Bearer ${TOKEN}" \
  "https://secretmanager.googleapis.com/v1/projects/${PROJECT_ID}/secrets/${DB_SECRET_ID}/versions/latest:access")"
B64="$(printf '%s' "$RESP" | sed -n 's/.*"data": *"\([^"]*\)".*/\1/p')"
[ -n "$B64" ] || { echo "no secret payload" >&2; exit 1; }
umask 077
mkdir -p /run/searud
printf '%s' "$B64" | tr '_-' '/+' | base64 -d > /run/searud/db-password.tmp
chown 999:999 /run/searud/db-password.tmp   # uid of 'postgres' in the Debian-based image
mv /run/searud/db-password.tmp /run/searud/db-password
```
Fontes das APIs usadas: token do servidor de metadados (https://docs.cloud.google.com/compute/docs/access/authenticate-workloads) e `versions.access` (https://docs.cloud.google.com/secret-manager/docs/access-secret-version). A senha é gerada só com letras e dígitos (`special = false`), então não precisa de escape em lugar nenhum.

**`start-postgres.sh`** (monta os argumentos; **só passa `POSTGRES_PASSWORD_FILE` quando o diretório de dados está vazio**, assim reinícios e reboots não dependem do Secret Manager):
```sh
#!/bin/sh
set -eu
. /etc/searud/env
DATA=/mnt/disks/data/postgres
set -- run --rm --name searud-postgres --shm-size=128m -p 5432:5432 \
  --log-driver json-file --log-opt max-size=10m --log-opt max-file=3 \
  -e POSTGRES_USER="$POSTGRES_USER" -e POSTGRES_DB="$POSTGRES_DB" \
  -e PGDATA=/var/lib/postgresql/data/pgdata \
  -v "$DATA":/var/lib/postgresql/data
if [ ! -s "$DATA/pgdata/PG_VERSION" ]; then
  /etc/searud/fetch-db-password.sh
  set -- "$@" -e POSTGRES_PASSWORD_FILE=/run/secrets/db_password \
    -v /run/searud/db-password:/run/secrets/db_password:ro
fi
exec /usr/bin/docker "$@" "$POSTGRES_IMAGE" \
  -c shared_buffers=128MB -c effective_cache_size=384MB -c work_mem=4MB \
  -c maintenance_work_mem=32MB -c max_connections=30 -c wal_compression=on \
  -c log_min_duration_statement=500 -c timezone=UTC -c log_timezone=UTC
```
Os parâmetros cabem em 1 GB de RAM com o COS e o Docker (R04). `synchronous_commit` fica no padrão (`on`): a regra "persistir antes de transmitir" depende de commit durável. O diretório de dados é um **subdiretório** do disco (`pgdata`), fora do `lost+found`. Postgres 17 usa `/var/lib/postgresql/data`; o 18 mudou o layout, então a troca de major é uma migração planejada por `pg_dump`/restore (ADR 0003).

**Unidades systemd** (em `/etc/systemd/system`, padrão da documentação do COS: `Wants=gcr-online.target`, `HOME=/home/cloudservice`, `docker-credential-gcr`):
```ini
# searud-data-disk.service
[Unit]
Description=Searud data disk (format if blank, then mount)
[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/etc/searud/mount-data-disk.sh

# searud-postgres.service
[Unit]
Description=Searud PostgreSQL 17 (container)
Requires=searud-data-disk.service
After=searud-data-disk.service gcr-online.target network-online.target
Wants=gcr-online.target network-online.target
[Service]
Environment="HOME=/home/cloudservice"
EnvironmentFile=/etc/searud/env
Restart=always
RestartSec=15
TimeoutStartSec=900
ExecStartPre=/usr/bin/docker-credential-gcr configure-docker --registries=${REGISTRY_HOST}
ExecStartPre=-/usr/bin/docker rm -f searud-postgres
ExecStart=/etc/searud/start-postgres.sh
ExecStop=/usr/bin/docker stop -t 60 searud-postgres

# searud-pgdump.service
[Unit]
Description=Searud daily pg_dump to GCS
Requires=searud-postgres.service
After=searud-postgres.service
[Service]
Type=oneshot
ExecStart=/etc/searud/pg-dump.sh

# searud-pgdump.timer
[Unit]
Description=Searud daily pg_dump timer
[Timer]
OnCalendar=*-*-* 07:00:00 UTC
Persistent=true
RandomizedDelaySec=300
Unit=searud-pgdump.service
[Install]
WantedBy=timers.target
```
`Restart=always` com `RestartSec=15` faz o serviço insistir sozinho se o primeiro pull falhar (por exemplo, 429 do Docker Hub).

### 3.6 Segredo da senha do banco
`searud-db-password` é gerado pelo Terraform como recurso **efêmero** + atributo **write-only** (a senha nunca vai para o state; ver 5.6) e lido (a) pela VM, só na inicialização do cluster, e (b) pelo serviço e pelo job do Cloud Run como `DB_PASSWORD`. A imagem cria o usuário `searud` (**superusuário**, papel único, DP-05) e o banco `searud`. **Rotação:** gerar nova senha → `ALTER ROLE searud PASSWORD '...'` no `psql` do contêiner → `gcloud secrets versions add searud-db-password` → forçar uma nova instância do Cloud Run (nova revisão). O recurso de versão do Terraform fica intocado (a versão 1 permanece; `latest` vira a nova). **Nunca destruir a versão 1 à mão sem rotacionar antes**: o Terraform recriaria a versão com um valor aleatório novo e `latest` ficaria diferente do banco.

### 3.7 Backups (D15: snapshots + `pg_dump` no GCS; DP-06)
`infra/backups.tf`. Dois mecanismos independentes.

**Snapshot diário do disco de dados** (política em `us-central1`, anexada ao **disco**, não à VM; `resource_policies` na instância recriaria a VM). `start_time` em UTC; o provedor documenta que ele cai nos 00/04/08/12/16/20 h (fontes: https://docs.cloud.google.com/compute/docs/disks/scheduled-snapshots e a página do recurso `google_compute_resource_policy`):
```hcl
resource "google_compute_resource_policy" "daily_snapshot" {
  name   = "searud-db-daily"
  region = var.region

  snapshot_schedule_policy {
    schedule {
      daily_schedule {
        days_in_cycle = 1
        start_time    = "08:00" # UTC = 05:00 in Brasilia
      }
    }
    retention_policy {
      max_retention_days    = 7
      on_source_disk_delete = "KEEP_AUTO_SNAPSHOTS"
    }
    snapshot_properties {
      storage_locations = [var.region]
      guest_flush       = false # COS has no guest flush; Postgres recovers from WAL
      labels            = { app = "searud" }
    }
  }
}

resource "google_compute_disk_resource_policy_attachment" "data" {
  name = google_compute_resource_policy.daily_snapshot.name
  disk = google_compute_disk.data.name
  zone = var.zone
}
```
**`pg_dump` diário para o bucket** (07:00 UTC, uma hora antes do snapshot). Bucket `rpg-mesa-prod-backups`:
```hcl
resource "google_storage_bucket" "backups" {
  name                        = "${var.project_id}-backups"
  location                    = "US-CENTRAL1"
  storage_class               = "STANDARD"
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"
  force_destroy               = false

  lifecycle_rule {
    action {
      type = "Delete"
    }
    condition {
      age = 30
    }
  }
}

resource "google_storage_bucket_iam_member" "db_backup_writer" {
  bucket = google_storage_bucket.backups.name
  role   = "roles/storage.objectCreator" # can create, cannot overwrite or delete
  member = "serviceAccount:${google_service_account.db.email}"
}
```
Objetos têm nomes únicos com data (`pg/searud-YYYYMMDDTHHMMSSZ.dump`), então `objectCreator` basta: sobrescrever exigiria `storage.objects.delete` (fonte: https://docs.cloud.google.com/storage/docs/uploading-objects). Uma VM comprometida **não consegue apagar nem trocar backups antigos**. Ficam 7 dias de *soft delete* padrão do bucket.

**`pg-dump.sh`** (o dump fica num arquivo temporário no disco de dados, é enviado pela API JSON com `uploadType=media`, e o arquivo é removido ao sair; usa só `docker`, `curl`, `sed` e `date`):
```sh
#!/bin/sh
set -eu
. /etc/searud/env
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT="/mnt/disks/data/backups/searud-${STAMP}.dump"
trap 'rm -f "$OUT"' EXIT
docker exec searud-postgres pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc > "$OUT"
[ -s "$OUT" ] || { echo "empty dump" >&2; exit 1; }
META=http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token
TOKEN="$(curl -fsS -H 'Metadata-Flavor: Google' "$META" | sed -n 's/.*"access_token":"\([^"]*\)".*/\1/p')"
[ -n "$TOKEN" ] || { echo "no access token" >&2; exit 1; }
curl -fsS --retry 3 --retry-delay 5 -X POST \
  -H "Authorization: Bearer ${TOKEN}" -H 'Content-Type: application/octet-stream' \
  --data-binary @"$OUT" \
  "https://storage.googleapis.com/upload/storage/v1/b/${BACKUP_BUCKET}/o?uploadType=media&name=pg%2Fsearud-${STAMP}.dump" > /dev/null
echo "backup ok: pg/searud-${STAMP}.dump ($(wc -c < "$OUT") bytes)"
```
**Plano B se o `curl`/`sed` não existirem no host do COS** (a documentação não lista as ferramentas; **validar na S0-08** com `command -v curl sed base64 date blkid mountpoint`): executar os mesmos scripts dentro de `docker run --rm --entrypoint sh gcr.io/google.com/cloudsdktool/google-cloud-cli:595.0.0-alpine -c '...'` (imagem de ~117 MiB compactada, com `curl`; puxada por `gcr.io` via PGA).

**RPO e restauração.** Perda máxima aceita na S0: **24 h** (o `pg_dump` diário) e, pelo snapshot, até o último dia. Antes do aceite (S0-19) o dono **testa a restauração**: baixar um `.dump` (`gcloud storage cp gs://rpg-mesa-prod-backups/pg/<arquivo> .`), copiá-lo para a VM (`gcloud compute scp --tunnel-through-iap`), criar um banco de teste e restaurar: `docker exec searud-postgres createdb -U searud searud_restore_test` e `docker exec -i searud-postgres pg_restore -U searud -d searud_restore_test < arquivo.dump`, conferir as tabelas e apagar o banco de teste. A restauração a partir de **snapshot** (criar disco do snapshot, trocar o disco de dados) também fica descrita no runbook. Falha silenciosa do backup é o risco R06; na S0 a checagem é manual (`gcloud storage ls gs://rpg-mesa-prod-backups/pg/` uma vez por mês).

### 3.8 Operação (runbook `docs/runbooks/database.md`, S0-08)
Acesso por IAP; `sudo docker exec -it searud-postgres psql -U searud -d searud`; logs: `sudo journalctl -u searud-postgres -n 200` e `sudo docker logs --tail 200 searud-postgres`; túnel local: `gcloud compute start-iap-tunnel searud-db 5432 --local-host-port=localhost:15432 --zone us-central1-a`; **depois de mudar o `user-data`** (cloud-init) pelo Terraform, reiniciar a VM (`gcloud compute instances reset searud-db --zone us-central1-a`) para o cloud-init rodar de novo; recriação do COS (3.3); rotação de senha (3.6); restauração (3.7).

---

## 4. Cloud Run

### 4.1 Recursos
Um **serviço** `searud` (o app) e um **job** `searud-job` (migrações e CLI da whitelist; DP-10), ambos com a mesma imagem e a mesma rede. Em `infra/cloud_run.tf`. Campos conferidos na documentação do provedor (https://registry.terraform.io/providers/hashicorp/google/latest/docs/resources/cloud_run_v2_service).

### 4.2 Serviço (DP-08, DP-11)
```hcl
locals {
  placeholder_image = "us-docker.pkg.dev/cloudrun/container/hello"
  public_url        = "https://${var.domain_name}"
}

resource "google_cloud_run_v2_service" "searud" {
  name                 = "searud"
  location             = var.region
  ingress              = "INGRESS_TRAFFIC_ALL"
  invoker_iam_disabled = true # public app; no IAM check on invoke (4.5)
  deletion_protection  = true

  template {
    service_account                  = google_service_account.run.email
    timeout                          = "3600s"
    session_affinity                 = true
    execution_environment            = "EXECUTION_ENVIRONMENT_GEN2"
    max_instance_request_concurrency = 80

    scaling {
      min_instance_count = 0
      max_instance_count = 1
    }

    vpc_access {
      egress = "PRIVATE_RANGES_ONLY"
      network_interfaces {
        network    = google_compute_network.searud.name
        subnetwork = google_compute_subnetwork.run.name
      }
    }

    containers {
      image = local.placeholder_image # the deploy workflow replaces it; see ignore_changes

      ports {
        container_port = 8080
      }

      resources {
        limits            = { cpu = "1", memory = "512Mi" }
        cpu_idle          = true # request-based billing
        startup_cpu_boost = true
      }

      dynamic "startup_probe" {
        for_each = var.enable_startup_probe ? [1] : []
        content {
          http_get {
            path = "/readyz"
            port = 8080
          }
          period_seconds    = 10
          timeout_seconds   = 5
          failure_threshold = 18 # up to 3 min: Direct VPC egress can take >= 1 min to come up
        }
      }

      env {
        name  = "NODE_ENV"
        value = "production"
      }
      # PUBLIC_URL, DB_HOST (= google_compute_address.db.address), DB_PORT, DB_NAME, DB_USER,
      # GOOGLE_CLIENT_ID (= var.google_oauth_client_id), DEPLOY_SA_EMAIL (= deploy SA email), LOG_LEVEL:
      # same shape as above, plain values.
      env {
        name = "DB_PASSWORD"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.db_password.secret_id
            version = "latest"
          }
        }
      }
      # GOOGLE_CLIENT_SECRET <- searud-oauth-client-secret, COOKIE_SECRET <- searud-cookie-secret
    }
  }

  traffic {
    type    = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST"
    percent = 100
  }

  lifecycle {
    ignore_changes = [template[0].containers[0].image, client, client_version]
  }

  depends_on = [google_secret_manager_secret_iam_member.readers]
}
```
Valores (DP-08): **1 vCPU e 512 MiB**, cobrança por requisição (`cpu_idle = true`), segunda geração, **`min = 0`, `max = 1`**, **`timeout = 3600s`** (máximo do Cloud Run), **afinidade de sessão** ligada. Fatos que o código da S2 deve respeitar (fontes: https://docs.cloud.google.com/run/docs/configuring/max-instances, https://docs.cloud.google.com/run/docs/triggering/websockets e https://docs.cloud.google.com/run/docs/configuring/session-affinity):
- `max = 1` **não é teto estrito**: o limite "pode ser excedido por um breve período"; durante um deploy duas revisões coexistem. O app tolera dois processos por instantes (princípio 1 da `stack.md`).
- O WebSocket é desconectado quando a requisição atinge `timeout` (até 60 min) e o cliente precisa reconectar; a afinidade de sessão é *best effort* (cookie de 30 dias).
- Instância ociosa é encerrada com **SIGTERM e ~10 s** de carência: o `main.ts` fecha o servidor no `SIGTERM`.
- **Só há probe de inicialização, sem probe de vida** (DP-08): `/readyz` consulta o banco e, com isso, exercita o Direct VPC de verdade; uma revisão que não alcança o banco **não recebe tráfego** e o deploy falha com a revisão antiga intacta. Probes de vida periódicos poderiam manter a instância acordada; sem necessidade na S0.
- O app não pode depender de CPU entre requisições (cobrança por requisição estrangula a CPU): nada de *timers* de negócio fora de requisições.

### 4.3 Job
```hcl
resource "google_cloud_run_v2_job" "searud" {
  name                = "searud-job"
  location            = var.region
  deletion_protection = true

  template {
    task_count  = 1
    parallelism = 1

    template {
      service_account = google_service_account.job.email
      timeout         = "600s"
      max_retries     = 0 # a failed migration must fail once, loudly (default is 3)

      vpc_access {
        egress = "PRIVATE_RANGES_ONLY"
        network_interfaces {
          network    = google_compute_network.searud.name
          subnetwork = google_compute_subnetwork.run.name
        }
      }

      containers {
        image   = local.placeholder_image
        command = ["node", "dist/job.mjs"]
        args    = ["migrate"]
        resources {
          limits = { cpu = "1", memory = "512Mi" }
        }
        # env: NODE_ENV, DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD (secret),
        #      ALLOWED_EMAILS (secret searud-allowed-emails)
      }
    }
  }

  lifecycle {
    ignore_changes = [template[0].template[0].containers[0].image, client, client_version]
  }
}
```
`gcloud run jobs execute searud-job --args=whitelist,sync,--prune --wait` reaproveita o mesmo job para a whitelist. Se `terraform plan` acusar diferenças só em metadados do `gcloud` (rótulos, anotações de cliente) depois do primeiro deploy, acrescentá-las ao `ignore_changes` e anotar no PR.

### 4.4 Service accounts e segredos (privilégio mínimo)
| Identidade | Papéis |
|---|---|
| `searud-run` (serviço) | `secretAccessor` em `db-password`, `cookie-secret`, `oauth-client-secret` (no segredo, não no projeto) |
| `searud-job` (job) | `secretAccessor` em `db-password`, `allowed-emails` |
| `searud-db` (VM) | `secretAccessor` em `db-password`; `artifactregistry.reader` no repo `dockerhub`; `storage.objectCreator` no bucket de backups; `logging.logWriter` e `monitoring.metricWriter` (projeto) |
| `searud-deploy` (GitHub) | ver 5.7 |

Segredos como **variáveis de ambiente** com `version = "latest"` (DP-07): resolvidos antes da subida da instância; a documentação recomenda fixar versão, mas `latest` evita um `apply` a cada rotação (aceito, segredos mudam raramente). **O Cloud Run não suporta segredos regionais do Secret Manager**: usar segredos globais com réplica *user-managed* em `us-central1`, nunca `google_secret_manager_regional_secret` (fonte: https://docs.cloud.google.com/run/docs/configuring/services/secrets). O agente de serviço do Cloud Run busca a imagem no Artifact Registry do mesmo projeto sem concessão extra.

### 4.5 Acesso público e a política da organização (DP-09)
> **Verificado em 2026-12-12 (revisão do Claude):** a org do dono **não** tem `iam.allowedPolicyMemberDomains`; as políticas ativas são `iam.disableServiceAccountKeyCreation`, `iam.disableServiceAccountKeyUpload`, `iam.automaticIamGrantsForDefaultServiceAccounts`, `storage.uniformBucketLevelAccess`, `compute.setNewProjectDefaultToZonalDNSOnly` e `compute.restrictProtocolForwardingCreationForTypes`. Conceder `allUsers` como invoker é permitido; `invoker_iam_disabled = true` continua válido, mas deixa de ser obrigatório. O risco R02 fica reduzido à checagem de `run.managed.requireInvokerIam` e do `principalSet` do WIF.

Orgs "seguras por padrão" aplicam `iam.allowedPolicyMemberDomains` (restrição de domínio), o que **bloqueia conceder `allUsers` como invoker** (fonte: https://docs.cloud.google.com/resource-manager/docs/secure-by-default-organizations). A saída documentada pelo Google é desligar a checagem de IAM do invoker: `invoker_iam_disabled = true` (fonte: https://docs.cloud.google.com/run/docs/authenticating/public). Consequência: **qualquer pessoa na internet chega ao app**; a proteção é o login da aplicação (cookie de sessão + whitelist). Rotas administrativas são protegidas pelo próprio app (`/internal/*` com ID token). Pré-checagem somente leitura: `gcloud org-policies describe run.managed.requireInvokerIam --effective --project rpg-mesa-prod`. Se a restrição estiver **imposta**, o Cloud Run recusa `invoker_iam_disabled = true` e o `apply` da S0-10 falha: nesse caso não há saída dentro desta spec e a decisão volta ao dono (R02).

### 4.6 Domínio `searud.vhmac.com` (D16)
```hcl
resource "google_cloud_run_domain_mapping" "searud" {
  location = var.region
  name     = var.domain_name # searud.vhmac.com

  metadata {
    namespace = var.project_id
  }

  spec {
    route_name = google_cloud_run_v2_service.searud.name
  }
}
```
O CNAME `searud → ghs.googlehosted.com` já existe na Hostinger; o domínio `vhmac.com` já está verificado. Pontos que o dono precisa saber (fonte: https://docs.cloud.google.com/run/docs/mapping-custom-domains e https://raw.githubusercontent.com/hashicorp/terraform-provider-google/main/website/docs/r/cloud_run_domain_mapping.html.markdown):
- **A verificação do domínio é por conta Google**: o `apply` precisa rodar com a mesma conta que verificou `vhmac.com`. Conferir antes, só leitura: `gcloud domains list-user-verified`.
- O certificado costuma sair em ~15 min e pode levar até 24 h; o recurso espera até 20 min na criação. O serviço precisa existir antes (o `route_name`).
- **Domain mapping está em Preview**, e a página oficial diz que, "devido a problemas de latência", **não é recomendado para produção** (a recomendação é um balanceador global). A D16 (firme) escolheu essa via; a S0 a usa e **mede**. O suporte a **WebSocket por esse caminho não é documentado**, por isso o canal `/ws` (2.9) e a verificação da seção 10. Plano B no R01.
- A URL `*.run.app` permanece habilitada: serve de rota alternativa de diagnóstico e é a que o workflow de deploy usa para o smoke test.

### 4.7 Direct VPC egress (fonte: https://docs.cloud.google.com/run/docs/configuring/vpc-direct-vpc)
- Sub-rede `/26` ou maior (aqui `10.20.1.0/26`), compartilhada pelo serviço e pelo job. O consumo de IPs é ~2× o número de instâncias e cada IP é retido por até 20 min depois que a instância some: cabe de sobra em 60 endereços.
- `egress = PRIVATE_RANGES_ONLY`: só o tráfego para faixas privadas (a VM do banco) passa pela VPC; o resto (Google OIDC, JWKS) sai pela rota padrão do Cloud Run.
- **A conexão de rede pode levar 1 minuto ou mais na subida** e manutenções de rede podem resetar conexões abertas: por isso o probe de inicialização testa o banco e o `pg` trata `error` do pool (2.6). O papel `roles/run.serviceAgent` do agente de serviço basta (mesmo projeto).

---

## 5. Terraform (D12)

### 5.1 Organização (DP-13, DP-16)
**Um único módulo raiz, arquivos planos por assunto**; sem módulos, workspaces nem ambientes (um projeto, um grupo; D8 e D9). Fontes dos recursos: documentação do provedor `hashicorp/google` (registry.terraform.io/providers/hashicorp/google).
```text
infra/
├── versions.tf            terraform{}, backend "gcs", required_providers
├── providers.tf           provider "google" e "random"
├── variables.tf           variáveis (sem IDs sensíveis nos defaults)
├── terraform.tfvars.example   comentado, valores falsos (o terraform.tfvars real é ignorado pelo git)
├── apis.tf                google_project_service
├── network.tf             VPC, sub-redes, firewall, IP interno (3.2)
├── artifact_registry.tf   repo `searud` (com limpeza) e `dockerhub` (remoto, 3.4)
├── secrets.tf             4 segredos, versões geradas, leitores
├── iam.tf                 4 service accounts e papéis
├── database_vm.tf         disco, VM, local.db_cloud_init (3.3)
├── backups.tf             snapshot e bucket de backup (3.7)
├── cloud_run.tf           serviço, job, domain mapping (4)
├── wif.tf                 pool, provider, vínculos
├── budget.tf              alerta de orçamento + import
├── outputs.tf
├── cloud-init/            db.yaml.tftpl · scripts/ · units/
└── scripts/bootstrap-state.sh
```
`versions.tf` (o bloco `backend` não aceita variáveis, então o nome do bucket de estado é literal; não é segredo):
```hcl
terraform {
  required_version = ">= 1.11.0" # write-only attributes need 1.11+

  required_providers {
    google = { source = "hashicorp/google", version = "~> 8.12" }
    random = { source = "hashicorp/random", version = "~> 3.9" }
  }

  backend "gcs" {
    bucket = "rpg-mesa-prod-tfstate"
    prefix = "terraform/state"
  }
}
```
`providers.tf`: `provider "google" { project = var.project_id, region = var.region, zone = var.zone, user_project_override = true, billing_project = var.project_id }`. O `user_project_override` é necessário para a API de orçamentos quando o `apply` usa credenciais de usuário (a conta precisa de `serviceusage.services.use`; o Owner já tem). Autenticação do dono: `gcloud auth application-default login` com a conta Google que é Owner **e** verificou o domínio.

### 5.2 O ovo e a galinha do estado (DP-14)
O bucket de estado precisa existir antes do `terraform init`, então **não é gerenciado pelo Terraform**: é criado por um script idempotente, `infra/scripts/bootstrap-state.sh`, rodado uma vez pelo dono (Git Bash no Windows; terminações de linha LF garantidas pelo `.gitattributes`).
```bash
#!/usr/bin/env bash
# Creates the Terraform state bucket. Idempotent. Needs gcloud authenticated as project Owner.
set -euo pipefail
PROJECT_ID="${PROJECT_ID:-rpg-mesa-prod}"
REGION="${REGION:-us-central1}"
BUCKET="${PROJECT_ID}-tfstate"

# APIs that Terraform itself needs before it can manage anything else.
gcloud services enable serviceusage.googleapis.com cloudresourcemanager.googleapis.com \
  iam.googleapis.com storage.googleapis.com --project "${PROJECT_ID}"

if gcloud storage buckets describe "gs://${BUCKET}" --project "${PROJECT_ID}" >/dev/null 2>&1; then
  echo "Bucket gs://${BUCKET} already exists."
else
  gcloud storage buckets create "gs://${BUCKET}" --project "${PROJECT_ID}" --location "${REGION}" \
    --default-storage-class STANDARD --uniform-bucket-level-access --public-access-prevention
fi

gcloud storage buckets update "gs://${BUCKET}" --versioning --project "${PROJECT_ID}"

LIFECYCLE="$(mktemp)"
cat > "${LIFECYCLE}" <<'JSON'
{"rule":[{"action":{"type":"Delete"},"condition":{"isLive":false,"numNewerVersions":20}}]}
JSON
gcloud storage buckets update "gs://${BUCKET}" --lifecycle-file="${LIFECYCLE}" --project "${PROJECT_ID}"
rm -f "${LIFECYCLE}"

echo "Next: cd infra && terraform init"
```
Acesso uniforme é obrigatório na org e já está ligado; versionamento mantém as últimas 20 versões do estado; o bloqueio de estado (*locking*) vem do próprio backend `gcs`.

### 5.3 Variáveis e `terraform.tfvars.example`
IDs de **faturamento** e de **organização nunca entram no repo**. O Terraform da S0 só precisa do ID de faturamento (o orçamento); **não existe variável de organização** porque nenhum recurso a usa (DP-14). Valores reais vão no `infra/terraform.tfvars`, ignorado pelo git.
```hcl
# infra/terraform.tfvars.example: copy to terraform.tfvars (git-ignored). Never commit real values.

# Billing account ID, format XXXXXX-XXXXXX-XXXXXX. See: gcloud billing accounts list
billing_account_id = "000000-000000-000000"

# Existing budget (created via gcloud). See: gcloud billing budgets list --billing-account=<ID>
budget_id           = "00000000-0000-0000-0000-000000000000"
budget_display_name = "same display name that `gcloud billing budgets describe` shows"

# Numeric GitHub repository ID (hardens the WIF condition against repo rename/recreate).
# See: gh api repos/euvhmac/searud --jq .id
github_repository_id = "000000000"

# OAuth client ID (not a secret). Empty until task S0-09 creates the client in the console.
google_oauth_client_id = ""

# Bootstrap: keep false until the first deploy (S0-18), then set true and apply again.
enable_startup_probe = false
```
`variables.tf` define também, com default público: `project_id = "rpg-mesa-prod"`, `region = "us-central1"`, `zone = "us-central1-a"`, `domain_name = "searud.vhmac.com"`, `github_owner = "euvhmac"`, `github_repo = "searud"`, `budget_amount_brl = 150`, `db_deletion_protection = true`, `postgres_image = null` (sobrescreve a imagem da 3.4). `enable_startup_probe` tem default **`true`** (estado final); o `.tfvars.example` o desliga só para o bootstrap, de modo que esquecer de mudar falha alto no primeiro `apply` em vez de silenciosamente deixar a produção sem probe.

### 5.4 APIs (`google_project_service`)
```hcl
locals {
  required_apis = [
    "serviceusage.googleapis.com", "cloudresourcemanager.googleapis.com", "iam.googleapis.com",
    "iamcredentials.googleapis.com", "sts.googleapis.com", "compute.googleapis.com",
    "artifactregistry.googleapis.com", "secretmanager.googleapis.com", "run.googleapis.com",
    "storage.googleapis.com", "logging.googleapis.com", "monitoring.googleapis.com",
    "iap.googleapis.com", "oslogin.googleapis.com", "cloudbilling.googleapis.com",
    "billingbudgets.googleapis.com", "siteverification.googleapis.com",
  ]
}

resource "google_project_service" "enabled" {
  for_each                   = toset(local.required_apis)
  service                    = each.value
  disable_on_destroy         = false # never switch APIs off on destroy
  disable_dependent_services = false
}
```
Os recursos que dependem de API usam `depends_on = [google_project_service.enabled]` (ou referências que já impliquem isso). A ativação pode demorar a propagar (principalmente `compute`): se um `apply` falhar com "API not enabled", esperar um minuto e rodar de novo. Cloud Run, Site Verification, Billing Budgets e Cloud Billing já estão ativas: o recurso as adota sem mudar nada. Depois do primeiro `apply` com Compute, conferir (somente leitura) que **não existe rede `default`** (`gcloud compute networks list`); se existir, avisar o dono, porque ela traz regras abertas (SSH/RDP/ICMP de qualquer origem) e a decisão de apagá-la é dele.

### 5.5 Artifact Registry do app, com política de limpeza (DP-15)
```hcl
resource "google_artifact_registry_repository" "app" {
  location               = var.region
  repository_id          = "searud"
  format                 = "DOCKER"
  description            = "Searud application images"
  cleanup_policy_dry_run = false

  cleanup_policies {
    id     = "delete-untagged"
    action = "DELETE"
    condition {
      tag_state  = "UNTAGGED"
      older_than = "604800s" # 7 days
    }
  }
  cleanup_policies {
    id     = "delete-old-tagged"
    action = "DELETE"
    condition {
      tag_state  = "TAGGED"
      older_than = "1209600s" # 14 days
    }
  }
  cleanup_policies {
    id     = "keep-recent"
    action = "KEEP"
    most_recent_versions {
      keep_count = 5
    }
  }
}
```
Quando um artefato casa com uma política de apagar e uma de manter, **vale a de manter**: ficam sempre as 5 versões mais recentes (inclui a que está no ar) e o resto some após 14 dias. A faixa gratuita do Artifact Registry é 0,5 GB; acima disso, US$ 0,10/GB-mês (fonte: https://cloud.google.com/artifact-registry/pricing).

### 5.6 Secret Manager (DP-07)
Quatro segredos globais com réplica `user_managed` em `us-central1` (o Cloud Run não lê segredos regionais). Exemplo de um; os outros três (`cookie_secret`, `oauth_client_secret`, `allowed_emails`) seguem o mesmo molde:
```hcl
resource "google_secret_manager_secret" "db_password" {
  secret_id = "searud-db-password"
  replication {
    user_managed {
      replicas {
        location = var.region
      }
    }
  }
  depends_on = [google_project_service.enabled]
}

# Values generated by Terraform never reach the state: ephemeral resource + write-only attribute.
ephemeral "random_password" "db_password" {
  length  = 32
  special = false # letters and digits only: no escaping anywhere
}

resource "google_secret_manager_secret_version" "db_password" {
  secret                 = google_secret_manager_secret.db_password.id
  secret_data_wo         = ephemeral.random_password.db_password.result
  secret_data_wo_version = "1" # a String in provider 8.x; "0" counts as unset
}
```
Idem para `searud-cookie-secret` (48 caracteres). **`searud-oauth-client-secret` e `searud-allowed-emails` só têm o contêiner no Terraform: as versões são criadas pelo dono** (valor vem do console do Google e da lista de amigos). Não há versão "placeholder" no Terraform de propósito: se o dono apagasse a versão 1 depois, o Terraform recriaria um placeholder que viraria `latest` e esconderia o valor real. Consequência de ordem: **o dono grava as duas primeiras versões antes do `apply` do Cloud Run (S0-10)**, porque o Cloud Run valida a existência de `latest` ao criar a revisão.
Quem lê cada segredo (6 vínculos, `google_secret_manager_secret_iam_member.readers` com `for_each`): `searud-run` → `db-password`, `cookie-secret`, `oauth-client-secret`; `searud-job` → `db-password`, `allowed-emails`; `searud-db` → `db-password`. Papel `roles/secretmanager.secretAccessor`, **no segredo** (não no projeto).
Atributos *write-only* e recursos efêmeros exigem Terraform ≥ 1.11 e `google` 8.x (fonte: https://raw.githubusercontent.com/hashicorp/terraform-provider-google/main/website/docs/r/secret_manager_secret_version.html.markdown). Custo: 6 versões ativas por conta de faturamento são grátis, depois US$ 0,06 por versão ativa por mês; **destruir versões antigas** ao rotacionar (https://cloud.google.com/secret-manager/pricing).

### 5.7 Service accounts e papéis mínimos (`iam.tf`)
Quatro SAs, todas sem chave (a org proíbe e nada precisa). Papéis de projeto só para a VM (`logging.logWriter`, `monitoring.metricWriter`). A SA de deploy **não tem papel de projeto**:
| Papel | Escopo | Para quê |
|---|---|---|
| `roles/artifactregistry.writer` | repositório `searud` | enviar a imagem |
| `roles/run.developer` | serviço `searud` e job `searud-job` (recursos, via `google_cloud_run_v2_service_iam_member` e `google_cloud_run_v2_job_iam_member`) | `services update`, `jobs update`, `jobs execute --wait`, `describe`; **não** tem `setIamPolicy`, então não consegue abrir nem fechar o acesso |
| `roles/iam.serviceAccountUser` | SAs `searud-run` e `searud-job` | o deploy cria revisões que rodam como elas (`actAs`) |
| `roles/iam.workloadIdentityUser` | SA `searud-deploy`, para o `principalSet` do WIF (5.8) | o GitHub assume a SA |

(Fonte dos papéis do Cloud Run: https://docs.cloud.google.com/run/docs/reference/iam/roles.) Se o `gcloud` do workflow acusar `USER_PROJECT_DENIED`, a correção é acrescentar `roles/serviceusage.serviceUsageConsumer` à SA de deploy, com justificativa no PR; não antecipar.

### 5.8 Workload Identity Federation (DP-12)
```hcl
resource "google_iam_workload_identity_pool" "github" {
  workload_identity_pool_id = "searud-github"
  display_name              = "Searud GitHub Actions"
}

resource "google_iam_workload_identity_pool_provider" "github" {
  workload_identity_pool_id          = google_iam_workload_identity_pool.github.workload_identity_pool_id
  workload_identity_pool_provider_id = "github-actions"
  display_name                       = "GitHub Actions OIDC"

  attribute_mapping = {
    "google.subject"          = "assertion.sub"
    "attribute.repository"    = "assertion.repository"
    "attribute.repository_id" = "assertion.repository_id"
    "attribute.ref"           = "assertion.ref"
    "attribute.environment"   = "assertion.environment"
  }

  # Only the main branch of this repo, running in the `production` Environment, can authenticate.
  attribute_condition = join(" && ", [
    "assertion.repository == '${var.github_owner}/${var.github_repo}'",
    "assertion.repository_id == '${var.github_repository_id}'",
    "assertion.ref == 'refs/heads/main'",
    "assertion.environment == 'production'",
  ])

  oidc {
    issuer_uri = "https://token.actions.githubusercontent.com"
  }
}

resource "google_service_account_iam_member" "deploy_wif" {
  service_account_id = google_service_account.deploy.name
  role               = "roles/iam.workloadIdentityUser"
  member             = "principalSet://iam.googleapis.com/${google_iam_workload_identity_pool.github.name}/attribute.repository/${var.github_owner}/${var.github_repo}"
}
```
- A condição exigida pela `stack.md` é repositório + `refs/heads/main`; **acrescentar `repository_id` e `environment == 'production'` é reforço (DP-12)**: o ID numérico impede que alguém que recrie um repositório com o mesmo nome (ou receba o nome após uma transferência) autentique; o Environment faz o job de deploy ser o único que passa. Não usar `assertion.sub`: o GitHub oferece "subject claims imutáveis", que mudam o formato do `sub` (fonte das claims: https://docs.github.com/en/actions/reference/security/oidc).
- IDs de pool e provider têm 4 a 32 caracteres `[a-z0-9-]`; **pools e providers apagados ficam em soft-delete por ~30 dias e o ID não pode ser reaproveitado**: não rodar `destroy` nem renomear em testes. O `attribute_condition` aceita até 4096 caracteres (fonte: https://registry.terraform.io/providers/hashicorp/google/latest/docs/resources/iam_workload_identity_pool_provider).
- O workflow usa `google-github-actions/auth` (fonte: https://github.com/google-github-actions/auth) com `id-token: write` e o provedor completo (saída `wif_provider`).

### 5.9 Alerta de orçamento: `import` (D14)
O alerta já existe (criado por `gcloud`). O Terraform o adota sem recriar:
```hcl
data "google_project" "this" {
  project_id = var.project_id
}

import {
  to = google_billing_budget.monthly
  id = "billingAccounts/${var.billing_account_id}/budgets/${var.budget_id}"
}

resource "google_billing_budget" "monthly" {
  billing_account = var.billing_account_id
  display_name    = var.budget_display_name

  budget_filter {
    projects = ["projects/${data.google_project.this.number}"]
  }

  amount {
    specified_amount {
      currency_code = "BRL"
      units         = tostring(var.budget_amount_brl)
    }
  }

  threshold_rules { threshold_percent = 0.5 }
  threshold_rules { threshold_percent = 0.9 }
  threshold_rules { threshold_percent = 1.0 }
  threshold_rules {
    threshold_percent = 1.0
    spend_basis       = "FORECASTED_SPEND"
  }
}
```
**O HCL precisa espelhar o que existe.** Antes de aplicar, o dono lê (somente leitura) `gcloud billing budgets describe <budget_id> --billing-account=<ID>` e o agente ajusta o bloco (filtro de projeto, período, tratamento de créditos, regras de notificação) até o `terraform plan` mostrar **só a importação e nenhuma mudança**. O `id` do `import` aceita variáveis conhecidas no plano (fonte: https://developer.hashicorp.com/terraform/language/block/import). Depois do primeiro `apply` bem-sucedido o bloco `import` e a variável `budget_id` saem do código (limpeza feita na S0-19). O orçamento **só alerta, não corta** o faturamento (R18).

### 5.10 Outputs (`outputs.tf`, nada sensível)
`project_number`, `cloud_run_url`, `domain_mapping_dns_records` (os registros que o Google espera; confere o CNAME), `db_internal_ip`, `db_instance_name`, `db_zone`, `app_image_repo` (`us-central1-docker.pkg.dev/rpg-mesa-prod/searud/app`), `backups_bucket`, `wif_provider` (nome completo do provider), `deploy_sa_email`, e `github_environment_variables` (mapa `GCP_PROJECT_ID`, `GCP_REGION`, `WIF_PROVIDER`, `DEPLOY_SA_EMAIL`, `PUBLIC_URL`, pronto para o `gh variable set`).

### 5.11 Como aplicar (DP-13)
- **O `apply` é local, feito pelo dono**; o CI só roda `terraform fmt -check -recursive`, `terraform init -backend=false` e `terraform validate` (e `shellcheck` dos scripts). O CI **não tem acesso ao estado nem a credenciais**.
- Cada tarefa de Terraform termina com um `apply` incremental feito pelo dono (S0-06 → S0-10), para achar erros cedo e em pedaços pequenos. O primeiro `apply` de Cloud Run usa `enable_startup_probe = false` e a imagem placeholder; o segundo (depois do primeiro deploy, S0-18) liga o probe.
- `.terraform.lock.hcl` commitado com hashes de `linux_amd64`, `windows_amd64`, `darwin_amd64` e `darwin_arm64` (`terraform providers lock -platform=...`).
- Critério de saúde: depois do último `apply`, `terraform plan` deve mostrar **"No changes"**.

---

## 6. Passos manuais do dono (explícitos)
O dono é o único que pode fazer estes passos (cada um é uma tarefa **[manual]** em `tarefas.md`). Nenhum agente roda `terraform apply`, `gcloud` que altere estado ou muda configuração do repositório sem pedido (AGENTS.md).

1. **Repositório (S0-01).** `gh repo create euvhmac/searud --public`; **antes do primeiro push**, ligar secret scanning e push protection; revisar o conteúdo (ver R17); `git init -b main`, commit e push.
2. **Estado e primeiro Terraform (S0-06).** `gcloud auth login`, `gcloud auth application-default login`; rodar `infra/scripts/bootstrap-state.sh`; copiar `terraform.tfvars.example` para `terraform.tfvars` e preencher; `terraform init`, `plan`, `apply` (APIs).
3. **Applies seguintes (S0-07, S0-08, S0-10).** Conferir o `plan` de cada tarefa e aplicar; na S0-08, rodar a pré-checagem do Artifact Registry (3.4) e o teste de restauração; na S0-10, conferir o espelhamento do orçamento (5.9) e a verificação do domínio (4.6).
4. **OAuth (S0-09).** Console do Google Cloud, projeto `rpg-mesa-prod`, **Google Auth Platform** (fontes: https://support.google.com/cloud/answer/15549945):
   - *Visão geral/Começar* (se for a primeira vez): nome do app "Searud", e-mail de suporte e e-mail de contato (os do próprio dono, digitados no console, nunca em arquivo), **Público: Externo** (amigos usam contas pessoais; "Interno" exigiria Workspace), aceitar a política.
   - *Acesso a dados*: manter só os escopos padrão `openid`, `email` e `profile`. Com apenas esses, o login não mostra aviso, não exige lista de usuários de teste e a autorização não expira em 7 dias.
   - *Público*: **Publicar o app** (status "Em produção").
   - *Clientes → Criar cliente → Aplicativo da Web*, nome "Searud web". **Origens JavaScript autorizadas:** `https://searud.vhmac.com` e `http://localhost:5173`. **URIs de redirecionamento autorizados:** `https://searud.vhmac.com/auth/callback` e `http://localhost:5173/auth/callback`.
   - Gravar o segredo sem arquivo e sem deixá-lo no histórico do shell: `read -rs OAUTH_SECRET` (colar o valor e dar Enter), depois `printf '%s' "${OAUTH_SECRET}" | gcloud secrets versions add searud-oauth-client-secret --data-file=- --project rpg-mesa-prod` e `unset OAUTH_SECRET`. Se baixar o JSON do cliente, apagar o arquivo em seguida. O **Client ID** (não é segredo) vai para `google_oauth_client_id` no `terraform.tfvars` e para o `.env` local.
   - Gravar a primeira versão da whitelist: arquivo local `*.local.txt` com um e-mail por linha → `gcloud secrets versions add searud-allowed-emails --data-file=<arquivo>` (apagar o arquivo depois).
5. **GitHub (S0-11).** Rodar `.github/scripts/apply-settings.sh` (7.7): política de Actions, Environment `production`, rulesets da `main`, Dependabot e secret scanning; conferir na interface.
6. **Primeiro deploy (S0-18).** Variáveis do Environment (`terraform output`), variável de repositório `DEPLOY_ENABLED=true`, disparar o workflow, `whitelist sync`, ligar `enable_startup_probe` e reaplicar.
7. **Aceite (S0-19).** Rodar a lista da seção 10 com um amigo.

---

## 7. CI/CD (GitHub Actions)

Gates de PR (D6) e deploy (D7). Todos os arquivos em `.github/`, sob `CODEOWNERS` do dono. Valores de `uses:` abaixo são os SHAs conferidos em 2026-12-12 (tabela 7.9); o agente reconfere antes de commitar. O nome de cada job é fixo porque **o nome do job é o nome do check obrigatório** nos rulesets (7.7).

### 7.1 `ci.yml` (em `pull_request`)
```yaml
name: CI

on:
  pull_request:
    branches: [main]

permissions: {}

concurrency:
  group: ci-${{ github.event.pull_request.number }}
  cancel-in-progress: true

jobs:
  checks:
    name: checks
    runs-on: ubuntu-24.04
    timeout-minutes: 20
    permissions:
      contents: read
    services:
      postgres:
        image: postgres:17.12-trixie
        env:
          POSTGRES_USER: searud
          POSTGRES_PASSWORD: searud # throw-away CI database, not a secret
          POSTGRES_DB: searud
        ports:
          - 5432:5432
        options: >-
          --health-cmd "pg_isready -U searud -d searud"
          --health-interval 5s --health-timeout 5s --health-retries 12
    env:
      CI: "true"
      DATABASE_URL: postgres://searud:searud@localhost:5432/searud
    steps:
      - name: Checkout
        uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      - name: No sensitive data in tracked files
        run: bash .github/scripts/check-no-sensitive.sh
      - name: Leak guard self-test
        run: bash .github/scripts/check-no-sensitive.test.sh
      - name: ShellCheck (.github/scripts)
        run: shellcheck .github/scripts/*.sh
      - name: Set up pnpm
        uses: pnpm/action-setup@73e46992e05b19abd31f2f3c20e0e7370d762115 # v6.1.1
      - name: Set up Node
        uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0
        with:
          node-version-file: .nvmrc
          cache: pnpm
      - run: pnpm install --frozen-lockfile
      - run: pnpm lint
      - run: pnpm typecheck
      - run: pnpm test
      - run: pnpm build
      - name: Generated files are committed # added by task S0-12 (Drizzle); it also covers routeTree.gen.ts (S0-15)
        run: |
          pnpm --filter @searud/server run db:generate
          if [ -n "$(git status --porcelain -- apps/server/drizzle apps/web/src/routeTree.gen.ts)" ]; then
            git status --short
            echo "::error::Generated files are out of date. Run the generators and commit the result."
            exit 1
          fi
      - name: Docker image builds # added by task S0-16, when the Dockerfile exists (DP-41)
        run: docker build --build-arg GIT_SHA="${GITHUB_SHA}" --tag searud:ci .

  terraform: # added by task S0-06, when infra/ exists
    name: terraform
    runs-on: ubuntu-24.04
    timeout-minutes: 10
    permissions:
      contents: read
    steps:
      - name: Checkout
        uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      - name: Set up Terraform
        uses: hashicorp/setup-terraform@dfe3c3f87815947d99a8997f908cb6525fc44e9e # v4.0.1
        with:
          terraform_version: 1.17.3
          terraform_wrapper: false
      - run: terraform -chdir=infra fmt -check -recursive -diff
      - run: terraform -chdir=infra init -backend=false -input=false
      - run: terraform -chdir=infra validate
      - name: ShellCheck (infra)
        run: |
          shellcheck --shell=sh infra/cloud-init/scripts/*.sh # this line is added by task S0-08, when the scripts exist
          shellcheck infra/scripts/*.sh
```
Notas: o **build da imagem em todo PR** (DP-41, sem *push*) revela um `Dockerfile` quebrado antes do deploy; sem `paths`/`paths-ignore` (um check obrigatório que não roda fica pendente para sempre); sem segredos (PR de fork não os recebe e a S0 não precisa); o `terraform` **não tem credenciais nem acesso ao estado** (`init -backend=false`). O serviço do Postgres vem do Docker Hub; se o runner tomar `429`, trocar a imagem por `public.ecr.aws/docker/library/postgres:17.12-trixie` (espelho do ECR Público) e registrar no PR. O mesmo vale para os `FROM` do Dockerfile (8.7), que também saem do Docker Hub: repetir o job; se o `429` persistir, abrir PR com o espelho e registrar.

**`.github/scripts/check-no-sensitive.sh` (DP-39).** Falha se algum arquivo rastreado (`git grep -I -n -E`, que ignora binários) contiver: **e-mails** (regex `[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}`; `pacote@1.0` não casa, o TLD precisa ter letras), **exceto** os de `example.com`, `example.org` e `example.net`, `*@host.docker.internal` (a parte `usuário:senha@host` de uma URL de conexão local não é e-mail), os de `*.iam.gserviceaccount.com` (contas de serviço não são pessoais), `noreply@github.com`, `*@users.noreply.github.com` e `noreply@anthropic.com`; **IDs de faturamento** `[0-9A-F]{6}-[0-9A-F]{6}-[0-9A-F]{6}` exceto `000000-000000-000000`; `organizations/<6+ dígitos>` e `folders/<6+ dígitos>`; cabeçalho de chave privada PEM (cinco hifens, `BEGIN`, qualquer tipo, `PRIVATE KEY`); o nome de campo `private_key_id` entre aspas duplas (chave de service account em JSON); e `GOCSPX-` seguido de 20 ou mais caracteres (formato do segredo de cliente OAuth do Google). Exclui `pnpm-lock.yaml`, `.terraform.lock.hcl` e **o próprio script e o teste dele** (`:!.github/scripts/check-no-sensitive*`), porque ambos contêm os padrões. O teste, `.github/scripts/check-no-sensitive.test.sh`, cria um repositório git temporário, grava arquivos com cada tipo de violação **montando os valores por concatenação em tempo de execução** (nenhum valor que case fica gravado no repo) e confere: cada violação sai com código 1, e um repositório limpo (com `user@example.com`, `postgres://usuario:senha@host.docker.internal:5432/db`, `000000-000000-000000` e `searud-deploy@rpg-mesa-prod.iam.gserviceaccount.com`) sai com 0. É a aplicação mecânica da regra dura do `AGENTS.md` de que e-mails, IDs e segredos nunca entram no repo público (inclusive em `.specs/` e `docs/`).

Implementação de referência (o agente pode melhorar a legibilidade, mantendo padrões, exceções e códigos de saída). O padrão do campo `private_key_i[d]` usa o colchete de propósito, para o texto do padrão não casar com ele mesmo; a saída mostra só `arquivo:linha`, **nunca o valor**:
```bash
#!/usr/bin/env bash
# Fails when tracked files contain data that must never be public (spec 7.1, DP-39).
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

# Skipped: lock files and this guard (it contains the patterns).
pathspec=(':!pnpm-lock.yaml' ':!infra/.terraform.lock.hcl' ':!.github/scripts/check-no-sensitive*')
status=0

scan() { # $1 label, $2 pattern (ERE), $3 optional ERE of allowed matches ("file:line:match" lines)
  local hits
  hits="$(git grep -I -n -o -E -e "$2" -- . "${pathspec[@]}" || true)"
  if [ -n "${3:-}" ] && [ -n "${hits}" ]; then
    hits="$(printf '%s\n' "${hits}" | grep -v -E -e "$3" || true)"
  fi
  if [ -n "${hits}" ]; then
    echo "::error::${1} found in tracked files (values hidden):"
    printf '%s\n' "${hits}" | cut -d: -f1,2 | sort -u
    status=1
  fi
}

scan 'e-mail address' '[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}' \
  '(@example\.(com|org|net)|@host\.docker\.internal|@users\.noreply\.github\.com|\.iam\.gserviceaccount\.com|^[^:]+:[0-9]+:noreply@(github|anthropic)\.com)$'
scan 'billing account id' '[0-9A-F]{6}-[0-9A-F]{6}-[0-9A-F]{6}' ':000000-000000-000000$'
scan 'organization or folder id' '(organizations|folders)/[0-9]{6,}'
scan 'private key header' '-----BEGIN [A-Z ]*PRIVATE KEY-----'
scan 'service account key field' '"private_key_i[d]"'
scan 'google oauth client secret' 'GOCSPX-[A-Za-z0-9_-]{20,}'
exit "${status}"
```
O teste (`check-no-sensitive.test.sh`) segue o mesmo molde, com os valores montados por concatenação de strings do shell (as aspas vazias `""` no meio de cada valor impedem que o próprio arquivo case):
```bash
#!/usr/bin/env bash
set -euo pipefail
GUARD="$(cd "$(dirname "$0")" && pwd)/check-no-sensitive.sh"
tmp="$(mktemp -d)"
trap 'rm -rf "${tmp}"' EXIT

run_case() { # $1 name, $2 file content, $3 expected exit code
  local dir="${tmp}/$1"
  mkdir -p "${dir}" && cd "${dir}"
  git init -q .
  printf '%s\n' "$2" > sample.txt
  git add sample.txt
  local code=0
  bash "${GUARD}" > /dev/null 2>&1 || code=$?
  [ "${code}" = "$3" ] || { echo "FAIL $1: expected exit $3, got ${code}" >&2; exit 1; }
  echo "ok $1"
}

run_case clean "a user@example.com b 000000-000000-000000 c searud-deploy@rpg-mesa-prod.iam.gserviceaccount.com d postgres://u:p@host.docker.internal:5432/db" 0
run_case email "write to jo""hn@gm""ail.com" 1
run_case billing "id 0123AB""-4567CD""-89EF01" 1
run_case org "organizations/""123456789012" 1
run_case pem "-----BEGIN RSA ""PRIVATE KEY-----" 1
run_case keyid '"private_key_''id": "x"' 1
run_case oauth "GOCSPX-""abcdefghijklmnopqrstu" 1
```

### 7.2 `codeql.yml` e `dependency-review.yml` (DP-34)
```yaml
# .github/workflows/codeql.yml
name: CodeQL

on:
  pull_request:
    branches: [main]
  push:
    branches: [main]
  schedule:
    - cron: "23 5 * * 1" # Mondays

permissions: {}

jobs:
  analyze:
    name: analyze (${{ matrix.language }})
    runs-on: ubuntu-24.04
    timeout-minutes: 30
    permissions:
      contents: read
      security-events: write
    strategy:
      fail-fast: false
      matrix:
        language: [javascript-typescript, actions]
    steps:
      - name: Checkout
        uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      - name: Initialize CodeQL
        uses: github/codeql-action/init@819595899d1cfe1cc8699600736abce75d59edb3 # v4.39.6
        with:
          languages: ${{ matrix.language }}
          build-mode: none
      - name: Analyze
        uses: github/codeql-action/analyze@819595899d1cfe1cc8699600736abce75d59edb3 # v4.39.6
        with:
          category: /language:${{ matrix.language }}
```
```yaml
# .github/workflows/dependency-review.yml
name: Dependency review

on:
  pull_request:
    branches: [main]

permissions: {}

jobs:
  dependency-review:
    name: dependency-review
    runs-on: ubuntu-24.04
    timeout-minutes: 10
    permissions:
      contents: read
    steps:
      - name: Checkout
        uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      - name: Dependency review
        uses: actions/dependency-review-action@bbc44d14a204704ccc493733616cd1e93a0321ec # v5.0.1
        with:
          fail-on-severity: high
          comment-summary-in-pr: never # commenting needs pull-requests: write, which this job does not get
```
- O **CodeQL em modo avançado** exige que o *default setup* do code scanning esteja desligado (o `apply-settings.sh` garante). A linguagem `actions` analisa os próprios workflows (injeção de script, `pull_request_target` mal usado), ou seja, vigia a regra dura 7.8. Em PR de fork, o upload de resultados funciona mesmo sem `security-events: write` (fonte: https://docs.github.com/en/code-security/reference/code-scanning/workflow-configuration-options). O check obrigatório é `analyze (javascript-typescript)` e `analyze (actions)`.
- A **dependency review** depende do *dependency graph*. O GitHub passou a ler também o **segundo documento YAML do `pnpm-lock.yaml` do pnpm 12** (fonte: https://docs.github.com/en/code-security/reference/supply-chain-security/dependency-graph-supported-package-ecosystems); manter o campo `packageManager`. A S0-05 confere, depois do primeiro push, que o grafo lista as dependências (aba *Insights → Dependency graph*); se vier vazio, o check não protege nada e o dono decide (R12).
- `secret scanning` com `push protection` não é workflow: é configuração do repositório (7.7).

### 7.3 `dependabot.yml` (DP-35)
```yaml
version: 2
updates:
  - package-ecosystem: npm
    directories: ["/", "/apps/*", "/packages/*"]
    schedule: { interval: weekly, day: monday, time: "06:00", timezone: America/Sao_Paulo }
    open-pull-requests-limit: 5
    cooldown: { default-days: 7 }
    groups:
      minor-and-patch: { update-types: [minor, patch] }
    ignore:
      - dependency-name: "@types/node"
        update-types: ["version-update:semver-major"] # follows the Node engine, which is a deliberate decision
    commit-message: { prefix: "chore(deps)" }
  - package-ecosystem: github-actions
    directory: /
    schedule: { interval: weekly, day: monday, time: "06:00", timezone: America/Sao_Paulo }
    cooldown: { default-days: 7 }
    commit-message: { prefix: "chore(ci)" }
  - package-ecosystem: docker
    directory: /
    schedule: { interval: weekly, day: monday, time: "06:00", timezone: America/Sao_Paulo }
    ignore:
      - dependency-name: node
        update-types: ["version-update:semver-major"]
    commit-message: { prefix: "chore(docker)" }
  - package-ecosystem: docker-compose
    directory: /
    schedule: { interval: weekly, day: monday, time: "06:00", timezone: America/Sao_Paulo }
    ignore:
      - dependency-name: postgres
        update-types: ["version-update:semver-major"] # a Postgres major is a planned dump/restore (ADR 0003)
    commit-message: { prefix: "chore(docker)" }
  - package-ecosystem: terraform
    directory: /infra
    schedule: { interval: weekly, day: monday, time: "06:00", timezone: America/Sao_Paulo }
    ignore:
      - dependency-name: "hashicorp/google"
        update-types: ["version-update:semver-major"]
    commit-message: { prefix: "chore(infra)" }
```
Referências: https://docs.github.com/en/code-security/dependabot/working-with-dependabot/dependabot-options-reference e https://github.blog/changelog/2025-01-09-dependabot-now-supports-npm-12-pnpm-11-and-12-and-bun-1-4/. Se aparecerem PRs duplicados por causa de `directories`, reduzir para `/`. O Dependabot **não** atualiza a imagem do Postgres dentro do cloud-init nem do Terraform: essa troca é manual (ADR 0003).

### 7.4 `deploy.yml` (em `push` na `main`)
O workflow tem dois jobs: `guard` (descarta execução obsoleta) e `deploy`. `DEPLOY_ENABLED` é uma **variável de repositório** que funciona como **chave geral** (DP-26): vazia ou `false`, o deploy é pulado (o dono a desliga antes de uma noite de jogo, ou até o primeiro deploy estar pronto). O job `deploy` usa o Environment `production`, cuja política de branch só admite `main`; é só esse job que o WIF aceita.
```yaml
name: Deploy

on:
  push:
    branches: [main]
  workflow_dispatch:
    inputs:
      skip_live_check:
        description: "Skip the live-session lock (emergency only)"
        type: boolean
        default: false

permissions: {}

concurrency:
  group: deploy-production
  cancel-in-progress: false # never kill a deploy halfway; GitHub keeps only the newest pending run

jobs:
  guard:
    name: guard
    if: ${{ vars.DEPLOY_ENABLED == 'true' }}
    runs-on: ubuntu-24.04
    timeout-minutes: 5
    permissions: {}
    outputs:
      stale: ${{ steps.check.outputs.stale }}
    steps:
      - id: check
        run: |
          latest="$(git ls-remote --heads "https://github.com/${GITHUB_REPOSITORY}.git" main | cut -f1)"
          if [ "${latest}" = "${GITHUB_SHA}" ]; then
            echo "stale=false" >> "${GITHUB_OUTPUT}"
          else
            echo "::notice::main is now at ${latest}; this run (${GITHUB_SHA}) is superseded and will not deploy."
            echo "stale=true" >> "${GITHUB_OUTPUT}"
          fi

  deploy:
    name: deploy
    needs: guard
    if: ${{ needs.guard.outputs.stale == 'false' }}
    runs-on: ubuntu-24.04
    timeout-minutes: 45
    environment: production
    permissions:
      contents: read
      id-token: write
    env:
      PROJECT_ID: ${{ vars.GCP_PROJECT_ID }}
      REGION: ${{ vars.GCP_REGION }}
      PUBLIC_URL: ${{ vars.PUBLIC_URL }}
      SERVICE: searud
      JOB: searud-job
      IMAGE: ${{ vars.GCP_REGION }}-docker.pkg.dev/${{ vars.GCP_PROJECT_ID }}/searud/app:${{ github.sha }}
      SKIP_LIVE_CHECK: ${{ inputs.skip_live_check || 'false' }}
    steps:
      - name: Checkout
        uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false

      - name: Build image (no credentials needed yet)
        run: docker build --build-arg GIT_SHA="${GITHUB_SHA}" --tag "${IMAGE}" .

      - name: Authenticate to Google Cloud (WIF, no keys)
        id: auth
        uses: google-github-actions/auth@7c6bc770dae815cd3e89ee6cdf493a5fab2cc093 # v3.0.0
        with:
          workload_identity_provider: ${{ vars.WIF_PROVIDER }}
          service_account: ${{ vars.DEPLOY_SA_EMAIL }}
          token_format: id_token
          id_token_audience: ${{ vars.PUBLIC_URL }}
          id_token_include_email: true

      - name: Push image
        run: |
          gcloud auth configure-docker "${REGION}-docker.pkg.dev" --quiet
          docker push "${IMAGE}"

      - name: Live-session lock (before migrations)
        env:
          ID_TOKEN: ${{ steps.auth.outputs.id_token }}
        run: .github/scripts/live-gate.sh

      - name: Point the job at the new image
        run: gcloud run jobs update "${JOB}" --project "${PROJECT_ID}" --region "${REGION}" --image "${IMAGE}" --quiet

      - name: Run migrations
        run: gcloud run jobs execute "${JOB}" --project "${PROJECT_ID}" --region "${REGION}" --args=migrate --wait --quiet

      - name: Fresh ID token for the second lock check
        id: auth_gate
        uses: google-github-actions/auth@7c6bc770dae815cd3e89ee6cdf493a5fab2cc093 # v3.0.0
        with:
          workload_identity_provider: ${{ vars.WIF_PROVIDER }}
          service_account: ${{ vars.DEPLOY_SA_EMAIL }}
          create_credentials_file: false
          token_format: id_token
          id_token_audience: ${{ vars.PUBLIC_URL }}
          id_token_include_email: true

      - name: Live-session lock (right before the switch)
        env:
          ID_TOKEN: ${{ steps.auth_gate.outputs.id_token }}
        run: .github/scripts/live-gate.sh

      - name: Deploy service
        run: gcloud run services update "${SERVICE}" --project "${PROJECT_ID}" --region "${REGION}" --image "${IMAGE}" --quiet

      - name: Smoke test
        run: .github/scripts/smoke-test.sh
```
**Todos os valores de contexto entram em `run:` por `env:`**, nunca interpolados. O `gcloud` e o Docker são os do runner `ubuntu-24.04` (DP-33); se faltar algo, o fallback verificado é `google-github-actions/setup-gcloud@aa5489c8933f4cc7a4f7d45035b3b1440c9c10db` (v3.0.1). Se a ação `auth` rejeitar `token_format: id_token` junto com o arquivo de credenciais, dividir em dois passos (um para as credenciais, outro só para o ID token com `create_credentials_file: false`) e anotar no PR. A imagem é enviada com a tag do `GITHUB_SHA` (nunca `latest`) e o Cloud Run a resolve para digest.

**`.github/scripts/live-gate.sh`** (falha **fechada**: qualquer dúvida bloqueia):
```bash
#!/usr/bin/env bash
set -euo pipefail
: "${PROJECT_ID:?}" "${REGION:?}" "${SERVICE:?}" "${ID_TOKEN:?}"
echo "::add-mask::${ID_TOKEN}"

image="$(gcloud run services describe "${SERVICE}" --project "${PROJECT_ID}" --region "${REGION}" \
  --format='value(spec.template.spec.containers[0].image)')"
case "${image}" in
  us-docker.pkg.dev/cloudrun/container/hello*)
    echo "::notice::First deploy (placeholder image): live-session lock skipped."
    exit 0 ;;
esac

if [ "${SKIP_LIVE_CHECK:-false}" = "true" ]; then
  echo "::warning::Live-session lock skipped by the skip_live_check input."
  exit 0
fi

url="$(gcloud run services describe "${SERVICE}" --project "${PROJECT_ID}" --region "${REGION}" \
  --format='value(status.url)')"
body="$(curl --silent --show-error --fail-with-body --max-time "${LIVE_GATE_MAX_TIME:-90}" \
  --retry "${LIVE_GATE_RETRIES:-6}" --retry-delay "${LIVE_GATE_RETRY_DELAY:-10}" --retry-connrefused \
  --header "Authorization: Bearer ${ID_TOKEN}" "${url}/internal/live-sessions")" || {
  echo "::error::Could not query /internal/live-sessions. Blocking the deploy (fail closed)."
  exit 1
}
count="$(printf '%s' "${body}" | jq -er '.live | length')" || {
  echo "::error::Unexpected response from /internal/live-sessions. Blocking the deploy."
  exit 1
}
if [ "${count}" != "0" ]; then
  echo "::error::${count} live session(s) in progress. Deploy blocked: re-run this workflow after the session ends."
  exit 1
fi
echo "No live sessions: deploy may proceed."
```
**`.github/scripts/smoke-test.sh`:** descobre a URL `run.app` do serviço; tenta até 12 vezes (10 s) até `GET /healthz` devolver `version == $GITHUB_SHA`; exige `GET /readyz` 200 (banco alcançável pelo Direct VPC; protege o primeiro deploy, quando o probe ainda está desligado); e, **só como aviso**, confere `PUBLIC_URL/healthz` (problema do domain mapping não deve derrubar um deploy saudável).

### 7.5 A trava de sessão ao vivo (contrato)
- **Contrato:** `GET /internal/live-sessions` (2.8) devolve `{"live": [{"id": "..."}]}`. O workflow aborta se a lista não for vazia, se a chamada falhar (`401/403/5xx` ou rede) ou se a resposta tiver forma inesperada.
- **Quando consulta:** antes das migrações e de novo imediatamente antes da troca de revisão (a janela de corrida entre o último teste e o tráfego fica de alguns minutos). O segundo teste usa um **ID token novo**, porque o do primeiro passo vale poucos minutos.
- **Exceções explícitas:** primeiro deploy (imagem ainda é o *placeholder*) e `workflow_dispatch` com `skip_live_check = true` (para destravar se o próprio endpoint estiver quebrado; só quem tem permissão de escrita dispara). Na S0 o endpoint sempre responde vazio; a S2 troca o provedor por consulta ao banco **sem mudar o contrato**.
- **Quando bloqueia:** a execução termina em vermelho com a mensagem "reexecute depois da sessão". Reexecutar uma execução antiga é seguro: o `guard` a descarta se `main` já andou, e o deploy sempre aplica a ponta da `main`.
- **Custo de atrito aceito:** deploys atrasam durante sessões. A alternativa (agendar deploy) fica em aberto na `stack.md`; `DEPLOY_ENABLED=false` cobre o caso "não mexer esta noite".
- **Teste do script (S0-17):** `apps/server/src/test/scripts/live-gate.test.ts` (Vitest, projeto `server`) executa `bash .github/scripts/live-gate.sh` como processo filho com um servidor HTTP falso em `127.0.0.1` e um `gcloud` falso no início do `PATH` (um script que imprime a imagem ou a URL conforme o argumento `--format`). Casos: `{"live":[]}` → saída 0; `{"live":[{"id":"x"}]}` → 1; HTTP 500 → 1 (depois das tentativas; o teste define `LIVE_GATE_RETRIES=1`, `LIVE_GATE_RETRY_DELAY=1` e `LIVE_GATE_MAX_TIME=5` para não demorar: com atraso 0 o `curl` usa recuo exponencial); JSON de forma inesperada → 1; `ID_TOKEN` ausente → 1; imagem `hello` → 0 **sem** chamar o servidor; `SKIP_LIVE_CHECK=true` → 0. O teste exige `bash`, `curl` e `jq`: no CI (`CI=true`) a ausência de qualquer um **falha** o teste; localmente (Windows sem `jq`) ele é pulado com aviso.

### 7.6 Migrações: como rodam e o que acontece se falharem
Fluxo (DP-29): **depois** do gate e **antes** de trocar a revisão, o workflow aponta o job `searud-job` para a imagem nova e executa `migrate` com `--wait`. O job roda na mesma rede (Direct VPC), com a mesma imagem, e o Drizzle aplica tudo numa transação.
| Situação | Efeito |
|---|---|
| Migração falha | O job sai com erro, a transação reverte (esquema intacto), o workflow para **antes** do deploy; a revisão antiga segue servindo. O dono lê os logs do job (`gcloud run jobs executions list`/Logging) e corrige com um novo PR. `max_retries = 0` evita repetições. |
| Migração ok, revisão nova não sobe (probe `/readyz`) | O Cloud Run não promove a revisão; a antiga segue. O esquema já está à frente do código, por isso **toda migração é compatível com a revisão anterior** (adicionar antes de usar, remover só numa migração posterior). |
| Dois deploys ao mesmo tempo | Impedido por `concurrency: deploy-production` (o Drizzle não tem lock). |
| Reverter código | Reverter o PR (novo commit) e deixar o deploy rodar. Não há migração "down": corrige-se para a frente. |
| Emergência | `gcloud run services update-traffic searud --to-revisions=<antiga>=100` volta o tráfego na hora, mas **o Terraform e o próximo deploy o desfazem** (`traffic` está em `LATEST`); registrar o motivo. |

### 7.7 Contribuição de amigos e configuração do repositório (D4, D6; DP-30, DP-31, DP-33, DP-36)
**Fluxo (DP-30):** o amigo faz *fork*, abre PR; o CI roda no contexto do fork com token somente leitura e **sem segredos**; a primeira execução de quem ainda não contribuiu precisa de **aprovação manual do dono** (`first_time_contributors`); o dono revisa (CODEOWNERS), todos os gates precisam estar verdes e o merge é por *squash*, que dispara o deploy.

O dono roda **uma vez** `.github/scripts/apply-settings.sh` (idempotente; precisa de `gh` autenticado com permissão de administrador). Chamadas (fontes: https://docs.github.com/en/rest/repos/rules, https://docs.github.com/en/rest/actions/permissions, https://docs.github.com/en/rest/deployments/environments, https://docs.github.com/en/rest/repos/repos):
```bash
#!/usr/bin/env bash
set -euo pipefail
REPO="euvhmac/searud"
OWNER_ID="$(gh api users/euvhmac --jq .id)"

# 1) Merge: squash only; PR title/body become the commit. Secret scanning + push protection.
gh api -X PATCH "repos/${REPO}" \
  -F allow_squash_merge=true -F allow_merge_commit=false -F allow_rebase_merge=false \
  -F delete_branch_on_merge=true -F has_wiki=false -F has_projects=false \
  -f squash_merge_commit_title=PR_TITLE -f squash_merge_commit_message=PR_BODY \
  -f 'security_and_analysis[secret_scanning][status]=enabled' \
  -f 'security_and_analysis[secret_scanning_push_protection][status]=enabled'

# 2) Dependabot alerts and security updates; private vulnerability reporting.
gh api -X PUT "repos/${REPO}/vulnerability-alerts"
gh api -X PUT "repos/${REPO}/automated-security-fixes"
gh api -X PUT "repos/${REPO}/private-vulnerability-reporting"

# 3) Code scanning comes from codeql.yml (advanced setup): default setup must be off.
gh api -X PATCH "repos/${REPO}/code-scanning/default-setup" -f state=not-configured

# 4) Actions: SHA pinning required, allow-list, read-only token, fork PR approval.
gh api -X PUT "repos/${REPO}/actions/permissions" \
  -F enabled=true -f allowed_actions=selected -F sha_pinning_required=true
gh api -X PUT "repos/${REPO}/actions/permissions/selected-actions" \
  -F github_owned_allowed=true -F verified_allowed=false \
  -f 'patterns_allowed[]=pnpm/action-setup@*' \
  -f 'patterns_allowed[]=hashicorp/setup-terraform@*' \
  -f 'patterns_allowed[]=google-github-actions/auth@*'
gh api -X PUT "repos/${REPO}/actions/permissions/workflow" \
  -f default_workflow_permissions=read -F can_approve_pull_request_reviews=false
gh api -X PUT "repos/${REPO}/actions/permissions/fork-pr-contributor-approval" \
  -f approval_policy=first_time_contributors

# 5) Environment `production`: only the main branch may deploy.
gh api -X PUT "repos/${REPO}/environments/production" \
  -F 'deployment_branch_policy[protected_branches]=false' \
  -F 'deployment_branch_policy[custom_branch_policies]=true'
gh api -X POST "repos/${REPO}/environments/production/deployment-branch-policies" \
  -f name=main -f type=branch || echo "branch policy already exists"

# 6) Rulesets from .github/rulesets/*.json (create or update by name).
for f in .github/rulesets/*.json; do
  name="$(jq -r .name "${f}")"
  body="$(sed "s/\"__OWNER_USER_ID__\"/${OWNER_ID}/" "${f}")"
  id="$(gh api "repos/${REPO}/rulesets" --jq ".[] | select(.name==\"${name}\") | .id")"
  if [ -n "${id}" ]; then
    gh api -X PUT "repos/${REPO}/rulesets/${id}" --input - <<<"${body}"
  else
    gh api -X POST "repos/${REPO}/rulesets" --input - <<<"${body}"
  fi
done
```
Se o GitHub recusar algum campo (a API de rulesets e a de Actions mudam), o agente da S0-11 ajusta o script e registra o motivo no PR. **Dois rulesets (DP-31; a linha `//` no topo de cada bloco só indica o arquivo, o arquivo real é JSON puro, sem comentários):**
```json
// .github/rulesets/main-integrity.json  (no bypass: nobody skips the gates)
{
  "name": "main-integrity",
  "target": "branch",
  "enforcement": "active",
  "conditions": { "ref_name": { "include": ["~DEFAULT_BRANCH"], "exclude": [] } },
  "bypass_actors": [],
  "rules": [
    { "type": "deletion" },
    { "type": "non_fast_forward" },
    { "type": "required_linear_history" },
    {
      "type": "required_status_checks",
      "parameters": {
        "strict_required_status_checks_policy": true,
        "do_not_enforce_on_create": false,
        "required_status_checks": [
          { "context": "checks" },
          { "context": "terraform" },
          { "context": "analyze (javascript-typescript)" },
          { "context": "analyze (actions)" },
          { "context": "dependency-review" }
        ]
      }
    }
  ]
}
```
```json
// .github/rulesets/main-review.json  (1 approval from a code owner; the owner may bypass only in a PR)
{
  "name": "main-review",
  "target": "branch",
  "enforcement": "active",
  "conditions": { "ref_name": { "include": ["~DEFAULT_BRANCH"], "exclude": [] } },
  "bypass_actors": [
    { "actor_id": "__OWNER_USER_ID__", "actor_type": "User", "bypass_mode": "pull_request" }
  ],
  "rules": [
    {
      "type": "pull_request",
      "parameters": {
        "required_approving_review_count": 1,
        "dismiss_stale_reviews_on_push": true,
        "require_code_owner_review": true,
        "require_last_push_approval": true,
        "required_review_thread_resolution": true,
        "allowed_merge_methods": ["squash"]
      }
    }
  ]
}
```
Por que dois: os **gates não têm bypass** (D6: gate vermelho bloqueia o PR, inclusive o do dono), enquanto a **aprovação** tem exceção do dono, que é o único mantenedor e, como autor dos PRs dos agentes, **não pode aprovar o próprio PR**. `strict_required_status_checks_policy` obriga o PR a estar atualizado com a `main`, o que também garante que o que foi testado é o que será publicado. Em seguida o dono confere na interface; um *push* direto na `main` deve ser recusado.

### 7.8 Regras duras do CI/CD (checklist de revisão)
1. **Nunca `pull_request_target` com checkout do código do PR**; `workflow_run` também não deve executar código de PR com privilégio.
2. **Toda action fixada por SHA** de 40 hex, com o comentário `# vX.Y.Z`; o GitHub impõe (`sha_pinning_required`); Dependabot atualiza.
3. **`permissions: {}` no topo** e o mínimo por job; `persist-credentials: false` em todo checkout.
4. **Nada de contexto não confiável em `run:`** (`github.event.*`, `github.head_ref`, títulos): sempre via `env:`.
5. **Sem segredos no CI de PR.** A única credencial de nuvem é o WIF do job `deploy`, e só em `push`/`workflow_dispatch` na `main`, dentro do Environment `production`.
6. Runner fixo `ubuntu-24.04`; `timeout-minutes` em todo job; nenhum `continue-on-error` num gate.
7. O nome de cada job é o nome do check obrigatório: renomear exige atualizar os rulesets.

### 7.9 SHAs de actions (resolvidos na API do GitHub em 2026-12-12; reconferir)
| Action | Versão | SHA |
|---|---|---|
| `actions/checkout` | v7.0.1 | `3d3c42e5aac5ba805825da76410c181273ba90b1` |
| `actions/setup-node` | v7.2.0 | `8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce` |
| `pnpm/action-setup` | v6.1.1 | `73e46992e05b19abd31f2f3c20e0e7370d762115` |
| `hashicorp/setup-terraform` | v4.0.1 | `dfe3c3f87815947d99a8997f908cb6525fc44e9e` |
| `github/codeql-action` (`init`, `analyze`) | v4.39.6 | `819595899d1cfe1cc8699600736abce75d59edb3` |
| `actions/dependency-review-action` | v5.0.1 | `bbc44d14a204704ccc493733616cd1e93a0321ec` |
| `google-github-actions/auth` | v3.0.0 | `7c6bc770dae815cd3e89ee6cdf493a5fab2cc093` |
| `google-github-actions/setup-gcloud` (reserva) | v3.0.1 | `aa5489c8933f4cc7a4f7d45035b3b1440c9c10db` |

---

## 8. Arquivos do repositório

### 8.1 `.github/CODEOWNERS` (DP-32)
O repo tem um mantenedor; **o dono revisa tudo** na S0/M1 e `.github/` e `infra/` ficam nomeados à parte para continuarem protegidos quando o `*` for relaxado (pendência da fundação: "CODEOWNERS para `infra/` e `.github/`").
```text
# Everything needs the owner while the project has a single maintainer.
*              @euvhmac
# Kept explicit so they stay protected if the line above is ever relaxed.
/.github/      @euvhmac
/infra/        @euvhmac
/Dockerfile    @euvhmac
```

### 8.2 `.github/pull_request_template.md` (em português)
Seções: **O que muda** · **Por quê** (link para a tarefa `S0-NN` ou decisão) · **Como testar** · **Checklist** com: gates verdes; nenhum e-mail, ID de faturamento/organização, segredo, conteúdo de livro de RPG ou asset de terceiros; docs atualizadas; ADR criada ou atualizada se uma decisão mudou; para `infra/`, saída do `terraform plan` **sem IDs** colada; migração compatível com a revisão anterior (expandir/contrair); título do PR em Conventional Commits, em inglês.

### 8.3 `README.md` mínimo (em português)
Uma frase sobre o Searud (VTT web single-tenant para as mesas dos amigos, começando por Shadow of the Demon Lord); status "em construção (S0)"; links para **`docs/visao.md`**, `.specs/roadmap.md`, `AGENTS.md` e `CONTRIBUTING.md`; como rodar (`nvm use`/Node 26, `corepack`/pnpm 12, `pnpm install`, `pnpm db:up`, `cp .env.example .env`, `pnpm dev`); aviso de que o conteúdo dos livros não faz parte do repo; licença MIT (fundação D22). Sem print, sem badge.

### 8.4 `CONTRIBUTING.md` curto (em português)
Fluxo fork → branch (`feat/…`, `fix/…`, `chore/…`) → PR; Conventional Commits em inglês, PR e docs em português; rodar `pnpm check` antes do push; o que **nunca** entra (e-mails, IDs, segredos, assets de terceiros, conteúdo de livros, dados do Spine); gates e o que fazer quando um falha (corrigir, nunca desativar); primeira execução de CI de quem é novo exige aprovação do dono; revisão do dono em tudo; migrações compatíveis com a versão anterior; link para o `AGENTS.md` para quem trabalha com agentes.

### 8.5 ADRs iniciais (`docs/adr/`, em português; nomes de arquivo em inglês)
Formato (`0000-template.md`): título, **Status** (proposta/aceita/substituída), **Data**, **Contexto**, **Decisão**, **Consequências**, **Alternativas consideradas**, **Fontes** (decisões dos logs). As ADRs 0001 a 0005 **registram decisões já tomadas** (não são decisões novas); a 0006 é decisão proposta.
| Arquivo | Título e conteúdo resumido |
|---|---|
| `0001-stack.md` | **Stack do Searud.** TypeScript em tudo; Node 26; pnpm workspaces (Turborepo só se o CI ficar lento); React 19 + Vite sem Next.js; TanStack Router; PixiJS 8 imperativo para o mapa; Fastify 5 + WebSocket próprio; Postgres 17 + Drizzle (0.45 fixado); Zod 4; Biome; Vitest; Playwright só de fumaça. Por quê: um só idioma entre cliente, servidor e motor de regras compartilhado; single-tenant. Alternativas rejeitadas: Next.js, ESLint, Cloud SQL. Fontes: D13, `stack.md`. |
| `0002-custom-realtime.md` | **Tempo real próprio sobre WebSocket.** Protocolo com `seq`, replay por `seq`, heartbeat de 30 s, checagem de `Origin` no upgrade, comando ≠ evento, projeção por jogador, eventos persistentes × efêmeros. Por quê: precisamos persistir antes de transmitir, filtrar por jogador e reconectar com replay, o que bibliotecas prontas não dão sem adaptação. Consequências: o app é dono de reconexão e contrapressão. Alternativas: Socket.IO, Colyseus, SSE + POST. A S0 só tem o canal de diagnóstico `/ws`; o protocolo vem na S2. Fontes: D10, D11, D13. |
| `0003-postgres-on-vm.md` | **Postgres 17 numa VM e2-micro (opção B).** Docker em COS, `us-central1`, disco pd-standard de 20 GB, IP privado, Cloud Run por Direct VPC egress, sem IP externo e sem NAT, imagem via espelho do Artifact Registry; backup por snapshot diário + `pg_dump` diário no GCS (RPO 24 h). Custo ~US$ 0–3/mês; latência ~150 ms; o Postgres fica sob nossa responsabilidade (atualização, backup, restauração). Gatilhos para rever: latência incômoda, perda de dados, carga operacional. Caminho de saída: `pg_dump` + troca de URL para Cloud SQL. Troca de major do Postgres = dump/restore planejado. Fontes: D15. |
| `0004-workload-identity-federation.md` | **GitHub Actions → GCP por WIF.** A org proíbe chave de service account. Pool `searud-github`, provider `github-actions`, `attribute_condition` por repositório (nome e ID numérico), `refs/heads/main` e Environment `production`; SA `searud-deploy` com privilégio mínimo; PR e forks não autenticam; `terraform apply` segue local. Consequências: IDs de pool e provider não são reaproveitáveis por ~30 dias após apagar. Fontes: D5, D7, `stack.md` (segurança do repo público). |
| `0005-memory-is-cache.md` | **A memória do servidor é cache, nunca a verdade.** Persistir cada evento no Postgres antes de transmitir; `UNIQUE (session_id, seq)` garante um único escritor; ao subir, reidratar por snapshot + eventos. O Cloud Run pode matar a instância a qualquer momento (SIGTERM com ~10 s) e um deploy abre duas revisões ao mesmo tempo. Consequências: nada de estado só em memória; testes de propriedade "replay do log = mesmo estado"; sem deploy durante sessão ao vivo. Na S0 já vale: as sessões de login moram no Postgres. Fontes: princípio 1 da `stack.md`, D10, D11. |
| `0006-deploy-live-session-lock.md` (**decisão proposta**, DP-37) | **Deploy seguro.** Trava de sessão ao vivo por `GET /internal/live-sessions` autenticado por ID token da SA de deploy, falha fechada, duas consultas, exceções explícitas e `DEPLOY_ENABLED`; migrações antes da troca de revisão, transacionais e sempre compatíveis com a revisão anterior (expandir/contrair); revisão nova só recebe tráfego depois do probe `/readyz`; rollback = reverter o PR; um deploy por vez. Fontes: princípio 2 da `stack.md`, D7. |

### 8.6 Runbooks (`docs/runbooks/`, em português; DP-38)
Cada tarefa cria o seu: `terraform.md` (S0-06: bootstrap, `apply` em etapas, import do orçamento, armadilha dos IDs do WIF), `database.md` (S0-08: IAP, `psql`, logs, recriação do COS, rotação de senha, restauração), `oauth.md` (S0-09), `whitelist.md` (S0-14), `dev-local.md` (S0-16), `deploy.md` (S0-17: fluxo, trava, `DEPLOY_ENABLED`, migração falha, rollback, primeiro deploy).

### 8.7 `Dockerfile` (S0-16; DP-17)
Uma imagem só serve o app (`CMD`) e roda o job (o Cloud Run Job sobrescreve `command`/`args`, 4.3). Os `FROM` levam o **digest** da seção 1.2 (o Dependabot, ecossistema `docker`, atualiza tag e digest). O contexto de build é a raiz do repositório filtrada pelo `.dockerignore` (1.8), que impede o `node_modules` do Windows de entrar na imagem.
```dockerfile
# Build stage: install, build web and server, and prune the server to production dependencies.
FROM node:26.15.0-trixie-slim@sha256:d1bc497dd8ceb2b022365a924f667bca16d1cfe64079911ede70f426a8346818 AS build
WORKDIR /app
RUN npm install --global pnpm@12.29.0
# The whole repository (minus .dockerignore) is copied, so new workspace packages need no Dockerfile change.
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @searud/web run build \
 && pnpm --filter @searud/server run build \
 && pnpm --filter @searud/server --prod deploy /out

# Runtime stage: production dependencies, the server bundle (main.mjs and job.mjs), migrations and the SPA.
FROM node:26.15.0-trixie-slim@sha256:d1bc497dd8ceb2b022365a924f667bca16d1cfe64079911ede70f426a8346818 AS runtime
ARG GIT_SHA=dev
ENV NODE_ENV=production \
    APP_VERSION=${GIT_SHA} \
    PUBLIC_DIR=/app/public \
    MIGRATIONS_DIR=/app/drizzle \
    PORT=8080
WORKDIR /app
COPY --from=build --chown=node:node /out/ ./
COPY --from=build --chown=node:node /app/apps/web/dist ./public
USER node
EXPOSE 8080
CMD ["node", "dist/main.mjs"]
```
- `pnpm --filter ... --prod deploy /out` (os dois sinalizadores vêm **antes** de `deploy`; o destino precisa estar vazio) monta um `node_modules` de produção isolado; desde o pnpm 12.2 não exige `injectWorkspacePackages` (fonte: https://pnpm.io/cli/deploy). Como `@searud/*` são `devDependencies` do servidor e entram no bundle do esbuild, não há dependência de workspace em produção.
- **Sem `ENTRYPOINT`**: `docker run searud:local node dist/job.mjs migrate` troca só o `CMD`, e o Cloud Run Job faz o equivalente. Sem `HEALTHCHECK` (o Cloud Run usa o probe da 4.2). O processo 1 é o Node, que trata `SIGTERM` (2.2).
- **Teste local** (Docker Desktop; no Linux acrescentar `--add-host=host.docker.internal:host-gateway`): `docker build --build-arg GIT_SHA=test -t searud:local .`, depois `docker run --rm -p 8080:8080 -e DATABASE_URL=postgres://searud:searud@host.docker.internal:5432/searud ...` (mais as variáveis obrigatórias do `.env.example`). `/healthz` deve devolver `version` = `test`.
- A imagem **não** pode conter `.env`, `.git`, `infra/`, `docs/` nem `.specs/` (garantido pelo `.dockerignore`; conferir com `docker run --rm searud:local ls -la /app`).

---

## 9. Custos esperados da S0

Meta da fundação (D15, `stack.md`): **~US$ 0–3/mês**. Preços de tabela, `us-central1`, conferidos em 2026-12-12 nas páginas de preço do Google (links no Apêndice B). As faixas gratuitas valem **por conta de faturamento**.

| Item | Consumo previsto na S0 | Preço de tabela | Custo mensal esperado |
|---|---|---|---|
| VM `e2-micro` `searud-db` | 1 VM não preemptível, 24 h | Always Free (1 por conta, `us-central1`) | US$ 0 |
| Discos `pd-standard` | 10 GB boot + 10 GB dados (a `chatbot-db` parada já usa 10 GB dos 30 GB gratuitos) | grátis até 30 GB-mês; depois ~US$ 0,04/GB-mês | US$ 0 |
| Snapshots do disco de dados | ~1 a 3 GB armazenados (incrementais, 7 dias) | US$ 0,05/GB-mês, sem faixa gratuita | US$ 0,05 a 0,15 |
| IP externo | nenhum | US$ 0,005/h (~US$ 3,65/mês) por IPv4 em uso; a faixa gratuita da e2-micro **não** cobre | US$ 0 |
| Cloud NAT | nenhum | US$ 0,0014/h por VM + US$ 0,005/h do IP + US$ 0,045/GiB (~US$ 4,70/mês parado) | US$ 0 |
| Cloud Run (serviço e job) | ~16 h de jogo/mês ≈ 58 mil vCPU-s e 29 mil GiB-s; 30 deploys × ~1 min de job ≈ 2 mil vCPU-s | grátis: 2 M requisições, 180 mil vCPU-s, 360 mil GiB-s; depois US$ 0,000018/vCPU-s e US$ 0,000002/GiB-s | US$ 0 |
| Artifact Registry | app (≤ 5 imagens com camadas compartilhadas) + espelho do Postgres (~0,15 GB) ≈ 0,4 a 0,7 GB | 0,5 GB grátis; depois US$ 0,10/GB-mês | US$ 0 a 0,02 |
| Secret Manager | 4 segredos, 1 a 2 versões ativas cada, poucos acessos | 6 versões ativas grátis por conta; depois US$ 0,06/versão/mês; 10 mil acessos grátis | US$ 0 |
| Cloud Storage | estado (KB) + ~30 dumps de poucos MB | 5 GB-mês grátis em regiões dos EUA; 5 mil operações Classe A grátis | US$ 0 |
| Logging e Monitoring | MBs | 50 GiB de logs grátis por mês | US$ 0 |
| Domain mapping, IAP, WIF/STS, alerta de orçamento | n/a | sem cobrança | US$ 0 |
| Saída de rede (Cloud Run → navegadores) | MBs (SPA de ~1 MB por visita) | ~1 GB grátis; depois ~US$ 0,12/GB | US$ 0 |
| GitHub Actions | repo público, runners padrão | grátis | US$ 0 |
| **Total esperado** | | | **~US$ 0,1 a 0,5/mês** (a meta da D15 é ~US$ 0–3) |

### 9.1 O que pode gerar cobrança inesperada
1. **WebSocket aberto sem parar (aba esquecida que reconecta).** Com cobrança por requisição, a conexão mantém a instância ativa: 1 vCPU + 512 MiB por 30 dias ≈ (2,59 M − 0,18 M vCPU-s) × US$ 0,000018 + (1,30 M − 0,36 M GiB-s) × US$ 0,000002 ≈ **US$ 45/mês**. Mitigação: regra de custo da 2.9 (o cliente fecha com a aba oculta) e o alerta de R$ 150.
2. **`min-instances ≥ 1`** (cobra o tempo ocioso; estimativa de US$ 5 a 10 por mês por instância de 1 vCPU e 512 MiB) ou **qualquer verificação periódica** (uptime check, `curl` em `cron`, probe de vida) que mantenha a instância acordada.
3. **Religar a `chatbot-db`** (segunda e2-micro, ~US$ 6/mês) ou **passar de 30 GB** de disco padrão na conta (US$ 0,04/GB-mês).
4. **IP externo ou NAT "só para testar" e esquecido** (US$ 3,65 ou US$ 4,70 por mês). **Balanceador global**, se o domain mapping for abandonado: ~US$ 18/mês ou mais só pela regra de encaminhamento.
5. **Versões de segredo acumuladas** (mais de 6 ativas na conta: US$ 0,06 cada) e **imagens do Artifact Registry** sem limpeza.
6. **Snapshots** com retenção ou frequência maiores; **logs em `debug`** em produção acima de 50 GiB.
7. **Saída de rede de arquivos pesados** (mapas e imagens da S5 em diante): revisar na S5.
8. O alerta de orçamento **só avisa, não corta** (R18): quem reage é o dono.

---

## 10. Critérios de aceite da S0
Do roadmap: *o dono e um amigo logam na URL; um não-whitelisted é barrado; um PR de teste de um amigo passa nos gates e o merge publica sozinho; derrubar a revisão e subir de novo não quebra nada.* A S0 só termina quando **todos** os itens abaixo têm evidência (a S0-19 os percorre com um amigo).

| # | Critério | Como verificar | Evidência |
|---|---|---|---|
| A1 | O dono loga | `https://searud.vhmac.com` → "Entrar com Google" → volta logado | `GET /api/me` 200; no DevTools o cookie `__Host-searud_sid` tem `HttpOnly`, `Secure`, `SameSite=Lax` |
| A2 | Um amigo loga | e-mail dele em `searud-allowed-emails` + `whitelist sync` | login ok, `last_login_at` preenchido |
| A3 | E-mail fora da whitelist é barrado | logar com uma conta Google não listada | tela "Este e-mail não tem acesso"; **nenhuma linha nova** em `users` e `sessions` (`select count(*)` pelo `psql` da VM); log `auth.denied` com e-mail mascarado |
| A4 | PR de teste de um amigo passa nos gates | PR por fork alterando um arquivo inócuo | `checks`, `terraform`, `analyze (javascript-typescript)`, `analyze (actions)` e `dependency-review` verdes; a primeira execução exigiu aprovação do dono; sem aprovação o merge é bloqueado |
| A5 | O merge publica sozinho | squash merge do PR | workflow `deploy` verde (≤ ~10 min); `https://searud.vhmac.com/healthz` devolve `version` = SHA do merge; o job `migrate` rodou |
| A6 | Derrubar a revisão e subir de novo não quebra nada | depois de A5 há uma revisão nova e uma antiga: (1) logado no navegador; (2) `gcloud run revisions delete <antiga> --region us-central1`; (3) recarregar: continua logado (a sessão está no Postgres); (4) ficar ~15 min sem tráfego até o Cloud Run zerar as instâncias e abrir de novo (partida a frio, ainda logado); (5) `gcloud compute instances reset searud-db --zone us-central1-a` e acompanhar `/readyz` voltar a 200 sozinho, sem deploy | nada perdido; o Postgres volta pelo systemd; o pool reabre as conexões |
| A7 | A trava funciona | teste automatizado do `live-gate.sh` em `apps/server/src/test/scripts/live-gate.test.ts` (7.5): servidor HTTP falso em `127.0.0.1` e um `gcloud` falso no `PATH`; `{"live":[]}` → saída 0; `{"live":[{"id":"x"}]}` → 1; HTTP 500 → 1; JSON inesperado → 1; sem token → 1; imagem `hello` → 0 sem chamar o servidor; `SKIP_LIVE_CHECK=true` → 0; mais o passo verde no deploy real | `pnpm test` verde no CI; passo "Live-session lock" verde nos dois pontos do deploy |
| A8 | WebSocket pelo domínio | com o app aberto, o indicador fica "Conectado" por ≥ 10 min em `https://searud.vhmac.com`; após um deploy reconecta sozinho | confirma o caminho domain mapping → Cloud Run → WebSocket (R01) |
| A9 | Backup e restauração | `sudo systemctl start searud-pgdump.service` na VM; `gcloud storage ls gs://rpg-mesa-prod-backups/pg/`; restaurar em banco de teste (3.7); `gcloud compute snapshots list` | objeto presente, restauração conferida (tabelas e contagens), snapshot diário existente |
| A10 | Terraform limpo | `terraform plan` local | "No changes"; `fmt` e `validate` verdes no CI |
| A11 | Segurança de configuração | VM sem IP externo (`gcloud compute instances describe searud-db --zone us-central1-a --format='value(networkInterfaces[0].accessConfigs)'` vazio); sem Cloud NAT (`gcloud compute routers list` vazio ou sem NAT configurado); nenhuma chave de SA (`gcloud iam service-accounts keys list --managed-by=user --iam-account=<cada SA>` vazio); push direto na `main` recusado; disparar o workflow `deploy` (`gh workflow run deploy.yml --ref <branch-de-teste>`) numa branch que não seja `main` é recusado (política de branch do Environment `production` e, se ela fosse contornada, a condição do WIF); secret scanning e push protection ligados (`gh api repos/euvhmac/searud --jq .security_and_analysis`) | saídas conferidas |
| A12 | Dependências e Dependabot | aba *Dependency graph* lista as dependências do `pnpm-lock.yaml`; `dependabot.yml` aceito sem erro | grafo não vazio (R12) |
| A13 | Custos | Billing, relatório de 7 dias após o deploy | nenhum SKU inesperado; consumo dentro da seção 9 |

---

## 11. Riscos e pontos a validar antes de executar (para o dono decidir)
| ID | Risco ou ponto | Por que importa | Como validar ou mitigar | Decisão do dono |
|---|---|---|---|---|
| R01 | **Domain mapping está em Preview**, "não recomendado para produção" por latência, e **WebSocket por ele não é documentado** | O login e o tempo real da S2 passam por esse caminho | Medir TTFB do domínio × `run.app` na S0-10 e rodar A8; a URL `run.app` segue ativa | Plano B se falhar: `run.app` como URL canônica (muda `PUBLIC_URL` e as URIs do OAuth) ou balanceador global (~US$ 18+/mês, contra a meta de custo). **Decidido (fundação D20):** testar na S0 (S0-10 e A8); se falhar, a escolha entre `run.app` e o balanceador volta para o dono |
| R02 | **Políticas da org**: restrição de domínio (`iam.allowedPolicyMemberDomains`) bloqueia `allUsers`; pode também recusar `workloadIdentityUser` para o `principalSet`; rede `default`; `requireOsLogin` | Falhas de `apply` que dependem de política | `invoker_iam_disabled = true` contorna o `allUsers`; rodar as checagens do Apêndice C **antes** da S0-07; se o `apply` recusar o `principalSet`, voltar ao dono | A spec **não** pede mudar a org; exceção de política é do dono |
| R03 | Verificação do domínio é **por conta Google** | `google_cloud_run_domain_mapping` falha se o `apply` usar outra conta | `gcloud domains list-user-verified` com a conta do `apply` | Confirmar a conta |
| R04 | **e2-micro (1 GB, CPU compartilhada) e `pd-standard` de 10 GB**: o disco padrão não tem piso de desempenho e entrega 0,75 IOPS de leitura e 1,5 de escrita **por GiB** (fórmula da documentação; para 10 GiB, ~7,5 e ~15 IOPS, valores calculados) e cada evento é um commit com `fsync` | Latência de commit pode estragar a "persistir antes de transmitir" | Na S0-08, medir com `pg_test_fsync` e `pgbench` (5 clientes) e anotar p95 do commit; alvo ≤ ~50 ms | Se não passar: `pd-balanced` de 10 GB (~US$ 1/mês, **sai da faixa gratuita**, contra a D15). `synchronous_commit = off` **não** é opção sem decisão sua |
| R05 | **Espelho do Docker Hub no Artifact Registry**: cota anônima (100 pulls/6 h por IP, e o AR sai de IPs compartilhados), prefixo `library/` não documentado | A VM não sobe o Postgres sem a imagem | Pré-checagem de caminho (3.4); `Restart=always` insiste sozinho | Escolher o plano B: credencial do Docker Hub, espelho manual ou NAT temporário (~US$ 4,70/mês) |
| R06 | **Backup**: RPO de 24 h; falha silenciosa (a S0 não tem alerta); retenção de 30 dias apaga tudo se o backup parar por 30 dias | Perda de dados sem aviso | Teste de restauração na S0-19; checagem mensal manual; snapshots independentes | Quando automatizar o alerta (proposta: S2) |
| R07 | **COS sem atualização automática** (recriar a cada ~3 meses); ferramentas do host (`curl`, `sed`, `blkid`) não documentadas | VM defasada ou script de backup quebrado | `command -v` na S0-08; plano B com a imagem `google-cloud-cli:595.0.0-alpine` (~117 MiB) | Aceitar a rotina de recriação |
| R08 | **Cobrança por WebSocket aberto** e por `min-instances`/pings | Pode virar ~US$ 45/mês sem ninguém notar | Regra de custo 2.9; alerta de R$ 150; seção 9.1 | **Decidido (fundação D21):** regra do cliente aprovada (fecha o socket após 5 min de aba oculta e reconecta ao voltar); alerta segue em R$ 150 |
| R09 | **Religar a `chatbot-db`** consome a vaga da e2-micro grátis | Cobrança de ~US$ 6/mês | Aviso no runbook | Ciente |
| R10 | **WIF**: ID de pool/provider não é reaproveitável por ~30 dias; renomear/transferir o repositório quebra o `attribute_condition` | Deploy parado | Não rodar `destroy`/renomear em teste; manter `repository_id` na condição | Ciente |
| R11 | **Terraform**: `google` 8.x, Terraform 1.17, atributos *write-only*; propagação de APIs; `apply` por uma pessoa só no Windows | Erros de `apply` | `apply` em etapas; LF forçado por `.gitattributes`; lock multiplataforma | Ciente |
| R12 | **Ferramentas muito novas**: pnpm 12 (grafo de dependências e Dependabot), TypeScript 7 (**sem API programática**), Vite 8, Biome 2.6 | Ferramenta que importa `typescript` pode quebrar; `dependency-review` pode ficar cego | Regra: se algo quebrar, fixar `typescript@6.0.3` e registrar; A12 verifica o grafo | Autorizar o fallback para TS 6.0.3? |
| R13 | **PR de fork**: a primeira execução precisa de aprovação do dono; a *allowlist* de actions barra PR legítimo que traga uma action nova | Atrito para amigos | Documentar em `CONTRIBUTING.md`; o dono amplia a lista quando aceitar | Ciente |
| R14 | ~~Node 24 está em manutenção; o Node 26 é LTS ativo desde out/2026~~ | Escolha de runtime com suporte mais longo | **Resolvido (fundação D19):** a spec usa Node 26.15.0 (`.nvmrc`, `engines`, `Dockerfile`, `@types/node` 26.6.12) | — |
| R15 | **Rollback manual × Terraform**: `update-traffic` é desfeito pelo próximo `apply` ou deploy; migrações destrutivas não têm volta | Estado inconsistente após incidente | Regra "expandir/contrair"; rollback = reverter PR | Ciente |
| R16 | **Partida a frio** com `min = 0` e Direct VPC (≥ 1 min) | O primeiro acesso da noite demora | Aceitável para um grupo de amigos; probe tolera 3 min | Aceitar, ou `min = 1` (custo contínuo)? |
| R17 | **Antes do primeiro push público**: (a) **licença indefinida** (sem `LICENSE`, "todos os direitos reservados"; PR de amigo fica ambíguo; sugestão: MIT); (b) revisar `docs/VTTs e Ferramentas…md` por trechos de livros; (c) `docs/arte/moodboard/v1-cena-gemini.png` e os termos de uso de imagens geradas ("Em aberto" no `AGENTS.md`); (d) `.specs/fundacao/grill.md` D14 cita o **nome** da organização (não é ID) | O repo é público, inclusive `.specs/` e `docs/` | Revisão na S0-01 | (a) **MIT** (fundação D22); (b) revisada pelo Claude em 2026-12-13; (d) o nome da org já saiu do log; (c) liberado para o repo público (exploração D29, 2026-12-13) |
| R18 | O alerta de orçamento **só avisa**; o `import` exige espelhar o que existe | Sem corte automático; `plan` com diferença inesperada | Seção 5.9; não aplicar com diferença no orçamento sem entender | Aceitar |
| R19 | **Whitelist**: administração pendente (S1); o e-mail que o Google devolve pode diferir do esperado (`googlemail.com`, pontos) | Amigo barrado por engano | A CLI compara exato; no bloqueio, o log mostra o e-mail mascarado; o amigo diz qual conta escolheu | Ciente |
| R20 | **OAuth "Externo" em produção** sem verificação de marca | Aviso de app não verificado se o Google pedir | Só escopos `openid email profile` | Ciente |
| R21 | **Segredos**: versões ativas contam preço; rotação de senha do banco é manual; `latest` não fixa versão | Custo pequeno e risco de rotação mal feita | Runbook de rotação (3.6) | Ciente |

---

## Apêndice A · Decisões propostas (as que os logs não cobriam)
Todas ficam como **decisão proposta** até o dono aprovar esta spec; depois podem virar D19 em diante em `.specs/fundacao/grill.md`.

| ID | Decisão proposta | Justificativa curta | Seção |
|---|---|---|---|
| DP-01 | Zona `us-central1-a` | qualquer zona de `us-central1` mantém a e2-micro grátis | 0.7 |
| DP-02 | VPC `searud` com duas sub-redes; sem NAT, sem IP externo, sem conector VPC; IP interno fixo | menor custo e superfície; Direct VPC pede `/26` | 3.2 |
| DP-03 | VM em COS, Postgres em contêiner por systemd via cloud-init, disco de dados separado, sem auto-update, recriação trimestral | COS traz Docker sem internet; reinício previsível | 3.1, 3.3 |
| DP-04 | Imagem do Postgres via repositório remoto do AR; planos B, C e D | atende "sem IP externo e sem NAT"; Docker Hub é risco de cota | 3.4 |
| DP-05 | Papel único (superusuário da imagem), um banco, sem TLS interno na S0 | rede privada single-tenant; separar papéis e TLS na S2 | 2.6, 3.6 |
| DP-06 | Snapshot 08:00 UTC/7 dias; `pg_dump -Fc` 07:00 UTC; bucket com 30 dias; VM só `objectCreator`; upload pela API JSON; senha lida só na 1ª inicialização | simples, sem NAT, backups a salvo de VM comprometida | 3.5, 3.7 |
| DP-07 | Segredos: contêineres no Terraform; `db-password` e `cookie-secret` efêmeros e *write-only*; OAuth e whitelist sem versão no Terraform; Cloud Run lê `latest` | segredos fora do state; sem placeholder que esconda o valor real | 4.4, 5.6 |
| DP-08 | Cloud Run 1 vCPU/512 MiB, por requisição, gen2, só probe de inicialização `/readyz`, ligado por `enable_startup_probe` | mínimo para 5 jogadores; probe exercita o Direct VPC; probe de vida poderia manter a instância acordada | 4.2 |
| DP-09 | Acesso público com `invoker_iam_disabled`; `run.app` mantida; redirecionamento para o host canônico | app público sem checagem de IAM; a org **não** bloqueia `allUsers` (verificado), mas o flag dispensa o binding | 2.7, 4.5 |
| DP-10 | Um job `searud-job` para migrar e para a whitelist; quatro SAs | reuso de imagem e rede; privilégio mínimo | 4.3, 4.4 |
| DP-11 | Serviço e job nascem com a imagem `hello` e `ignore_changes` na imagem; deploy só pelo CI | valida domínio e rede antes do app; evita ciclo infra ↔ imagem | 4.2 |
| DP-12 | WIF: pool `searud-github`, provider `github-actions`, condição = repo + `repository_id` + `main` + Environment `production` | reforço da condição exigida pela `stack.md` | 5.8 |
| DP-13 | `apply` local em etapas, um módulo, sem workspaces | erros pequenos e cedo; um ambiente | 5.1, 5.11 |
| DP-14 | Bucket de estado por script `gcloud` fora do Terraform; sem variável de ID de organização | ovo e galinha; nenhum recurso usa a org | 5.2, 5.3 |
| DP-15 | Limpeza no repo do app (7 d sem tag, 14 d com tag, manter 5); sem limpeza no espelho | não crescer; o cache é reserva do Docker Hub | 3.4, 5.5 |
| DP-16 | Terraform ≥ 1.11 (CI 1.17.3), `google ~> 8.12`, `random ~> 3.9`, lock multiplataforma | *write-only* exige 1.11; o dono usa Windows | 5.1 |
| DP-17 | Pacotes internos *just-in-time*; servidor empacotado com esbuild (`.mjs`); Dockerfile multi-stage com `pnpm deploy --prod`; `rules` e `vision` só esqueleto e teste; `routeTree.gen.ts` commitado | menos camadas de build; a `stack.md` não define bundler | 1.4, 1.7, 2.10, 8.7 |
| DP-18 | TypeScript 7.0.2, com fallback 6.0.3 | compilador nativo; `tsconfig` compatível com ambos | 1.4 |
| DP-19 | Estilo Biome (espaços, 2, 100 colunas, aspas simples, `;`), só em código | os docs em português não podem ser reformatados por ferramenta | 1.5 |
| DP-20 | pnpm: `saveExact`, `minimumReleaseAge` de 3 dias, `strictDepBuilds`, `blockExoticSubdeps`, `allowBuilds` só esbuild; sem `trustPolicy` | cadeia de suprimentos sem falsos positivos | 1.3 |
| DP-21 | Testes: Vitest `projects`; Postgres real nos de integração (serviço no CI, compose local); happy-dom + Testing Library; banco por arquivo; falta de banco falha no CI | testar SQL de verdade; "pulado" nunca vira verde | 1.6 |
| DP-22 | Auth: sessão opaca de 30 dias absolutos (hash no banco), cookie `__Host-`, estado OIDC assinado, CSRF por `Origin`, rate limit, helmet (HSTS sem subdomínios), `trustProxy: 1` | padrão seguro sem biblioteca extra | 2.4 |
| DP-23 | Whitelist na S0: só o dono, por CLI `sync`/`list` a partir de segredo; comparação exata em minúsculas | fecha a pendência sem UI; UI e convites ficam para a S1 | 2.5 |
| DP-24 | Tabela de login `sessions`; sessões de jogo serão `game_sessions` | evita colisão com o ciclo da sessão (domínio D8) | 2.6 |
| DP-25 | Trava: `GET /internal/live-sessions` com ID token da SA de deploy; falha fechada; `skip_live_check` | contrato estável; a S2 só troca o provedor | 2.8, 7.5 |
| DP-26 | `DEPLOY_ENABLED` como chave geral e guarda de execução obsoleta | pausar deploys sem editar código; reexecução antiga não reverte produção | 7.4 |
| DP-27 | `/ws` de diagnóstico e regra de custo do cliente (fecha com a aba oculta por mais de 5 min) | prova cedo o caminho WebSocket; evita cobrança 24/7 | 2.9 |
| DP-28 | UI provisória na S0 | a cara de jogo vem na I2 e na S1 | 2.12 |
| DP-29 | Migrações compatíveis com a revisão anterior; checagem de arquivos gerados no CI | o deploy aplica o esquema antes da troca | 2.6, 7.6 |
| DP-30 | Amigos contribuem por fork; aprovação do primeiro run (`first_time_contributors`) | sem acesso de escrita; CI sem segredos | 7.7 |
| DP-31 | Dois rulesets: gates sem bypass; revisão (1 aprovação, code owner) com bypass do dono só em PR | o dono é o único mantenedor e autor dos PRs dos agentes | 7.7 |
| DP-32 | CODEOWNERS com `*`, `.github/`, `infra/` e `Dockerfile` | fecha a pendência "CODEOWNERS?" dos logs | 8.1 |
| DP-33 | Actions: SHA obrigatório e *allowlist*, token somente leitura, `ubuntu-24.04`, gcloud e Docker do runner, build com `docker build` (sem buildx) | menos ações de terceiros | 7.4, 7.7 |
| DP-34 | CodeQL com `javascript-typescript` e `actions` | cobre também os workflows | 7.2 |
| DP-35 | Dependabot em npm, actions, docker, compose e terraform; semanal; cooldown de 7 dias; majors de Node e Postgres ignorados | atualizar com freio | 7.3 |
| DP-36 | Merge só por squash; título do PR em Conventional Commits | histórico linear e legível | 7.7 |
| DP-37 | ADR 0006 (deploy seguro) além das cinco pedidas | registra a trava e a regra de migração | 8.5 |
| DP-38 | Runbooks em `docs/runbooks/` | o dono opera sem reler a spec | 8.6 |
| DP-39 | Guarda anti-vazamento no CI (e-mails, IDs de faturamento e org, chaves) | aplica a regra dura do `AGENTS.md` | 7.1 |
| DP-40 | Sem ambiente de homologação | custo e simplicidade (D8); proteção por gates, probe e *revert* | 0.3 |
| DP-41 | `docker build` (sem push) em todo PR, dentro do job `checks`; `docker-compose.yml` e `.env.example` nascem já na S0-02 | um `Dockerfile` quebrado só apareceria no deploy; as tarefas de servidor precisam de Postgres local | 7.1, 1.9 |

## Apêndice B · Fontes consultadas (2026-12-12)
**Google Cloud:** Direct VPC egress https://docs.cloud.google.com/run/docs/configuring/vpc-direct-vpc · domain mapping https://docs.cloud.google.com/run/docs/mapping-custom-domains · segredos no Cloud Run https://docs.cloud.google.com/run/docs/configuring/services/secrets · papéis do Cloud Run https://docs.cloud.google.com/run/docs/reference/iam/roles · acesso público https://docs.cloud.google.com/run/docs/authenticating/public · orgs seguras por padrão https://docs.cloud.google.com/resource-manager/docs/secure-by-default-organizations · WebSockets https://docs.cloud.google.com/run/docs/triggering/websockets · afinidade de sessão https://docs.cloud.google.com/run/docs/configuring/session-affinity · instâncias máximas https://docs.cloud.google.com/run/docs/configuring/max-instances e mínimas https://docs.cloud.google.com/run/docs/configuring/min-instances · Private Google Access https://docs.cloud.google.com/vpc/docs/configure-private-google-access · repositórios remotos do Artifact Registry https://docs.cloud.google.com/artifact-registry/docs/repositories/remote-repo, https://docs.cloud.google.com/artifact-registry/docs/repositories/create-dockerhub-remote-repository e https://docs.cloud.google.com/artifact-registry/docs/repositories/remote-overview · COS https://docs.cloud.google.com/container-optimized-os/docs/how-to/create-configure-instance, https://docs.cloud.google.com/container-optimized-os/docs/how-to/run-container-instance, https://docs.cloud.google.com/container-optimized-os/docs/concepts/disks-and-filesystem e https://docs.cloud.google.com/container-optimized-os/docs/concepts/auto-update · IAP TCP https://docs.cloud.google.com/iap/docs/using-tcp-forwarding · desempenho de discos https://docs.cloud.google.com/compute/docs/disks/performance · snapshots agendados https://docs.cloud.google.com/compute/docs/disks/scheduled-snapshots · upload simples ao GCS https://docs.cloud.google.com/storage/docs/uploading-objects · `versions.access` https://docs.cloud.google.com/secret-manager/docs/access-secret-version · token de metadados https://docs.cloud.google.com/compute/docs/access/authenticate-workloads · faixa gratuita https://docs.cloud.google.com/free/docs/free-cloud-features · preços https://cloud.google.com/run/pricing, https://cloud.google.com/vpc/network-pricing, https://cloud.google.com/nat/pricing, https://cloud.google.com/compute/disks-image-pricing, https://cloud.google.com/secret-manager/pricing e https://cloud.google.com/artifact-registry/pricing · consentimento OAuth https://support.google.com/cloud/answer/15549945.
**Terraform:** documentação do provedor `hashicorp/google` (`cloud_run_v2_service`, `cloud_run_v2_job`, `cloud_run_domain_mapping`, `iam_workload_identity_pool_provider`, `secret_manager_secret_version`, `billing_budget`, `compute_resource_policy`, `artifact_registry_repository`) em https://registry.terraform.io/providers/hashicorp/google/latest/docs e, em texto, https://raw.githubusercontent.com/hashicorp/terraform-provider-google/main/website/docs/r/cloud_run_domain_mapping.html.markdown (idem `cloud_run_v2_service`, `secret_manager_secret_version`) · bloco `import` https://developer.hashicorp.com/terraform/language/block/import.
**GitHub:** claims do OIDC https://docs.github.com/en/actions/reference/security/oidc · rulesets https://docs.github.com/en/rest/repos/rules · permissões de Actions https://docs.github.com/en/rest/actions/permissions · ambientes https://docs.github.com/en/rest/deployments/environments · repositório https://docs.github.com/en/rest/repos/repos · opções do CodeQL https://docs.github.com/en/code-security/reference/code-scanning/workflow-configuration-options · grafo de dependências https://docs.github.com/en/code-security/reference/supply-chain-security/dependency-graph-supported-package-ecosystems · opções do Dependabot https://docs.github.com/en/code-security/dependabot/working-with-dependabot/dependabot-options-reference · `google-github-actions/auth` https://github.com/google-github-actions/auth.
**Ferramentas:** pnpm https://pnpm.io/settings, https://pnpm.io/cli/deploy, https://pnpm.io/supply-chain-security · TypeScript 7.0 https://devblogs.microsoft.com/typescript/announcing-typescript-7.0/ · Biome https://biomejs.dev/reference/configuration/ · Vitest https://vitest.dev/guide/projects · TanStack Router https://tanstack.com/router/latest/docs/framework/react/installation/with-vite · `openid-client` https://github.com/panva/openid-client · Fastify: https://github.com/fastify/fastify-static, https://github.com/fastify/fastify-websocket e https://github.com/fastify/fastify-cookie · Drizzle https://orm.drizzle.team/docs/migrations · Docker Hub, limites de pull https://docs.docker.com/docker-hub/usage/pulls/.

## Apêndice C · Verificações prévias, **somente leitura**
Rodar antes das tarefas de infraestrutura; nenhuma altera estado (se algum pedir para ativar uma API, não ativar: anotar e seguir).
```bash
gcloud auth list --filter=status:ACTIVE --format='value(account)'      # which account will run terraform
gcloud domains list-user-verified                                       # vhmac.com must be listed for that account
for c in iam.allowedPolicyMemberDomains iam.disableServiceAccountKeyCreation \
         run.managed.requireInvokerIam compute.requireOsLogin \
         compute.skipDefaultNetworkCreation compute.vmExternalIpAccess storage.uniformBucketLevelAccess; do
  echo "== ${c}"; gcloud org-policies describe "${c}" --effective --project rpg-mesa-prod 2>&1 | head -20
done
gcloud compute instances list --format='table(name,zone.basename(),machineType.basename(),status)'
gcloud compute disks list --format='table(name,zone.basename(),type.basename(),sizeGb)'   # free-tier disk math
gcloud services list --enabled --project rpg-mesa-prod --format='value(config.name)'
gcloud billing budgets list --billing-account=<BILLING_ACCOUNT_ID>
gcloud billing budgets describe <BUDGET_ID> --billing-account=<BILLING_ACCOUNT_ID>  # mirror this in budget.tf
gh api users/euvhmac --jq .id                                           # owner numeric id (ruleset bypass)
gh api repos/euvhmac/searud --jq .id                                    # repository numeric id (tfvars, WIF condition)
terraform version; node -v; docker --version; gcloud version
```
