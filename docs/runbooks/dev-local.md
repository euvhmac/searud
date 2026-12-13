# Runbook · Desenvolvimento local

Como rodar o Searud no seu computador: instalar, subir o banco, rodar o servidor e o site, entrar com o seu e-mail, rodar os testes, criar uma migração e testar a imagem Docker. Serve ao dono e aos amigos que contribuem. Os comandos valem para Linux e para o Git Bash do Windows.

Fonte: `.specs/sprint-00/spec.md`, seções 1.9, 2.1, 2.5, 2.6 e 8.7.

**Regras que valem sempre**
- O `.env` é só seu e o git o ignora. Segredos e o seu e-mail real moram nele, **nunca** no `.env.example`, nos testes ou num commit: o repositório é público (veja o `CONTRIBUTING.md`).
- As credenciais do banco local (`searud` / `searud`) são só de desenvolvimento: nunca as reutilize em outro lugar.
- Os scripts do `package.json` funcionam no Windows e no Linux. Os comandos com `\` no fim da linha são para o Git Bash; no PowerShell, escreva-os numa linha só.

## 1. Pré-requisitos

| Preciso de | Versão | Conferir |
|---|---|---|
| Git (no Windows, com o Git Bash) | recente | `git --version` |
| Node | **26.15.0** (arquivo `.nvmrc`) | `node -v` |
| pnpm | **12.29.0** (campo `packageManager`) | `pnpm -v` |
| Docker com Compose | recente | `docker compose version` |

- **Node:** com o [nvm](https://github.com/nvm-sh/nvm), `nvm install && nvm use` (ele lê o `.nvmrc`). No Windows com o nvm-windows, informe a versão: `nvm install 26.15.0` e `nvm use 26.15.0`.
- **pnpm:** `corepack enable` (se o seu Node trouxer o Corepack) ou `npm install --global pnpm@12.29.0`.
- **Docker:** só é preciso para o Postgres local, para os testes de integração e para testar a imagem (seção 6). No Windows, abra o Docker Desktop e espere o "Engine running" antes de rodar `pnpm db:up`.

## 2. Primeira vez

```bash
git clone https://github.com/euvhmac/searud.git
cd searud
pnpm install                                # dependências, com as versões exatas do lockfile
pnpm db:up                                  # Postgres 17.12 em contêiner, na porta 5432
cp .env.example .env                        # o seu arquivo local de variáveis
pnpm --filter @searud/server job migrate    # cria as tabelas no banco local
pnpm dev                                    # servidor em :8080 e site em :5173
```

Depois abra **`http://localhost:5173`** (e não a 8080: o login e o `PUBLIC_URL` apontam para a 5173, e em desenvolvimento quem serve o site é o Vite, que repassa `/api`, `/auth`, `/healthz` e `/ws` para o servidor).

O que cada passo faz:
- **`pnpm db:up`** sobe só o serviço `db` do `docker-compose.yml`, com um volume nomeado: os dados sobrevivem a `pnpm db:down`. Para apagar tudo e começar do zero: `docker compose down -v`. `docker compose ps` mostra `healthy` quando ele está pronto.
- **`.env`:** o servidor e a CLI leem o `.env` da raiz sozinhos (`node --env-file-if-exists`), sem `dotenv`. Variáveis do shell vencem as do arquivo. Em desenvolvimento a conexão com o banco vem de `DATABASE_URL`; em produção, das partes `DB_*`.
- **`job migrate`** aplica as migrações de `apps/server/drizzle`. O servidor **não** migra sozinho (no deploy quem migra é o Cloud Run Job). Rodar de novo, sem nada pendente, não faz nada.
- **`pnpm dev`** roda o Vite (5173, `strictPort`) e o servidor com recarga automática (8080).

Conferir que subiu:

```bash
curl http://localhost:5173/healthz     # {"status":"ok","version":"dev"}
curl http://localhost:8080/readyz      # {"status":"ready"}  (precisa do banco no ar)
```

## 3. Entrar com Google no ambiente local

Sem isto você vê a tela inicial, mas não entra. Precisa de três coisas:

1. **Um cliente OAuth** do Google com `http://localhost:5173/auth/callback` entre os URIs de redirecionamento. O cliente do projeto (S0-09, `docs/runbooks/oauth.md`) já o tem. Se você não é o dono, combine com ele (o segredo do cliente é dele) ou crie um cliente próprio num projeto Google seu. Cole o `GOOGLE_CLIENT_ID` e o `GOOGLE_CLIENT_SECRET` no **seu** `.env`.
2. **O seu e-mail na whitelist.** No `.env` (nunca no `.env.example`), troque os e-mails de exemplo pelo seu, um por linha, entre as aspas:

   ```text
   ALLOWED_EMAILS="
   voce@example.com
   "
   ```

   (`voce@example.com` é só um exemplo: o e-mail real fica no seu `.env` e em mais nenhum lugar.)
3. **Gravar a whitelist no banco local:**

   ```bash
   pnpm --filter @searud/server job whitelist sync --dry-run   # só mostra as contagens, não grava
   pnpm --filter @searud/server job whitelist sync
   ```

   A saída traz só contagens (`added`, `existing`, `total`), nunca e-mails.

Então abra `http://localhost:5173` e use "Entrar com Google". Com um e-mail fora da lista aparece "Este e-mail não tem acesso" e nenhuma linha é criada em `users` nem em `sessions`.

O login e a CLI da whitelist vêm das tarefas S0-13 e S0-14. Se o comando `whitelist` responder `unknown command`, elas ainda não estão na sua branch: atualize com `git pull`. A whitelist de produção é outro fluxo (`docs/runbooks/whitelist.md`, S0-14).

## 4. Checagens e testes

| Comando | O que faz |
|---|---|
| `pnpm check` | `lint` + `typecheck` + `test` + `build`: **rode antes de abrir o PR** |
| `pnpm test` | todos os testes (Vitest) · `pnpm test:watch` fica em modo contínuo |
| `pnpm test apps/server/src/config.test.ts` | um arquivo só |
| `pnpm test --project web` | um projeto só (`server` ou `web`) |
| `pnpm lint` · `pnpm lint:fix` | Biome: só o **código** (Markdown, YAML, HTML e SQL ficam de fora) |
| `pnpm typecheck` | TypeScript estrito em cada pacote |

Antes do PR, rode também `bash .github/scripts/check-no-sensitive.sh`: é a guarda do CI contra e-mails, IDs e chaves nos arquivos rastreados.

**Testes de integração** (`*.int.test.ts`, no servidor) usam o Postgres de verdade. Cada arquivo cria o próprio banco (`searud_test_<uuid>`), roda as migrações nele e o apaga no fim: os seus dados de desenvolvimento não são tocados. Eles precisam do `pnpm db:up` e leem a `DATABASE_URL` do ambiente ou do `.env` da raiz.

- **Armadilha:** com o `.env` presente e **sem o banco no ar**, esses testes **falham** (`ECONNREFUSED`) em vez de serem pulados. Eles só são pulados quando não há `DATABASE_URL` nem no ambiente nem no `.env`. A solução normal é `pnpm db:up`; para rodar só o resto sem Docker, tire o `.env` do caminho durante a execução (`mv .env .env.off`) e devolva depois.
- No CI a falta de `DATABASE_URL` é uma falha, de propósito: "pulado" nunca pode virar "verde".
- Se uma execução for interrompida, podem sobrar bancos `searud_test_*`. Liste e apague assim:

  ```bash
  docker compose exec db psql -U searud -d searud -c "select datname from pg_database where datname like 'searud_test_%'"
  docker compose exec db psql -U searud -d searud -c 'drop database "searud_test_<uuid>"'
  ```

## 5. Criar uma migração

O esquema do banco é definido em código e a migração é **gerada**, não escrita à mão.

1. Edite `apps/server/src/db/schema.ts`.
2. Gere a migração, com um nome curto e em inglês:

   ```bash
   pnpm --filter @searud/server run db:generate --name add_users_nickname
   ```

   Isso cria `apps/server/drizzle/NNNN_<nome>.sql` e atualiza `apps/server/drizzle/meta/`. Leia o SQL gerado. Sem `--name`, o drizzle-kit inventa um nome aleatório.
3. Aplique no banco local: `pnpm --filter @searud/server job migrate`.
4. Commite o `.sql`, a pasta `meta/` e o `schema.ts` **juntos**. O CI roda o gerador de novo e falha se sobrar alguma diferença ("Generated files are committed").

Regras (spec 2.6; veja também "Mudanças no banco de dados" no `CONTRIBUTING.md`):
- O Drizzle aplica **todas** as migrações pendentes numa única transação e não usa trava: nada de `CREATE INDEX CONCURRENTLY` nem de comando que não roda em transação.
- O deploy migra **antes** de trocar a versão do app, então toda migração precisa funcionar com a versão anterior do app: primeiro adicione, e só remova ou renomeie numa migração posterior. Não existe "desfazer": um erro se corrige para a frente, com outra migração.
- Para recomeçar o banco local do zero: `docker compose down -v`, `pnpm db:up` e `job migrate` (isso apaga os dados locais).

## 6. Testar a imagem Docker

O CI constrói a imagem em todo PR (passo "Docker image builds"), sem enviá-la a lugar nenhum. Localmente vale a pena quando você mexe no `Dockerfile`, no `.dockerignore` ou no build do servidor ou do site. Uma imagem só serve o app (`CMD`) e roda o job de migração (o Cloud Run Job troca o comando).

```bash
docker build --build-arg GIT_SHA=test -t searud:local .
```

`GIT_SHA` vira `APP_VERSION` e aparece em `/healthz` (sem o argumento, `dev`). Com o banco do compose no ar (`pnpm db:up`):

```bash
docker run --rm --name searud-test -p 8080:8080 \
  -e PUBLIC_URL=http://localhost:8080 \
  -e DB_HOST=host.docker.internal -e DB_PORT=5432 -e DB_NAME=searud -e DB_USER=searud -e DB_PASSWORD=searud \
  -e GOOGLE_CLIENT_ID=dev-placeholder.apps.googleusercontent.com -e GOOGLE_CLIENT_SECRET=dev-placeholder \
  -e COOKIE_SECRET=dev-only-cookie-secret-change-me-0123456789abcdef \
  searud:local
```

No Linux, acrescente `--add-host=host.docker.internal:host-gateway`. Em outro terminal:

```bash
curl http://localhost:8080/healthz          # {"status":"ok","version":"test"}
curl http://localhost:8080/readyz           # {"status":"ready"}
docker exec searud-test id                  # uid=1000(node): o processo não roda como root
docker run --rm searud:local ls -la         # o /app: dist, drizzle, node_modules, public e os package/pnpm-*; sem .env, .git, infra, docs nem .specs
```

O `ls -la` sem caminho lista o `WORKDIR` (`/app`). Não escreva `/app` no comando: o Git Bash troca um argumento que começa com `/` por um caminho do Windows (`C:/Program Files/Git/app`) antes de entregá-lo ao `docker`.

O job de migração roda na **mesma imagem**, só com as variáveis do banco (como o Cloud Run Job):

```bash
docker run --rm \
  -e DB_HOST=host.docker.internal -e DB_PORT=5432 -e DB_NAME=searud -e DB_USER=searud -e DB_PASSWORD=searud \
  searud:local node dist/job.mjs migrate
```

A saída termina em `"message":"migrations applied"` e o código de saída é 0.

Três avisos:
1. **A imagem define `NODE_ENV=production`, e em produção o servidor ignora a `DATABASE_URL`**: ele monta a conexão pelas partes `DB_*` (por isso o exemplo acima as usa, como o Cloud Run). Passando só a `DATABASE_URL`, o servidor para na subida com `missing variables: DB_HOST, DB_PORT, ...`. Se preferir a URL, acrescente `-e NODE_ENV=development` (aí os cookies perdem o `__Host-` e o `Secure` e o HSTS some: não é o modo de produção).
2. **`docker run --env-file .env` é uma armadilha.** O `.env` sobrescreve o que a imagem já define: o `PUBLIC_DIR=` **vazio** faz o servidor deixar de servir o site (`/` devolve `404` em JSON), o `NODE_ENV=development` tira a imagem do modo de produção e o `APP_VERSION=dev` esconde o `GIT_SHA`. Além disso, o `DATABASE_URL` do `.env` aponta para `localhost`, que dentro do contêiner é o próprio contêiner, e o `--env-file` do Docker não entende aspas nem valores de várias linhas (`ALLOWED_EMAILS`). Use `-e`, como acima.
3. **Logar** no contêiner em `http://localhost:8080` não funciona: o redirect do OAuth seria `http://localhost:8080/auth/callback`, que o cliente OAuth do projeto não tem (só a 5173), e em modo produção os cookies são `__Host-` com `Secure`, que exigem `https` (alguns navegadores, como o Safari, não abrem exceção para `localhost`). Este teste cobre `/healthz`, `/readyz`, o site e o job de migração.

## 7. Problemas comuns

| Sintoma | Causa provável | O que fazer |
|---|---|---|
| `pnpm: command not found`, ou versão diferente de 12.29.0 | pnpm não instalado ou desatualizado | seção 1 (`npm install --global pnpm@12.29.0`) |
| `Unsupported engine` ou erros estranhos no `pnpm install` | Node diferente de 26.15.0 | `node -v` e `nvm use` |
| `pnpm install` termina com "Packages awaiting approval: @tanstack/react-router, @tanstack/router-plugin" | aviso do pnpm 12 sobre pacotes que trazem *skills* para agentes de IA | **ignore**: não afeta a instalação nem o build. Não rode `pnpm approve` por conta própria: ele altera o `pnpm-workspace.yaml` |
| `docker compose`: "error during connect" ou "The system cannot find the file specified" (Windows) | o Docker Desktop não está aberto | abra-o, espere o "Engine running" e repita |
| `Bind for 0.0.0.0:5432 failed: port is already allocated` | outro Postgres (serviço do Windows, outro contêiner) usa a 5432 | pare o outro (`docker ps`; no PowerShell, `Get-Service *postgres*`) e repita `pnpm db:up` |
| `ECONNREFUSED 127.0.0.1:5432` (ou `::1:5432`) no servidor, no `job` ou nos testes | o banco não está no ar | `pnpm db:up` e espere `healthy` em `docker compose ps` (veja a armadilha da seção 4) |
| `Invalid configuration (missing variables: ...)` | falta variável no ambiente ou no `.env` | a mensagem lista só os **nomes**: compare com o `.env.example` (`cp .env.example .env` se não existe) |
| `Port 5173 is already in use` | outro Vite ou programa na porta. O Vite **não** troca de porta de propósito: o `PUBLIC_URL` e os redirects do OAuth apontam para a 5173 | feche o outro processo. No Windows: `netstat -ano \| findstr :5173` e `taskkill /PID <pid> /F`. No Linux: `lsof -i :5173` |
| `EADDRINUSE` na 8080 | outro servidor (ou a imagem da seção 6) na porta | feche-o: `docker ps` e `docker stop searud-test`, ou o mesmo `netstat` da linha acima |
| o site abre, mas as chamadas a `/api` e `/auth` falham | o servidor (8080) caiu ou ainda não subiu | olhe o terminal do `pnpm dev` e o `curl` da seção 2 |
| `$'\r': command not found` ao rodar um `.sh` (Windows) | o arquivo ficou com fim de linha do Windows (CRLF) | o `.gitattributes` força LF: restaure com `git checkout -- <arquivo>` |
| `host.docker.internal` não resolve (Linux) | o Docker do Linux não cria esse nome sozinho | `--add-host=host.docker.internal:host-gateway` no `docker run` |
| os testes de integração falham com `ECONNREFUSED` e você tem `.env` | o `.env` liga os testes, mas o banco está parado | seção 4 |

## 8. O que o CI roda (e como rodar igual)

O job `checks` do `.github/workflows/ci.yml` faz: a guarda anti-vazamento, `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm typecheck`, `pnpm test` (com um Postgres 17.12 e `CI=true`), `pnpm build`, a conferência dos arquivos gerados e o `docker build`. Para rodar o equivalente antes do PR:

```bash
pnpm check
bash .github/scripts/check-no-sensitive.sh
docker build --build-arg GIT_SHA=test -t searud:local .   # se mexeu em Dockerfile, .dockerignore ou build
```

Um check vermelho no PR não se contorna: reproduza a falha com os comandos acima, corrija a causa e envie outro commit.
