# Runbook · Whitelist (quem pode entrar)

Como o dono administra a lista de e-mails que podem fazer login no Searud: adicionar um amigo, tirar alguém, conferir o resultado e o que fazer quando um amigo é barrado. Quem opera é **o dono**; na S0 não existe interface nem convite (a S1 decide isso).

Para abrir o login a qualquer conta Google, sem lista, e depois voltar atrás, veja a seção 7.

Fonte: `.specs/sprint-00/spec.md`, seção 2.5 e risco R19. O código está em `apps/server/src/whitelist/` (a CLI em `cli.ts`, o acesso ao banco em `repo.ts`) e em `apps/server/src/job.ts`.

**Regras que valem sempre**
- **E-mail real nunca entra no git.** O repositório é público: nem em arquivo, teste, exemplo, issue, PR, mensagem de commit ou log colado. Os exemplos desta página usam `example.com`.
- A **fonte de verdade é o segredo `searud-allowed-emails`** (Secret Manager). A tabela `allowed_emails` no banco é só a cópia que o servidor consulta no login; a CLI copia do segredo para a tabela.
- Arquivo local com e-mails reais sempre se chama `*.local.txt`: o `.gitignore` o ignora. Ele continua no seu disco, então apague quando terminar.
- A CLI **só imprime contagens e e-mails mascarados** (`jo***@ex***.com`). Uma linha inválida da lista aparece pelo **número**, nunca pelo texto.

## 1. Como a lista funciona

| Item | Regra |
|---|---|
| Formato do segredo | um e-mail por linha; linhas em branco são ignoradas; linhas que começam com `#` são comentários. Vírgula também separa, mas uma linha por e-mail é o jeito certo. |
| Normalização | minúsculas e sem espaços nas pontas; repetidos viram um só. `DEV@example.com` e `dev@example.com` são o mesmo e-mail. |
| Comparação | **exata**, depois de normalizar. O mesmo nome em `gmail.com` e em `googlemail.com`, ou com e sem ponto no meio do nome, são endereços **diferentes** para o Searud, ainda que o Google os trate como a mesma caixa de entrada (ver a seção 5). |
| Formato válido | um nome, um `@` e um domínio com ponto, sem espaços. Qualquer linha fora disso **aborta tudo** (código 2) e nada é gravado. |
| Lista vazia | **recusada** (código 2), com ou sem `--prune`: lista vazia quase sempre é erro (versão errada do segredo, arquivo salvo vazio) e, com `--prune`, trancaria todo mundo para fora. |
| `sync` sem `--prune` | só **adiciona** os que faltam. Quem saiu da lista continua autorizado. |
| `sync --prune` | adiciona os que faltam, **remove** os que saíram da lista e **encerra as sessões** de quem foi removido (a pessoa volta para a tela de login no próximo pedido). Os registros em `users` ficam (histórico). |
| `sync --dry-run` | faz as contas e imprime o resultado **sem gravar nada**. Combina com `--prune`. |
| `list` | imprime quantos e-mails há e quais, **mascarados**. Não precisa de `ALLOWED_EMAILS`. |

Códigos de saída: `0` deu certo · `1` falhou ao executar (banco fora do ar, instrução recusada) · `2` uso ou entrada inválida (comando ou opção desconhecida, `ALLOWED_EMAILS` ausente, linha inválida, lista vazia). Com `2` **nada foi alterado**.

## 2. Em produção: o fluxo do dono

A CLI roda no Cloud Run Job `searud-job` (o mesmo da migração), que lê o segredo `searud-allowed-emails` na versão `latest` **no início de cada execução**. Tudo a partir da raiz do repositório, no Git Bash, com a conta Google do dono já autenticada no `gcloud` (`gcloud auth list`).

```bash
PROJECT=rpg-mesa-prod
REGION=us-central1
```

### 2.1 Gravar a nova lista

1. Escreva a lista **completa** (não só o que muda) num arquivo local ignorado pelo git, por exemplo `allowed.local.txt`, um e-mail por linha:
   ```text
   # grupo de sexta
   dev@example.com
   friend@example.com
   ```
2. Grave como nova versão do segredo:
   ```bash
   gcloud secrets versions add searud-allowed-emails --data-file=allowed.local.txt --project "${PROJECT}"
   ```
   A saída mostra o número da versão criada. Anote-o.

### 2.2 Ensaiar (recomendado sempre que usar `--prune`)

```bash
gcloud run jobs execute searud-job --project "${PROJECT}" --region "${REGION}" \
  --args=whitelist,sync,--prune,--dry-run --wait
```

Leia o resultado (seção 3). Confira se `added` e `removed` são os números que você espera. Se não forem, corrija o arquivo, grave outra versão (2.1) e ensaie de novo: nada foi gravado no banco.

### 2.3 Aplicar

Para **adicionar** alguém, sem tirar ninguém:

```bash
gcloud run jobs execute searud-job --project "${PROJECT}" --region "${REGION}" \
  --args=whitelist,sync --wait
```

Para **adicionar e tirar** (a lista do segredo passa a ser exatamente a lista autorizada):

```bash
gcloud run jobs execute searud-job --project "${PROJECT}" --region "${REGION}" \
  --args=whitelist,sync,--prune --wait
```

O `--wait` só espera o fim e diz se a execução teve sucesso. O resultado em si está nos logs (seção 3).

### 2.4 Limpar

1. **Destrua a versão anterior do segredo**: cada versão ativa conta no preço do Secret Manager, e a versão antiga guarda e-mails que talvez não valham mais. Só faça depois de conferir que o `sync` deu certo.
   ```bash
   gcloud secrets versions list searud-allowed-emails --project "${PROJECT}"
   gcloud secrets versions destroy <numero-da-versao-anterior> --secret searud-allowed-emails --project "${PROJECT}"
   ```
   A destruição não tem volta. Se precisar da lista antiga, ela não existe mais: reescreva-a a partir do seu arquivo.
2. **Apague o arquivo local**: `rm allowed.local.txt`. Ele está ignorado pelo git, mas é uma lista de e-mails reais parada no disco.

## 3. Ler o resultado

A CLI escreve linhas JSON no log do job (uma por linha, com `severity`), que o Cloud Logging indexa. Para ver a última execução:

```bash
gcloud run jobs executions list --job searud-job --project "${PROJECT}" --region "${REGION}" --limit 3

gcloud logging read \
  'resource.type="cloud_run_job" AND resource.labels.job_name="searud-job" AND jsonPayload.message:"whitelist"' \
  --project "${PROJECT}" --freshness 1h --limit 5 --format=json
```

O que cada linha diz:

| `message` | Campos | Quando |
|---|---|---|
| `whitelist synced` | `added`, `existing`, `total`, `removed`, `revokedSessions`, `prune`, `dryRun` | `sync` terminou. `added` são os novos, `existing` os que já estavam, `total` quantos ficaram, `removed` e `revokedSessions` só valem com `--prune`. |
| `whitelist sync (dry run: nothing was written)` | os mesmos | `sync --dry-run`: os números que **seriam** gravados. |
| `whitelist listed` | `count`, `emails` (mascarados) | `list`. |
| `ALLOWED_EMAILS has invalid entries ...` | `lines` (números das linhas) | uma ou mais linhas não são e-mails válidos. Nada foi gravado. Corrija essas linhas do arquivo. |
| `ALLOWED_EMAILS has no addresses ...` | | lista vazia ou só comentários. Nada foi gravado. |
| `Invalid configuration (missing variables: ...)` | só os **nomes** | faltam variáveis de ambiente (por exemplo, o job sem o segredo ligado a `ALLOWED_EMAILS`). Código `2`; nada foi gravado. |
| `Usage: job whitelist <sync [--prune] [--dry-run] \| list>` | | comando ou opção desconhecida (um `--prunee` com erro de digitação, por exemplo). Código `2`. |
| `whitelist sync failed` / `whitelist list failed` | `err` | falha de execução (código `1`), por exemplo banco fora do ar. Os e-mails que a mensagem do erro possa conter saem mascarados. |

Exemplo de uma execução boa (todos os endereços aqui são de exemplo):

```json
{"severity":"INFO","message":"whitelist synced","added":1,"existing":4,"total":5,"removed":0,"revokedSessions":0,"prune":false,"dryRun":false}
```

```json
{"severity":"INFO","message":"whitelist listed","count":5,"emails":["de***@ex***.com","fr***@ex***.com"]}
```

## 4. Em desenvolvimento (local)

Sem Cloud Run: a CLI roda direto no seu computador, contra o Postgres do `docker-compose.yml`.

```bash
cp .env.example .env            # só na primeira vez; o .env é ignorado pelo git
pnpm db:up                      # Postgres local
pnpm --filter @searud/server job migrate

# edite ALLOWED_EMAILS no .env (um e-mail por linha, entre aspas); para logar de verdade
# com o Google, ponha o SEU e-mail ali. O .env nunca vai para o git.
pnpm --filter @searud/server job whitelist sync --dry-run
pnpm --filter @searud/server job whitelist sync
pnpm --filter @searud/server job whitelist list
pnpm --filter @searud/server job whitelist sync --prune
```

Os mesmos códigos de saída valem (`echo $?`). Os valores de exemplo do `.env.example` (`dev@example.com`, `friend@example.com`) são fictícios: não deixam ninguém entrar com um login real do Google.

## 5. Um amigo foi barrado (R19)

O login falha com `/?auth_error=not_allowed` (ou `unverified_email`) e o servidor registra uma linha `auth.denied` com o e-mail **mascarado** e o motivo:

```bash
gcloud logging read \
  'resource.type="cloud_run_revision" AND resource.labels.service_name="searud" AND jsonPayload.message="auth.denied"' \
  --project "${PROJECT}" --freshness 1d --limit 10 --format='value(timestamp,jsonPayload.email,jsonPayload.reason)'
```

O e-mail que o Google devolve pode não ser o que você anotou (risco R19): `gmail.com` e `googlemail.com`, pontos no nome, um erro de digitação. A comparação é exata, então:

1. Veja nos logs o endereço mascarado e o motivo (`not_allowed` = não está na lista; `unverified_email` = o Google diz que o e-mail não foi verificado, e aí não há o que fazer do nosso lado).
2. Pergunte ao amigo **qual conta Google ele escolheu** na tela de login e peça o endereço completo, em particular, não num canal público.
3. Acrescente exatamente esse endereço ao arquivo local, grave outra versão e aplique (seções 2.1 e 2.3). Não precisa de `--prune`.
4. Peça para ele tentar de novo.

## 6. Limites conhecidos

- **O WebSocket aberto de quem foi removido continua aberto.** O `--prune` apaga as sessões, mas o servidor confere a sessão só na hora do upgrade do `/ws`. A conexão de quem já estava conectado segue até fechar (aba fechada, 90 s de silêncio, deploy). Na S0 o canal só troca `hello` e `pong`, então não há dado a proteger; a S2 define como revalidar.
- **A S0 não tem como trancar todo mundo de uma vez** pela CLI (lista vazia é recusada de propósito). Se isso virar necessidade, é uma decisão nova, não uma exceção na CLI.
- **O `users` guarda o histórico.** Remover um e-mail da lista não apaga a pessoa nem o que ela criou; só impede o próximo login e encerra as sessões abertas.

## 7. Login aberto (sem whitelist)

**Por ora**, o dono pode liberar o login para **qualquer conta Google com e-mail verificado**, sem consultar a lista. É uma chave de configuração e dá para desfazer: a variável `auth_open_signup` do Terraform vira `AUTH_OPEN_SIGNUP` no serviço `searud` (só o serviço a lê; o job não). O padrão é `false`: login restrito à lista.

**Ligar ou desligar**

1. Em `infra/terraform.tfvars` (local, ignorado pelo git), ponha `auth_open_signup = true` para abrir, ou `auth_open_signup = false` para fechar. Apagar a linha equivale a `false`.
2. Veja o que vai mudar:
   ```bash
   terraform -chdir=infra plan
   ```
   A **única** diferença deve ser a variável `AUTH_OPEN_SIGNUP` no ambiente do serviço `searud`. Se o plano mostrar mais do que isso, pare e entenda de onde vem antes de aplicar.
3. Aplique:
   ```bash
   terraform -chdir=infra apply
   ```
   O `apply` cria uma **nova revisão** do Cloud Run, que reinicia a instância e derruba as conexões abertas. Não faça durante uma sessão ao vivo.

**Conferir.** Com a chave ligada, cada subida do servidor registra uma linha `auth.open_signup_enabled` (severidade `WARNING`, sem e-mail):

```bash
gcloud logging read \
  'resource.type="cloud_run_revision" AND resource.labels.service_name="searud" AND jsonPayload.message="auth.open_signup_enabled"' \
  --project "${PROJECT}" --freshness 1d --limit 3 --format='value(timestamp)'
```

Um valor diferente de `true` e `false` no ambiente do serviço (o Terraform sempre manda um dos dois; variável vazia conta como ausente, isto é, `false`) faz o servidor **não subir**, com uma linha `Invalid configuration (invalid variables: AUTH_OPEN_SIGNUP)`: a chave nunca abre nem fecha por engano.

**O que muda com a chave ligada**

- O e-mail **verificado** pelo Google continua obrigatório: `unverified_email` segue barrando.
- A lista **não é consultada**: não há mais `not_allowed`, e a pessoa que entra ganha uma linha em `users` e uma sessão como qualquer outra.
- O resto do login é igual (sessão de 30 dias, cookie, logs só com o id do usuário).

**A lista continua valendo para quando voltar.** O segredo `searud-allowed-emails` e a tabela `allowed_emails` não são tocados: ficam como estavam, e a CLI (`whitelist sync`, `list`) funciona normalmente com a chave ligada. Ao desligar, a lista volta a valer do jeito que estava.

**Quem entrou durante a abertura fica.** Desligar a chave só confere a lista nos **próximos logins**: os registros em `users` e as sessões já abertas (até 30 dias) de quem não está na lista continuam valendo. O `sync --prune` não ajuda aqui, porque só encerra a sessão de quem **estava** na tabela `allowed_emails` e saiu da lista. Na S0 não há comando para encerrar essas sessões antes do prazo; se isso virar necessidade, é uma decisão nova.
