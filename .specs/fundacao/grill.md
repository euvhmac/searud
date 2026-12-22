# Grill: fundação (visão, acesso, infra, CI/CD)
Atualizado em: 2026-12-22

## Contexto
VTT (mesa virtual de RPG) pessoal para as sessões do grupo de amigos, começando por Shadow of the Demon Lord. O diferencial é o motor de regras declarativo (ver `docs/VTTs e Ferramentas de Mestre em 2026_...md`). Este grill cobre a fundação: visão, acesso, infra e esteira de entrega.

## Decisões
- **D1** · Projeto pessoal para usar nas sessões com o grupo de amigos · motivação do usuário · firme
- **D2** · Aplicação web · acesso pelo navegador, sem instalar nada · firme
- **D3** · Login com Google (SSO) + whitelist de e-mails dos amigos · acesso restrito sem gerenciar senhas · firme (whitelist suspensa pela D32 enquanto o login estiver aberto)
- **D4** · Repositório público no GitHub do usuário; os amigos (da área de tecnologia) contribuem por PR · colaboração aberta · firme
- **D5** · Infraestrutura no GCP · o usuário já tem a nuvem · firme
- **D6** · Todo PR passa por gates de qualidade e segurança; se algum gate falhar, o PR fica bloqueado · firme
- **D7** · Merge na `main` dispara o deploy automático; tudo em GitHub Actions + GCP · firme
- **D8** · Princípios: custo sempre analisado, arquitetura escalável e sem over-engineering (nem no código, nem no que for provisionado) · firme
- **D9** · Single-tenant: uma instância, um grupo. "Escalável" significa arquitetura bem pensada, não volume de usuários · firme
- **D10** · Arquitetura orientada a eventos desde o início: tudo o que acontece na sessão (mover token, rolar dado, mudar HP) é um evento propagado em tempo real para todos, com experiência fluida e clara · "no final das contas é um jogo e existem eventos" · firme

- **D11** · Estado autoritativo no servidor + log de eventos append-only (não é event sourcing puro). O log serve para histórico, reconexão, replay e IA. Princípios aceitos: comando ≠ evento; o servidor filtra por jogador antes de enviar; eventos numerados em sequência; eventos persistentes × efêmeros; UI otimista · evita versionar eventos antigos para replay · firme

- **D12** · **IaC com Terraform** (estado remoto num bucket do GCS) · firme

- **D13** · **Stack v2 aprovada** (`.specs/fundacao/stack.md`): TypeScript em tudo, pnpm workspaces, React 19 + Vite (sem Next.js), PixiJS imperativo, Fastify + WebSocket próprio, Postgres + Drizzle, openid-client, Biome, Vitest. Adesão ao parecer técnico: memória é cache (persistir antes de transmitir), sem deploy durante sessão ao vivo, motor de regras com vocabulário fechado, RNG e visibilidade só no servidor · firme
- **D14** · **Projeto GCP `rpg-mesa-prod`** (nome de exibição "RPG Mesa") criado em 2026-12-12 na organização GCP do dono, ligado à conta de faturamento, com **alerta de orçamento de R$ 150/mês** (50%, 90%, 100% e previsão de 100%). Criados via gcloud no bootstrap; o alerta será importado no Terraform · firme

- **D15** · **Opção B de infra:** tudo em `us-central1`; Postgres em Docker na VM e2-micro Always Free (a vaga era do `chatbot-db`, VM **parada** em 2026-12-12, não apagada; o chatbot é projeto antigo de portfólio e o usuário religa quando precisar). Troca consciente: ~US$ 0–3/mês e ~150 ms de latência, com o Postgres sob nossa responsabilidade (snapshots + `pg_dump` no GCS). Revoga a região São Paulo e o Cloud SQL da proposta · firme

- **D16** · **Domínio `searud.vhmac.com`:** CNAME `searud` → `ghs.googlehosted.com` criado na Hostinger em 2026-12-12 (TTL 3600). `vhmac.com` já é verificado no Google (desde o chatbot). Na S0, o Terraform cria o `google_cloud_run_domain_mapping` (região `us-central1` suporta) e o Google emite o certificado HTTPS. A pasta `.playwright-mcp/` (artefatos do Playwright) vai no `.gitignore` · firme

- **D17** · **Idioma:** código em inglês (identificadores, commits, branches); documentação em português (`docs/`, `.specs/`, CLAUDE.md, PRs) · firme
- **D18** · **Fluxo de trabalho:** plano → spec em arquivo → agente executando; nenhum agente roda sem plano aprovado e spec escrita · firme

- **D19** · **Node 26** (26.15.0, LTS ativo desde out/2026) em vez do 24, que já está em manutenção · projeto começa do zero, suporte mais longo · firme
- **D20** · **Domain mapping do Cloud Run testado na S0** (latência e WebSocket por `searud.vhmac.com`, aceite A8). Se falhar, a escolha entre `run.app` como URL canônica e um balanceador (~US$ 18/mês) volta para o dono · o recurso é Preview e WebSocket por ele não é documentado · firme
- **D21** · **Regra de custo do WebSocket:** o cliente fecha a conexão quando a aba fica 5 min em segundo plano e reconecta ao voltar · um socket aberto 24 h mantém o Cloud Run ligado (~US$ 45/mês) · firme
- **D22** · **Licença MIT** no repo público · deixa claro o que vale para PRs dos amigos · firme
- **D23** · **Spec da S0 aprovada como está** (`.specs/sprint-00/`, com as 41 decisões propostas DP-01 a DP-41); os agentes trabalham pelo `tarefas.md` e o que se mostrar excessivo é cortado na execução · firme
- ~~**D24** · **Repositório git iniciado** na pasta do projeto em 2026-12-13, branch `main`; ainda sem remoto no GitHub · firme~~ (revogada pela D26)
- **D25** · **Revisão independente antes do PR:** o agente executor só faz push da branch e deixa a descrição do PR num arquivo da própria worktree; um agente revisor independente revisa a branch contra a tarefa e a spec e pode corrigir defeitos claros; depois disso a sessão principal abre o PR. Com a autorização do dono ("vai seguindo sem parar", 2026-12-13), a sessão principal também faz o merge por squash dos PRs revisados e roda os `apply` previstos na spec, mostrando o `plan` antes. Cada agente usa nomes de arquivo exclusivos (o scratchpad é compartilhado) · pedido do dono · firme
- ~~**D26** · **Remoto `euvhmac/searud` no GitHub, privado por enquanto** (revoga a D24). A D4 (repositório público) continua valendo: o repo vira público depois da revisão pré-público (R17 da S0: licença, pesquisa, imagens geradas, e-mail dos commits). Desde 2026-12-13 os commits usam o e-mail `noreply` do GitHub; os anteriores ainda têm o e-mail pessoal · firme~~ (revogada pela D27)
- **D27** · **Repositório `euvhmac/searud` público desde 2026-12-13** (revoga a D26; cumpre a D4). Com o repo privado no plano gratuito, CodeQL, dependency review e rulesets não funcionavam. Revisão pré-público (R17) feita nos itens (a), (b) e (d): licença MIT, pesquisa sem trecho de livro, nome da org fora dos logs. ~~O item (c), termos de uso das imagens geradas, segue em aberto.~~ O item (c) foi fechado pela exploração D29. Secret scanning, push protection e alertas do Dependabot ligados. Os commits das branches usam o e-mail `noreply` do GitHub; ~~os squash merges na `main` passam a usar o mesmo e-mail a partir do PR #10 (ver Em aberto)~~ (revogado pela D29) · decisão do dono · firme
- **D28** · **Modo automático na S0** (detalha a D25): o dono deixou a sessão principal seguir sozinha (2026-12-13): merge dos PRs revisados e os `apply` previstos na spec, sempre com o `plan` conferido antes e registrado no log. Passos que exigem a conta do dono (console do Google, e-mails reais, aceites legais) continuam com ele · pedido do dono · firme
- **D29** · **Merges com o e-mail da conta do GitHub** (2026-12-13; revoga a D27 na parte dos merges): o GitHub recusou o `noreply` no `--author-email` sem a opção de e-mail privado ligada, e o dono decidiu mesclar com o e-mail da conta, aceitando que ele apareça no histórico público (sem reescrever o que já foi publicado). Os commits das branches seguem com o `noreply` · decisão do dono · firme
- **D30** · **Sonda de vivacidade em `/health`, não em `/healthz`**: o front-end do Google (GFE) reserva alguns caminhos terminados em `z` (Cloud Run, "known issues", "Reserved URL paths"), e `/healthz` devolveu um 404 do próprio Google no primeiro deploy. `/readyz` responde normalmente em produção (domínio e `run.app`) e continua sendo o caminho do startup probe; trocá-lo exigiria uma versão de transição que sirva os dois caminhos · achado do primeiro deploy · firme
- **D31** · **Política de privacidade em `https://searud.vhmac.com/privacidade`**: o Google só publica o app OAuth com esse link; a página descreve exatamente o que o sistema guarda (PR #17) · exigência do Google · firme
- **D32** · **Login aberto por ora** (2026-12-13; suspende a D3 na parte da whitelist enquanto a chave estiver ligada): qualquer conta Google com e-mail verificado entra, sem whitelist, pela chave `AUTH_OPEN_SIGNUP` (variável Terraform `auth_open_signup`, PR #23). A whitelist continua no banco e volta a valer quando a chave é desligada; quem entrou durante a abertura mantém conta e sessão. Consequência: a partir da S1, ter sessão não é ser do grupo, e toda autorização de campanha checa a participação · pedido do dono · provisória

Decisões da **S1 (telas iniciais)**, aprovadas pelo dono em produção em 2026-12-22 (`https://searud.vhmac.com`). "S1 DP-nn" refere-se ao Apêndice A de `.specs/sprint-01/spec.md`.
- **D33** · **Convites de campanha × whitelist de acesso ao site** (2026-12-22; spec S1 0.2; PR #40, #41, #42) · Os convites de campanha funcionam por **e-mail** (entregues direto na caixa de notificações interna do Searud, sem serviço de SMTP/e-mail externo) e por **link compartilhável** gerado pelo mestre, de forma independente da whitelist de acesso ao site. A whitelist segue sob administração exclusiva do dono via CLI (`whitelist sync`): quando `AUTH_OPEN_SIGNUP=false`, o convidado só consegue entrar no Searud se o e-mail estiver na whitelist; quando `AUTH_OPEN_SIGNUP=true` (D32), qualquer conta Google verificada entra no site, mas só vê e acessa campanhas onde é membro ativo ou convidado. Em toda rota de campanha (`/api/campaigns/*`), quem não é membro ativo (inclusive ex-membro com `status = 'left'`) recebe `404` (nunca `403`, para não revelar existência do ID); ações exclusivas do mestre retornam `403` para jogadores ativos da mesma campanha · decisão do dono · firme
- **D34** · **Segurança HTTP da S1: Zod `jitless`, `returnTo` seguro no OAuth e rate limit nos links de convite** (2026-12-22; S1 DP-01, DP-02, DP-03; PR #37, #40, #42) · (a) `z.config({ jitless: true })` centralizado em `packages/shared/src/zod.ts` e executado também no boot do `apps/web` (`main.tsx`), eliminando a sonda JIT `Function("")` do Zod 4 sem relaxar `script-src 'self'` (S1 DP-01); (b) `GET /auth/login?returnTo=...` aceita estritamente caminhos `/^\/convite\/[A-Za-z0-9_-]{16,64}$/` (qualquer outro valor é descartado e vira `'/'`), armazenados no cookie assinado `OidcPending` e redirecionados no `/auth/callback`, eliminando risco de *open redirect* (S1 DP-02); (c) `/api/invite-links/*` (`GET` prévia e `POST` aceite) opera sob rate limit dedicado de `30` requisições/minuto por IP em adição aos 128 bits de entropia do código (S1 DP-03) · decisão do dono · firme

## Em aberto
- **Canal de contato para pedidos de exclusão de cadastro** com o login aberto (D32): não pode ser um e-mail pessoal no repo público (na S1, `/privacidade` manteve o texto atual sem autoexclusão; spec S1 0.2).
- **Testes de aceite pendentes da S0:** A8 (WebSocket pelo domínio por 10 min ou mais) e o login de um amigo (S0-19; com a D32, qualquer conta Google verificada).
- **Rede `default` do projeto `rpg-mesa-prod`:** criada pelo Google ao ativar o Compute (S0-06), com firewall aberto (SSH, RDP, ICMP de qualquer origem). Nada a usa; o Searud usa a VPC `searud`. Recomendação: apagar. Decisão do dono.
- Regras de PR: quantas aprovações, CODEOWNERS para `infra/` e `.github/`?

## Estacionamento (ideias para depois)
- Critério de "pronto" do MVP: uma sessão real de SotDL do começo ao fim no sistema, só com o Discord ao lado · sugestão
- Log estruturado de eventos desde o início, para alimentar a IA depois · sugestão (absorvida pela D10)
- Replay da sessão e "previously on…" gerados a partir do log de eventos · sugestão
- Self-host com um botão para outros grupos (opção b da P2) · descartado por ora, mas o design single-tenant não impede

## Fora de escopo
- Conteúdo dos livros de SotDL no repositório (ancestralidades, magias etc.) · sem licença aberta; o repo é público, então só as mecânicas entram no código e o conteúdo fica no banco, cadastrado pelo grupo

## Registro de execução (passos manuais da S0)
- **2026-12-13 · S0-06:** bucket de estado `rpg-mesa-prod-tfstate` criado pelo script de bootstrap; `plan` com as 17 APIs; `apply` concluído; `plan` seguinte em "No changes". Rede `default` criada pelo Google (ver Em aberto).
- **2026-12-13 · S0-07:** `plan` com 27 recursos (sem NAT, IP externo ou chave de SA); `apply` concluído; `plan` seguinte em "No changes". Senhas fora do state (`secret_data_wo`); versões: 1 em `db-password` e `cookie-secret`, nenhuma em `oauth-client-secret` e `allowed-emails`; nenhuma chave nas 4 SAs.
- **2026-12-13 · S0-15:** o PR #7 entrou na `main` antes de o CI (S0-03, PR #8) existir, então não passou pelo job `checks`. O `checks` do #8 rodou antes do merge do #7; o primeiro a cobrir o código do #7 foi o do PR #9, verde.
- **2026-12-13 · S0-12:** o `checks` do PR #9 rodou pela primeira vez os 15 testes de integração contra Postgres 17.12 real (26 de 26 arquivos, nenhum pulado).
- **2026-12-13 · S0-08:** pré-checagem do espelho do Docker Hub com `library/postgres` em 200 (plano A); `plan` com 6 recursos; `apply` concluído; `plan` seguinte em "No changes". Pelo log serial, a VM subiu sem IP externo, com o disco montado, o Postgres iniciado e o timer de backup ativo.
- **2026-12-13 · S0-09:** tela de consentimento "Searud" (Externo, só escopos básicos, sem logotipo) publicada "Em produção"; cliente "Searud web" com as 2 origens e os 2 redirecionamentos. O segredo do cliente e a primeira whitelist (só o dono) foram gravados pela sessão principal, com autorização do dono, direto no Secret Manager (versão 1 de cada), sem arquivo.
- **2026-12-13 · Dependabot nº 1:** `esbuild` 0.18.20 (dev, via `drizzle-kit`) fechado com override para 0.25.12 (PR #15); alerta em "fixed".
- **2026-12-13 · S0-10:** `plan` com 1 importação (orçamento, sem diferença) e 11 recursos; `apply` concluído; `plan` seguinte em "No changes". A URL `run.app` respondeu 200 e o certificado de `searud.vhmac.com` saiu em menos de uma hora.
- **2026-12-13 · S0-11:** `apply-settings.sh` aplicou 7 itens (rulesets `main-integrity` e `main-review`, Environment `production`, allowlist de actions, merge só por squash); a segunda execução mudou 0 e o `--verify` passou.
- **2026-12-13 · S0-18:** primeiro deploy pelo workflow: WIF, push da imagem, as duas travas (pulada no primeiro deploy, como previsto), migração e `services update` passaram; o smoke test falhou só no `/healthz` (D30). `/readyz` respondeu 200 pela VPC, então o Cloud Run alcança o banco. Whitelist sincronizada pelo job (`whitelist sync`). Startup probe ligado (`plan` só com o probe; `apply`; "No changes").
- **2026-12-13 · S0-18 (cont.):** com o PR #20 (`/health`, D30), o deploy automático do merge saiu verde de ponta a ponta: as duas travas de sessão ao vivo rodaram de verdade (ID token do WIF aceito por `/internal/live-sessions`), a migração e o smoke test passaram, e `https://searud.vhmac.com/health` reporta o SHA do merge. O mesmo PR corrigiu um teste instável da S0-14 (o payload `42` casava com o campo `time` do log).
- **2026-12-13 · A11:** `workflow_dispatch` numa branch de teste: o `guard` avisou que não era a `main` e o job `deploy` foi recusado pelo Environment `production` sem executar passo algum. A branch foi apagada em seguida.
