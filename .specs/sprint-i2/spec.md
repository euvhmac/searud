# Spec da I2 · Marca e design system
Status: **aprovada pelo dono em 2026-12-13** (fundação D18: nenhum agente executa sem spec aprovada) · Atualizado em: 2026-12-13

Tarefas: `.specs/sprint-i2/tarefas.md`. Fontes lidas: `AGENTS.md`, `.specs/roadmap.md` (I2), `.specs/produto/grill.md` (D10 a D12, D17, D22), `.specs/exploracao/grill.md` (D23, D24, D27, D28 e "Em aberto"), `.specs/fundacao/grill.md` (D25 a D32), `.specs/fundacao/stack.md`, `docs/arte/biblia-v1.md` (seções 3, 9, 10, 11 e 12), `docs/arte/prompts-i2/` (README e prompts 01 a 16), o `apps/web` atual e `apps/server/src/http/static.ts` e `security.ts`.

## 0. Contexto e convenções

### 0.1 Objetivo e "pronto quando" (roadmap I2)
A I2 transforma o lote de arte gerado pelo dono numa **pele de interface reutilizável**: tokens, fontes, componentes base em React vestidos com as peças fatiadas em 9 partes (produto D22), uma **página navegável do design system** e o **protótipo da tela inicial** aplicado à `/` atual. É a primeira vez que o Searud tem "cara de jogo, não de app" (sessão D13; produto D10, D11).

**Pronto quando** (roadmap): a página do design system e o protótipo da tela inicial estão aprovados pelo dono. Os critérios verificáveis estão na seção 10.

### 0.2 Convenções desta spec
- **Decisão proposta (DP-nn):** escolha que os logs não tomam. Cada uma tem justificativa curta no texto e está listada no Apêndice A. Para não confundir com as da S0, cite como "I2 DP-03". Ao aprovar a spec, o dono pode promovê-las a decisões: as de marca, design system e tela inicial em `.specs/produto/grill.md` (D23 em diante); as de pipeline de imagem em `.specs/exploracao/grill.md` (depois da decisão sobre termos de uso, ver I2-01).
- **Versões** conferidas no npm e no PyPI em **2026-12-13**. O executor pode subir patch ou minor da mesma linha se o `pnpm install` recusar por `minimumReleaseAge` (3 dias); troca de major exige decisão registrada (mesma regra da S0).
- Código, nomes de arquivo e identificadores em inglês; documentação e textos da interface em português do Brasil (fundação D17).
- **Repo público:** tudo o que esta sprint commita é público, inclusive as imagens otimizadas (exploração D28). Nenhuma imagem entra antes da I2-01 (seção 3.1).

### 0.3 Fora do escopo da I2
- Telas da S1 (Opções, Minhas campanhas, convites), hotbar, party frame, ordem de turno e dado d20: a I2 entrega os componentes base, não as telas.
- **Ícones de raridade:** o prompt 01 foi descartado pelo dono. Na I2 a raridade é só cor de interface; a arte de itens fica na S4.
- **Hotbar com ícones mais saturados** (observação da maquete do HUD): fica fora (DP-18).
- **Separação do fundo da tela inicial em camadas** (parallax de verdade): pede novos prompts e fica para a S1 (DP-14).
- Motion 15, dnd-kit, Floating UI direto, Storybook, Playwright, PWA e manifest (DP-11, DP-13, DP-16).
- Mudanças no servidor: a CSP, o cache e o fallback do SPA já atendem (seção 1.3).

### 0.4 Decisões herdadas e como a I2 as cumpre
| Origem | Decisão | Onde a I2 cumpre |
|---|---|---|
| produto D10, D11 | Front-end dark fantasy "demoníaco", material "inferno forjado" | seções 5 e 7 |
| produto D12 | Sem nomes de outros jogos em tagline, textos e prompts | seção 4.6 (voz e tom), seção 9 (prompts futuros) |
| produto D17 | Assets de terceiros fora do repo | só arte gerada pelo dono e fontes OFL empacotadas (seções 2 e 4.5) |
| produto D22 | Pele vem da arte gerada, fatiada em 9 partes, não de CSS desenhado | seções 2.6 e 3 |
| exploração D24 | Top-down e grid quadrado; hexágono revogado no mapa | o emblema hexagonal (logo 2) é marca, não grid: vale |
| exploração D27 | Bíblia v1 aprovada | paleta da 3.1 vira tokens; raridade da 3.3; checklist da 12 em cada peça |
| exploração D28 | Imagens geradas no repo, otimizadas, com proveniência; bruto fora do git; termos de uso antes do primeiro commit de imagem | seções 2 e 3.1; tarefa I2-01 |
| domínio D17, D18 | 6 raridades; cor só na interface | seção 4.3 e ItemSlot/Tooltip (seção 5) |
| sessão D13, D18 | Cara de jogo, muito animado | seções 4.4, 5 e 7 |
| fundação D25 | Revisão independente antes do PR | `tarefas.md`, regras comuns |
| stack | React 19 + Vite, TanStack Router, React DOM + CSS no HUD, Base UI 1.9 | seção 1 e DP-11 |

**Pendências dos logs que a I2 fecha como decisão proposta:** onde ficam os assets aprovados, formato e proveniência (bíblia 13, "Convenção de pasta e nomes"); escolha das fontes (bíblia 9.1 e 13); segundo sinal de raridade para daltônicos (bíblia 3.3); voz e tom (produto, "Em aberto": manual da marca). **Não fecha:** termos de uso das imagens geradas (decisão do dono, I2-01) e significado do nome Searud (manual da marca, segue em aberto).

---

## 1. Arquitetura

### 1.1 Visão geral
```text
docs/arte/i2/ (bruto, ignorado pelo git)
   │  python -I tools/art/build_ui_assets.py   (Pillow, local; DP-03)
   ▼
apps/web/src/assets/{ui,icons,brand,scene}/*.webp  +  provenance.json   (commitados; DP-01, DP-04)
apps/web/public/favicon.ico, apple-touch-icon.png                        (commitados; DP-16)
   │  import no código → Vite dá hash → dist/assets/*  (cache imutável no Fastify)
   ▼
styles/tokens.css ─► styles/base.css ─► components/ui/*.css  (border-image 9-slice; DP-06)
   │
   ├─► routes/index.tsx        tela inicial (TitleScreen + TitleScene)
   ├─► routes/privacidade.tsx  dentro do PageShell (Frame)
   └─► routes/design-system.tsx  página pública do design system (DP-13)
```

### 1.2 Árvore de arquivos (entre colchetes, a tarefa que cria)
```text
tools/art/build_ui_assets.py                 pipeline de imagens, Python + Pillow [I2-03]
docs/runbooks/art-assets.md                  como adicionar ou refazer uma imagem [I2-03]
apps/web/
  index.html                                 favicon e theme-color [I2-04]
  vite.config.ts                             build.assetsInlineLimit: 0 [I2-02]
  public/favicon.ico, apple-touch-icon.png   [I2-04]
  src/
    styles.css                               entrada: importa os arquivos de styles/ [I2-02]
    styles/tokens.css                        custom properties (seção 4) [I2-02]
    styles/base.css                          reset, corpo, foco, reduced motion, utilitários [I2-02]
    styles/fonts.css                         fontes padrão (seção 4.5) [I2-02]
    assets/provenance.json                   proveniência e parâmetros do pipeline [I2-03]
    assets/assets.test.ts                    orçamento de peso e proveniência [I2-03]
    assets/ui/*.webp, icons/*.webp, brand/*.webp, scene/*.webp   [I2-03]
    lib/contrast.ts, lib/tokens.ts           contraste WCAG e leitura dos tokens [I2-02]
    lib/rarity.ts                            as 6 raridades: id, rótulo, token, marcas [I2-07]
    lib/reduced-motion.ts                    usePrefersReducedMotion [I2-02]
    components/ui/nine-slice.css             classe base ui-nine-slice [I2-05]
    components/ui/{Frame,Panel,Button,Divider,Icon}.tsx (+ .css, .test.tsx) [I2-05]
    components/ui/{Bar,Orb,TextField,Notification}.tsx (+ .css, .test.tsx) [I2-06]
    components/ui/{Tooltip,ItemSlot,Modal}.tsx (+ .css, .test.tsx) [I2-07]
    components/ui/index.ts                   exporta os componentes [I2-05, cresce]
    components/PageShell.tsx                 moldura das páginas de texto e fallbacks [I2-08]
    components/title/{TitleScreen,TitleScene}.tsx (+ .css, .test.tsx) [I2-08]
    design-system/DesignSystemPage.tsx       esqueleto, navegação e seções [I2-02]
    design-system/sections/*.tsx             uma seção por arquivo [I2-02 a I2-07]
    routes/design-system.tsx                 rota /design-system [I2-02]
```

### 1.3 Como o servidor serve isso (nada muda no servidor)
- `apps/server/src/http/static.ts`: tudo em `dist/assets/` sai com `Cache-Control: public, max-age=31536000, immutable`; o resto (`index.html`, `favicon.ico`, `apple-touch-icon.png`) com `no-cache`. Por isso imagens, fontes e CSS entram **importados pelo código** (Vite põe hash no nome e grava em `assets/`), e só os ícones de navegador ficam em `public/`, onde o nome precisa ser fixo (DP-01). O `@fastify/static` registra uma rota por arquivo ao subir (`wildcard: false`), então os arquivos de `public/` são servidos como estão.
- **CSP** (`security.ts`): `default-src 'self'`, `img-src 'self' data: blob:`, `style-src 'self'`, `script-src 'self'`, `connect-src 'self' <wss da origem>`. Consequências para a I2:
  - fontes só do próprio domínio (`font-src` cai no `default-src 'self'`): nada de Google Fonts, e **fonte em `data:` seria bloqueada**. Por isso `build.assetsInlineLimit: 0` no Vite (DP-10): nenhum asset vira `data:`;
  - `style-src 'self'` sem `'unsafe-inline'` bloqueia `<style>` injetado e atributo `style` vindo do HTML. **Não bloqueia** estilo aplicado por JavaScript via CSSOM, que é o que o React faz com a prop `style` (inclusive custom properties como `--x`). Logo: CSS em arquivos, nada de CSS-in-JS que injete `<style>`; prop `style` do React é permitida para valores dinâmicos (posição das brasas, largura de barra);
  - a CSP só vale quando o Fastify serve o build. O Vite de desenvolvimento não aplica a CSP, então a verificação de "nenhuma violação de CSP" é feita com `pnpm build` + servidor local com `PUBLIC_DIR` (ou em produção), ver A9.
- O fallback do SPA já devolve `index.html` para `/design-system` com `Accept: text/html`, sem mudança.

---

## 2. Pipeline de assets

### 2.1 Onde ficam (DP-01, DP-05)
| O quê | Onde | No git? |
|---|---|---|
| Saída bruta dos modelos (PNG e JPEG grandes) | `docs/arte/i2/` | **não** (já está no `.gitignore`, exploração D28) |
| Imagens otimizadas usadas pelo app | `apps/web/src/assets/{ui,icons,brand,scene}/` | sim |
| Proveniência e parâmetros | `apps/web/src/assets/provenance.json` | sim |
| Ícones de navegador | `apps/web/public/` | sim |
| Maquete do HUD | `docs/arte/i2/ui-hud-v2.jpeg` | **não**: é referência, não peça de UI |
| Prévias do pipeline (mosaico do couro, 9-slice em 3 tamanhos) | scratchpad do agente | não |

Os brutos **já estão** em `docs/arte/i2/` (ignorada pelo git), com os nomes da tabela 2.2; `docs/arte/prompts-i2/` só tem os `.md`. Mesmo assim, nenhum PNG ou JPEG bruto entra no git (A11).

### 2.2 Inventário: bruto → arquivo final
Brutos com os nomes que estão em `docs/arte/i2/`; os finais, em inglês e kebab-case.

| Bruto (`docs/arte/i2/`) | Prompt | Arquivo final | Tipo |
|---|---|---|---|
| `botao-estados.png` | 07 | `ui/button-normal.webp`, `ui/button-hover.webp`, `ui/button-pressed.webp`, `ui/button-disabled.webp` | 9-slice, recorte em 4 |
| `moldura-janela.png` | 05 | `ui/frame.webp` | 9-slice com faixa de título |
| `tooltip.png` | 09 | `ui/tooltip.webp` | 9-slice com faixa de título |
| `slot-item.png` | 08 | `ui/item-slot.webp` | 9-slice |
| `barra-moldura.png` | 10 | `ui/bar-frame.webp` | 9-slice, miolo transparente |
| `orbe-moldura.png` | 11 | `ui/orb-ring.webp` | imagem fixa, miolo transparente |
| `campo-formulario.png` | 12 | `ui/text-field.webp` | 9-slice |
| `notificacao.png` | 13 | `ui/notification.webp` | 9-slice horizontal |
| `divisor.png` | 14 | `ui/divider.webp` | 3 partes ou imagem centrada (seção 5) |
| `painel-couro.jpeg` | 06 | `ui/leather.webp` | textura repetível |
| `icones-interface.png` | 15 | `icons/{gear,bell,door,books,letter,mask,candle,arrow}.webp` | recorte em 8 |
| `logo-emblema-1.png` (com chifres) | 03 | `brand/emblem.webp` | logo principal |
| `logo-emblema-2.png` (hexagonal) | 03 (variação) | `brand/emblem-hex.webp` + `public/favicon.ico`, `public/apple-touch-icon.png` | ícone do app |
| `logo-letreiro.png` | 04 | `brand/wordmark.webp` | letreiro |
| `tela-inicial.jpeg` | 16 | `scene/title-background.webp` | fundo |
| `ui-hud-v2.jpeg` | 02 | (não entra) | referência |

### 2.3 Formato, resolução e orçamento (DP-02)
- **WebP com perdas** para tudo (o Pillow grava com `method=6`). Qualidade inicial por tipo: peças de UI e ícones `quality=82`, `alpha_quality=90`; marca `quality=85`; textura e fundo `quality=75`. Se aparecer artefato visível no traço de tinta, subir até 90 enquanto couber no orçamento; se não couber, reduzir a resolução antes de baixar a qualidade.
- **Resolução = 2× o tamanho de uso em CSS** (cobre telas de DPR 2; em DPR 1 o navegador reduz, em DPR 3 amplia pouco). Exemplo: uma borda que aparece com 40 px de CSS sai com 80 px no arquivo. A medida de uso de cada peça está na seção 5; o pipeline reduz o bruto até ela.
- **Orçamento** (verificado pelo teste `assets.test.ts`, seção 2.8):

| Tipo | Maior lado | Peso máximo por arquivo |
|---|---|---|
| `ui/` (peças 9-slice, couro) | 768 px | 40 KB (couro: 60 KB) |
| `icons/` | 128 px | 12 KB |
| `brand/` | 1200 px (letreiro), 512 px (emblemas) | 60 KB |
| `scene/` | 1920 × 1080 | 260 KB |
| **Total de `src/assets/`** | | **1,2 MB** |

- **Primeiro carregamento da `/`** (cache vazio, medido no DevTools): imagens + fontes ≤ **600 KB** transferidos; total da página (HTML, JS, CSS, imagens, fontes) ≤ **900 KB**. O JS e o CSS da I2 somam no máximo **+60 KB gzip** sobre a `main` do início da sprint (a I2-02 mede e anota a linha de base no PR). A página do design system é dividida por rota (`autoCodeSplitting`), então o que só ela usa (fontes candidatas, demonstrações) não pesa na `/`.

### 2.4 Ferramenta: Python + Pillow, não `sharp` (DP-03)
| Critério | Python 3 + Pillow (+ NumPy) | `sharp` como devDependency |
|---|---|---|
| Dependências do monorepo | nenhuma | binário nativo com script de instalação: exige liberar em `allowBuilds` (hoje só o `esbuild`, DP-20 da S0), mais superfície de cadeia de suprimentos e PRs do Dependabot |
| Onde roda | localmente, pelo agente, uma vez por lote | idem, ou no CI (não queremos: imagem bruta não está no git) |
| Recortar, compactar 9-slice, emenda do couro, ICO | tudo com Pillow e NumPy, em poucas linhas | possível, mas a manipulação de pixels (franjas, emenda) é mais trabalhosa |
| Já usado no projeto | sim: o script de medição da bíblia (seção 12) e a análise do lote | não |
| Ambiente do dono | Python 3.13.1, Pillow 12.2.0 (com WebP), NumPy 2.4.3 já instalados | precisaria do pnpm e do binário da plataforma |

**Recomendação: Python + Pillow.** O script é versionado em `tools/art/build_ui_assets.py` para que o próximo lote (S1, S4) refaça o mesmo processo; ele **não** entra no `package.json` (AGENTS: nada de scripts novos) nem no CI. Roda com `python -I tools/art/build_ui_assets.py` a partir da raiz (o `-I` isola o interpretador do diretório atual). Versões fixadas no runbook: Pillow 12.2.0 e NumPy 2.4.3 (`pip install pillow==12.2.0 numpy==2.4.3`; Pillow 13.0.0 existe, mas não há motivo para trocar no meio do lote).

**Interface do script** (sem dependências além de Pillow, NumPy e a biblioteca padrão):
```text
python -I tools/art/build_ui_assets.py [--source-dir <dir>] [--only <file>] [--preview <dir>]
  lê     apps/web/src/assets/provenance.json   (o que gerar e com quais parâmetros)
  lê     <source-dir>/<source>                 (bruto; padrão docs/arte/i2; numa worktree, apontar
                                                para o docs/arte/i2 da cópia principal; confere o sha256)
  grava  apps/web/src/assets/<file>            (WebP final)
  grava  <dir>/*.png com --preview             (mosaico 3×3 do couro, peça 9-slice montada em 3 tamanhos,
                                                peça sobre fundo claro e escuro para achar halo)
  falha  se o sha256 do bruto não bater, se o arquivo final passar do orçamento ou se faltar campo
```
A ordem de processamento de cada entrada é a da seção 2.5. O script é determinístico: rodar duas vezes gera os mesmos bytes (mesma versão do Pillow).

### 2.5 Processamento de cada imagem
1. **Conferir o bruto:** `sha256` igual ao registrado (garante que a proveniência aponta para o arquivo certo).
2. **Recortar** (`crop`): para folhas com várias peças (botão em 4 estados, 8 ícones), a caixa de cada uma em px do bruto, registrada na entrada.
3. **Limpar o recorte** (`defringe`), só em imagens com alfa:
   - alfa abaixo de 16 vira 0 (some o "pó" semitransparente);
   - os pixels de borda (0 < α < 255) recebem a cor do vizinho opaco mais próximo (*color bleed*), o que tira o tom do fundo cinza ou magenta que vaza na franja; se o fundo do bruto era magenta, também se aplica *despill* (reduzir o excesso de R+B em relação a G nos pixels de borda);
   - pixels totalmente transparentes recebem a cor do opaco vizinho (com α = 0), para a redução não puxar preto nem cinza para dentro da borda.
   - Verificação: a prévia sobre fundo claro (`#c9af98`) e escuro (`#040404`) não mostra halo. A bíblia (checklist 6) reprova halo, franja e xadrez falso.
4. **Compactar a peça 9-slice** (`compact`, DP-06): ver 3.3. Gera um arquivo com os 4 cantos, **um ou dois períodos de rebite** em cada borda e um miolo chapado com a cor mediana do miolo original (*achatar o miolo*: um miolo texturizado esticado vira listras).
5. **Reduzir** (`resize`) para 2× o tamanho de uso, com Lanczos e **alfa pré-multiplicado**, para não escurecer a borda (o `Image.resize` do Pillow já pré-multiplica imagens RGBA; não é preciso converter à mão).
6. **Tornar repetível** (`tile`, só no couro): corrigir a emenda com a técnica de deslocamento e mistura: `tile = img × w + roll(img, w/2, h/2) × (1 − w)`, com `w` = máscara suave que vale 1 no centro e 0 nas bordas. A emenda original vai para o centro da cópia deslocada, onde o peso dela é 0, e as bordas do resultado vêm do miolo contínuo da cópia, então o ladrilho fecha sem costura. Verificação: o mosaico 3×3 da prévia não mostra linha nem repetição óbvia; se mostrar, aumentar a largura da faixa de mistura ou recortar outra região de 1024² do bruto antes. Se nada resolver, o dono gera outra textura (risco R08).
7. **Codificar** em WebP com a qualidade da entrada e conferir o orçamento (2.3).
8. **Ícones de navegador** (só o emblema 2): ver seção 8.

### 2.6 Proveniência (`provenance.json`, DP-04)
Fonte única da proveniência (exploração D28) e dos parâmetros do pipeline. Chaves em inglês; textos livres em português. Uma entrada por arquivo final:
```json
{
  "pipeline": { "tool": "tools/art/build_ui_assets.py", "pillow": "12.2.0", "numpy": "2.4.3" },
  "assets": [
    {
      "file": "ui/frame.webp",
      "kind": "ui",
      "source": "moldura-janela.png",
      "sourceSha256": "<64 hex>",
      "prompt": "docs/arte/prompts-i2/05-moldura-janela.md",
      "promptNotes": "rodado como está, com a imagem-mestre anexada",
      "model": "Gemini (<versão que o dono informar>)",
      "generatedAt": "2026-12-13",
      "approvedAt": "2026-12-13",
      "processing": {
        "crop": null,
        "defringe": true,
        "compact": { "periods": 1 },
        "resize": { "width": 0, "height": 0 },
        "quality": 82,
        "alphaQuality": 90
      },
      "slice": { "top": 0, "right": 0, "bottom": 0, "left": 0, "fill": true },
      "notes": ""
    }
  ]
}
```
- `model` e `generatedAt` vêm do dono (README dos prompts, passo 4; I2-01). `approvedAt` é a data em que a peça passou no checklist da bíblia.
- `slice` (px do **arquivo final**) só nas peças 9-slice; é o mesmo valor escrito no CSS do componente (seção 3.4). `null` nas demais.
- Ícones de navegador (`public/`) também têm entrada, com `file` começando por `../../public/`.
- Uma imagem gerada nunca entra sem entrada aqui: o teste da seção 2.8 falha.

### 2.7 Bloqueio: termos de uso antes do primeiro commit de imagem
A exploração D28 manda conferir os termos de uso do Gemini e do ChatGPT para imagens geradas **antes do primeiro commit de imagem**, e o item segue em "Em aberto" (exploração) e como R17(c) na S0 (fundação D27). Portanto:
- **Pré-requisito da I2-03 em diante:** a **I2-01 (dono)** fecha o item e registra a decisão no log. Até lá os agentes podem escrever código, tokens e o script, mas **não commitam nenhuma imagem gerada**.
- A decisão vale também para `docs/arte/moodboard/v1-cena-gemini.png`, que **já está no repo público** desde a S0: se os termos não permitirem, ela sai junto (com remoção do histórico, se o dono quiser).
- **Plano B, se os termos não permitirem o repo público:** as imagens passam a ser tratadas como assets de terceiros (produto D17): ficam num bucket da instância e são carregadas em tempo de execução. Isso muda a I2 (bucket no Terraform, rota autenticada de assets, sem hash do Vite) e exige uma revisão desta spec antes de seguir (risco R01).

### 2.8 Teste de orçamento e proveniência (`assets.test.ts`)
Roda no `pnpm test` (Vitest, projeto `web`):
- lista os arquivos com `import.meta.glob('./**/*.webp', { eager: true, query: '?inline', import: 'default' })`; o `?inline` devolve a imagem como `data:` em base64, de onde sai o tamanho em bytes sem depender dos tipos do Node (o `tsconfig` do web só carrega `vite/client`). O `?inline` explícito vale mesmo com `assetsInlineLimit: 0`, e o resultado não vai para o build (é só o teste);
- todo `.webp` tem entrada no `provenance.json` e toda entrada tem arquivo (exceto as de `public/`, conferidas pelo nome);
- cada arquivo respeita o peso máximo do seu `kind` e o total respeita 1,2 MB (tabela 2.3);
- toda entrada tem `source`, `sourceSha256` (64 hex), `prompt` (caminho no formato `docs/arte/prompts-i2/NN-nome.md`; a existência do arquivo é conferida pelo revisor, porque o teste não lê fora de `apps/web`), `model`, `generatedAt` e `approvedAt` no formato `AAAA-MM-DD`; entradas de 9-slice têm `slice` com 4 números positivos.

---

## 3. 9-slice com `border-image`

### 3.1 Princípio
Cada peça é **um arquivo inteiro** (compactado), e o CSS a fatia com `border-image`: os 4 cantos ficam fixos, as 4 bordas se repetem e o miolo estica. Nada de 9 arquivos por peça.

### 3.2 O problema dos rebites
As bordas das molduras têm **rebites espaçados**. Com `border-image-repeat: stretch`, a borda inteira estica e os rebites viram ovais com espaçamento errado. Com `round`, o navegador repete a "telha" da borda (o trecho entre os dois cantos, no arquivo) um número inteiro de vezes e ajusta a escala para fechar sem corte; a distorção máxima cai conforme cresce o número de telhas (com n telhas, no máximo cerca de 1/(2n)). Mas se a telha for a borda inteira do bruto, com 10 rebites, um botão pequeno a comprime numa telha só e os rebites viram uma fileira apertada. E se o trecho entre os cantos não for um número inteiro de períodos, a emenda entre duas telhas mostra meio rebite ou dois colados.

### 3.3 Solução: compactar a peça no pipeline (DP-06)
O pipeline reescreve cada peça 9-slice como **canto + N períodos + canto** (N = 1 por padrão, 2 se um período for curto demais para ler o desgaste):
1. medir o **período** dos rebites de cada borda no bruto (distância entre centros; as molduras têm cerca de 99,9% de simetria horizontal, então esquerda e direita usam o mesmo valor);
2. escolher a **linha de corte** de cada lado no meio do vão entre dois rebites, logo depois de onde termina o ornamento do canto (garras, rebite de canto, runas). A linha precisa conter o canto inteiro e cruzar só a parte reta e repetível da borda;
3. montar o arquivo novo: canto superior esquerdo + N períodos da borda de cima + canto superior direito, e o mesmo nas outras três bordas e nos cantos de baixo; o miolo é chapado, com a cor mediana do miolo original;
4. reduzir para 2× o tamanho de uso (2.5, passo 5).

Assim a telha de cada borda é **exatamente um período, em fase** (começa e termina no meio de um vão), e o `round` só ajusta alguns por cento. Bônus: o arquivo encolhe muito.

**O arquivo é uma grade 3×3**, e o `border-image-slice` tem um valor por lado. Consequências que o script precisa respeitar:
- a coluna do meio tem a mesma largura em cima, no miolo e embaixo, e a linha do meio tem a mesma altura à esquerda, no miolo e à direita. Logo o miolo mede (N períodos de cima) × (N períodos da esquerda), não um tamanho livre, e **o período de cima e o de baixo precisam ser iguais** (idem esquerda e direita). Se diferirem, reamostrar a borda de baixo para o período da de cima (diferença de poucos por cento) ou escolher N de cada lado para que os comprimentos fiquem próximos; registrar em `notes`;
- os dois cantos de um mesmo lado têm a mesma largura (`left`) ou altura (`top`): vale o maior dos dois, e o menor é completado com a borda lisa vizinha;
- um ornamento central na borda (por exemplo, um cartucho no meio da faixa de título) não é repetível: se existir, sai da borda e vira imagem à parte, sobreposta pelo componente. O executor decide ao medir e registra em `notes`.

### 3.4 Como o slice é medido e registrado
- Mede-se **no arquivo final** (depois de compactar e reduzir), em px do arquivo: `top`, `right`, `bottom`, `left` = distância da borda da imagem até a linha de corte. Por construção, a linha de corte é a do passo 2 acima, escalada; o script imprime os valores e os grava no `provenance.json`.
- O CSS do componente usa os mesmos números, num único lugar:
```css
/* components/ui/Frame.css: valores do provenance.json (ui/frame.webp); números ilustrativos */
.ui-frame {
  --ns-source: url('../../assets/ui/frame.webp');
  --ns-slice: 92 88 92 88 fill;   /* px do arquivo: top right bottom left */
  --ns-top: 46px;                 /* largura de uso de cada borda = metade do slice (arquivo a 2×) */
  --ns-right: 44px;
  --ns-bottom: 46px;
  --ns-left: 44px;
}
```
- **Classe base** (`components/ui/nine-slice.css`), usada por todas as peças:
```css
.ui-nine-slice {
  border-style: solid;
  border-color: transparent;
  border-width: calc(var(--ns-top) * var(--ui-scale)) calc(var(--ns-right) * var(--ui-scale))
    calc(var(--ns-bottom) * var(--ui-scale)) calc(var(--ns-left) * var(--ui-scale));
  border-image-source: var(--ns-source);
  border-image-slice: var(--ns-slice);
  border-image-width: 1;          /* = border-width */
  border-image-repeat: round;
  background-clip: padding-box;
}
```
  O teste de que os números do CSS batem com o `slice` do `provenance.json` é a revisão do PR e o teste visual (A13); não vale um teste automatizado só para isso.
- **`fill`** nas peças de miolo opaco (moldura, botão, tooltip, slot, campo, notificação): o miolo achatado estica sem perda, e o texto entra por cima. **Sem `fill`** nas de miolo transparente (moldura da barra): o preenchimento é um elemento por baixo.
- **Faixa de título** (moldura e tooltip): a linha de corte de cima fica **abaixo da faixa**, então a faixa faz parte da borda de cima e se repete com ela. O título é posicionado sobre a faixa com `position: absolute` e duas variáveis medidas junto do slice (`--frame-title-top`, `--frame-title-height`).

### 3.5 DPR e tamanhos mínimos (DP-08)
- Arquivos a 2×; `--ns-width` = metade do slice. Em DPR 1 o navegador reduz; em DPR 3 amplia 1,5× (aceitável para traço de tinta grosso).
- **`--ui-scale`**: 1 por padrão e 0,75 abaixo de 480 px de largura de tela (`@media (max-width: 480px)`), para os cantos não engolirem o conteúdo no celular.
- **Tamanho mínimo** de cada componente = soma das bordas + uma telha: `min-inline-size` e `min-block-size` declarados no CSS da peça. Abaixo disso a peça quebraria a leitura; o componente nunca fica menor.
- **Teste visual** (critério A13): a página do design system mostra cada peça no tamanho mínimo, médio e largo (por exemplo, botão com 1, 3 e 8 telhas), e o PR de cada componente anexa a captura. Não há teste automatizado de pixel (Playwright está fora do escopo).

---

## 4. Tokens, fontes e voz

### 4.1 Onde ficam e como são documentados (DP-09)
- **`apps/web/src/styles/tokens.css`**: só custom properties em `:root`, em duas camadas:
  1. **primitivas**: as cores medidas da bíblia 3.1 e as 6 de raridade da 3.3, com nomes em inglês e o nome da bíblia em comentário (identificadores em inglês, AGENTS);
  2. **semânticas**: o papel na interface (`--surface-panel`, `--text-body`...), que aponta para uma primitiva com `var()`. Componentes usam **só as semânticas** (e as de raridade).
- **Documentação:** a própria página do design system (seção 6) lê o `tokens.css` como texto (`import css from '../styles/tokens.css?raw'`) e mostra nome, valor, nome da bíblia e contraste calculado. Não há arquivo de documentação separado para manter em sincronia. Um comentário no topo do `tokens.css` aponta para a bíblia e para a rota.
- **`lib/tokens.ts`**: `parseTokens(cssText)` devolve `Map<nome, valor>` das custom properties de `:root`, resolvendo `var()` em cadeia. **`lib/contrast.ts`**: `contrastRatio(hexA, hexB)` pela fórmula de luminância relativa da WCAG 2.2. As duas são funções puras, usadas pela página e pelo teste de contraste.

### 4.2 Cores
**Primitivas** (bíblia 3.1, valores exatos):

| Token | Bíblia | Hex |
|---|---|---|
| `--color-ink` | `tinta` | `#0e0a08` |
| `--color-void` | `vazio` | `#040404` |
| `--color-iron-shadow` | `sombra-ferro` | `#1c1919` |
| `--color-earth-shadow` | `sombra-terra` | `#2c2721` |
| `--color-gray-shadow` | `sombra-cinza` | `#302e2e` |
| `--color-leather-shadow` | `sombra-couro` | `#3c2c21` |
| `--color-clay` | `barro` | `#4c3c32` |
| `--color-wet-stone` | `pedra-umida` | `#4b4540` |
| `--color-wood` | `madeira` | `#604432` |
| `--color-stone` | `pedra` | `#69584b` |
| `--color-plaster` | `reboco` | `#7d6c5c` |
| `--color-bone` | `osso` | `#ad8d70` |
| `--color-steel-light` | `aco-claro` | `#c9af98` |
| `--color-dried-blood` | `sangue-seco` | `#69352a` |
| `--color-ember` | `brasa` | `#ae663b` |
| `--color-orange` | `laranja` | `#db7431` |
| `--color-flame` | `chama` | `#ecb165` |
| `--color-core` | `nucleo` | `#faeaaf` |

Os dois tons de "luz pintada" da bíblia (`#7c5034`, `#966d4e`) **não** viram token: a bíblia proíbe usá-los como cor base.

**Raridade** (bíblia 3.3; domínio D17): `--rarity-common` `#9a9086` · `--rarity-uncommon` `#7c9a4e` · `--rarity-rare` `#5f8fb8` · `--rarity-epic` `#a278b8` · `--rarity-legendary` `#d4ae3a` · `--rarity-mythic` `#d85a5c`. Rótulos na interface: Comum, Incomum, Raro, Épico, Lendário, Mítico. Variantes (hover, borda mais funda) só se a página do design system mostrar necessidade; não nascem por padrão.

**Semânticas** (proposta inicial; ajustes finos na página do design system):

| Token | Aponta para | Uso | Contraste exigido |
|---|---|---|---|
| `--surface-page` | `--color-ink` | fundo da página | |
| `--surface-panel` | `--color-iron-shadow` | painel, miolo de componente | |
| `--surface-raised` | `--color-earth-shadow` | painel elevado, hover de lista | |
| `--surface-window` | `#1b1817` (medido no miolo da moldura) | miolo das peças de arte, para o fundo do CSS casar com a arte | |
| `--surface-overlay` | `rgb(4 4 4 / 0.72)` | fundo do modal | |
| `--text-body` | `--color-steel-light` | texto | ≥ 4,5:1 em `panel`, `raised` e `window` |
| `--text-muted` | `--color-bone` | texto secundário, placeholder | ≥ 4,5:1 em `panel` e `window` |
| `--text-title` | `--color-flame` | títulos, rótulo de botão | ≥ 4,5:1 em `panel`, `raised` e `window` |
| `--text-error` | `#d85a5c` (mesmo valor do mítico, token próprio) | mensagem de erro | ≥ 4,5:1 em `panel` |
| `--accent` | `--color-orange` | filetes, estado ativo | ≥ 3:1 em `panel` (componente gráfico) |
| `--focus-ring` | `--color-flame` | anel de foco | ≥ 3:1 em `panel` e sobre o fundo da tela inicial |
| `--glow-ember` | `--color-ember` | brilho de runa e estado ativo | |
| `--fill-life` | `#b23a30` (proposta, DP-19) | preenchimento de vida | ≥ 3:1 contra o vazio da barra (`--color-ink`; hoje 3,3:1) |
| `--fill-resource` | `#5f7d38` (proposta, DP-19) | segundo recurso ("verde doentio", bíblia 9.3) | ≥ 3:1 contra o vazio da barra (hoje 4,2:1) |

`reboco` (3,5:1) e `pedra` (2,6:1) nunca são usados para texto (bíblia 3.3).

**Teste de contraste** (`lib/contrast.test.ts` + `styles/tokens.test.ts`): `contrastRatio` confere valores conhecidos (`#c9af98` sobre `#1c1919` ≈ 8,4; preto sobre branco = 21); o teste dos tokens lê o `tokens.css` com `?raw`, resolve as semânticas e afirma cada linha da coluna "Contraste exigido", mais: as 6 raridades ≥ 4,5:1 sobre `--surface-panel` e ≥ 3:1 sobre `--surface-raised` (bíblia 3.3). Uma troca de cor que quebre o contraste quebra o `pnpm test`.

### 4.3 Raridade: decisões de interface (DP-12)
- **Tooltip: só o nome colorido**, e a faixa de título fica de ferro (decisão proposta). A maquete do HUD pinta a faixa inteira de roxo; a bíblia manda cor de raridade só no nome, na borda do slot e no tooltip (9.2, domínio D18). Faixa inteira colorida também puxa a cor para a área de arte e compete com o fogo. Na página do design system aparece a variante "faixa colorida" ao lado, só para o dono comparar; se ele preferir, a troca é uma linha de CSS.
- **Segundo sinal para daltônicos** (bíblia 3.3, pendente): (a) o tooltip escreve a raridade por extenso numa linha abaixo do nome ("Épico"); (b) o slot cheio mostra **marcas de raridade**: losangos pequenos no canto inferior, de 0 (comum) a 5 (mítico), em `--text-body`, independentes da cor; (c) o nome acessível do slot inclui a raridade ("Espada longa, épico").
- **Slot com raridade:** anel interno de 2 px na cor da raridade, desenhado no miolo, por cima da arte (`box-shadow: inset`), mais as marcas. A moldura de ferro não muda de cor.
- **Validação:** na página, com a emulação de deficiência visual do Chrome DevTools (deuteranopia, protanopia, tritanopia), azul × roxo e verde × vermelho continuam distinguíveis pelas marcas e pelo texto. Captura no PR da I2-07.

### 4.4 Tipografia, espaçamento, sombras e movimento
- **Famílias:** `--font-display` (gótica, títulos curtos), `--font-serif` (texto, rótulos e números). Pilhas de reserva: `Georgia, 'Times New Roman', serif` para as duas. Números de barra, orbe, contadores e estatísticas usam `font-variant-numeric: lining-nums tabular-nums`.
- **Escala de tipo** (`rem`, base 16 px): `--text-xs` 0,8125 · `--text-sm` 0,875 · `--text-md` 1 · `--text-lg` 1,25 · `--text-xl` 1,5 · `--text-2xl` 2 · `--text-3xl` 2,75. A fonte gótica nunca abaixo de `--text-lg` nem em texto corrido (risco R05).
- **Espaçamento** (passo de 4 px): `--space-1` 0,25rem · `--space-2` 0,5rem · `--space-3` 0,75rem · `--space-4` 1rem · `--space-6` 1,5rem · `--space-8` 2rem · `--space-12` 3rem · `--space-16` 4rem.
- **Sombras e brilhos** (a arte não tem sombra externa, bíblia 9.4; a sombra é do código e discreta): `--shadow-raised` `0 6px 18px rgb(4 4 4 / 0.6)` (janelas e tooltip sobre a cena); `--shadow-inset` `inset 0 0 0 1px rgb(14 10 8 / 0.9), inset 0 2px 8px rgb(4 4 4 / 0.7)` (painel e campo); `--glow-active` `0 0 6px 1px rgb(174 102 59 / 0.55)` (runa e estado ativo: de `brasa` a `laranja`, raio pequeno, nunca `nucleo`, nunca neon; bíblia 9.2).
- **Movimento:** `--duration-instant` 80ms · `--duration-fast` 160ms · `--duration-base` 240ms · `--duration-slow` 480ms · `--duration-scene` 40s (câmera da tela inicial). Curvas: `--ease-out` `cubic-bezier(0.2, 0.8, 0.2, 1)` (entradas), `--ease-in-out` `cubic-bezier(0.65, 0, 0.35, 1)` (loops), `--ease-forge` `cubic-bezier(0.3, 1.4, 0.5, 1)` (leve "tranco" ao pressionar). Só se animam `transform` e `opacity` (e `border-image-source` por troca, sem transição).
- **`prefers-reduced-motion: reduce`** (em `base.css`): as durações viram `0ms`, os `@keyframes` param (`animation: none` nos elementos de cena) e as transições ficam instantâneas. O hook `usePrefersReducedMotion()` (`lib/reduced-motion.ts`, com `matchMedia` e assinatura de mudanças) serve para o que não é só CSS, como não montar as brasas.
- **Foco visível** (`base.css`): `:focus-visible` com `outline: 2px solid var(--focus-ring); outline-offset: 3px` em todo elemento interativo, mais `--glow-active` nas peças de arte. Nunca `outline: none` sem substituto.
- **Utilitário** `.visually-hidden` (texto só para leitor de tela), usado no `h1` da tela inicial.

### 4.5 Fontes (DP-10)
Só fontes com licença **OFL 1.1**, empacotadas pelo `@fontsource` (o arquivo `woff2` vai para `dist/assets/` com hash e é servido pelo próprio app). **Nada de Google Fonts em tempo de execução**: nenhuma chamada a terceiros, coerente com a `/privacidade` ("não há rastreadores de terceiros") e com a CSP. Importa-se o `index.css` de cada pacote: ele declara todos os subconjuntos com `unicode-range`, e o navegador só baixa o `latin` para texto em português (`latin` cobre á, ã, ç, é, õ, travessão e "·"). Os outros `woff2` vão para `dist/assets/`, mas não são baixados. `font-display: swap` (padrão do `@fontsource`). Nenhum pacote `@fontsource` tem script de instalação: o `allowBuilds` do `pnpm-workspace.yaml` não muda.

| Uso | Candidata | Pacote (2026-12-13) | `woff2` latin | Observação |
|---|---|---|---|---|
| Título (gótica) | **Grenze Gotisch** (padrão provisório) | `@fontsource-variable/grenze-gotisch` 5.3.1 | 42 KB (variável, 100 a 900) | gótica legível, pesos variados; a mais próxima do título da maquete |
| Título (gótica) | Pirata One | `@fontsource/pirata-one` 5.3.1 | 9 KB (só 400) | leve e legível, menos "pesada" |
| Título (gótica) | UnifrakturCook | `@fontsource/unifrakturcook` 5.3.1 | 17 KB (só 700) | fraktur clássica; a menos legível, só para títulos grandes |
| Texto e números (serifa) | **Alegreya** (padrão provisório) | `@fontsource-variable/alegreya` 5.3.1 | 44 KB (variável) | feita para texto longo, números firmes, combina com gótica |
| Texto e números (serifa) | EB Garamond | `@fontsource-variable/eb-garamond` 5.3.1 | 44 KB (variável) | clássica; números antigos por padrão (exige `lining-nums`) |
| Texto e números (serifa) | Crimson Pro | `@fontsource-variable/crimson-pro` 5.3.1 | 48 KB (variável) | mais estreita, boa em tamanho pequeno |

- **Na `/`** só carregam as duas padrão (`styles/fonts.css`): cerca de 86 KB.
- **Na página do design system** carregam todas (importadas no módulo da rota, que é dividido) e um seletor troca `--font-display` e `--font-serif` na página para comparar lado a lado (seção 6).
- **Escolha final:** o dono escolhe na página (I2-09). Depois, a I2-09 troca o padrão se for o caso, desinstala os pacotes perdedores e remove o seletor.
- **Créditos:** a página do design system lista as fontes, os autores e a licença OFL (o `LICENSE` já vem dentro de cada pacote).
- **`build.assetsInlineLimit: 0`** no `vite.config.ts`: nenhum asset vira `data:` (uma fonte em `data:` seria bloqueada pela CSP; ver 1.3).

### 4.6 Voz e tom (DP-17)
Entrega do roadmap ("voz e tom"); fica na página do design system, com exemplos tirados dos textos que já existem:
1. **Português do Brasil, de você para você.** Frases curtas. Botão é verbo no infinitivo ou imperativo: "Entrar com Google", "Sair", "Tentar de novo".
2. **Sombrio na ambientação, claro na informação.** Clima vai em títulos, letreiro e textos de sabor; erro, privacidade e configuração são diretos, sem trocadilho nem arcaísmo.
3. **Erro diz o que houve e o que fazer:** "Não foi possível falar com o servidor." + "Tentar de novo". Nunca culpa o jogador e nunca mostra código técnico.
4. **Títulos em caixa de frase** ("Política de privacidade", não "Política De Privacidade"). Sem exclamação em série, sem emoji.
5. **Nenhum nome de outro jogo**, estúdio ou artista em texto, tagline ou prompt (produto D12).
6. **O mestre decide; o sistema sugere:** textos de automação dizem a origem ("origem: sangramento") e nunca soam como se o sistema mandasse no jogo (princípios do AGENTS).

### 4.7 Marca
- **Emblema principal** (`brand/emblem.webp`, logo 1): emblema com chifres e coroa e um d20 com runa. Uso: página do design system, futuras telas de carregamento e materiais do grupo.
- **Emblema hexagonal** (`brand/emblem-hex.webp`, logo 2): versão compacta, base do favicon e do ícone do app (seção 8). O hexágono aqui é forma de marca; a revogação do hexágono vale para o grid do mapa (exploração D24).
- **Letreiro** (`brand/wordmark.webp`): "SEARUD" em letra gótica; é o título da tela inicial.
- **Regras de uso** (página do design system): só sobre fundo escuro (`--surface-page` a `--surface-raised` ou a cena da tela inicial); área de respiro de 1/4 da altura do emblema; letreiro com pelo menos 160 px de largura e emblema com pelo menos 48 px (abaixo disso, usar o emblema hexagonal); não recolorir, não esticar, não acrescentar brilho ou sombra.
- **Em aberto (do dono, não bloqueia):** significado e origem do nome para o manual da marca (produto, "Em aberto").

---

## 5. Componentes base

### 5.1 Regras comuns (DP-11)
- **CSS puro, global, com prefixo `ui-`**, um arquivo por componente, importado pelo próprio componente; variantes e estados por atributos `data-*` (`data-rarity="epic"`, `data-state="selected"`) e pseudo-classes nativas (`:hover`, `:focus-visible`, `:disabled`). Sem CSS Modules, sem CSS-in-JS (a CSP bloqueia `<style>` injetado), sem Tailwind.
- **Base UI 1.9.0** (`@base-ui/react`, já na stack aprovada) **só** para Tooltip e Modal (Dialog): foco, `Esc`, ARIA e posicionamento prontos e testados, em vez de reinventar. Os peers opcionais de data (`date-fns`, `@date-fns/tz`) não são instalados. O pacote e as dependências dele (`@base-ui/utils`, `@floating-ui/*`, `@babel/runtime`, `use-sync-external-store`) não têm script de instalação, então o `allowBuilds` não muda. Os demais componentes são HTML nativo.
- **Sem Motion na I2:** transições e `@keyframes` em CSS bastam. Motion entra quando houver animação de layout ou de entrada e saída que o CSS não resolva (provavelmente S1).
- **Estados que a arte não tem** (slot cheio ou selecionado, campo com foco ou erro, foco de teclado) são feitos **em código, por cima da peça**: anel interno, brilho, cor de texto.
- **Acessibilidade em todos:** elemento nativo certo (`button`, `a`, `input`, `hr`); foco visível (4.4); contraste dos tokens (4.2); nada que dependa só de cor; animações desligadas com `prefers-reduced-motion`; textos em português.
- **Testes** com Testing Library e happy-dom (já configurados), sem testar CSS por pixel: papel e nome acessível, atributos ARIA, estados por `data-*`, teclado (`fireEvent.keyDown` ou `user-event` se o executor preferir instalá-lo; não é obrigatório) e callbacks.
- **Exportação:** `components/ui/index.ts`.

### 5.2 Tabela dos componentes
Medidas "de uso" = tamanho em CSS com `--ui-scale: 1`; o arquivo sai a 2×.

| Componente | Peça | Estados | Acessibilidade | Testes mínimos |
|---|---|---|---|---|
| **Frame** (janela) | `ui/frame.webp`, `fill`, faixa de título; bordas de uso ~44 a 48 px | normal | `section` com `aria-labelledby` no título quando há `title`; título é `h2` por padrão (prop `headingLevel`) | renderiza filhos; com `title`, o `h2` nomeia a região; sem `title`, nenhum heading |
| **Panel** | `ui/leather.webp` como `background` repetido (256 px de uso) com véu escuro por cima e `--shadow-inset` | normal | `div` (ou `as="section"`) | renderiza filhos; aceita `className` |
| **Button** | `ui/button-{normal,hover,pressed,disabled}.webp`, `fill` | normal, hover (runas acendem), pressionado, desabilitado, foco | `button` nativo; `LinkButton` para `a` (o login é um `<a href="/auth/login">`, e os testes atuais exigem um link); rótulo em `--text-title`, serifa em versalete | papel e nome; `onClick`; `disabled` impede clique; `LinkButton` é link com `href`; `type="button"` por padrão |
| **Divider** | `ui/divider.webp` | normal | `hr` nativo (separador); decorativo | renderiza `hr` com a classe |
| **Icon** | `icons/<nome>.webp` (128 px no arquivo; tamanhos de uso 24, 32 e 48) | normal | sem `label`: `alt=""` e `aria-hidden`; com `label`: `img` com `alt` | decorativo some da árvore acessível; com `label`, tem nome |
| **Bar** | `ui/bar-frame.webp` sem `fill`; preenchimento por baixo (`--fill-life` ou `--fill-resource`) | cheio, baixo (≤ 25%: pulsa devagar), vazio | `role="meter"`, `aria-valuemin/max/now`, `aria-label`, `aria-valuetext` "12 de 20"; valor em número tabular | valores ARIA; `data-level` = `full`, `low`, `empty`; valor fora da faixa é limitado |
| **Orb** | `ui/orb-ring.webp` (imagem fixa, quadrada, uso 96 a 128 px) sobre um círculo preenchido de baixo para cima | cheio, baixo, vazio | como a Bar | como a Bar |
| **TextField** | `ui/text-field.webp`, `fill` | normal, hover, foco (anel e brilho em código), erro (borda interna `--text-error` e mensagem), desabilitado | `label` ligado ao `input`; `aria-invalid` e `aria-describedby` para dica e erro; placeholder em `--text-muted` | rótulo nomeia o campo; erro liga `aria-describedby` e `aria-invalid="true"`; digitação chama `onChange` |
| **Notification** | `ui/notification.webp`, `fill`; soquete à esquerda recebe um `Icon` | normal, erro; entrada com deslize e fade de `--duration-base` | `role="status"` (normal) ou `role="alert"` (erro); botão "Fechar aviso" quando há `onDismiss` | papel por `tone`; texto; fechar chama `onDismiss` |
| **Tooltip** | `ui/tooltip.webp`, `fill`, faixa de título; Base UI `Tooltip` | fechado, aberto; atraso de 300 ms no hover, imediato no foco | abre no hover **e no foco**, fecha com `Esc` e ao sair (WCAG 1.4.13); conteúdo ligado por `aria-describedby` | abre no foco do gatilho; fecha com `Esc`; título com a cor da raridade via `data-rarity` |
| **ItemSlot** | `ui/item-slot.webp`, `fill` (uso 56 a 64 px) | vazio, cheio, selecionado, foco | `button`; nome acessível com item e raridade ("Espada longa, épico") ou "Espaço vazio"; `aria-pressed` quando selecionável; marcas de raridade com `aria-hidden` (a raridade já está no nome) | nome por item e raridade; `data-rarity`; marcas 0 a 5 conforme a raridade; clique alterna `aria-pressed`; com `tooltip`, abre no foco |
| **Modal** | Base UI `Dialog` + Frame; fundo `--surface-overlay` | fechado, abrindo (fade + escala 0,98 → 1 em `--duration-fast`), aberto | foco vai para dentro ao abrir, `Tab` fica preso no modal, `Esc` fecha, foco volta ao gatilho; título nomeia o diálogo | abre pelo gatilho; `role="dialog"` com nome; `Esc` fecha; foco volta ao gatilho |

Notas por componente:
- **Button:** os estados hover e pressionado ficam em `::before` e `::after`, cada um com o seu `border-image`, e aparecem por **transição de opacidade** (as runas "acendem" em `--duration-fast`). Assim as quatro imagens carregam juntas e não há piscada no primeiro hover (DP-07). Desabilitado troca o `border-image-source` do próprio elemento. Pressionado tem um `translateY(1px)` com `--ease-forge`. O contraste do rótulo desabilitado não é exigido pela WCAG, mas fica ≥ 3:1 para continuar legível.
- **Panel:** o véu (`linear-gradient` de `--color-ink` com opacidade definida na I2-05) garante 4,5:1 de `--text-body` sobre o pixel **mais claro** da textura (o pipeline mede o percentil 95 de luminância do ladrilho e anota em `notes`; o véu é ajustado até passar).
- **Divider:** se o divisor tiver ornamento central, vira imagem centrada com largura máxima e as linhas continuam em CSS (gradiente fino de `--color-plaster` com `--color-ink`); se for linha com pontas, `border-image` de 3 partes (esquerda, meio repetido, direita). O executor decide ao medir e registra em `notes`.
- **Bar e Orb:** a mudança de valor anima `transform: scaleX()` (barra) ou `translateY` (orbe) em `--duration-base`; o pulso do estado baixo é `opacity` em loop de 1,6 s; tudo some com `prefers-reduced-motion`.
- **Icon:** nomes pelo objeto (`gear`, `bell`, `door`, `books`, `letter`, `mask`, `candle`, `arrow`), não pela função, porque a função muda por tela; o mapeamento (sino = notificações, porta = sair) fica nas telas.

---

## 6. Página do design system (`/design-system`, DP-13)
- **Rota no próprio SPA, sem Storybook.** `routes/design-system.tsx`, dividida por código (`autoCodeSplitting`), então nada dela pesa na `/`.
- **Pública, sem login:** sem `loader`, sem `fetchMe` e sem abrir o `/ws`, como a `/privacidade`. Motivos: não há dado de ninguém nela (só tokens e a arte, que já é pública no repo); funciona no `pnpm dev` sem o servidor e nos testes sem fakes; e o dono pode mandar o link aos amigos mestres para opinarem (feedback deles tem precedência). Não é linkada da `/` (só pela URL).
- **Layout:** `h1` "Design system", índice lateral fixo com âncoras (no celular, no topo), uma `section` com `aria-labelledby` por tópico. Navegável só por teclado.
- **Seções** (cada uma num arquivo de `design-system/sections/`, acrescentada pela tarefa que cria o assunto):

| Seção | Conteúdo | Tarefa |
|---|---|---|
| Marca | emblema, emblema hexagonal, letreiro, favicon em 16, 32, 48 e 180 px, regras de uso (4.7) | I2-03, I2-04 |
| Cores | primitivas (amostra, hex, nome da bíblia) e semânticas, lidas do `tokens.css`; contraste calculado com `contrastRatio` e selo "passa" ou "não passa" | I2-02 |
| Raridade | as 6 cores com contraste sobre `panel` e `raised`; slot e tooltip de exemplo em cada raridade; variante "faixa colorida" para comparação (4.3) | I2-02 (cores), I2-07 (slot e tooltip) |
| Tipografia | seletor de candidatas (`select` "Fonte de título" e "Fonte de texto"), amostras lado a lado de cada candidata: título, parágrafo com acentos ("Ação, maçã, coração, pôr do sol"), números ("12/20 · 14–18 · +5%"), tamanhos da escala | I2-02 |
| Espaçamento, sombras e movimento | régua de espaçamentos, amostras de sombra e brilho, demonstração das durações e curvas com um botão "Animar"; aviso quando o sistema pede movimento reduzido | I2-02 |
| Componentes | cada componente em todos os estados da tabela 5.2, nos tamanhos mínimo, médio e largo (peças 9-slice); seletor de fundo de teste (escuro, claro, xadrez) para caçar halo | I2-05 a I2-07 |
| Ícones | os 8 ícones nos 3 tamanhos, com o nome | I2-05 |
| Tela inicial | link para a `/` e, para quem não está logado, um botão que mostra a composição do estado logado com dados fictícios (`Baldo`) sem chamar o servidor | I2-08 |
| Voz e tom | as 6 regras da 4.6 com exemplos "assim / não assim" | I2-02 |
| Créditos | fontes (autor, OFL), imagens geradas (modelo, data, link para o `provenance.json` no GitHub) | I2-02, I2-03 |

- **Testes da página:** renderiza sem nenhuma requisição e sem socket (como o teste da `/privacidade`); tem um `h1` e uma região por seção; trocar a fonte no seletor muda o atributo `data-font-display` da página; a tabela de cores mostra o hex de `--color-ink` lido do CSS.

---

## 7. Protótipo da tela inicial (`/`, DP-14, DP-15, DP-20)

### 7.1 Composição
- **Fundo** (`TitleScene`): `scene/title-background.webp` em tela cheia. Um invólucro 16:9 que sempre cobre a tela (`width: max(100vw, 177.78vh); height: max(100vh, 56.25vw)`, centralizado) faz as sobreposições, posicionadas em % da imagem, caírem no lugar certo em qualquer proporção de tela. No celular (até 720 px), `object-position` desloca para a direita para mostrar o castelo.
- **Terço esquerdo:** coluna com largura `clamp(18rem, 30vw, 28rem)`, centrada na vertical, recuo de 6vw: letreiro (`brand/wordmark.webp`) e, abaixo, o menu. Um véu em gradiente da esquerda (`--color-void` a 75% até transparente em 45% da largura) garante a leitura sobre a parte calma da cena. Esse véu é da interface, não da arte (a bíblia proíbe vinheta pintada nos assets, não na UI).
- **`h1`:** continua com o texto "Searud", agora em `.visually-hidden`, com o letreiro como `img` decorativa (`alt=""`) ao lado. Assim o leitor de tela lê "Searud" e os testes atuais que procuram o `h1` com esse texto seguem valendo (a `img` com `alt` não entraria no `textContent`).

### 7.2 Animação sutil, sem camadas
| Efeito | Como | Custo |
|---|---|---|
| Câmera lenta | o invólucro anima `transform: scale(1.04) → scale(1.08) translate(-1%, -0.5%)` em `--duration-scene` (40 s), `alternate`, `--ease-in-out` | uma camada de composição (`will-change: transform` só nela) |
| Névoa | duas camadas com `radial-gradient` elípticos de `--color-plaster` a 0,25 a 0,4 de opacidade, na faixa do vale à esquerda e no pé do castelo, deslizando em `translateX` de 60 s e 90 s, `alternate` | `transform` e `opacity` apenas; sem `filter: blur` animado |
| Lanterna | `radial-gradient` pequeno de `--color-ember` a `--color-orange` sobre a lanterna (cerca de 62% × 61% da imagem; o executor ajusta medindo), tremulando em `opacity` com `@keyframes` irregulares de 3 a 5 s | desprezível |
| Brasas | no máximo 16 `span` de 2 a 4 px, em `--color-ember` e `--color-orange`, subindo da lanterna e do primeiro plano com `translate3d` e `opacity` em 6 a 12 s; posição, atraso e duração aleatórios passados por custom properties na prop `style` (CSSOM, permitido pela CSP); sem `box-shadow` grande (bíblia: nada de partículas em tudo, nada de neon) | 16 elementos; sem canvas (DP-14) |
| Entrada | letreiro em fade de `--duration-slow`; itens do menu em fade e deslize de 8 px, escalonados de 80 ms | só na montagem |

- **`prefers-reduced-motion: reduce`:** sem câmera, névoa parada, lanterna fixa, entrada instantânea e **as brasas nem são montadas** (`usePrefersReducedMotion`). A cena estática continua bonita.
- **Carregamento:** enquanto a imagem não chega, o fundo é `--surface-page` com a cor média da cena; a imagem entra com fade de `--duration-slow` no `onLoad` (`fetchpriority="high"`, `decoding="async"`). O LCP é o letreiro ou o fundo.
- **Camadas de verdade** (céu, montanhas, castelo, primeiro plano com parallax) ficam para a S1: o prompt 16 já foi pensado para isso, e a separação pede novos prompts (DP-14).

### 7.3 Menu (só itens reais, DP-20)
- **Sem sessão:** `Notification` de erro com `role="alert"` quando há `?auth_error=` (mesmas mensagens de `AUTH_ERROR_MESSAGES`); `LinkButton` "Entrar com Google" (`<a href="/auth/login">`); "Política de privacidade" em letra miúda.
- **Com sessão:** "Olá, {nome}" em `--font-display`; o `ConnectionIndicator` atual, só restilizado (o comportamento e a regra de custo do `ws.ts` não mudam); `Button` "Sair" com o mesmo fluxo e a mesma mensagem de falha.
- Sem itens de enfeite da S1 ("Campanhas", "Opções") que não fazem nada: um botão que não funciona confunde. A S1 acrescenta os itens quando as telas existirem.
- Navegação por `Tab` na ordem visual; sem foco itinerante por setas na I2.

### 7.4 Layout das rotas
- `__root.tsx` deixa de embrulhar tudo na `.shell` com o `h1`: passa a renderizar só o `Outlet`.
- `/` renderiza `TitleScreen` (cena + coluna do menu) com o seu `main` e o seu `h1`. O `pendingComponent` e o `errorComponent` da rota `/` usam a mesma cena, sem o menu (carregando) ou com o `RouteError` atual (erro), para o jogador nunca ver uma tela vazia.
- `PageShell` (novo): `main` com o `h1` "Searud" (letreiro pequeno + texto escondido) e um `Frame` com o conteúdo. Usado pela `/privacidade` e pelos *fallbacks* padrão do roteador (`RouteError`, `RouteNotFound`, `RoutePending`), para que todos continuem com o `h1` "Searud" que os testes esperam.
- `/design-system` tem layout próprio (seção 6).
- `styles.css` perde as classes da S0 que deixarem de ser usadas (`.shell`, `.button`, `.notice`...), substituídas pelos componentes; `.fine-print` e `.legal` continuam, com tokens.

### 7.5 Não quebrar o que existe
- **Os testes atuais** (`app.test.tsx`, `ConnectionIndicator.test.tsx`, `lib/*.test.ts`, `main.test.tsx`) **passam sem mudar as asserções.** Se uma asserção precisar mudar (por exemplo, por causa de um `role` novo), o PR justifica cada mudança e o revisor confere que o comportamento coberto continua coberto.
- Login, logout, `?auth_error=`, o indicador de conexão e a regra de custo do `/ws` continuam iguais; a `/privacidade` continua pública, sem requisição e sem socket.
- **Testes novos** (`TitleScreen.test.tsx`, `TitleScene.test.tsx`): o `h1` tem o texto "Searud"; o letreiro é decorativo; com `matchMedia('(prefers-reduced-motion: reduce)')` verdadeiro, nenhuma brasa é montada, e com falso, as brasas existem (no máximo 16); o erro de carregamento aparece sobre a cena com "Tentar de novo".

---

## 8. Favicon e ícone do app (DP-16)
- **Origem:** emblema 2 (`logo-emblema-2.png`, hexagonal).
- **Arquivos:** `apps/web/public/favicon.ico` com 16, 32 e 48 px (o Pillow grava ICO com vários tamanhos) e `apps/web/public/apple-touch-icon.png` com 180 px sobre fundo `--color-ink` (o iOS preenche transparência com preto, e o fundo explícito evita surpresa). Sem manifest e sem PWA: o grupo usa o navegador, e "instalar" não é requisito (sem over-engineering).
- **Simplificação para tamanho pequeno:** em 16 e 32 px o detalhe do d20 e da runa vira ruído. O pipeline gera essas duas a partir de um recorte apertado no hexágono, com contraste reforçado (curva de níveis) e sem o anel de detalhes finos, e o resultado é conferido ampliado a 800% na página do design system. Se continuar ilegível, o agente escreve um prompt de "versão simplificada do emblema para favicon" seguindo o Template 5 da bíblia (sem citar jogos) e o dono gera (ação do dono; risco R09). Até lá, a versão reduzida serve.
- **`index.html`:** troca o `<link rel="icon" href="data:,">` por `<link rel="icon" href="/favicon.ico" sizes="any">` e `<link rel="apple-touch-icon" href="/apple-touch-icon.png">`; acrescenta `<meta name="theme-color" content="#0e0a08">`.
- `.gitattributes`: acrescentar `*.ico binary`.

---

## 9. Prompts futuros (não são da I2, mas nascem dela)
- **Camadas da tela inicial** (S1): céu, colinas, castelo e vila, primeiro plano, cada um com transparência e sobreposição generosa; o agente escreve quando a S1 começar.
- **Favicon simplificado**, se a redução não bastar (seção 8).
- **Peças que a I2 não tem e a S1 ou a S4 vão pedir** (hotbar, retrato, party frame): seguem o Template 5 e anexam o HUD aprovado como segunda imagem (README dos prompts).
- Todos em inglês, com a imagem-mestre anexada, sem citar jogos pelo nome (AGENTS, produto D12).

---

## 10. Critérios de aceite da I2
Do roadmap: *a página do design system e o protótipo da tela inicial estão aprovados.* A I2 só termina quando todos os itens têm evidência no PR de fechamento (I2-09).

| # | Critério | Como verificar | Evidência |
|---|---|---|---|
| A1 | Página do design system aprovada | o dono navega `https://searud.vhmac.com/design-system` depois do merge | aprovação registrada no log (I2-09) |
| A2 | Protótipo da tela inicial aprovado | o dono abre a `/` deslogado e logado, no computador e no celular | idem |
| A3 | Gates verdes | `pnpm check` local e os 5 checks do CI | PRs verdes |
| A4 | Peso dentro do limite | `assets.test.ts` verde; DevTools, aba Network, cache desabilitado, `/` deslogada: imagens + fontes ≤ 600 KB e total ≤ 900 KB transferidos; JS + CSS ≤ +60 KB gzip sobre a linha de base da I2-02 | números no PR da I2-08 e da I2-09 |
| A5 | Primeiro carregamento | Lighthouse do Chrome DevTools (preset desktop) na `/` servida pelo Fastify com o build (ou em produção): Desempenho ≥ 90, Acessibilidade ≥ 95; preset mobile anotado sem meta | relatório resumido no PR |
| A6 | Contraste | teste de tokens verde (4.2); emulação de deficiência visual no DevTools sobre a seção Raridade | captura no PR da I2-07 |
| A7 | Teclado | `/` e `/design-system` percorridas só com `Tab`, `Shift+Tab`, `Enter`, `Espaço` e `Esc`: foco sempre visível; tooltip abre no foco e fecha no `Esc`; modal prende o foco, fecha no `Esc` e devolve o foco | testes dos componentes + roteiro manual no PR |
| A8 | Movimento reduzido | DevTools, "Emulate CSS media feature prefers-reduced-motion: reduce": nada se move na `/` nem na página; testes do hook e da cena verdes | captura ou vídeo curto |
| A9 | Nenhuma chamada a terceiros | Network da `/` e da `/design-system`: todas as requisições para a própria origem; console sem violação de CSP com o build servido pelo Fastify; `grep -rEl "fonts\.(googleapis\|gstatic)\.com" apps/web/dist` vazio | saída no PR |
| A10 | Login intacto | testes atuais verdes sem mudar asserções (ou com mudança justificada); roteiro manual (entrar, sair, `?auth_error=not_allowed` na URL, indicador "Conectado", `/privacidade`) localmente na I2-08 e em produção na I2-09. Com o login aberto (fundação D32), o `not_allowed` não acontece em produção, mas a mensagem aparece pela URL | roteiro nos PRs da I2-08 e da I2-09 |
| A11 | Proveniência e repo limpo | toda imagem commitada tem entrada completa no `provenance.json`; `git ls-files docs/arte/i2 docs/arte/prompts-i2 \| grep -Ei '\.(png\|jpe?g)$'` vazio; `bash .github/scripts/check-no-sensitive.sh` verde | saídas no PR |
| A12 | Favicon | ícone legível na aba em 16 e 32 px; `apple-touch-icon` correto | captura |
| A13 | 9-slice sem distorção | cada peça na página em tamanho mínimo, médio e largo: rebites redondos, sem meio rebite na emenda, cantos inteiros, sem halo nos fundos de teste | capturas nos PRs I2-05 a I2-07 |
| A14 | Termos de uso decididos antes da primeira imagem | decisão no log com data anterior ao primeiro commit de imagem | link do log |

---

## 11. Riscos e pontos a validar
| ID | Risco | Por que importa | Mitigação | Decisão do dono |
|---|---|---|---|---|
| R01 | **Termos de uso** do Gemini não permitirem publicar as imagens num repo público | bloqueia a I2-03 em diante e afeta a imagem-mestre já publicada | I2-01 antes de qualquer imagem; plano B: bucket da instância (2.7), com revisão da spec | I2-01 |
| R02 | Rebites com espaçamento irregular na arte gerada | o `round` mostra emenda mesmo com a compactação | escolher um período limpo no bruto; N = 2 se precisar; em último caso, `stretch` só na borda curta ou nova geração da peça | ciente |
| R03 | Base UI injetar `<style>` ou atributo `style` em HTML, barrado pela CSP | tooltip ou modal quebram só em produção | conferido no pacote 1.9.0: só `ScrollArea` e `Select` criam `<style>` (o `CSPProvider` com `disableStyleElements` os desliga); Tooltip e Dialog posicionam pela prop `style` (CSSOM, permitido). Mesmo assim, A9 com o build servido pelo Fastify; plano B: `<dialog>` nativo com `showModal()` e tooltip próprio com Floating UI (já na stack) | ciente |
| R04 | Fundo de 260 KB atrasar o LCP em conexão lenta | primeira impressão ruim | cor média enquanto carrega, fade no `onLoad`; se o Lighthouse mobile ficar ruim, gerar uma versão de 1280 px e escolher por `srcset` (só se A5 pedir) | ciente |
| R05 | Fonte gótica ilegível | títulos que ninguém lê | só em títulos curtos e grandes (≥ `--text-lg`); escolha com o dono na página | escolher na I2-09 |
| R06 | Raridades confundíveis por daltônicos (bíblia 3.3) | jogador não distingue azul × roxo | segundo sinal: rótulo escrito e marcas no slot (4.3); A6 | ciente |
| R07 | Halo ou franja depois da redução | reprova no checklist 6 da bíblia | *color bleed*, alfa pré-multiplicado, prévias sobre fundo claro e escuro, fundo de teste na página | ciente |
| R08 | Emenda do couro visível mesmo corrigida | painel com costura em grade | técnica de deslocamento e mistura; prévia 3×3; senão, nova textura (ação do dono) | gerar de novo se preciso |
| R09 | Favicon ilegível em 16 px | marca perdida na aba | simplificação no pipeline; senão, prompt de versão simplificada (ação do dono) | gerar se preciso |
| R10 | Testes atuais dependerem da estrutura (`h1`, `role="alert"`, nomes de link) | regressão silenciosa ou teste "ajustado" para passar | 7.5: asserções não mudam sem justificativa; revisão independente confere | ciente |
| R11 | Animação pesar em notebook fraco | tela inicial travando | só `transform` e `opacity`; ≤ 16 brasas; `will-change` só no invólucro; animações param com a aba oculta (o navegador já faz) | ciente |
| R12 | `minimumReleaseAge` ou peers do Base UI | `pnpm install` recusar | as versões da spec têm mais de 3 dias; se mesmo assim recusar, subir patch ou minor (0.2); peers de data são opcionais e não são instalados; nenhum pacote novo tem script de instalação (5.1, 4.5) | ciente |
| R13 | Peças geradas com proporções que não fecham na compactação (canto maior que metade da peça, como o soquete da notificação) | slice impossível | slice assimétrico (esquerda grande, direita pequena) e altura fixa para a notificação; documentar em `notes` | ciente |

---

## Apêndice A · Decisões propostas
Todas ficam como **decisão proposta** até o dono aprovar esta spec.

| ID | Decisão proposta | Justificativa curta | Seção |
|---|---|---|---|
| DP-01 | Imagens otimizadas em `apps/web/src/assets/{ui,icons,brand,scene}/`, importadas pelo código; só favicon e apple-touch em `public/` | hash do Vite + cache imutável do Fastify; nome fixo só onde o navegador exige | 1.3, 2.1 |
| DP-02 | WebP com perdas, qualidade por tipo, arquivo a 2× do uso, orçamento por arquivo e total, `/` ≤ 600 KB de imagens e fontes | peso do primeiro carregamento sob controle, verificado por teste | 2.3 |
| DP-03 | Pipeline em Python 3 + Pillow (+ NumPy), script versionado em `tools/art/`, rodado localmente, fora do `package.json` e do CI; sem `sharp` | nenhuma dependência nativa nova no monorepo; já usado na bíblia; reproduzível no próximo lote | 2.4 |
| DP-04 | `provenance.json` como fonte única de proveniência e parâmetros, conferido por teste | cumpre a exploração D28 sem documento paralelo desatualizado | 2.6, 2.8 |
| DP-05 | Bruto em `docs/arte/i2/` (já movido, com os nomes da tabela 2.2); `ui-hud-v2.jpeg` não entra no repo | segue a D28; a maquete é referência, não peça | 2.1, 2.2 |
| DP-06 | 9-slice por `border-image` com `round`, peça compactada no pipeline (cantos + 1 ou 2 períodos + miolo achatado), `fill` quando o miolo é opaco, classe base `ui-nine-slice` | rebites sem distorção, arquivos pequenos, um mecanismo para todas as peças | 3 |
| DP-07 | Botão com 4 arquivos; hover e pressionado em pseudo-elementos com transição de opacidade | sem piscada no primeiro hover; runas "acendem" | 5.2 |
| DP-08 | `--ui-scale` (1; 0,75 abaixo de 480 px) e tamanho mínimo por componente | cantos não engolem o conteúdo no celular | 3.5 |
| DP-09 | Tokens em `styles/tokens.css`, primitivas em inglês com o nome da bíblia em comentário, semânticas por cima; documentação é a página do design system; teste de contraste lê o CSS | identificadores em inglês (AGENTS); uma fonte de verdade | 4.1, 4.2 |
| DP-10 | Fontes OFL via `@fontsource`, só `latin`; candidatas Grenze Gotisch, Pirata One, UnifrakturCook (título) e Alegreya, EB Garamond, Crimson Pro (texto e números); padrão provisório Grenze Gotisch + Alegreya; `assetsInlineLimit: 0` | sem chamada a terceiros; escolha visual do dono na página | 4.5 |
| DP-11 | CSS puro global com prefixo `ui-` e `data-*`; Base UI só em Tooltip e Modal; sem Motion, Storybook, CSS-in-JS | menor peça que resolve; CSP proíbe `<style>` injetado | 5.1 |
| DP-12 | Raridade: só o nome colorido no tooltip (faixa de ferro), rótulo escrito, anel interno e marcas 0 a 5 no slot | regra da bíblia 9.2; segundo sinal para daltônicos (3.3) | 4.3 |
| DP-13 | Página do design system em `/design-system`, pública, sem loader nem `/ws`, não linkada da `/`, dividida por rota | sem dado sensível; roda sem servidor; mestres amigos podem opinar | 6 |
| DP-14 | Tela inicial com imagem única: câmera lenta, névoa e lanterna em CSS, até 16 brasas em CSS, sem canvas; camadas na S1 | movimento sutil agora sem prompts novos; reduz código e custo de GPU | 7.2 |
| DP-15 | Raiz sem `.shell`; `PageShell` com Frame para páginas de texto e *fallbacks*; `h1` "Searud" mantido como texto escondido sobre o letreiro | tela cheia na `/` sem quebrar testes nem acessibilidade | 7.1, 7.4 |
| DP-16 | `favicon.ico` (16, 32, 48) e `apple-touch-icon.png` (180) do emblema 2, simplificados; sem manifest e sem PWA | cobre abas e atalhos sem infraestrutura de app instalável | 8 |
| DP-17 | Voz e tom em 6 regras, na página do design system | entrega do roadmap; fecha parte do "manual da marca" | 4.6 |
| DP-18 | Fora da I2: hotbar e ícones saturados da maquete, ícones de raridade (descartados), camadas da tela inicial, Motion, Playwright | escopo da I2 é a base; o resto tem sprint | 0.3 |
| DP-19 | `--fill-life` `#b23a30` e `--fill-resource` `#5f7d38` como proposta inicial, ajustadas na página | a bíblia só diz "vermelho profundo" e "verde doentio" | 4.2 |
| DP-20 | Menu da tela inicial só com itens que funcionam; navegação por `Tab` | botão de enfeite confunde; a S1 traz os itens | 7.3 |

## Apêndice B · Fontes consultadas (2026-12-13)
- Registro do npm (`npm view`, `npm pack --dry-run`): `@fontsource/*` e `@fontsource-variable/*` 5.3.1 (licença OFL-1.1, tamanhos dos `woff2` latin), `@base-ui/react` 1.9.0 (MIT, publicado em 2026-10-09; peers React 17 a 19 e `date-fns` opcional; sem script de instalação; `<style>` só em `ScrollArea` e `Select`, conferido no pacote), `motion` 15.0.2, `sharp` 0.35.6 (Apache-2.0).
- PyPI (`pip index versions pillow`): Pillow 13.0.0 é a mais nova; o ambiente do dono tem 12.2.0 com suporte a WebP e NumPy 2.4.3.
- Repositório: `apps/web` (rotas, testes, `styles.css`, `vite.config.ts`, `tsconfig.json`), `apps/server/src/http/static.ts` (cache) e `security.ts` (CSP), `pnpm-workspace.yaml` (`allowBuilds`, `minimumReleaseAge`), `.gitignore` e `.gitattributes`.
- Imagens brutas: dimensões e modo lidos do cabeçalho (sem processar): 2720 × 1530 (moldura, barra, campo, notificação, divisor, ícones, letreiro, fundo, HUD), 1752 × 2336 (botão, tooltip), 2048² (slot, orbe, emblemas, couro); todas RGBA, menos couro, fundo e HUD (RGB, JPEG).
