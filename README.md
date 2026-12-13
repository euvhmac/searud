# Searud

Mesa virtual de RPG (VTT) que roda no navegador, feita para as mesas de um grupo de amigos e com **Shadow of the Demon Lord** como primeiro sistema. É single-tenant: uma instância para um grupo. O mestre escreve as regras como dados, e o Searud aplica os efeitos e as rolagens e mostra no log a origem de cada um, para o mestre gastar a sessão em ambientação e NPCs.

> **Status: em construção (S0, a fundação técnica).** Ainda não há versão jogável. O endereço previsto é `https://searud.vhmac.com`, com login Google e acesso só para os e-mails que o dono liberar.

## Para onde ir

| Para saber... | Leia |
|---|---|
| o que é o Searud, para quem e por quê | [`docs/visao.md`](docs/visao.md) |
| a ordem das sprints e o que cada uma entrega | [`.specs/roadmap.md`](.specs/roadmap.md) |
| o que a sprint atual (S0) constrói | [`.specs/sprint-00/spec.md`](.specs/sprint-00/spec.md) |
| como contribuir com código ou documentos | [`CONTRIBUTING.md`](CONTRIBUTING.md) |
| rodar, testar e depurar no seu computador, em detalhe | [`docs/runbooks/dev-local.md`](docs/runbooks/dev-local.md) |
| as regras do projeto para agentes de IA | [`AGENTS.md`](AGENTS.md) |
| por que as decisões de arquitetura foram tomadas | [`docs/adr/`](docs/adr/) |

## Como rodar no seu computador

Você precisa de [Git](https://git-scm.com/), do Node 26.15.0 (por exemplo, com o [nvm](https://github.com/nvm-sh/nvm) ou, no Windows, com o [nvm-windows](https://github.com/coreybutler/nvm-windows)) e do [Docker](https://docs.docker.com/get-started/get-docker/) com Compose, que sobe o Postgres local. Os comandos funcionam no Linux e no Windows (no Git Bash).

```bash
git clone https://github.com/euvhmac/searud.git
cd searud

# 1. Node 26.15.0 (a versão está no arquivo .nvmrc)
nvm install
nvm use

# 2. pnpm 12.29.0 (a versão exata está no campo packageManager do package.json)
corepack enable

# 3. Dependências
pnpm install

# 4. Postgres local, num contêiner Docker
pnpm db:up

# 5. Variáveis de ambiente de desenvolvimento
cp .env.example .env

# 6. Tabelas do banco (aplica as migrações no Postgres local)
pnpm --filter @searud/server job migrate

# 7. Servidor (porta 8080) e site (porta 5173)
pnpm dev
```

Depois abra `http://localhost:5173`.

- No Windows com nvm-windows, informe a versão: `nvm install 26.15.0` e `nvm use 26.15.0`.
- Se o seu Node não trouxer o Corepack, instale o pnpm direto: `npm install --global pnpm@12.29.0`.
- O arquivo `.env` é só seu e não vai para o Git.
- Entrar com Google, mesmo em desenvolvimento, precisa de credenciais OAuth no `.env` (`GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET`) e do seu e-mail em `ALLOWED_EMAILS`. O passo a passo está em [`docs/runbooks/dev-local.md`](docs/runbooks/dev-local.md). Sem isso você vê a tela inicial, mas não consegue entrar.
- Os testes, as migrações, a imagem Docker e os problemas mais comuns (inclusive no Windows) também estão nesse runbook.

## Comandos do dia a dia

| Comando | O que faz |
|---|---|
| `pnpm dev` | sobe o servidor e o site em modo de desenvolvimento |
| `pnpm check` | roda lint, tipos, testes e build (rode antes de abrir um PR) |
| `pnpm test` | roda os testes |
| `pnpm lint` e `pnpm lint:fix` | confere o estilo do código e corrige sozinho o que der |
| `pnpm typecheck` | confere os tipos do TypeScript |
| `pnpm build` | gera os arquivos de produção |
| `pnpm db:up` e `pnpm db:down` | sobe e derruba o Postgres local |

## O que não está neste repositório

O repositório é público e guarda só código e mecânica. **Não fazem parte dele** o conteúdo dos livros de RPG (textos, stat blocks, imagens), assets de terceiros, e-mails de pessoas, segredos nem dados da infraestrutura. O Conteúdo (classes, criaturas, itens, mapas) é cadastrado pelo grupo na própria instância. A lista completa está no [`CONTRIBUTING.md`](CONTRIBUTING.md).

## Licença

MIT. Veja o arquivo [`LICENSE`](LICENSE).
