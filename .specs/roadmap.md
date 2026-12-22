# Roadmap de sprints
Atualizado em: 2026-12-22 · status: **proposta para aprovação**

Ordem decidida (produto D20): identidade → fundação → telas iniciais → motor de regras → sessão e lado do jogador → combate → ferramentas do mestre.

**Cada sprint é definida por escopo, não por prazo** (projeto de hobby, ritmo variável). Ela termina quando o "pronto quando" é verdade em produção. Cada sprint vira um `.specs/sprint-XX/` com spec + tarefas antes de começar.

## Marcos
| Marco | Depois de | O que significa |
|---|---|---|
| **M1 · No ar** | S0 | URL pública, login funcionando, PR de amigo passando nos gates e deploy automático |
| **M2 · Mesa aberta** | S2 | Criar campanha, convidar, agendar e todos entrarem juntos na antessala em tempo real |
| **M3 · Sessão 1 jogável** | S7 | Uma sessão real de SotDL do começo ao fim, com o conteúdo carregado por JSON e só o Discord ao lado (critério de MVP da fundação) |
| **M4 · O mestre no controle** | S9 | O mestre prepara e improvisa tudo dentro do sistema, sem editar JSON na mão |

---

## Fase 0 · Identidade

### I1 · Nome e bíblia de arte
- **Entregas:** ~~nome~~ (**Searud**, decidido; produto D21) · moodboard fechado (ícones realistas e HUD) · **bíblia de arte v1**: imagem-mestre, traço, paleta, iluminação, itens realistas/low fantasy, battlemap top-down, bonecos por classe, o que evitar, template de prompt com a imagem-mestre anexada
- **Pronto quando:** você aprova a bíblia (**feito em 2026-12-13**, exploração D27)
- **De você:** rodar os prompts 4 e 7b (passaram para a I2: `docs/arte/prompts-i2/`, 01 e 02)

### I2 · Marca e design system
- **Entregas:** logo (conceito + prompts), paleta, tipografia, voz e tom · **tokens** (cores, fontes, espaçamentos, sombras, raridade) · componentes base: botão, moldura, painel, tooltip de item, slot com raridade, barra/orbe de vida, notificação, modal, campo de formulário · página navegável do design system · **protótipo da tela inicial**
- **Pronto quando:** a página do design system e o protótipo da tela inicial estão aprovados
- **Depende de:** I1 e o lote de arte da I2 aprovado no checklist da bíblia (produto D22)
- **De você:** gerar as imagens de `docs/arte/prompts-i2/`
- **Status: concluída em 2026-12-14**, aprovada pelo dono em produção (página do design system e tela inicial, deslogado e logado, no computador e no celular). Decisões em `.specs/produto/grill.md` (D23 a D29) e `.specs/exploracao/grill.md` (D29 a D31); spec e tarefas em `.specs/sprint-i2/`. Entregues: tokens, fontes (Pirata One e Crimson Pro), pipeline de imagem com proveniência (`docs/runbooks/art-assets.md`), componentes base em 9-slice (`apps/web/src/components/ui/`), a página `/design-system` e a tela inicial na `/`. Ficou para a S1 o que a I2 deixou de fora (ver a S1)

---

## Fase 1 · Fundação

### S0 · Fundação técnica → **M1**
- **Repo:** público, monorepo pnpm (`apps/web`, `apps/server`, `packages/rules`, `packages/shared`, `packages/vision`), Biome, Vitest, TypeScript estrito · `CLAUDE.md`/`AGENTS.md`, ADRs, template de PR, CODEOWNERS (`.github/`, `infra/`)
- **CI (gates do PR):** lint, typecheck, testes, build, CodeQL, dependency review, secret scanning com push protection, actions fixadas por SHA
- **Terraform:** bucket de estado · rede (VPC, Direct VPC egress) · VM e2-micro com Postgres em Docker, snapshot agendado e `pg_dump` diário no GCS · Cloud Run · Artifact Registry com limpeza · Secret Manager · WIF restrito ao repo e à `main` · import do alerta de orçamento
- **Deploy:** merge na `main` → build → Cloud Run, **com trava: não publica se houver sessão ao vivo**
- **App esqueleto:** Fastify servindo o SPA Vite, health check, Drizzle com migrações, **login Google + whitelist** (openid-client, sessão em cookie)
- **Pronto quando:** você e um amigo logam na URL; um não-whitelisted é barrado; um PR de teste de um amigo passa nos gates e o merge publica sozinho

### S1 · Telas iniciais
- **Entregas:** tela inicial animada (design system aplicado) · Opções (áudio, qualidade gráfica, conta) · **Minhas campanhas** · **Criar campanha** (escolher Regras: SotDL ou Livre, ajustes expostos; quem cria é o mestre) · **convites + caixa de notificações** · **tela da campanha** (histórico vazio, próxima sessão com data/hora, botão que ativa na data e após o mestre liberar) · sair da campanha (o personagem fica salvo)
- **Pronto quando:** você cria uma campanha, convida um amigo, ele aceita pela notificação e os dois veem a campanha com a próxima sessão agendada
- **Depende de:** S0, I2
- **Herdado da I2:** camadas de verdade da tela inicial (parallax), com prompts novos · itens do menu inicial conforme as telas nascerem (a I2 só tem os que funcionam) · Motion, só se a animação de layout pedir · corrigir a violação de CSP da sonda `Function("")` do Zod 4 (sugestão: `z.config({ jitless: true })`; PR à parte) · mensagens de erro de `?auth_error=` que passam de duas linhas a 320 px (4 de 5) · rolagem horizontal a 360 px na seção Marca da página do design system
- **Status: concluída em 2026-12-22**, aprovada pelo dono em produção (`https://searud.vhmac.com`, com todas as decisões propostas `S1 DP-01` a `DP-14` aprovadas). Decisões em `.specs/produto/grill.md` (D30 e D31), `.specs/dominio/grill.md` (D19 a D21), `.specs/fundacao/grill.md` (D33 e D34) e `.specs/exploracao/grill.md` (D32); spec e tarefas em `.specs/sprint-01/`. Entregues: correções herdadas da I2 (Zod `jitless` sem violação de CSP, erros mobile a 320 px e Marca a 360 px), contratos em `packages/shared`, esquema Drizzle + migração `0001`, APIs de preferências, campanhas, agendamento de sessão, convites por e-mail/notificações e links compartilháveis com rate limit e `returnTo` seguro, 5 novos primitivos UI na `/design-system`, `AppShell`, menu completo na `/`, `/opcoes` com qualidade gráfica imediata, `/campanhas`, `/campanhas/nova`, `/campanhas/$campaignId`, `/notificacoes`, `/convite/$code` e fundo da `/` em 4 camadas com parallax real

### S2 · Núcleo de tempo real → **M2**
- **Entregas:** protocolo de comandos e eventos (Zod) · log append-only com `UNIQUE (session_id, seq)` · **persistir antes de transmitir** · reidratação por snapshot + eventos · reconexão por `seq` com replay · heartbeat · projeção por jogador (o que cada um pode ver) · eventos efêmeros (cursor, régua) · desfazer como evento compensatório · ciclo da sessão (preparada → ao vivo ⇄ pausada → concluída) · **antessala**: jogadores entram, se veem, o mestre clica em "Abrir sessão" e todos passam juntos pela transição
- **Pronto quando:** 5 abas na antessala; derrubar a instância do Cloud Run no meio não perde nada e todos reconectam sozinhos; testes de propriedade "replay do log = mesmo estado" passam
- **Depende de:** S1

---

## Fase 2 · Motor de regras

### S3 · Motor de regras I
- **Entregas:** ADR do **vocabulário fechado de primitivas** (efeitos, gatilhos, alvos) · gramática de fórmulas → AST (dados, `@atributo`, aritmética, boons/banes do SotDL) com RNG injetado, sem `eval` · **ficha em dados** (schema das Regras SotDL; Livre como Regras mínima) · efeitos com duração e instâncias independentes (sangramento ×2) · gatilhos (`fim_de_turno`, `ao_ser_atingido`) · mensagens de log com origem · JSON Schema exportado e documentado · **campanha de demonstração (seed JSON):** 3–4 classes, alguns demônios, itens, um battlemap
- **Pronto quando:** um teste roda "Ghoul ataca Baldo com 1 boon → acerta → 6 de dano → sangramento 2 turnos" e o log sai com origem; a doc do schema permite gerar uma criatura válida com uma IA
- **Depende de:** S0 (pode correr em paralelo com S1 e S2, é biblioteca pura)

---

## Fase 3 · Sessão e lado do jogador

### S4 · Personagem
- **Entregas:** criação por **classe** (boneco 2D da classe; 2–3 estilos de armadura; cor por máscara) · ficha · **loadout estilo WoW** (boneco no centro, slots em volta) · **bolsa** · tooltip de item com raridade (cor só na interface) · arma equipada aparece na mão · o personagem sobrevive à saída da campanha
- **Pronto quando:** um amigo cria um mago, vê o cajado na mão, equipa outra arma e a ficha recalcula pelas Regras
- **Depende de:** S3, arte das classes da demo (trilha de arte)

### S5 · Mapa e exploração
- **Entregas:** upload de battlemap + calibração do grid · pan/zoom (pixi-viewport) · `MapRenderer` imperativo · bonecos sobre o mapa (P35) com tweens · movimento por clique com UI otimista · régua · **paredes, visão e névoa** (`packages/vision`, imposta no servidor) · portas e interações configuráveis · localidades como áreas marcadas
- **Pronto quando:** dois jogadores andam pela vila, cada um vê só o que o seu boneco enxerga, e o mestre vê tudo
- **Depende de:** S2, S4

### S6 · Dados, ações e efeitos na sessão
- **Entregas:** dado 2D animado no centro (resultado do servidor) · **pedido de rolagem** do mestre ("Baldo, rola 1d20") · jogador só rola quando pode · rolagem secreta do mestre · usar item da bolsa (consome, some, vai para o log) · efeitos com ícone, contador de turnos e aplicação automática · log/chat com origem · desfazer
- **Pronto quando:** o mestre pede um teste de agilidade, o jogador rola, toma sangramento e o log mostra "Baldo tomou 3 de dano, origem: sangramento"
- **Depende de:** S3, S5

### S7 · Combate → **M3**
- **Entregas:** encontros por personagem (quem está no combate muda de tela; os outros seguem e agem uma vez por rodada) · entrada sugerida pelo sistema e confirmada pelo mestre · ordem de turnos (o grupo age em qualquer ordem) · **botão de ação que já sabe a regra** (atacar, magia, esquivar) · acerto → dano · animação de ataque, esquiva e magia, com texto flutuante · o mestre controla os mobs · fim automático ou pelo mestre
- **Pronto quando:** **a Sessão 1 é jogada de verdade com o grupo**, com o conteúdo da demo via JSON
- **Depende de:** S6

---

## Fase 4 · Ferramentas do mestre

### S8 · Biblioteca e encontros
- **Entregas:** biblioteca do mestre (criaturas, itens, poderes, efeitos, classes, tabelas), que vale para todas as campanhas · upload de JSON e de PNG ("miniatura viva") · **tabelas de encontro com dado e faixas** atreladas a localidades · rolagem secreta e **mão de encontros** guardada até o mestre descartar · sessões preparadas (mapa, encontros, NPCs)
- **Pronto quando:** o mestre monta a próxima sessão inteira sem editar JSON na mão
- **Depende de:** M3 · **antes de começar:** rodada com os áudios dos amigos mestres

### S9 · Regras ao vivo e IA → **M4**
- **Entregas:** editor de regra (fórmulas com autocompletar dos campos da ficha, primitivas como blocos) · **regra em português → JSON pela IA** (saída estruturada, validação Zod, teste a seco, prévia, só para o mestre, com limite de gasto) · criar habilidade de monstro no meio da sessão · demais funcionalidades vindas dos áudios dos mestres
- **Pronto quando:** o mestre escreve "maldição que envelhece: −1 de agilidade por turno durante 3 turnos e anda metade", aprova a prévia e aplica no jogador em menos de um minuto
- **Depende de:** S8

### S10 · Crônicas
- **Entregas:** histórico das sessões concluídas · replay do mapa por linha do tempo · recap (criaturas abatidas, loot, momentos), opcionalmente gerado por IA · rejogar sessão (cria uma nova a partir do snapshot de abertura)
- **Pronto quando:** o grupo revê a Sessão 1 e um jogador arrasta a linha do tempo
- **Depende de:** M3

---

## Trilha de arte (paralela, dirigida por você com os modelos de imagem)
| Para a sprint | Assets |
|---|---|
| I2 | logo, molduras e texturas de UI (feito em 2026-12-14) |
| S1 | arte da tela inicial (fundo animado em camadas) (feito em 2026-12-14; aprovado em produção em 2026-12-22) |
| S4 | bonecos de 3–4 classes em partes (cabeça, tronco, braços, pernas, arma), 2–3 armaduras cada · ícones de itens da demo |
| S5 | um battlemap da vila no estilo da bíblia |
| S6–S7 | ícones de efeitos, spritesheets de magias (fogo, sangue, sombra), 4–6 demônios em PNG |

## Pendências que bloqueiam sprints
| Pendência | Bloqueia |
|---|---|
| ~~Convites só para a whitelist? Quem administra a whitelist?~~ (resolvido na S1: fundação D33, domínio D20) | ~~S1~~ |
| Como os personagens aparecem no mapa (P35) | S4, S5 |
| Diagonal no grid (P36) | S5 |
| O que é automático ao abrir uma porta (P40) | S5 |
| Fases rápido/lento do SotDL no combate | S7 |
