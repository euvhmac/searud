# Como contribuir com o Searud

Este guia é para os amigos que querem mexer no código ou nos documentos, mesmo sem muita prática com Git. Travou em algum passo? Abra o PR assim mesmo e pergunte lá: o dono ajuda.

Três coisas para saber antes de começar:

- O repositório é **público**: tudo o que entra nele pode ser lido por qualquer pessoa, para sempre.
- Toda mudança entra por **PR** (pull request), nunca direto na `main`.
- O merge na `main` publica o site sozinho (a esteira de deploy é montada na sprint S0), por isso os checks automáticos e a revisão do dono são levados a sério.

## Passo a passo

1. **Fork.** Em <https://github.com/euvhmac/searud>, clique em **Fork** (canto superior direito). Isso cria uma cópia do projeto na sua conta.
2. **Clone o seu fork** e registre o repositório original como `upstream` (troque `SEU-USUARIO` pelo seu usuário do GitHub):

   ```bash
   git clone https://github.com/SEU-USUARIO/searud.git
   cd searud
   git remote add upstream https://github.com/euvhmac/searud.git
   ```

3. **Prepare o ambiente** com os passos do [`README.md`](README.md).
4. **Crie uma branch** a partir da `main` atualizada. O nome é em inglês e começa pelo tipo da mudança: `feat/` (novidade), `fix/` (correção), `chore/` (arrumação) ou `docs/` (documentação).

   ```bash
   git switch main
   git pull upstream main
   git switch -c feat/short-description
   ```

5. **Faça a mudança** e, antes de enviar, rode as checagens de código que o PR também vai rodar:

   ```bash
   pnpm check
   ```

   Ele roda lint, tipos, testes e build. Se o lint reclamar de formatação, `pnpm lint:fix` corrige sozinho.
6. **Faça o commit.** Confira com `git status` que só aparecem os arquivos que você quis mudar. A mensagem é em inglês, no formato [Conventional Commits](https://www.conventionalcommits.org/pt-br/v1.0.0/): `tipo(escopo): resumo`.

   ```bash
   git status
   git add .
   git commit -m "feat(rules): add bleeding effect primitive"
   ```

7. **Envie e abra o PR.**

   ```bash
   git push -u origin feat/short-description
   ```

   O GitHub mostra o botão **Compare & pull request**. Preencha o modelo que aparece, em português. O **título** do PR é em inglês, também em Conventional Commits.

## O que acontece depois que você abre o PR

- **Primeira vez.** Enquanto você ainda não tiver um PR aceito, o GitHub **não roda os checks sozinho**: o dono precisa clicar em **Approve and run workflows**. É normal e protege o projeto. Avise o dono depois de abrir o PR.
- **Os checks (os "gates").** O PR roda lint, tipos, testes, build, CodeQL (análise de segurança do código), revisão das dependências e uma guarda contra e-mails e segredos. **Se algum ficar vermelho, o PR não pode ser mergeado.**
- **Revisão.** O dono revisa **todos** os PRs (ele é o code owner de tudo) e pode pedir ajustes. Responda nos comentários e envie novos commits na mesma branch: o PR se atualiza sozinho.
- **Merge.** Com os checks verdes e a aprovação, o dono faz o merge por *squash* (os commits do PR viram um só, com o título e a descrição do PR). Se aparecer o aviso de que a sua branch está desatualizada, clique em **Update branch** no PR.
- **Deploy.** O merge na `main` publica o site automaticamente, mas não durante uma sessão de jogo ao vivo (veja a [ADR 0006](docs/adr/0006-deploy-live-session-lock.md)).

### Quando um check falha

1. Abra o check vermelho (clique em **Details**) e leia a mensagem de erro.
2. Rode `pnpm check` no seu computador, corrija, faça um novo commit e envie com `git push`.
3. Se não entender o erro, pergunte num comentário do PR.

**Nunca** desative, ignore ou contorne um check: nada de apagar um teste que falha, afrouxar uma regra do lint ou editar os workflows para o vermelho sumir. Corrija a causa.

## O que NUNCA entra no repositório

O repositório é público, inclusive `.specs/` e `docs/`. Nunca coloque:

- **E-mails de pessoas.** Em exemplos e testes, use só endereços de `example.com`, como `nome@example.com`.
- **IDs de faturamento ou de organização** do Google Cloud.
- **Segredos:** senhas, tokens, chaves, arquivos `.env` e `*.tfvars` (só `*.tfvars.example`, com valores falsos).
- **Conteúdo de livros de RPG:** textos, stat blocks e imagens. O repositório guarda só a mecânica; o Conteúdo fica no banco, cadastrado pelo grupo. Vale também para dados de teste.
- **Arquivos de terceiros:** imagens, sons, fontes e outros assets.
- **Dados exportados do Spine.**
- **Arquivos locais de ferramentas,** como `.playwright-mcp/` e `.claude/settings.local.json`.

Uma guarda automática barra o óbvio (e-mails, IDs e chaves), mas a responsabilidade é de quem escreve. **Vazou algo?** Avise o dono na hora, em particular, e não abra uma issue pública: um segredo que entra no repositório não some com um commit novo, ele precisa ser trocado.

## Idioma

- **Código em inglês:** nomes de variáveis, funções e arquivos, commits e branches.
- **Documentação em português do Brasil, com acentuação correta:** `docs/`, `.specs/`, a descrição do PR e os comentários da revisão.

## Mudanças no banco de dados

O deploy aplica as migrações **antes** de trocar a versão do app, então por alguns instantes o app antigo roda com o banco novo. Por isso toda migração precisa funcionar com a versão anterior do app: primeiro **adicione** (coluna ou tabela nova, sem exigir nada do código antigo) e passe a usar no código; só **remova ou renomeie** numa migração posterior. Não existe migração "desfazer": um erro se corrige para a frente, com uma migração nova.

As migrações são geradas, não escritas à mão: rode `pnpm --filter @searud/server run db:generate` e inclua os arquivos gerados no commit (o CI confere que eles estão lá).

## Workflows e GitHub Actions

Mudanças em `.github/` (workflows e configurações do GitHub) e em `infra/` (Terraform) são as mais sensíveis, porque mexem na esteira que publica o site. Só uma lista curta de GitHub Actions pode rodar, e toda action precisa ser fixada pelo SHA do commit, não por tag. Se o seu PR precisa de uma action nova, **combine com o dono antes**.

## Usa um agente de IA?

Pode usar. Peça que ele leia o [`AGENTS.md`](AGENTS.md) antes de começar: lá estão as regras do projeto. Você continua responsável pelo PR, então leia o que o agente escreveu antes de enviar.

## Licença

Ao enviar um PR, você concorda que a sua contribuição fica sob a licença [MIT](LICENSE) do projeto.
