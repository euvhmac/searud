# Prompts da S1 (camadas em parallax da tela inicial)

Estes 4 prompts separam a cena aprovada da tela inicial em **4 planos independentes** para o parallax real da S1 (herdado da I2; produto D29).

Para cada arquivo:
1. Abra uma **conversa nova** no Gemini (ou ChatGPT).
2. **Anexe duas imagens**, nesta ordem:
   - **Imagem 1:** a imagem-mestre de estilo (`docs/arte/moodboard/v1-cena-gemini.png`).
   - **Imagem 2:** a cena da tela inicial aprovada na I2 (`apps/web/src/assets/scene/title-background.webp`, ou o bruto `docs/arte/i2/tela-inicial.jpeg`).
3. Cole o bloco de código do arquivo.
4. Se gostar, salve o bruto em `docs/arte/s1/` (pasta ignorada pelo git) com o nome da tabela e informe o **modelo** usado e a **data** para o `provenance.json`. Se precisar ajustar, peça variações na mesma conversa (`"make 3 more variations, same rules, exact same horizon line"`).

Não precisa recortar nem tirar o fundo magenta: o pipeline (`tools/art/build_ui_assets.py`) remove o `#FF00FF`, limpa a franja e gera os WebP otimizados dentro do orçamento.

| # | Arquivo | Plano | Fundo | Salve como |
|---|---|---|---|---|
| 01 | [Camada 1 · Céu e horizonte](01-camada-ceu.md) | Mais distante (opaco) | Cena inteira | `docs/arte/s1/camada-ceu.png` |
| 02 | [Camada 2 · Colinas e mata distante](02-camada-colinas.md) | Fundo distante | Magenta `#FF00FF` | `docs/arte/s1/camada-colinas.png` |
| 03 | [Camada 3 · Castelo em ruínas e vila](03-camada-castelo.md) | Plano médio | Magenta `#FF00FF` | `docs/arte/s1/camada-castelo.png` |
| 04 | [Camada 4 · Estrada, árvores e lanterna](04-camada-frente.md) | Primeiro plano | Magenta `#FF00FF` | `docs/arte/s1/camada-frente.png` |

**Dica de encaixe:** todas as 4 camadas usam proporção **16:9** e a mesma linha do horizonte (por volta de 42% a 46% do topo da imagem). O terço esquerdo continua mais calmo e baixo para o letreiro e o menu nunca ficarem sufocados.
