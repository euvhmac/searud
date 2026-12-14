# Runbook · Imagens do app (pipeline de assets)

Como o Searud transforma as imagens brutas dos modelos de imagem nos WebP otimizados que o app carrega: rodar o script, acrescentar uma imagem, refazer uma peça, medir o `slice` de uma peça 9-slice e respeitar o orçamento de peso. Quem opera é qualquer pessoa com Python; as imagens brutas vêm do dono.

Fonte: `.specs/sprint-i2/spec.md`, seções 2 e 3 (decisões DP-01 a DP-08), e `docs/arte/biblia-v1.md` (seções 10 e 12). O script é `tools/art/build_ui_assets.py`; a proveniência e os parâmetros de cada peça ficam em `apps/web/src/assets/provenance.json`; o teste que vigia tudo isso é `apps/web/src/assets/assets.test.ts`.

**Regras que valem sempre**
- **Nunca commitar imagem bruta** (PNG ou JPEG gerado). Os brutos ficam em `docs/arte/i2/`, que o `.gitignore` ignora; só o WebP otimizado entra no git. Foi o dono quem liberou a publicação das imagens geradas (exploração D29).
- **Toda imagem tem entrada no `provenance.json`**, com modelo, data, prompt e o SHA-256 do bruto. O `assets.test.ts` falha se faltar um campo ou se um arquivo não tiver entrada.
- **O WebP é gerado, não editado à mão.** Para mudar uma peça, mude a entrada (ou o bruto) e rode o script: o resultado é determinístico, rodar duas vezes não muda um byte.
- **Não se coloca imagem em `public/`**, exceto os ícones de navegador (`favicon.ico`, `apple-touch-icon.png`). O resto é importado pelo código, para o Vite gerar o nome com hash e a CSP (`img-src 'self'`) liberar.

## 1. Pré-requisitos

- Python 3 (testado com 3.13) e duas bibliotecas, nas versões exatas (a saída do WebP muda de uma versão para outra do Pillow):

```bash
pip install pillow==12.2.0 numpy==2.4.3
```

- As imagens brutas em `docs/arte/i2/`, com os nomes da tabela 2.2 da spec (`botao-estados.png`, `moldura-janela.png`, `painel-couro.jpeg` etc.). Num `git worktree` essa pasta não existe: aponte para a do clone principal com `--source-dir`.
- Nada mais: o script não usa Node, Docker nem rede.

## 2. Gerar as imagens

Da raiz do repositório:

```bash
python -I tools/art/build_ui_assets.py
```

| Opção | O que faz |
|---|---|
| `--source-dir DIR` | pasta dos brutos (padrão `docs/arte/i2`) |
| `--only ARQUIVO` | processa só a entrada com esse `file` (por exemplo `ui/frame.webp` ou `../../public/favicon.ico`); repetível |
| `--preview DIR` | grava PNGs para olhar o resultado: mosaico 3×3 do couro, cada peça 9-slice montada em três tamanhos sobre fundo escuro e claro, folhas de ícones e de marca, e os quadros do favicon sobre a aba escura e a clara. **Fora do repositório** (o script recusa uma pasta dentro dele) |

O script confere o SHA-256 de cada bruto contra o `provenance.json`, escreve os `.webp` ao lado dele e **escreve de volta** o que mediu: o tamanho final (`processing.resize.width` e `height`), o `slice` das peças 9-slice e a faixa de título. Sai com código 1 se um bruto não bate com o hash, se falta um campo ou se estoura o orçamento.

Ordem de processamento de cada entrada: **recorte → limpeza da borda → corte da margem vazia (`trim`) → compactação 9-slice (ou textura repetível) → ajuste (`fit`) → redução → WebP**.

- **Limpeza da borda (`defringe`):** alpha abaixo de 16 vira 0 e os pixels semitransparentes pegam a cor do vizinho sólido mais próximo, para não sobrar halo claro ou escuro. Não há remoção de fundo magenta (despill): os brutos já vêm com fundo transparente.
- **Redução:** Lanczos em RGBA (o Pillow premultiplica o alpha, então a borda não escurece). `resize.scale` multiplica o bruto (nas peças 9-slice a escala vale para a grade inteira); `resize.maxSide` limita o maior lado.
- **WebP com perdas**, `method=6`, `quality` e `alphaQuality` por entrada.

## 3. Orçamento de peso

Verificado pelo script e pelo `assets.test.ts` (mantenha os dois em dia ao mudar um valor):

| Tipo (`kind`) | Maior lado | Peso máximo por arquivo |
|---|---|---|
| `ui` (peças 9-slice, couro, divisor, orbe) | 768 px | 40 KB (couro: 60 KB) |
| `icons` | 128 px | 12 KB |
| `brand` | 1200 px (letreiro), 512 px (emblemas) | 60 KB |
| `scene` | 1920 × 1080 | 260 KB |
| **Total de `src/assets/`** | | **1,2 MB** |

A resolução é **2× o tamanho de uso em CSS**. Se uma peça estoura o peso, reduza a resolução (`resize`) antes de baixar a qualidade; se o traço de tinta mostrar artefato, suba a qualidade enquanto couber. O letreiro está em 1000 px (e não 1200) porque com 1200 passava de 60 KB.

## 4. Adicionar uma imagem nova

1. Gere a imagem no modelo do dono com o prompt de `docs/arte/prompts-i2/` (ou um prompt novo, salvo ali com o próximo número) e passe-a pelo checklist da bíblia (seção 12).
2. Salve o bruto em `docs/arte/i2/` com nome em português e kebab-case (`nome.png`). **Não commite.**
3. Anote o SHA-256: `sha256sum docs/arte/i2/nome.png`.
4. Acrescente uma entrada em `assets` do `provenance.json`:
   - `file` (`<kind>/<nome-em-inglês>.webp`), `kind` (`ui`, `icons`, `brand` ou `scene`), `source` (nome do bruto), `sourceSha256`;
   - `prompt` (`docs/arte/prompts-i2/NN-nome.md`), `promptNotes` (o prompt foi alterado? veio de uma variação?), `model` e `generatedAt` (o que o dono informar), `approvedAt` (data em que passou no checklist);
   - `processing`: `crop` (`[x0, y0, x1, y1]` no bruto ou `null`), `defringe`, o que mais a peça precisar (`trim`, `compact`, `tile`, `fit`), `resize` (`scale` ou `maxSide`), `quality`, `alphaQuality`;
   - `notes`: o que o próximo precisa saber (medidas, escolhas, o que não ficou perfeito).
5. Rode `python -I tools/art/build_ui_assets.py --only <file> --preview <pasta fora do repo>` e olhe as prévias (seção 6).
6. Se for peça 9-slice, confira o `slice` que o script gravou e use os mesmos números no CSS do componente.
7. `pnpm test` (o `assets.test.ts` confere os campos, o formato do hash, arquivo × entrada, peso, dimensões e `slice`) e commite o `.webp` e o `provenance.json` juntos.

## 5. Refazer uma peça

- **A imagem bruta mudou** (o dono gerou de novo): substitua o arquivo em `docs/arte/i2/`, atualize `sourceSha256`, `generatedAt` e `approvedAt` da entrada e rode `--only`. O script recusa um bruto cujo hash não bate, de propósito.
- **A peça ficou mal cortada:** ajuste os parâmetros da entrada (cortes, `tile`, `from`, `heal`, `fit`) e rode de novo. Anote em `notes` o motivo.
- **Estourou o orçamento:** seção 3.
- Depois de qualquer mudança, rode o script **duas vezes** e confira que o `git status` não muda na segunda: o resultado precisa ser reproduzível.

## 6. Como conferir uma peça (prévias)

Abra os PNGs de `--preview` e confira, no mínimo:
- **sem halo** nas bordas sobre fundo claro e sobre fundo escuro (checklist 6 da bíblia);
- **peça 9-slice:** rebites **redondos** nos três tamanhos, **sem meio rebite** nem rebite duplicado na emenda das telhas, cantos inteiros, miolo sem emenda visível;
- **couro:** o mosaico 3×3 não mostra linha nem repetição óbvia;
- **ícones e marca:** contorno limpo, nada cortado, nada de franja.

Guarde as capturas no PR (nunca no repositório).

## 7. O método do 9-slice

O CSS fatia **um arquivo por peça** com `border-image` (`round` e, nas peças de miolo opaco, `fill`). Para os rebites não virarem ovais nem sobrar meio rebite, o script **reescreve cada peça como canto + 1 período + canto**, com o miolo chapado (a cor mediana do miolo original; transparente na moldura da barra), numa grade 3×3 (spec 3.3).

1. **Período dos rebites.** Medido fora do script, no bruto recortado: localizar os rebites de cada borda (o primeiro lote usou casamento de modelo, por correlação, numa análise à parte) e tirar a distância entre os centros. O script só recebe o resultado em `compact.cut` e `compact.tile`.
2. **Linhas de corte** (`compact.cut`, em px do bruto recortado): a da esquerda e a de cima ficam no vão logo depois do ornamento do canto (garras, runas), a uma margem do rebite mais próximo. A da direita e a de baixo repetem a **mesma fase**: `corte direito = posição de um rebite − distância do corte esquerdo ao primeiro rebite`. Por isso os dois cantos de um eixo têm larguras diferentes, e os valores do `slice` não são simétricos (por exemplo, `right` maior que `left`).
3. **Telhas** (`compact.tile.top|bottom|left|right`): `start` e `length` dizem de onde sai o período e quanto ele mede. `from` (opcional) pega o período de **outro ponto da borda, na mesma fase**, quando o período original tem trinca, mancha ou emenda que se repetiria à vista. Os valores atuais foram escolhidos medindo, entre os períodos da borda, o que mais se parece com a mediana e tem menos arestas extras. `compact` e `trim` não se combinam.
4. **Períodos de lados opostos precisam ser iguais** (a coluna do meio tem a mesma largura em cima, no miolo e embaixo). Se diferem alguns por cento, a telha de baixo é reamostrada para o comprimento da de cima, e o `notes` registra.
5. **`heal`** (px do bruto, padrão 10): suaviza o degrau de brilho que sobra na emenda entre a telha e o canto.
6. **`titleBand`** (moldura e tooltip): linhas do bruto onde fica o vão do título; o script converte em `titleBand.top` e `titleBand.height` (px do arquivo), para o componente posicionar o `h2`.
7. **Altura ou largura fixa:** quando as garras dos dois cantos quase se encontram (botão, barra, campo, notificação), a linha do meio é só um trecho reto curto, repetido por `round`, e a peça só cresce na outra direção. Os tamanhos mínimos estão no `notes` de cada entrada.
8. **`slice`** é medido no arquivo final, em px do arquivo, na ordem do CSS (`top right bottom left`), e gravado pelo script. **O CSS do componente usa os mesmos números**: não os copie de cabeça; leia o `provenance.json`.

## 8. Textura repetível (couro)

O bruto é deslocado em meia largura e meia altura e misturado (`tile.blend`) para a emenda cair no meio do ladrilho; depois reduz para 512 px. O script imprime o **percentil 95 da luminância relativa**, que o Panel usa para dimensionar o véu escuro por cima do couro (contraste do texto). Confira o mosaico 3×3 na prévia.

## 9. Se algo der errado

| Sintoma | Causa provável |
|---|---|
| `sha256 does not match` | o bruto em `docs/arte/i2/` não é o que a entrada descreve: restaurar o arquivo certo, ou, se a troca foi de propósito, atualizar o hash e as datas |
| aviso de versão do Pillow ou do NumPy | versão diferente da registrada em `pipeline`: instalar as versões exatas, senão os bytes mudam |
| `budget` / peso acima do limite | seção 3 |
| `assets.test.ts` acusa arquivo sem entrada | `.webp` novo sem entrada em `provenance.json` (ou entrada sem arquivo) |
| prévia com borda clara ou escura | revisar `crop` e `trim` da entrada; `defringe` já está ligado |
| rebite cortado na emenda | `cut` fora de fase: refazer a medição do período (seção 7) |
| favicon ilegível em 16 px | ajustar `box` e `curve` do quadro (seção 10); se não resolver, gerar uma versão simplificada do emblema (seção 10) |

## 10. Ícones do navegador (`public/`)

O `favicon.ico` e o `apple-touch-icon.png` saem do emblema hexagonal (`logo-emblema-2.png`) pelo **mesmo script e o mesmo `provenance.json`** (spec I2, seção 8). São os únicos arquivos de imagem em `apps/web/public/`: o navegador pede esses nomes fixos, então não levam hash e o servidor os entrega com `no-cache` (por isso o orçamento deles é menor: 16 KB e 64 KB).

A entrada tem `file` começando por `../../public/` (relativo a `src/assets/`), `kind: "public"` e, em `processing`, o bloco `icon`:

| Campo | O que é |
|---|---|
| `format` | `ico` (vários quadros) ou `png` (um quadro, sem transparência) |
| `frames[].size` | lado do quadro, em px |
| `frames[].shape` | `core`: recorte apertado no hexágono do d20, sem o anel de ferro de detalhes finos (usa `box`); `emblem`: o emblema inteiro |
| `frames[].box` | só no `core`: `[x0, y0, x1, y1]` no bruto, incluindo o contorno de tinta; vira uma máscara hexagonal (o hexágono de ponta para cima encosta nos quatro lados da caixa) |
| `frames[].margin` | respiro em volta, em px do quadro (padrão 0) |
| `frames[].curve` | curva de níveis: um S sobre a luminância (`pivot` é o brilho que fica no meio, `strength` a inclinação) mais `saturation`; os traços de tinta afundam, a pedra sobe e a runa esquenta |
| `frames[].background` | cor sólida sob o emblema (o `apple-touch-icon` usa `#0e0a08`, `--color-ink`) |

- **Cada quadro do ICO sai do bruto**, não de uma redução de outro: o Pillow só reduz sozinho se faltar um tamanho. Hoje: 16 e 32 px são `core` com a curva forte; 48 px é `emblem` com a curva suave; fundo transparente, para a aba clara e a escura.
- **Conferir:** `--only ../../public/favicon.ico --preview <pasta fora do repo>` grava `favicon.png` com cada quadro em tamanho real e ampliado sobre a aba escura e a clara. A página `/design-system` (seção Marca) mostra os mesmos quadros lidos do `.ico` e ampliados a 800%. O hexágono e a runa em brasa precisam se ler em 16 px.
- **Se 16 px ficar ilegível:** primeiro ajuste `box`, `curve` e `margin` do quadro. Se não resolver, escrever um prompt de "versão simplificada do emblema para favicon" (Template 5 da bíblia, em inglês, sem citar jogos pelo nome); o dono gera, e a imagem nova entra como uma entrada nova de `source`.
- **Teste:** o `assets.test.ts` confere as duas entradas pelo nome, o peso, os quadros de 16, 32 e 48 px do ICO e o PNG de 180 px; o `index-html.test.ts` confere os dois `link` e o `theme-color` do `index.html`.
