<!--
Modelo de PR do Searud. Preencha em português, do seu jeito: o dono revisa tudo e ajuda no que faltar.

O TÍTULO do PR é em inglês, no formato "tipo(escopo): resumo". Exemplos:
  feat(rules): add bleeding effect primitive
  fix(server): reject an empty whitelist
  docs: fix typo in readme
Tipos mais comuns: feat (novidade), fix (correção), docs (documentação), chore (arrumação), refactor, test, ci.

Depois de preencher, apague os comentários (como este): o texto do PR vira a descrição do commit no merge.
-->

## O que muda

<!-- Em poucas linhas: o que este PR faz? -->

## Por quê

<!-- Que problema resolve ou que decisão cumpre? Cite a tarefa (por exemplo, `S0-04`) ou a decisão (por exemplo, `fundação D15`). -->

## Como testar

<!-- Passo a passo para quem for conferir. Comandos para copiar e colar ajudam muito. Exemplo:
1. `pnpm install`
2. `pnpm check`
3. Abra http://localhost:5173, faça tal coisa e veja tal resultado.
-->

## Checklist

Marque com `x` o que já fez. O que não se aplica ao seu PR, deixe desmarcado e escreva "não se aplica" ao lado.

- [ ] Os checks do PR (lint, tipos, testes, build, CodeQL e revisão de dependências) estão verdes; confira no fim da página do PR. Se algum falhou, corrigi a causa: não desativei nem contornei nada.
- [ ] Rodei `pnpm check` no meu computador antes de enviar.
- [ ] O título do PR está em inglês, no formato Conventional Commits (`tipo(escopo): resumo`).
- [ ] Não incluí nada que não pode ficar no repositório público: e-mail de pessoa (em exemplos e testes uso só `example.com`), ID de faturamento ou de organização do Google Cloud, segredo (senha, token, chave, arquivo `.env`), conteúdo de livro de RPG (texto, stat block, imagem) ou arquivo de terceiros (imagem, som, fonte).
- [ ] Atualizei a documentação que este PR afeta (README, `docs/`).
- [ ] Se uma decisão mudou, criei ou atualizei a ADR (registro de decisão) em `docs/adr/`.
- [ ] Se mexi em `infra/`, colei a saída do `terraform plan` em "Como testar", **sem IDs** de projeto, de faturamento ou de organização.
- [ ] Se mexi no banco de dados, a migração funciona com a versão anterior do app (primeiro adiciona; só remove numa migração posterior).
