# Spec P4 · Bíblia de arte v1
Status: aprovada em 2026-12-12 · executor: agente Sonnet (esforço máximo)

## Objetivo
Escrever `docs/arte/biblia-v1.md`: o guia que garante que **centenas de assets gerados separadamente** (por Gemini, ChatGPT e outros modelos de imagem, disparados pelo dono do projeto) pareçam ter saído da mesma mão, a da imagem-mestre. É a base da sprint I2 (marca e design system) e de toda a trilha de arte.

## Fontes
- **Imagem-mestre:** `docs/arte/moodboard/v1-cena-gemini.png`. Abra e estude a imagem. Foi aprovada pelo dono: "se a gente conseguir replicar isso a nível de software, é sensacional".
- `docs/arte/moodboard-v0.md` e `docs/arte/moodboard-v0-prontos.md`: os prompts usados e o prompt novo de ícones realistas.
- Decisões (ler os arquivos inteiros; decisões revogadas não valem):
  - `.specs/exploracao/grill.md`: D23 (imagem-mestre), D24 (top-down com grid quadrado), D26 (o mapa é uma imagem; HD-2D e peças estacionados)
  - `.specs/personagem/grill.md`: D5–D7 (boneco 2D por classe, animação por recorte, 2–3 estilos de armadura, cor por máscara, arma equipada na mão)
  - `.specs/dominio/grill.md`: D17 e D18 (6 raridades com cores; itens realistas low fantasy; cor de raridade só na interface)
  - `.specs/produto/grill.md`: direção da interface (D10, D11: esqueleto de RPG clássico, pele dark fantasy "demoníaca", pegada Diablo)
  - `.specs/roadmap.md`: trilha de arte (quais assets cada sprint precisa)

Caminhos relativos a `C:\Users\Windows\Desktop\prj-rpg-mesa\`.

## Ferramenta disponível
Python com Pillow (`python -I`) para **extrair a paleta real** da imagem-mestre (ex.: quantização em 12–16 cores, separando sombras, médios, luzes e o acento do fogo). Use valores hex medidos, não inventados. Scripts temporários vão no scratchpad `C:\Users\Windows\AppData\Local\Temp\claude\s\760744700041\scratchpad\`, nunca no repo.

## Conteúdo obrigatório
1. **Pilares do estilo** (3–5 frases-guia): ex. "pesado mas legível", "tinta antes de cor", "magia é rara e inquietante".
2. **Análise da imagem-mestre:** traço (espessura e variação do contorno, hachuras), proporções dos personagens, materiais (madeira podre, pedra, ferro, tecido), nível de detalhe, como o toque cartunesco aparece sem quebrar o peso.
3. **Paleta:** hex medidos na imagem, com papel de cada cor (sombra, base, destaque, fogo/magia) + as 6 cores de raridade da interface (cinza, verde, azul, roxo, amarelo, vermelho), ajustadas para conviver com a paleta.
4. **Luz e sombra:** a arte é pintada com **luz neutra e uniforme**, porque a luz dinâmica (tochas, magias) vem do motor. Explicar o que isso significa na prática para quem gera assets.
5. **Battlemap top-down:** a imagem-mestre é 3/4, e o mapa do produto é **visto de cima com grid quadrado**. Traduza o estilo para top-down: telhados, interiores visíveis, chão, vegetação, escala da casa do grid, sem perspectiva.
6. **Personagens (bonecos por classe):** corpo inteiro, pintados **em partes separadas** (cabeça, tronco, braços, pernas, arma) para animação por recorte; pose neutra; fundo transparente; 2–3 estilos de armadura por classe; regiões de cor da armadura pensadas para **máscara de cor**; arma como peça separada. A forma de exibir no mapa ainda está **em aberto** (P35: token, vista de cima ou "miniatura de papel"); marque como pendente e oriente de um jeito que sirva ao loadout e à miniatura.
7. **Criaturas:** PNG enviado pelo mestre ("miniatura viva") e criaturas geradas por nós; como manter coerência.
8. **Itens e ícones:** realistas e low fantasy; raridade pelo trabalho, material, idade e história; a cor de raridade só na moldura/nome. Marcar como **pendente de validação** até o dono rodar o prompt 4 novo.
9. **Interface (HUD):** materiais na pegada "inferno forjado" (ferro enegrecido, couro, runas em brasa), legibilidade primeiro. Marcar como **pendente** até o prompt 7 (HUD) ser rodado.
10. **O que evitar:** lista objetiva (ex.: chibi, anime, low-poly, brilho neon, lava em item comum, partículas em tudo, saturação de desenho animado, cara de "high fantasy heroico").
11. **Template de prompt:** em inglês, com a instrução de **anexar a imagem-mestre** como referência de estilo; versões para battlemap, personagem em partes, criatura, item/ícone e peça de UI. **Nunca citar jogos pelo nome nos prompts.**
12. **Checklist de aprovação** de um asset novo (5–10 itens verificáveis).
13. **Pendências:** o que depende dos prompts 4 e 7, da P35 e de outras decisões abertas.

## Entregas
- `docs/arte/biblia-v1.md`, em português do Brasil com acentuação correta. Os prompts ficam em inglês, em blocos de código.

## Critérios de aceite
- A paleta tem hex medidos na imagem, e o relatório diz como foram obtidos.
- Nada contradiz as decisões vigentes (top-down, 2D, itens realistas, raridade só na UI).
- Os templates de prompt podem ser colados direto no Gemini/ChatGPT com a imagem anexada.
- O que ainda não foi validado está marcado como pendente, não como regra.

## Restrições
- Criar só `docs/arte/biblia-v1.md`. Não editar nem mover outros arquivos. Não gerar imagens.
- Não citar jogos comerciais pelo nome nos prompts. Na prosa, referências de gênero são ok.

## Relatório final do agente
Caminho, contagem de linhas, a paleta extraída (hex + papel) e a lista de pendências.
