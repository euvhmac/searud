# Tarefas da I2 · Marca e design system

Status: **concluída em 2026-12-14** (spec e tarefas aprovadas pelo dono em 2026-12-13; página do design system e tela inicial aprovadas por ele em produção em 2026-12-14) · Atualizado em: 2026-12-14 · Spec: `.specs/sprint-i2/spec.md` (todas as seções citadas aqui são dela)

Entregue pelos PRs: I2-01 #26 (e a escolha das fontes, que o #27 aplicou), I2-02 #25, I2-03 #28, I2-04 #30, I2-05 #31, I2-06 #32, I2-07 #33, I2-08 #34; a I2-09 é o PR de fechamento.

São **9 tarefas ordenadas**. Cada uma cabe em **um PR revisável** ou é um **passo do dono**, marcado **[dono]**. Um agente deve conseguir pegar, por exemplo, a `I2-06`, ler as seções que ela cita e executá-la sem perguntas de arquitetura: o que os logs não decidiam está na spec como **decisão proposta (DP-nn)**. Nenhuma tarefa começa antes de o dono aprovar a spec (fundação D18).

## 1. Regras comuns (valem para toda tarefa)

1. **Ler antes de escrever:** `AGENTS.md`, as seções da spec citadas na tarefa, a seção 11 (riscos) e, para qualquer tarefa com imagem, a seção 12 da bíblia (`docs/arte/biblia-v1.md`). A spec manda; o que faltar entra no PR como "decisão proposta" com justificativa curta.
2. **Uma tarefa = um PR.** Branch a partir da `main` atualizada, no formato `feat/i2-NN-slug` (`docs/` ou `chore/` quando couber). Commits e título do PR em Conventional Commits, em inglês; descrição em português, com o template. O agente executor faz push, deixa a descrição num arquivo `.pr-body-i2-NN.md` da própria worktree (sem commitar) e **não abre o PR nem faz merge**: a branch passa pela revisão independente (fundação D25) e depois a sessão principal abre o PR e faz o merge por squash.
3. **Antes do push:** `pnpm check` verde e `bash .github/scripts/check-no-sensitive.sh` verde.
4. **Nenhuma imagem gerada é commitada antes da I2-01** (spec 2.7), e nenhum PNG ou JPEG bruto entra no git, nunca (A11).
5. **Imagens brutas não estão nas worktrees** (não estão no git). O agente que roda o pipeline passa `--source-dir C:\Users\Windows\Desktop\prj-rpg-mesa\docs\arte\i2` e grava os WebP na própria worktree; prévias vão para o scratchpad, com nomes de arquivo exclusivos (fundação D25).
6. **Testes que já existem passam sem mudar asserções.** Se alguma precisar mudar, o PR justifica uma por uma (spec 7.5).
7. **Arquivos compartilhados** (seção 3.3): só a mudança da sua tarefa; quem entra depois faz `rebase`. O `pnpm-lock.yaml` nunca é resolvido à mão: refazer com `pnpm install`.
8. **Capturas de tela** no PR sempre que a tarefa mexe no visual (página do design system nos tamanhos mínimo, médio e largo; A13). Capturas não vão para o repo.
9. **Tarefa pronta** = "Pronto quando" cumprido, gates verdes, seção da página do design system atualizada (quando houver componente ou token novo), nenhum `TODO` sem tarefa e o PR descrito.

## 2. Visão geral

Porte: P = pequeno, M = médio, G = grande (referência de revisão, não de prazo).

| ID | Título | Quem | Porte | Depende de | Ação do dono? |
|---|---|---|---|---|---|
| I2-01 | **[dono]** Termos de uso, lote bruto e proveniência | dono (sessão principal ajuda) | P | aprovação da spec | **sim** |
| I2-02 | Tokens, estilos base, fontes candidatas e esqueleto da página do design system | agente | M | aprovação da spec | não |
| I2-03 | Pipeline de assets e primeiro lote otimizado | agente | G | I2-01, I2-02 | não (só se uma peça precisar ser gerada de novo) |
| I2-04 | Favicon e ícone do app | agente | P | I2-03 | talvez (favicon simplificado) |
| I2-05 | Componentes I: base 9-slice, Frame, Panel, Button, Divider, Icon | agente | M | I2-03 | não |
| I2-06 | Componentes II: Bar, Orb, TextField, Notification | agente | M | I2-05 | não |
| I2-07 | Componentes III: Tooltip, ItemSlot com raridade, Modal (Base UI) | agente | M | I2-05 | não |
| I2-08 | Protótipo da tela inicial na `/` | agente | M | I2-05, I2-06 | não |
| I2-09 | **[dono + PR]** Aprovação, escolha das fontes e fechamento da I2 | dono, depois agente | M | I2-04, I2-07, I2-08 | **sim** |

## 3. Ordem e paralelismo

### 3.1 Dependências
```text
I2-01 (dono) ───────────────┐
                            ▼
I2-02 ──────────────────► I2-03 ──► I2-04 ─────────────────────────────┐
                            │                                          │
                            └──► I2-05 ──► { I2-06 , I2-07 } ──► I2-08 ┴──► I2-09
```
I2-08 precisa de I2-05 (Button, Frame) e I2-06 (Notification); não precisa da I2-07. I2-09 espera a I2-04, a I2-07 e a I2-08.

### 3.2 Ondas
| Onda | Tarefas | Observação |
|---|---|---|
| 1 | I2-01, I2-02 | em paralelo: a I2-02 não tem imagem |
| 2 | I2-03 | só depois da I2-01 fechada |
| 3 | I2-04, I2-05 | independentes |
| 4 | I2-06, I2-07 | independentes; ambas acrescentam seção na página e exportação no `index.ts` |
| 5 | I2-08 | tela inicial |
| 6 | I2-09 | o dono aprova em produção; depois, o PR de fechamento |

### 3.3 Arquivos compartilhados
| Arquivo | Tarefas | Regra |
|---|---|---|
| `apps/web/src/design-system/DesignSystemPage.tsx` | I2-02 (cria), I2-03 a I2-08 (uma linha por seção nova) | a lista de seções é um array; cada tarefa acrescenta a sua entrada |
| `apps/web/src/components/ui/index.ts` | I2-05 (cria), I2-06, I2-07 | só acrescentar exportações |
| `apps/web/src/assets/provenance.json` | I2-03 (cria), I2-04 | acrescentar entradas |
| `apps/web/package.json`, `pnpm-lock.yaml` | I2-02 (fontes), I2-07 (Base UI), I2-09 (remove fontes) | lock refeito com `pnpm install` |
| `apps/web/src/styles.css`, `styles/base.css` | I2-02, I2-08 | I2-08 remove as classes da S0 que deixarem de ser usadas |
| `apps/web/src/routeTree.gen.ts` | I2-02 (rota nova) | regenerado pelo build e commitado |

## 4. Tarefas

---

### I2-01 · **[dono]** Termos de uso, lote bruto e proveniência

- **Quem:** dono; a sessão principal prepara o texto e faz as operações locais. **Porte:** P.
- **Branch / PR:** `docs/i2-01-image-terms` · `docs: record the terms of use decision for generated images`.
- **Depende de:** aprovação da spec. **Em paralelo com:** I2-02.
- **Ler antes:** spec 2.1, 2.2, 2.6 e 2.7; exploração D28 e "Em aberto"; fundação D27 (R17, item c); README dos prompts.
- **Objetivo:** liberar o primeiro commit de imagem (ou acionar o plano B) e completar a proveniência que só o dono sabe. Os brutos **já estão** em `docs/arte/i2/` com os nomes da spec 2.2 (movidos pela sessão principal); não há nada a mover nem renomear.
- **Passos:**
  1. **[dono]** Ler os termos de uso do Gemini (e do ChatGPT, se for usá-lo depois) sobre propriedade e publicação das imagens geradas, e decidir: (a) publicar no repo público; (b) não publicar e seguir o plano B (spec 2.7). A decisão vale também para `docs/arte/moodboard/v1-cena-gemini.png`, já publicada.
  2. **[dono]** Confirmar que cada peça do lote passa no checklist da bíblia (seção 12), com a ressalva de que franja e emenda do couro são corrigidas no pipeline. Peça reprovada é gerada de novo antes da I2-03.
  3. **[dono]** Informar, por imagem, o **modelo** (Gemini e versão, como aparece na interface) e a **data** de geração; se algum prompt foi alterado ou se a imagem veio de um pedido de variação, dizer qual.
  4. **[PR]** Registrar no `.specs/exploracao/grill.md` a decisão sobre os termos (próximo número livre, com data), riscar o item do "Em aberto" e anotar o resultado no R17(c) da S0, se for o caso. Alinhar a coluna "Salve como" do README dos prompts com os nomes reais (`logo-emblema-1.png` e `-2.png`; `painel-couro`, `tela-inicial` e `ui-hud-v2` em `.jpeg`). Se a decisão for o plano B, marcar esta spec como "em revisão" no topo.
- **Arquivos tocados:** `.specs/exploracao/grill.md`, `docs/arte/prompts-i2/README.md`; se plano B, `.specs/sprint-i2/spec.md` (status).
- **Pronto quando:**
  - [ ] decisão sobre os termos registrada no log, com data;
  - [ ] lote aprovado no checklist da bíblia (ou peças a refazer listadas);
  - [ ] modelo e data de cada imagem anotados no PR (vão para o `provenance.json` na I2-03);
  - [ ] README dos prompts com os nomes reais.
- **Testes:** nenhum (documentação). `check-no-sensitive.sh` verde.
- **Ação do dono:** **sim** (passos 1 a 3).

---

### I2-02 · Tokens, estilos base, fontes candidatas e esqueleto da página do design system

- **Quem:** agente. **Porte:** M.
- **Branch / PR:** `feat/i2-02-tokens-fonts` · `feat(web): add design tokens, fonts and the design system page skeleton`.
- **Depende de:** aprovação da spec. **Em paralelo com:** I2-01.
- **Ler antes:** spec 1.2, 1.3 (CSP), 4 inteira, 6; bíblia 3.1 a 3.3 e 9.2.
- **Objetivo:** a base sem imagem: tokens com teste de contraste, fontes empacotadas, `base.css` com foco e movimento reduzido, e a rota `/design-system` com as seções Cores, Raridade (só cores), Tipografia, Espaçamento/sombras/movimento, Voz e tom e Créditos (fontes).
- **Arquivos tocados:**
  - criar `apps/web/src/styles/tokens.css`, `styles/base.css`, `styles/fonts.css`; `styles.css` passa a importá-los (as classes atuais da S0 continuam, agora usando os tokens; a remoção é da I2-08);
  - criar `apps/web/src/lib/tokens.ts` (`parseTokens`), `lib/contrast.ts` (`contrastRatio`), `lib/reduced-motion.ts` (`usePrefersReducedMotion`), com testes;
  - criar `apps/web/src/styles/tokens.test.ts` (contraste da tabela 4.2 e das raridades);
  - criar `apps/web/src/routes/design-system.tsx`, `design-system/DesignSystemPage.tsx` e `design-system/sections/{Colors,Rarity,Typography,Foundations,Voice,Credits}.tsx`; `routeTree.gen.ts` regenerado;
  - `apps/web/vite.config.ts`: `build: { assetsInlineLimit: 0 }`;
  - `apps/web/package.json` e lock: as 6 fontes da tabela 4.5 (versões exatas).
- **Pronto quando:**
  - [ ] todos os tokens da seção 4 em `tokens.css`, primitivas com o nome da bíblia em comentário; componentes e páginas usam só as semânticas;
  - [ ] a `/` e a `/privacidade` continuam com a mesma aparência geral (agora com tokens e a serifa padrão);
  - [ ] `/design-system` abre no `pnpm dev` sem o servidor; seletor de fontes funciona; contraste aparece calculado em cada par;
  - [ ] na `/` carregam só as duas fontes padrão (Network); as candidatas só na `/design-system`;
  - [ ] linha de base anotada no PR: tamanho gzip de JS e CSS da `/` na `main` antes e depois desta tarefa (do `vite build`).
- **Testes:**
  - `contrastRatio`: valores conhecidos (21:1, 1:1, `#c9af98` sobre `#1c1919` ≈ 8,37);
  - `parseTokens`: lê `:root`, ignora comentários, resolve `var()` em cadeia e acusa referência circular;
  - `tokens.test.ts`: cada par da coluna "Contraste exigido" e as 6 raridades (≥ 4,5:1 em `panel`, ≥ 3:1 em `raised`);
  - `usePrefersReducedMotion`: com `matchMedia` falso e verdadeiro (stub), e reagindo à mudança;
  - página: renderiza sem requisição e sem socket; tem `h1` e as regiões das seções; o seletor muda `data-font-display`; mostra `#0e0a08` para `--color-ink`.
- **Ação do dono:** não.

---

### I2-03 · Pipeline de assets e primeiro lote otimizado

- **Quem:** agente. **Porte:** G.
- **Branch / PR:** `feat/i2-03-asset-pipeline` · `feat(web): add the image pipeline and the first optimized ui assets`.
- **Depende de:** **I2-01 fechada** (bloqueio dos termos) e I2-02 (tokens para as prévias). **Em paralelo com:** nada.
- **Ler antes:** spec 2 inteira, 3.3 e 3.4, 4.7, 5.2 (medidas de uso de cada peça); bíblia 10 e 12.
- **Objetivo:** o script, o `provenance.json`, o teste de orçamento, o runbook e todos os WebP finais da tabela 2.2 (menos os de `public/`, que são da I2-04), com os valores de `slice` medidos.
- **Arquivos tocados:**
  - criar `tools/art/build_ui_assets.py` (interface da spec 2.4; Pillow 12.2.0 e NumPy 2.4.3; comentário no topo com o uso);
  - criar `apps/web/src/assets/provenance.json` e `apps/web/src/assets/{ui,icons,brand,scene}/*.webp`;
  - criar `apps/web/src/assets/assets.test.ts` (spec 2.8);
  - criar `docs/runbooks/art-assets.md`: pré-requisitos, como adicionar uma imagem nova (salvar o bruto, criar a entrada, rodar, conferir as prévias, medir o slice), como refazer uma peça, orçamento;
  - página: seção Marca (emblemas e letreiro, regras de uso da 4.7) e Créditos (imagens, com link para o `provenance.json` no GitHub).
- **Pronto quando:**
  - [ ] o script roda do zero e gera exatamente os arquivos commitados (rodar duas vezes não muda bytes);
  - [ ] cada peça 9-slice compactada como na 3.3, com `slice` no `provenance.json`; a prévia em 3 tamanhos mostra rebites redondos e sem meio rebite na emenda;
  - [ ] couro repetível: o mosaico 3×3 não mostra emenda; percentil 95 de luminância anotado em `notes` (para o véu do Panel, I2-05);
  - [ ] sem halo nas prévias sobre fundo claro e escuro (checklist 6 da bíblia);
  - [ ] todos os arquivos dentro do orçamento (2.3) e o total ≤ 1,2 MB;
  - [ ] nenhum PNG ou JPEG bruto no git (A11); `provenance.json` completo, com o modelo e a data informados na I2-01;
  - [ ] capturas das prévias no PR (fora do repo).
- **Testes:** `assets.test.ts` (proveniência completa, arquivo × entrada, orçamento por `kind` e total). O script não tem teste automatizado: é verificado pelas prévias e pela reprodução determinística, conferidas pelo revisor.
- **Ação do dono:** só se uma peça não passar (por exemplo, couro com emenda incorrigível, risco R08): o agente descreve o problema e propõe o ajuste do prompt; o dono gera de novo.

---

### I2-04 · Favicon e ícone do app

- **Quem:** agente. **Porte:** P.
- **Branch / PR:** `feat/i2-04-favicon` · `feat(web): add favicon and apple touch icon`.
- **Depende de:** I2-03 (script e `provenance.json`). **Em paralelo com:** I2-05.
- **Ler antes:** spec 8, 2.5 e 4.7.
- **Objetivo:** ícone do Searud na aba e nos atalhos, a partir do emblema 2.
- **Arquivos tocados:** `tools/art/build_ui_assets.py` (saída ICO e PNG; simplificação para 16 e 32 px); `apps/web/public/favicon.ico`, `apps/web/public/apple-touch-icon.png`; `apps/web/src/assets/provenance.json` (2 entradas); `apps/web/index.html` (links e `theme-color`, sem o `data:,`); `.gitattributes` (`*.ico binary`); página: seção Marca com o favicon em 16, 32, 48 e 180 px e ampliado a 800%.
- **Pronto quando:**
  - [ ] `favicon.ico` com 16, 32 e 48 px e `apple-touch-icon.png` de 180 px sobre `--color-ink`;
  - [ ] o hexágono é reconhecível na aba em 16 e 32 px (captura no PR, tema claro e escuro do navegador);
  - [ ] o build serve `/favicon.ico` e `/apple-touch-icon.png` com `no-cache` (conferido com o servidor local e `PUBLIC_DIR`); nenhum 404 no console.
- **Testes:** `assets.test.ts` cobre as entradas de `public/` pelo nome; teste curto que lê o `index.html` com `?raw` e confere os dois `link` e o `theme-color`.
- **Ação do dono:** **talvez**: se a versão reduzida ficar ilegível em 16 px, o agente entrega no PR um prompt de favicon simplificado (Template 5 da bíblia, em inglês, sem citar jogos) e o dono gera; a troca entra num PR pequeno depois.

---

### I2-05 · Componentes I: base 9-slice, Frame, Panel, Button, Divider, Icon

- **Quem:** agente. **Porte:** M.
- **Branch / PR:** `feat/i2-05-base-components` · `feat(web): add nine-slice base, frame, panel, button, divider and icon`.
- **Depende de:** I2-03. **Em paralelo com:** I2-04.
- **Ler antes:** spec 3 inteira, 5.1, 5.2 (linhas de Frame, Panel, Button, Divider, Icon e as notas), 4.4.
- **Objetivo:** o mecanismo de 9-slice e os componentes que todos os outros usam.
- **Arquivos tocados:** criar `apps/web/src/components/ui/nine-slice.css`, `{Frame,Panel,Button,Divider,Icon}.tsx` com `.css` e `.test.tsx` cada, `index.ts`; `styles/base.css` (`--ui-scale` e o `@media` de 480 px); página: seções Componentes (estes cinco, em todos os estados e tamanhos, com o seletor de fundo de teste) e Ícones.
- **Pronto quando:**
  - [ ] valores de `slice` do CSS iguais aos do `provenance.json`; `round` em todas as bordas; `fill` conforme a 3.4;
  - [ ] faixa de título do Frame com o `h2` centrado na faixa em qualquer largura;
  - [ ] Button: hover acende as runas por opacidade, sem piscada no primeiro hover (Network mostra as 4 imagens carregadas juntas); pressionado com tranco; desabilitado sem clique; `LinkButton` é um `<a>`;
  - [ ] Panel: `--text-body` com ≥ 4,5:1 sobre o pixel mais claro da textura com o véu (cálculo no PR a partir do percentil anotado na I2-03);
  - [ ] tamanhos mínimos declarados; nada quebra a 320 px de largura de tela;
  - [ ] capturas em tamanho mínimo, médio e largo e nos 3 fundos de teste (A13).
- **Testes:** os da tabela 5.2 para os cinco componentes (papel, nome acessível, `disabled`, `onClick`, `LinkButton` com `href`, Frame com e sem título, Icon decorativo e com `label`).
- **Ação do dono:** não.

---

### I2-06 · Componentes II: Bar, Orb, TextField, Notification

- **Quem:** agente. **Porte:** M.
- **Branch / PR:** `feat/i2-06-display-and-form-components` · `feat(web): add bar, orb, text field and notification`.
- **Depende de:** I2-05. **Em paralelo com:** I2-07.
- **Ler antes:** spec 5.1, 5.2 (linhas de Bar, Orb, TextField, Notification e as notas), 4.2 (`--fill-*`, `--text-error`), 4.4 (movimento), risco R13.
- **Objetivo:** componentes de valor (vida e recurso), formulário e aviso.
- **Arquivos tocados:** criar `apps/web/src/components/ui/{Bar,Orb,TextField,Notification}.tsx` com `.css` e `.test.tsx`; `components/ui/index.ts`; página: seção Componentes (estados cheio, baixo e vazio com um controle deslizante para mudar o valor; campo normal, foco, erro e desabilitado; aviso normal e de erro, com e sem fechar).
- **Pronto quando:**
  - [ ] Bar e Orb com `role="meter"` e ARIA completos; animação da mudança de valor e pulso do estado baixo, ambos desligados com movimento reduzido;
  - [ ] TextField com rótulo ligado, erro anunciado (`aria-describedby`, `aria-invalid`) e foco visível feito em código por cima da arte;
  - [ ] Notification com slice assimétrico (soquete à esquerda) e altura fixa; `role` conforme o tom;
  - [ ] cores de preenchimento ajustadas na página, se preciso, mantendo o contraste da 4.2 (o teste de tokens continua verde);
  - [ ] capturas (A13).
- **Testes:** os da tabela 5.2 para os quatro (valores ARIA e `data-level` em 0, 25%, 100% e fora da faixa; rótulo e erro do campo; `onChange`; `role` por tom; `onDismiss`).
- **Ação do dono:** não.

---

### I2-07 · Componentes III: Tooltip, ItemSlot com raridade, Modal (Base UI)

- **Quem:** agente. **Porte:** M.
- **Branch / PR:** `feat/i2-07-interactive-components` · `feat(web): add tooltip, item slot with rarity and modal`.
- **Depende de:** I2-05. **Em paralelo com:** I2-06.
- **Ler antes:** spec 4.3 (raridade), 5.1, 5.2 (linhas de Tooltip, ItemSlot, Modal), 1.3 (CSP), risco R03.
- **Objetivo:** os componentes interativos com foco e teclado, e a raridade como cor de interface com segundo sinal.
- **Arquivos tocados:** `apps/web/package.json` e lock (`@base-ui/react` 1.9.0, exato); criar `apps/web/src/lib/rarity.ts` (+ teste: as 6 raridades com `id` em inglês, rótulo em português, token e número de marcas 0 a 5); criar `components/ui/{Tooltip,ItemSlot,Modal}.tsx` com `.css` e `.test.tsx`; `components/ui/index.ts`; página: seção Raridade (slot e tooltip em cada raridade, variante "faixa colorida" para comparar) e Componentes (modal com um formulário curto usando o TextField, se a I2-06 já estiver na `main`; senão, com texto e botões).
- **Pronto quando:**
  - [ ] Tooltip abre no hover (300 ms) e no foco, fecha com `Esc` e ao sair; nome com a cor da raridade e a raridade escrita;
  - [ ] ItemSlot: vazio, cheio, selecionado e foco; anel interno e marcas; nome acessível com item e raridade;
  - [ ] Modal: foco entra, `Tab` preso, `Esc` fecha, foco volta ao gatilho; animação desligada com movimento reduzido;
  - [ ] **nenhuma violação de CSP** com o build servido pelo Fastify ao abrir tooltip e modal na `/design-system` (console limpo; risco R03). Se houver, aplicar o plano B do R03 e registrar no PR;
  - [ ] emulação de deficiência visual (deuteranopia, protanopia, tritanopia) sobre a seção Raridade: raridades distinguíveis pelas marcas e pelo texto (captura; A6);
  - [ ] capturas (A13).
- **Testes:** os da tabela 5.2 para os três (tooltip no foco e `Esc`; `data-rarity` e marcas por raridade; `aria-pressed`; modal com `role="dialog"` nomeado, `Esc` e retorno do foco) e o teste de `rarity.ts`.
- **Ação do dono:** não.

---

### I2-08 · Protótipo da tela inicial na `/`

- **Quem:** agente. **Porte:** M.
- **Branch / PR:** `feat/i2-08-title-screen` · `feat(web): apply the design system to the title screen`.
- **Depende de:** I2-05 e I2-06 (Button, LinkButton, Frame, Notification). **Em paralelo com:** I2-07 (se a I2-07 entrar antes, nada muda aqui).
- **Ler antes:** spec 7 inteira, 4.4 (movimento), 4.7 (letreiro), 1.3 (CSP: prop `style` permitida), risco R04, R10 e R11; `apps/web/src/app.test.tsx` inteiro.
- **Objetivo:** a `/` com cara de jogo, sem quebrar login, indicador de conexão, `/privacidade` nem os testes.
- **Arquivos tocados:**
  - `apps/web/src/routes/__root.tsx` (só `Outlet`), `routes/index.tsx` (TitleScreen, `pendingComponent` e `errorComponent` com a cena), `routes/privacidade.tsx` (dentro do `PageShell`, texto igual);
  - criar `components/PageShell.tsx`, `components/title/{TitleScreen,TitleScene}.tsx` com `.css` e `.test.tsx`;
  - `components/RouteFallbacks.tsx` (dentro do `PageShell`), `components/ConnectionIndicator.tsx` (só classes e estilo; lógica igual);
  - `styles.css` e `styles/base.css` (remover as classes da S0 que ficaram sem uso);
  - página: seção Tela inicial (link e prévia do estado logado com dados fictícios).
- **Pronto quando:**
  - [ ] composição da 7.1 e menu da 7.3, deslogado e logado, no computador e a 360 px de largura;
  - [ ] animações da 7.2; com movimento reduzido nada se move e as brasas não são montadas;
  - [ ] testes atuais verdes sem mudar asserções (ou com mudança justificada, spec 7.5);
  - [ ] medição do primeiro carregamento da `/` (A4) e Lighthouse desktop (A5) com o build servido pelo Fastify, números no PR;
  - [ ] Network da `/`: tudo na própria origem; console sem violação de CSP (A9);
  - [ ] roteiro manual do A10 no PR (entrar, sair, `?auth_error=not_allowed` na URL, "Conectado", `/privacidade`), feito localmente com o servidor e o Postgres de desenvolvimento (`docs/runbooks/dev-local.md`).
- **Testes:** os da spec 7.5 (`h1` "Searud" com letreiro decorativo; brasas montadas ou não conforme `matchMedia`, no máximo 16; erro do loader sobre a cena com "Tentar de novo"; `PageShell` mantém o `h1` na `/privacidade` e no "Página não encontrada").
- **Ação do dono:** não (a aprovação é na I2-09).

---

### I2-09 · **[dono + PR]** Aprovação, escolha das fontes e fechamento da I2

- **Quem:** dono (aprovação), depois agente (PR). **Porte:** M.
- **Branch / PR:** `chore/i2-09-close-sprint` · `chore(web): finalize fonts and close sprint i2`.
- **Depende de:** I2-04, I2-07, I2-08 (todas na `main`, ou seja, já publicadas em produção).
- **Ler antes:** spec 10 (A1 a A14), 11, Apêndice A.
- **Objetivo:** cumprir o "pronto quando" do roadmap e deixar a base pronta para a S1.
- **Passos [dono]:**
  1. Navegar `https://searud.vhmac.com/design-system` e a `/` (deslogado e logado, computador e celular) e **aprovar ou pedir ajustes**. Ajuste pedido vira PR pequeno antes de seguir.
  2. **Escolher as fontes** (título e texto) no seletor da página.
  3. Decidir as decisões propostas do Apêndice A (em especial DP-12, faixa do tooltip, e DP-19, cores de preenchimento), e opcionalmente mostrar a página aos amigos mestres (a opinião deles tem precedência).
- **Passos [PR]:**
  1. Trocar o padrão de fontes, se for o caso, desinstalar os pacotes perdedores e remover o seletor da seção Tipografia (fica a amostra da escolhida).
  2. Percorrer A1 a A14 e colar as evidências na descrição do PR (sem dados pessoais).
  3. Documentação: promover as DPs aprovadas a decisões em `.specs/produto/grill.md` e `.specs/exploracao/grill.md`; atualizar a bíblia (9.1 fontes escolhidas, 9.3 e 13: HUD validado, segundo sinal de raridade, pendências fechadas pela I2, `[proposta]` que viraram `[regra]`); marcar a I2 como concluída no `.specs/roadmap.md`; atualizar a seção "Visual" e o "Estado atual" do `AGENTS.md` (onde ficam tokens, componentes, assets e o runbook de arte).
- **Arquivos tocados:** `apps/web/package.json`, lock, `styles/fonts.css`, `styles/tokens.css` (se a escolha mudar o padrão), `design-system/sections/Typography.tsx`; `.specs/produto/grill.md`, `.specs/exploracao/grill.md`, `.specs/roadmap.md`, `docs/arte/biblia-v1.md`, `AGENTS.md`.
- **Pronto quando:**
  - [x] A1 a A14 com evidência; nenhum item vermelho sem decisão registrada;
  - [x] só as duas fontes escolhidas instaladas; `/` e `/design-system` sem as candidatas;
  - [x] decisões, bíblia, roadmap e `AGENTS.md` atualizados;
  - [x] pendências para a S1 listadas no PR (camadas da tela inicial com novos prompts, itens de menu da S1, favicon simplificado se ficou pendente, Motion se a S1 precisar).
- **Testes:** `pnpm check` verde; teste da página ajustado ao fim do seletor.
- **Ação do dono:** **sim** (passos 1 a 3).

---

## 5. Checklist de fechamento da I2 (resumo)

- [x] Termos de uso decididos antes do primeiro commit de imagem; nenhum bruto no git.
- [x] `/design-system` e tela inicial aprovadas pelo dono em produção.
- [x] `pnpm check` e os gates do CI verdes; testes atuais intactos (as poucas asserções alteradas foram justificadas nos PRs).
- [x] Assets dentro do orçamento; `/` ≤ 600 KB de imagens e fontes e ≤ 900 KB no total; Lighthouse desktop ≥ 90 e acessibilidade ≥ 95.
- [x] Contraste, teclado e movimento reduzido conferidos; nenhuma chamada a terceiros nem violação de CSP (exceto a sonda `Function("")` do Zod 4, anterior à I2, que está na lista da S1).
- [x] Fontes escolhidas; decisões promovidas; bíblia, roadmap e `AGENTS.md` atualizados.
