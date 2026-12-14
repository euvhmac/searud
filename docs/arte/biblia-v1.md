# Bíblia de arte v1 · Searud
Atualizada em: 2026-12-14 · status: **v1 aprovada pelo dono** (sprint I1; exploração D27); a interface (seções 3.3 e 9) foi validada pela I2 em 2026-12-14 (produto D24 a D29) · base de toda a trilha de arte

## Para que serve
Centenas de assets serão gerados **separadamente** por modelos de imagem (Gemini, ChatGPT e outros), disparados pelo dono do projeto (exploração D13, D15). Este guia existe para que todos pareçam ter saído da **mesma mão: a da imagem-mestre**, `docs/arte/moodboard/v1-cena-gemini.png`, aprovada pelo dono ("se a gente conseguir replicar essa imagem a nível de software, é sensacional, é exatamente o que eu pensei", exploração D23).

Cada regra vem de uma decisão vigente ou de uma **medição feita na própria imagem** (método no Anexo B). O que ainda não foi validado fica marcado.

**Legenda**
- **[regra]**: decorre de decisão vigente ou de medição na imagem-mestre.
- **[proposta]**: recomendação desta bíblia, ainda sem teste de geração; vira regra quando um lote validar (seção 13).
- **[pendente]**: depende de decisão aberta ou de prompt ainda não rodado (seção 13).

**Como usar**
1. Vai gerar um asset? Seção 11: anexe a imagem-mestre, preencha os `[COLCHETES]` do template e cole.
2. Chegou o resultado? Confira no checklist da seção 12.
3. Dúvida de estilo: seções 1 a 4. Dúvida de um tipo de asset: seções 5 a 9. O que evitar: seção 10.

**Vocabulário.** **Casa** é um quadrado do grid. **Construção** é um prédio ou moradia. **Boneco** é o personagem do jogador em 2D. **Peça** é cada recorte do boneco. **Tingível** é a região de cor trocada por máscara no shader.

## Decisões vigentes que esta bíblia respeita
| Decisão | O que muda para a arte |
|---|---|
| exploração D23 | A imagem-mestre define o estilo: tinta, dark/low fantasy pesado, toque cartunesco |
| exploração D24 | Battlemap **top-down com grid quadrado**; câmera 3/4 e hexágonos da imagem-mestre **não valem** |
| exploração D26 | O mapa é uma imagem (battlemap enviado pelo mestre + grid calibrado + régua + névoa + bonecos); HD-2D, mapa por peças e interiores procedurais estão estacionados |
| exploração D13, D15 | Imagens geradas por modelos externos; vale uma lista de itens + esta bíblia; o detalhe de cada item fica a critério do modelo, dentro do padrão |
| exploração D18 | Criatura do mestre entra por PNG ("miniatura viva") e nunca vai para o repo público |
| personagem D5 a D7 | Boneco 2D por classe, pintado em partes, animado por recorte; 2 ou 3 armaduras por classe; cor por máscara; arma equipada aparece na mão |
| domínio D17, D18 | 6 raridades com cor; itens realistas, low fantasy; cor de raridade só na interface |
| produto D10, D11 | Interface dark fantasy "demoníaca": esqueleto de RPG clássico, pele de ferro forjado em brasa (M1) |
| produto D23, D24, D26 | Fontes da interface (Pirata One e Crimson Pro), tokens e raridade com segundo sinal: ver 3.3 e 9 |
| exploração D29 a D31 | As imagens geradas ficam no repo como WebP em `apps/web/src/assets/`, com proveniência em `provenance.json` e o pipeline em `tools/art/` (runbook `docs/runbooks/art-assets.md`) |
| produto D12 | Outros jogos são referência interna e não vão na tagline; esta bíblia estende a regra aos prompts de imagem: **nunca** citar jogos pelo nome |
| sessão D13, D18 | "Cara de jogo, não de app" e tudo muito animado: o que se anima (bonecos, criaturas) é pintado em peças e camadas |

**Não valem mais** (não gere nada com isso): grade hexagonal e câmera 3/4 como formato de mapa (exploração D24 revoga a D14); mapa HD-2D e mapa montado por peças (estacionados, D26); personagem em 3D (personagem D6 revoga a D2); criador por presets de rosto e cabelo (personagem D3, suspensa).

**Trilha de arte do roadmap × seções desta bíblia**

| Sprint | Assets | Seções |
|---|---|---|
| I2 (feita em 2026-12-14) | logo, molduras e texturas de UI | 9 e 11 (peça de UI), validadas pela I2; o logo nasceu na I2 e não tem seção na v1 |
| S1 | arte da tela inicial (fundo animado em camadas) | fora da v1 (seção 13) |
| S4 | bonecos de 3 a 4 classes em partes, 2 a 3 armaduras cada; ícones de itens da demo | 6 e 8 |
| S5 | um battlemap da vila no estilo da bíblia | 5 |
| S6 e S7 | ícones de efeitos, spritesheets de magias (fogo, sangue, sombra), 4 a 6 demônios em PNG | 7; efeitos ficam fora da v1 |

---

## 1. Pilares do estilo
Cinco frases-guia. Em dúvida, volte a elas.

1. **Tinta antes de cor.** O contorno de tinta quente, grosso e variável carrega a forma; a cor é chapada, fosca e serve ao traço. Sem esse traço, o asset não pertence ao mundo.
2. **Pesado, mas legível.** Escuro, sujo e denso, porém a silhueta se lê de relance: o que o jogador manipula (bonecos, portas, itens) é mais claro e mais contornado que o cenário.
3. **Tudo é gasto, nada é limpo.** Low fantasy: rachadura, remendo, ferrugem, lama e idade em toda superfície. Raridade é ofício e história, nunca brilho.
4. **Magia é rara e inquietante; o fogo é a única cor viva.** O mundo é de terra, cinza e sangue seco; o laranja é do fogo (que é efeito do motor) e de acentos mínimos. Nada de neon, cristal ou partícula em item.
5. **Cartunesco no gesto, nunca na leveza.** Poses amplas, mãos e armas grandes, anatomia levemente alongada e grotesca, rostos de poucos traços; sem olhos grandes, sem formas redondas fofas, sem cor de desenho animado.

---

## 2. Análise da imagem-mestre
Estudada em tamanho real e medida com Python/Pillow (Anexo B). Coordenadas em pixels da imagem de 2576 × 1449; o Anexo A diz onde olhar.

### 2.1 Ficha
- **Arquivo:** PNG de 2576 × 1449 (16:9), indexado com 256 cores (a quantização já vem no arquivo). Saiu do prompt 1, "tinta gótica", no Gemini (`docs/arte/moodboard-v0-prontos.md`).
- **Cena:** vila medieval em ruínas, de noite; quatro aventureiros, um demônio, uma bola de fogo, capela desabada, forca, carroça, cadáveres sob pano.
- **Câmera:** 3/4 baixa. O chão aparece comprimido a pouco mais da metade da altura real (o prompt pedia 45°; saiu algo entre 30° e 35°). Vemos telhados, fachadas e bonecos em pé.
- **Grade:** hexágonos claros, finos e desgastados, desenhados "à mão" pelo modelo e irregulares. É mais um motivo para não copiá-la: o grid do produto é do motor.
- **O que o prompt pediu × o que saiu:** pediu "roxo machucado"; a imagem **não tem nenhum pixel azul, verde ou roxo** (pixels com B > R + 6: 0,0%). É um monocromo quente. **A paleta medida vale mais que a paleta pedida.**

### 2.2 Traço
- **Cor da tinta:** preto quente (`#0e0a08`), mais o preto quase puro (`#040404`) nos vãos. As duas cores somam 19% dos pixels da imagem.
- **Espessura medida** (px na imagem de 2576 px; corridas de tinta nos dois sentidos, menor valor; mediana, 75º e 90º percentis):
  - bonecos: **3** px (4 a 6; 6 a 11), cerca de **1,0 a 1,3% da altura do boneco**;
  - construções e props: **4** px (6 a 7; 9 a 10), cerca de 0,6% da altura de uma fachada;
  - chão: 3 px (4; 8).
- **Variação:** o mesmo contorno vai de 2 px (interior, lado claro) a 6 ou 11 px (base, lado de sombra, silhueta): relação de 1 para 3 a 1 para 5. Pontas afiladas, leve tremor de mão. Nunca é um fio uniforme de vetor.
- **Hierarquia do traço:** silhueta do boneco > contorno das peças grandes > divisões internas (placas, tábuas, telhas) > fissuras e hachuras (1 a 2 px).
- **Hachura, sempre em tinta, nunca em cor:**
  1. fileiras de traços verticais finos e densos para a sombra profunda dentro de vãos e ruínas;
  2. traços curtos e inclinados na sombra sob os pés;
  3. leques de 3 a 6 traços para mato;
  4. um ou dois riscos paralelos para veio de madeira;
  5. pontilhado para malha de aço.
- **Fissura:** uma linha fina e quebrada, com ramificação curta. **Geometria torta:** vigas fora de prumo, telhas irregulares, quinas lascadas. É desenho de mão, não de régua.

### 2.3 Valor e cor
- **Muito escura:** luma média 0,18; 84% dos pixels abaixo de 0,30; só 2,2% acima de 0,50. Pela paleta da seção 3: tinta e sombras 70%, médios 21%, luzes 3%, fogo 2%; o resto (4%) é luz pintada e vermelho seco.
- **Matiz:** 100% dos pixels coloridos (S > 0,12) ficam entre 0° e 60° (vermelho-alaranjado a amarelo). A cor mais fria da imagem inteira é a ardósia `#27272a` (4,7% dos pixels), com B − R = 3: cinza praticamente neutro, não azul. Nenhum pixel tem B − R ≥ 4.
- **Saturação mediana 0,28** (pixels com V > 0,12); só 1,9% dos pixels têm S > 0,6 e V > 0,5: é o fogo.
- **Três passos por material** (sombra, base, luz) mais a tinta, com arestas duras entre os passos. Gradiente só como textura de pincel seco em chão e paredes grandes.
- **O boneco é mais claro e mais saturado que a arquitetura:** luma 0,22 a 0,25 contra 0,13 a 0,20; saturação 0,28 a 0,32 contra 0,16 a 0,19 (props de primeiro plano, como a carroça e os cadáveres, chegam a 0,29, porque o fogo os alcança). É assim que "pesado, mas legível" se mede.
- **Metal quente-neutro:** o aço vai de `#5a4f47` a `#c9af98`; não é azulado.
- **A imagem contém luz pintada** (brilho do fogo no chão, sombras projetadas, vinheta, noite). Isso é medido na seção 4 e **não é para copiar**.

### 2.4 Proporções
- **Humanos:** cerca de 7 cabeças (o guerreiro de cabeça nua mede 7,1; o cavaleiro de elmo fechado, 5,7 com o elmo). Ombros largos. Mãos, pés e armas cerca de 20% maiores que o natural (estimativa visual; a mão que conjura tem cerca de 0,9 cabeça). Rosto com 2 a 3 traços; os encapuzados têm rosto de caveira pálido e órbitas negras.
- **Quatro silhuetas distintas**, o que garante leitura de relance:
  - cavaleiro: maciço, vertical, simétrico;
  - mago: cônico, capuz pontudo, cajado vertical;
  - besteiro: curvado, diagonal da besta;
  - guerreiro: diagonal, capa em bandeira, braço aberto.
- **Demônio:** cerca de 1,27 vez a altura do cavaleiro (340 px contra 268 px), corcunda, braços até os joelhos, mãos de cerca de uma cabeça com garras, pés com garras, chifres curvos grandes, cabeça pequena, dentes à mostra, espinhos nos ombros e nas costas, pele de carvão rachada com fendas e olhos em brasa, tanga em farrapos.
- **Escala medida:** boneco humano de 235 a 283 px de altura (poses), perto de 1,0 a 1,2 vez a largura de um hexágono (cerca de 230 px).

### 2.5 Materiais
Tokens da paleta (seção 3). Um material = 3 passos + tinta.

| Material | Como é desenhado | Passos (sombra, base, luz) | Desgaste típico |
|---|---|---|---|
| Madeira velha ou podre | Tábuas e vigas com contorno grosso nas bordas, 1 a 2 riscos de veio, pontas quebradas com farpas, ferragens de ferro em tinta | `sombra-couro`, `barro`, `pedra` (arestas) | Rachado, empenado, lascado, corda, terra |
| Pedra | Blocos individuais com contorno e junta fina; quinas lascadas; vãos em hachura vertical | `sombra-terra`, `pedra`, `reboco` | Trepadeira seca (linhas escuras), ferrugem (`sangue-seco` fraco), blocos faltando |
| Reboco | Superfície lisa, uma fissura única, placas soltas mostrando a pedra | `sombra-terra`, `barro`, `pedra` | Fissura, descascado, mancha |
| Telhas de ardósia | Cada telha é um quadrilátero irregular com contorno; espaçamento desigual; buracos em `vazio` com caibros à mostra | `sombra-ferro`, `sombra-cinza`; poucas telhas em `sombra-couro` | Telha faltando, caibro quebrado |
| Ferro e aço | Planos duros, arestas claras, rebites redondos, amassados em arcos escuros, malha pontilhada | `sombra-couro`, `pedra-umida`, `osso` a `aco-claro` | Ferrugem, amassado, risco |
| Tecido | 2 a 3 planos de dobra; barras rasgadas em zigue-zague; remendos | robe: `sombra-terra`, `barro`, `madeira`; manto: `#3b241c`, `#503026`, `sangue-seco` | Rasgo, mancha, barra puída |
| Couro | Mesmos passos da madeira, costura em traço tracejado | `sombra-couro`, `barro`, `madeira` | Rachado, remendado |
| Osso e pele pálida | Pálido (`#b8a898` nos rostos encapuzados), órbitas e vãos em tinta | `sombra-terra`, `pedra`, `osso` | Rachado, manchado |
| Barro e chão | Base lisa com manchas mais escuras e pedras soltas; poças chapadas com uma lasca clara | `sombra-terra`, `barro`, `pedra` | Pegada, poça, entulho |
| Paralelepípedo | Pedras irregulares, cada uma com contorno grosso; junta de barro entre elas | `pedra-umida`, `pedra`, `reboco` | Lascado, afundado |
| Pele de criatura | Carvão rachado; brasa só nas fendas, nos olhos e na boca | `sombra-ferro`, `barro`, `madeira` (medido no demônio, aproximado: `#26211e`, `#483c36`, `#6f5544`); fendas em `brasa` | Cicatriz, farrapo de tecido |

### 2.6 Nível de detalhe
- **Alto onde o olho vai:** rosto, mãos, armas, portas, arcos, ferragens. **Simplificado nas transições:** barro, sombras, fundo.
- **Detalhe por unidade, nunca textura de foto:** cada telha, pedra e tábua tem contorno próprio; não há microtextura nem fotorrealismo.
- **Tinta ocupa:** 11 a 16% da área dos bonecos, 25 a 29% da arquitetura (os vãos negros contam), 4% do chão.
- **O cenário fora da ação cai de valor e de contraste**, para o boneco e a ação ficarem à frente.

### 2.7 O toque cartunesco que não quebra o peso
- **Onde aparece:** no gesto (poses amplas, braço aberto de quem conjura); no exagero localizado (mãos, maça, besta); na anatomia alongada e curvada das criaturas; nos rostos de caveira; na geometria torta; no pano rasgado em zigue-zague.
- **Por que não quebra o peso:** paleta terrosa; tinta densa; desgaste em tudo; temas sérios (ruína, morte, praga); sem olhos grandes, sem formas redondas fofas, sem cor viva fora do fogo.
- **Violência:** a imagem sugere (panos manchados, osso, sangue seco), não mostra vísceras. Mantenha esse nível por padrão.

### 2.8 Copiar × não copiar
| Copiar (é estilo) | Não copiar (é a imagem, não o estilo) |
|---|---|
| Contorno de tinta grosso e variável, hachura | Grade hexagonal |
| Paleta terrosa e dessaturada, vermelho seco | Câmera 3/4 (fachadas, chão comprimido) |
| Materiais gastos (madeira, pedra, ferro, pano) | Luz pintada (brilho do fogo, sombras projetadas, vinheta, noite) |
| Proporções e gestos dos bonecos; criaturas alongadas | A cena em si (vila, capela, personagens específicos) |
| Toque cartunesco controlado | O fogo como parte do asset (é efeito do motor) |

---

## 3. Paleta
**[regra]** Medida na imagem-mestre (método no Anexo B). Participação = fração de pixels cujo token mais próximo (ΔE76 em CIELAB) é aquele. Os 18 tokens, mais os 2 tons de luz pintada que aparecem abaixo da tabela, reproduzem a imagem com ΔE76 médio de 2,8 (92,6% dos pixels a ΔE ≤ 6; 98,5% a ≤ 10); só com os 18, 3,0 (90,6%; 96,5%). Hexadecimais em minúsculas, tokens em ASCII para uso em código.

### 3.1 Tokens medidos
| Token | Hex | % da imagem | Papel |
|---|---|---|---|
| **Tinta** | | | |
| `tinta` | `#0e0a08` | 6,9 | Contorno e hachura; preto quente de traço |
| `vazio` | `#040404` | 12,3 | Vãos (portas, janelas, buracos de telhado) e cantos de vinheta; em assets, só nos vãos |
| **Sombras** | | | |
| `sombra-ferro` | `#1c1919` | 16,4 | Ardósia, ferro; fundo de painel de UI |
| `sombra-terra` | `#2c2721` | 14,2 | Barro e madeira em sombra |
| `sombra-cinza` | `#302e2e` | 12,3 | Pedra e metal em sombra, quase neutro |
| `sombra-couro` | `#3c2c21` | 7,3 | Couro, madeira escura, pano escuro; sombra do vermelho |
| **Bases** | | | |
| `barro` | `#4c3c32` | 9,1 | Chão, reboco, madeira clara: a base do cenário |
| `pedra-umida` | `#4b4540` | 4,8 | Pedra molhada, poça, aço em sombra |
| `madeira` | `#604432` | 3,7 | Madeira e couro em base |
| `pedra` | `#69584b` | 3,6 | Pedra e reboco em base, aço médio |
| **Destaques** | | | |
| `reboco` | `#7d6c5c` | 2,4 | Aresta de pedra e madeira, reboco claro, tecido claro |
| `osso` | `#ad8d70` | 0,9 | Osso, rosto pálido, aço e pano claros |
| `aco-claro` | `#c9af98` | < 0,1 | Brilho máximo do mundo (quinas do aço, osso); mediu-se no 98º percentil de aço e osso |
| **Acentos** | | | |
| `sangue-seco` | `#69352a` | 0,4 | **Único vermelho do mundo**: manto, mancha, ferrugem. Manto medido em 3 passos: `#3b241c`, `#503026`, `#69352a` |
| `brasa` | `#ae663b` | 1,2 | Brasa e fogo fraco; fendas, olhos e boca de criatura; acento de UI |
| `laranja` | `#db7431` | 0,4 | Corpo da chama; acento de UI |
| `chama` | `#ecb165` | 0,3 | Ponta da chama; título de UI |
| `nucleo` | `#faeaaf` | 0,2 | Núcleo branco-quente: só no centro do fogo |

A coluna soma 96,5%; os 3,5% restantes são os dois tons abaixo.

**Luz pintada (referência, não é cor base).** Dois tons que a imagem tem por causa do fogo: `#7c5034` (2,3%, barro sob o fogo, S 0,58) e `#966d4e` (1,2%, pedra sob o fogo, S 0,48). Mostram o que a luz do **motor** fará com `barro` e `pedra`. **Nunca use como cor base.**

### 3.2 Como usar a paleta
- **[regra]** Mundo = terra + cinza + sangue seco. **Azul, verde e roxo vivos não existem no mundo.** Vegetação é seca e dessaturada (a imagem não tem verde; qualquer verde-musgo é extrapolação **[proposta]**, com S < 0,25).
- **[regra]** Laranja só em: fogo (efeito do motor), brasa nas criaturas, acento de UI.
- **[pendente]** Magia: a imagem-mestre só mostra magia de fogo (`laranja`, `chama`, `nucleo`). As paletas de sangue e de sombra (spritesheets das S6 e S7) ainda não existem. Até lá vale o pilar 4: pouca cor, nada de neon, nada de brilho em item.
- **[proposta] Limite de alerta de cor:** saturação mediana (HSV) ≤ 0,40 e razão R/B mediana ≤ 1,6, medidas nos pixels com V > 0,12. Pontos de referência na imagem-mestre: arquitetura sem fogo, S 0,16 a 0,19 e R/B 1,2; bonecos, S 0,28 a 0,32 e R/B 1,4 a 1,5; a imagem inteira, S 0,28 e R/B 1,39; chão a 300 a 450 px do fogo, S 0,41 e R/B 1,7; sob a bola de fogo, S 0,59 e R/B 2,5 (luz pintada). Um asset feito só de `barro` mede S 0,34 e R/B 1,52, e `madeira` e `sombra-couro` medem S 0,45 a 0,48 e R/B 1,8 a 1,9: por isso o limite é **alerta para revisão**, não reprovação automática. Acima dele, suspeite de luz pintada ou de cor viva demais. Calibrar no primeiro lote.
- **[proposta] Regra do degrau.** A imagem é de noite. O asset é pintado como se fosse de dia nublado, **um degrau acima**: a base do chão e das paredes usa os **médios** (`barro`, `pedra`), os tokens de **sombra** ficam para sombreamento de forma, frestas e vãos, e os de **luz** para arestas. O motor escurece e acende por cima. Alvo de luma média do asset: **0,22 a 0,32** (a imagem inteira: 0,18; cenário sem fogo: 0,12). Calibrar no primeiro battlemap e no primeiro boneco.
- **[proposta] Distribuição-alvo de um asset neutro:** tinta e vãos 6 a 15%; sombras 30 a 40%; médios 40 a 55%; luzes 6 a 12%; acentos < 2%. (Na imagem-mestre: 19, 50, 21, 3 e 2%.)
- **Nos prompts** vão de 6 a 10 hexadecimais (já nos templates). Os modelos tratam o código como dica, não como garantia: confira no checklist.

### 3.3 Cores de raridade (interface)
**[regra]** Estas seis **não foram medidas**: a imagem-mestre não tem verde, azul nem roxo. Foram calculadas para conviver com a paleta, com estes critérios: (a) contraste mínimo de 4,5:1 sobre o painel `sombra-ferro` (`#1c1919`), que é o fundo da UI; (b) croma (C*) entre cerca de 27 e 62, a faixa que vai do manto (C* 28) ao laranja do fogo (C* 64), para a cor aparecer na moldura sem competir com o fogo (o cinza comum, C* 7, é a exceção); (c) matiz puxado para o quente, para não "gritar" contra o marrom; (d) distância mínima entre pares (ΔE76) de 33 em visão normal. A I2 as transformou em tokens `--rarity-*` (`apps/web/src/styles/tokens.css`), sem derivar variantes, e o dono as aprovou na página do design system em 2026-12-14 (produto D26).

| Raridade | Hex | Matiz / S (HSV) | Contraste sobre `#1c1919` | Ajuste para a paleta |
|---|---|---|---|---|
| Comum (cinza) | `#9a9086` | 30° / 0,13 | 5,6:1 | Cinza quente, entre `pedra` e `osso`; é o mais neutro |
| Incomum (verde) | `#7c9a4e` | 84° / 0,49 | 5,5:1 | Verde de musgo e bile, puxado para o oliva; é o primeiro matiz "fora" do marrom |
| Raro (azul) | `#5f8fb8` | 208° / 0,48 | 5,1:1 | Azul-aço, o de menor croma entre os coloridos (C* 27) |
| Épico (roxo) | `#a278b8` | 279° / 0,35 | 4,9:1 | Ameixa machucada, dessaturada |
| Lendário (amarelo) | `#d4ae3a` | 45° / 0,73 | 8,3:1 | Ouro velho. É a raridade mais próxima do fogo (ΔE 19 da `chama`, 37 do `laranja`): a página do design system a mostra ao lado das outras cinco, e o dono aprovou sem pedir ajuste |
| Mítico (vermelho) | `#d85a5c` | 359° / 0,58 | 4,6:1 | Carmesim; ΔE 28 da `brasa`, 32 do `laranja` e 39 do `sangue-seco`. Precisa ser mais claro que o "vermelho profundo" do prompt 4 para passar em contraste |

- **[regra]** Sobre o painel mais claro da UI, `#2c2721` (`sombra-terra`), todas passam de 3,9:1 (a pior é a mítica); o mínimo para borda e componente gráfico é 3:1. O teste de tokens (`apps/web/src/styles/tokens.test.ts`) exige 4,5:1 sobre `--surface-panel` e 3:1 sobre `--surface-raised`.
- **[regra]** Sob deuteranopia, azul × roxo ficam quase iguais (ΔE76 2,7; sob protanopia, 6,6) e verde × vermelho se aproximam (deuteranopia, 5,4). Por isso a cor **nunca é o único sinal**. O segundo sinal, definido na I2 (produto D26): a raridade escrita por extenso no tooltip, de 0 (comum) a 5 (mítico) losangos no pé do slot cheio e a raridade no nome acessível do slot. Validado na página do design system com a emulação de deficiência visual do Chrome (deuteranopia, protanopia, tritanopia): raro e épico (e verde e vermelho) ficam parecidos na cor, mas distintos pelo texto e pelas marcas.
- **[regra]** Cores de texto sobre painel `#1c1919`: corpo `aco-claro` (8,4:1, `--text-body`), secundário `osso` (5,7:1, `--text-muted`), título `chama` (9,2:1, `--text-title`). `reboco` (3,5:1) e `pedra` (2,6:1) **não servem para texto**. O teste de tokens vigia os pares.

---

## 4. Luz e sombra
### 4.1 A regra
**[regra]** A arte é pintada com **luz neutra e uniforme**. Toda luz dinâmica (tochas, braseiros, magias, janelas) é do **motor**, aplicada por cima do asset em tempo real (luz 2D, paredes projetando sombra, névoa; exploração D24). Chamas, brasas e magias são sprites e efeitos do motor (stack: spritesheets, `revolt-fx`, `pixi-filters`).

**Por quê:** a luz muda a cada turno (alguém acende uma tocha, uma bola de fogo cruza o mapa, o boneco anda). Qualquer luz pintada no asset fica **errada** assim que a fonte se mexe: dupla iluminação, sombra apontando para o lado errado, brilho no lugar errado. Um boneco com sombra pintada está errado em qualquer outro ponto do mapa.

### 4.2 O que a imagem-mestre faz (e você não repete)
A imagem-mestre tem luz pintada: o fogo é a fonte e tudo em volta responde. Medido no chão (pixels com luma entre 0,12 e 0,5, abaixo de y = 650), por distância ao centro da bola de fogo:

| Distância | Saturação mediana | R/B mediana |
|---|---|---|
| até 150 px | 0,66 | 3,0 |
| 300 a 450 px | 0,41 | 1,7 |
| 450 a 800 px | 0,33 | 1,5 |
| mais de 1000 px | 0,16 | 1,2 |

- O laranja saturado do centro **não é paleta base: é luz pintada.** A paleta base é a do anel distante (S 0,16, R/B 1,2).
- As **sombras projetadas** no chão apontam para longe das fontes de fogo: são luz de evento, não um sol global. Se o fogo muda de lugar, elas estariam erradas.
- A **bola de fogo** é o ponto mais claro (luma até 0,9). Em assets, ela é efeito do motor.
- **Vinheta e noite:** os cantos e as bordas caem para quase preto. O `vazio` (12% da imagem) soma esses cantos e os vãos; em assets, só os vãos existem.

### 4.3 Na prática, para quem gera assets
**Faça**
- **[regra]** Iluminação difusa e uniforme, como céu encoberto: sem fonte dominante.
- **[regra]** Sombreamento só de **forma**: planos virados para baixo ou para a direita um passo mais escuros, arestas duras, 2 ou 3 passos de valor.
- **[proposta]** Direção implícita **fixa e fraca, do alto à esquerda**, igual em todos os assets (o prompt 4 já pede "lighting from the top-left"). Assim peças de gerações diferentes combinam.
- **[proposta]** **Oclusão de contato** discreta: uma linha escura onde duas peças se encontram (parede e chão, tábua e viga). Não é sombra projetada.
- **[proposta]** Valores um degrau acima da imagem-mestre (regra do degrau, seção 3.2).
- **[regra]** Fixtures de luz (braseiro, tocha, lanterna, vela) são pintadas **apagadas**: ferro frio, carvão escuro, pavio sem chama. A chama e o brilho laranja no chão são do motor.

**Não faça**
- Sombra projetada no chão ou em outro objeto (a do boneco inclusive: o motor desenha uma sombra de contato).
- Brilho laranja ao redor do fogo, luz de brasa no rosto ou na armadura, reflexo de chama na poça ou no aço.
- Rim light, bloom, lens flare, feixes de luz, névoa ou fumaça pintadas, vinheta, cantos escurecidos, gradiente de luz atravessando o asset.
- "Noite azulada": a imagem-mestre é quente.

**Exemplos**

| Asset | Certo | Errado |
|---|---|---|
| Braseiro | Cesta de ferro e carvão apagados | Chama, brilho no chão ao redor, brasas voando |
| Armadura | Aço em 3 passos, quinas claras em `aco-claro`, sem reflexo colorido | Borda laranja de luz, reflexo de fogo no peitoral |
| Construção (battlemap) | Duas águas de telhado com valores diferentes (a da esquerda um passo mais clara) | Sombra da parede caindo no chão ao lado |
| Poça | Forma chapada em `pedra-umida` com uma lasca de `pedra` | Reflexo de fogo ou de céu |

### 4.4 Teste da tocha
**[proposta]** Imagine mover a tocha do jogo para o lado oposto do asset. Se algo no asset ficaria errado (sombra, brilho, tom quente de um lado só), ele tem luz pintada: **refaça**.

---

## 5. Battlemap top-down
**[regra]** O mapa do produto é **visto de cima, com grid quadrado** (exploração D24, D26). A imagem-mestre é 3/4: aqui o **estilo** (tinta, paleta, materiais, desgaste) atravessa, e a **câmera** muda para 90°, sem perspectiva.

O battlemap é **enviado pelo mestre** (D26) e pode ter qualquer estilo. Esta seção vale para os mapas que **nós** geramos (o battlemap da vila da S5, mapas de exemplo) e para o mestre que quiser gerar um mapa no estilo do produto com o Template 1.

### 5.1 Tradução do 3/4 para o top-down
| Na imagem-mestre (3/4) | No battlemap (90°) |
|---|---|
| Fachada de enxaimel com porta e janelas | Some. Da construção vemos o telhado ou, em corte, a faixa de parede e o interior. Porta e janela viram **vãos na linha da parede** |
| Telhado inclinado visto de lado | **Duas águas planas** separadas por uma cumeeira de tinta grossa; telhas em fileiras desencontradas, cada uma contornada; a água da esquerda um passo mais clara; beiral como faixa mais escura com pontas de caibro |
| Telhado furado | Buraco em `vazio` com caibros quebrados em diagonal e um vislumbre do interior |
| Arco gótico da capela | Em corte, vão com ombreiras duplas (bases de coluna como círculos); a ruína vira parede de blocos com borda irregular e entulho |
| Chão em hexágonos achatados | Chão plano, sem compressão e **sem grade** |
| Carroça de lado | Caçamba retangular, duas rodas como retângulos escuros nas laterais, timão |
| Barril | Círculo com aros (anéis) e tampa com linhas de tábua |
| Cadáver sob pano | Forma alongada de pano, mancha de sangue seco |
| Braseiro e tocha | Anel de ferro com pernas e carvão apagado; tocha de parede como suporte pequeno |
| Forca | Plataforma de tábuas; viga, poste e corda como linhas |
| Cerca | Fileira de quadradinhos (postes) com um travessão |
| Mato | Leque de 3 a 6 traços de tinta |
| Poça | Forma chapada em `pedra-umida`, lasca clara em `pedra` |
| Escada de pedra | Degraus como faixas paralelas contornadas |

### 5.2 Regras
- **[regra] Sem perspectiva.** Câmera ortográfica a 90°. Nada de pontos de fuga, fachadas, lados de parede, chão comprimido. Cada objeto mostra só a face de cima.
- **[proposta] Sem grade pintada.** O grid é calibrado e desenhado pelo motor (exploração D26; S5). Se o modelo desenhar linhas, refaça.
- **[regra] Sem luz pintada** (seção 4): braseiros e tochas apagados; sem sombra projetada.
- **[regra] Contorno de tinta** como na imagem-mestre (seção 2.2). **[proposta]** Hierarquia do traço no mapa: parede (a linha mais grossa) > contorno de props e telhas > hachura e fissuras; o traço deve continuar legível a 50% de zoom.
- **[proposta] Paredes e portas inequívocas:** espessura constante, contorno nítido, porta como retângulo de madeira escura com ferragem. O mestre vai marcar paredes e portas sobre o mapa para visão e névoa (roadmap S5).
- **[regra] Sem personagens nem criaturas no mapa:** os bonecos vêm do motor.
- **[proposta] Resolução:** alvo de pelo menos **100 px por casa**. Um mapa de 24 × 14 casas pede cerca de 2400 × 1400 px (perto do tamanho da imagem-mestre). O grid é calibrado depois (S5).

### 5.3 Telhados
- **Padrão do battlemap clássico (D24):** o interior é visível de cima.
- **[pendente]** Ainda não está decidido se o telhado **some quando alguém entra** (exploração, em aberto). Se sim, cada construção precisa de **duas camadas com o mesmo contorno**: telhado e interior. Até lá, gere o interior em corte (padrão). **[proposta, a validar]** Para ter o telhado como versão separada sobre a mesma planta, peça-o na mesma conversa, depois do interior aprovado: "the same buildings with their roofs added, identical footprint and wall outlines". Duas gerações independentes não coincidem.
- **Ruína:** telhado furado em que se vê o interior é parte do estilo (a imagem-mestre faz isso em todas as construções).

### 5.4 Interiores visíveis
- **Paredes:** faixa de 0,25 a 0,5 casa. Enxaimel: viga escura nas bordas com reboco no meio. Alvenaria: blocos retangulares contornados, com falhas.
- **Piso:** tábuas paralelas com juntas de tinta e pregos, ou lajes irregulares, ou terra batida.
- **Mobília vista de cima:** mesa (retângulo com veios), cadeira (quadrado pequeno), cama (retângulo com manta e travesseiro), baú, barril (círculo), lareira (anel de pedra com cinza, **apagada**), prateleira (retângulo fino colado na parede).
- **Desgaste:** tábua quebrada, móvel caído, entulho, manchas escuras no piso.

### 5.5 Chão e vegetação
- **Chão:** barro batido (`barro`), pedras soltas, paralelepípedos irregulares com contorno grosso e junta de barro, pegadas, poças chapadas, entulho.
- **Vegetação:** seca e dessaturada. Tufos de mato em leque de traços; arbusto como aglomerado de formas arredondadas e irregulares com contorno e hachura; **árvore morta** vista de cima como esqueleto de galhos retorcidos, com poucos tufos escuros; trepadeira como linhas escuras finas sobre telhado e parede.
- **[pendente]** A imagem-mestre não tem verde. Se o mestre pedir um bosque vivo, a paleta de vegetação viva é decisão nova.

### 5.6 Escala da casa do grid
**[proposta]** O grid é calibrado depois, então a escala vai **nos objetos**, não em pixels. Em todo prompt, descreva-a assim:

| Elemento | Tamanho em casas |
|---|---|
| Humano médio (um boneco) | 1 casa |
| Porta | **1 casa de largura** |
| Janela | 1 casa (ou meia) |
| Rua ou beco | 2 a 3 casas |
| Construção pequena | 4 × 4 a 5 × 6 |
| Construção média ou taverna | 6 × 8 a 8 × 12 |
| Capela | 8 × 12 ou mais |
| Carroça | 2 × 4 |
| Mesa pequena | 1 × 2 |
| Cama | 1 × 2 |
| Barril | meia casa de diâmetro |
| Caixote | meia a 1 casa |
| Poste de cerca | espaçado a cada meia casa |
| Copa de árvore | 2 a 4 casas |

---

## 6. Personagens (bonecos por classe)
**[regra]** O boneco é **ilustração 2D no estilo da imagem-mestre**, de corpo inteiro, pintada **em partes separadas** para animação por recorte, com **2 a 3 estilos de armadura por classe**, **cor da armadura por máscara** e **arma equipada como peça separada** (personagem D5 a D7). O alvo de qualidade são os bonecos da imagem-mestre: silhueta clara, traço de tinta, materiais gastos, gesto expressivo.

### 6.1 Como exibir no mapa: pendente
**[pendente]** A forma ainda não está decidida (P35): **token** redondo com retrato, **figura vista de cima**, ou **"miniatura de papel"** (o boneco de pé sobre o mapa). Para não bloquear a arte, pinte de um jeito que sirva às três:
- **Vista frontal** do corpo inteiro, ortográfica: serve ao **loadout** (boneco de frente no centro, slots em volta) e à **miniatura de papel** (figura em pé virada para a câmera).
- **`head` legível a 64 px**: o recorte da cabeça vira o **retrato** do token redondo.
- **Fundo transparente e sem sombra:** o motor desenha base e sombra de contato.
- Se a P35 escolher a **vista de cima**, isso é arte nova, **não coberta** por esta versão; o desenho aprovado do boneco vira referência para gerá-la.

### 6.2 O que se entrega por boneco
1. **Boneco montado** de referência, em pose neutra (Template 2A).
2. **Folha de peças** com o mesmo boneco desmontado (Template 2B).
3. **Máscara de cor** das regiões tingíveis. **[pendente]** (ver 6.7).
4. **Arma** como peça separada (6.8).

Gere nesta ordem e **aprove cada etapa antes da seguinte**. O boneco montado aprovado é a referência obrigatória da folha de peças e dos estilos de armadura seguintes.

### 6.3 Pose neutra e câmera
- **[regra]** Pose neutra, fundo transparente, corpo inteiro.
- **[proposta]** De pé, **perfeitamente frontal e simétrico**, peso nos dois pés, pés levemente afastados. **Braços a cerca de 25° do tronco** (nenhum braço sobrepõe o tronco, para o recorte ficar limpo). **Mãos relaxadas e vazias** (a arma é outra peça). Cabeça nivelada, expressão neutra e severa.
- **[proposta]** Câmera na altura do peito, ortográfica: sem perspectiva, sem escorço, sem torção de corpo.
- **[proposta] Proporção:** adulto realista de cerca de **7 cabeças**, ombros largos, mãos e pés um pouco maiores, levemente grotesco, nunca fofo nem idealizado (seção 2.4).
- **[proposta]** A luz é a da seção 4: sem sombra, sem chão, sem brilho.

### 6.4 Peças
**[regra]** Peças mínimas pedidas: cabeça, tronco, braços, pernas, arma. **[proposta]** Divisão fina, para animar sem redesenhar:

| Id | Peça | Conteúdo |
|---|---|---|
| `head` | Cabeça | Cabelo, capuz ou elmo; base do pescoço pintada por baixo |
| `torso` | Tronco | Peito e abdômen, ombreiras anexadas se for o caso |
| `pelvis` | Quadril | Cintura, tassetes, saia |
| `upper_arm_l`, `upper_arm_r` | Braço superior | Com ombreira, se houver |
| `forearm_l`, `forearm_r` | Antebraço e mão | Mão em empunhadura relaxada |
| `thigh_l`, `thigh_r` | Coxa | Com coxote, se houver |
| `shin_l`, `shin_r` | Canela e pé | Com greva e bota |
| `cloak` | Capa ou manto | Peça solta, atrás do corpo, se houver |
| `cloth` | Pano solto | Tabardo, barra de robe, cinto pendente, se houver |
| `weapon_main` | Arma principal | Peça separada (6.8) |
| `weapon_off` | Item da mão livre | Escudo, aljava, tocha apagada, se houver |

- **Esquerda e direita** são do ponto de vista do personagem.
- Cada peça é pintada **completa**, inclusive a parte escondida pela sobreposição, e se estende de **10 a 15%** além do ponto de junta, para o vizinho cobrir.
- **Contorno** fechado em toda extremidade de junta (ponta reta ou arredondada).
- **Mesma escala e mesma luz** em todas as peças. Uma peça nunca toca nem sobrepõe outra na folha.
- Os ids em inglês são uma **convenção provisória** (a confirmar na S4, com o fluxo de animação: tweens em código no MVP, depois Spine).
- **[proposta] Ordem de camadas (do fundo para a frente):** `cloak`, braço de trás, perna de trás, `pelvis`, `torso`, `cloth`, `head`, perna da frente, braço da frente, `weapon_main`, `weapon_off`.

### 6.5 Estilos de armadura por classe
- **[regra]** 2 a 3 estilos por classe; a cor é trocada por máscara.
- **[proposta] Mesmo esqueleto em todos os estilos de uma classe:** mesma altura, largura de ombros e posição de cintura, cotovelos e joelhos (±3%). Assim a troca peça a peça (evolução b, personagem D7) fica possível sem redesenhar.
- **[proposta]** Ao gerar o estilo 2 ou 3, **anexe o boneco aprovado do estilo 1** como segunda referência e peça "same body proportions and joint positions, different armor".
- **[proposta]** Os estilos diferem na **silhueta**, para o jogador ver a diferença de relance: leve (tecido e couro), médio (malha e placas parciais), pesado (placas e elmo fechado).
- **Exemplos para o primeiro lote [pendente: as classes da demo saem na S3]:**

| Arquétipo da imagem-mestre | Estilos de exemplo |
|---|---|
| Guerreiro (placas, capa rasgada, maça ou espada) | 1 mercenário: gibão acolchoado e malha, elmo aberto; 2 cavaleiro: peitoral rebitado e tabardo; 3 pesado: placas completas e elmo fechado |
| Mago (robe com capuz, cajado) | 1 eremita: robe simples; 2 robe com bolsas e cordas; 3 vestes de ordem caída, rasgadas |
| Besteiro ou ladino (capuz, couro, besta) | 1 couro e capuz; 2 couro batido com gibão e aljava; 3 manto escuro com placas leves |

### 6.6 Dimensões
**[proposta]** Altura mínima do boneco montado: **1000 px** (alvo 1500). Num mapa de 100 px por casa, o boneco fica com 130 a 160 px de altura, então a arte tem folga para zoom. Se o modelo entregar menos, vale como rascunho. O **upscale** de assets finais é **[pendente]**.

### 6.7 Máscara de cor
**[regra]** A cor da armadura é trocada por máscara no shader (personagem D6). Pense nas regiões **ao pintar**:
- **Tingível principal:** capa, manto, tabardo, túnica, robe.
- **Tingível secundária:** faixa, forro do capuz, penacho, barra.
- **Não tingível:** metal (aço, ferro), couro natural, pele, cabelo, osso, madeira e **a tinta**.

**[proposta] Regras de pintura para a máscara funcionar:**
1. Cada região tingível é **um único matiz chapado**, com 3 passos de valor, **sem estampa nem bordado**. Cor-base: a família do manto da imagem-mestre (`#3b241c`, `#503026`, `#69352a`).
2. A região é uma **forma própria, separada do metal pelo contorno de tinta**, para a máscara seguir a linha.
3. **A cor tingível não pode aparecer em nenhum outro lugar do boneco** (nada de couro vermelho junto com manto vermelho): a máscara ficaria ambígua.
4. Ao trocar a cor, o shader preserva a tinta e os passos de valor, então a região **não pode ter detalhe que dependa do matiz**.

**[pendente]** O pipeline da máscara não foi validado: (a) pedir ao modelo uma "folha de máscara" (branco nas regiões tingíveis, preto no resto; instável); (b) seleção por faixa de cor numa ferramenta de edição; (c) pintura manual. Decidir no primeiro boneco. Também fica pendente se a máscara **tinge o metal** (aço escurecido × polido) ou só o tecido.

### 6.8 Arma como peça separada
- **[regra]** A arma equipada aparece na mão. Cada arma do catálogo tem **duas versões: o ícone (item) e a versão "na mão"** (peça do recorte) (personagem D7).
- **[proposta]** Versão **na mão:** arma reta, eixo **vertical, ponta para cima**, na **escala do boneco**, sem mão, fundo transparente; a empunhadura fica no terço inferior do cabo. Guarde, num arquivo de referência fora do PNG final, o ponto de empunhadura (uma cruz).
- **[proposta]** A mesma arma vira o **ícone** com a mesma história de raridade (seção 8, Template 4). A peça `weapon_main` da folha pode servir como versão "na mão".
- **[pendente]** A convenção do ponto de empunhadura é confirmada na S4.

---

## 7. Criaturas
**[regra]** Há dois caminhos (exploração D18): o **PNG enviado pelo mestre** ("miniatura viva") e as **criaturas geradas por nós**.

### 7.1 Criaturas geradas por nós
- **Referência de anatomia:** o demônio da imagem-mestre: **corcunda, membros alongados, pele de carvão rachada, mãos grandes com garras, farrapos, dentes demais**, cerca de 1,3 vez a altura de um humano. Os chifres e os espinhos são dele; cada criatura nova traz a sua própria característica, não a cópia.
- **[proposta] Regras de família** (mantêm um bestiário coerente):
  1. **Silhueta primeiro:** a criatura precisa ser reconhecível como forma preta sólida com 64 px de altura.
  2. **Pele em terra e carvão** (`sombra-ferro`, `sombra-couro`, `barro`, `pedra`); osso em `osso`; ferida em `sangue-seco`.
  3. **Acento quente mínimo** (olhos, boca ou fendas) em `brasa` ou `laranja`, pequeno, chapado e **sem brilho**; `nucleo` só no centro do olho. Criatura comum usa um só (os olhos); o demônio da imagem-mestre usa olhos e fendas.
  4. Mesmas regras de tinta, passos de valor e luz neutra (seção 4).
  5. **Anexe uma criatura já aprovada do mesmo bestiário** como segunda referência ao gerar a próxima.
  6. Dê a cada criatura uma **marca de história** (uma cicatriz, uma corda, um osso preso) para não parecerem moldes.
- **[proposta] Ficha curta antes de gerar:** nome, silhueta (1 frase), tamanho relativo a um humano de 1,8 m, pele, o acento quente, uma marca de história.
- **Formato:** PNG único em pose neutra, fundo transparente, sem chão nem sombra (Template 3). Serve aos dois casos abaixo.
- **[pendente]** A exploração D18 propõe criaturas do catálogo **em partes** (animação por recorte); o roadmap S6 e S7 fala em "4 a 6 demônios em PNG". Confirmar. Se forem em partes, use a folha de peças (Template 2B) adaptada.
- **[pendente]** O tamanho final (pequena, média, grande) vem das Regras e do mestre. A arte nasce na escala natural; o motor aplica a escala.

### 7.2 PNG enviado pelo mestre ("miniatura viva")
**[regra]** É Conteúdo da campanha e **nunca entra no repo público**. Pode vir de qualquer fonte e estilo, inclusive de livros (exploração D18), então **não dá para impor o estilo**.

- **[proposta] Para funcionar bem:** corpo inteiro, de pé, de frente ou 3/4, fundo transparente, sem chão nem sombra, pelo menos 512 px de altura. A remoção automática de fundo é **[pendente]** (exploração, em aberto).
- **[proposta] "Tratamento de token"** (proposta provisória da exploração D18, **a confirmar**): uma passada uniforme do motor para imagens de estilos diferentes parecerem do mesmo mundo. O **alvo visual** é:
  - **contorno** de tinta (`#0e0a08`) ao redor da borda do PNG, com cerca de 1,2% da altura (mínimo 2 px);
  - **sombra** de contato suave e neutra, desenhada pelo motor;
  - **correção de cor** em direção à paleta: saturação máxima de 0,45 fora de acentos de fogo, pretos levantados até `tinta`, luzes limitadas a `aco-claro`;
  - **base** sob a criatura: **[pendente]** (depende da P35).
- Um mestre que gera a criatura com IA pode usar o **Template 3**, anexando a imagem-mestre: o resultado já entra no estilo.

---

## 8. Itens e ícones
> **[pendente de validação]** até o dono rodar o **prompt 4 novo** (ícones de raridade, v2, em `docs/arte/moodboard-v0-prontos.md`) com a imagem-mestre anexada. Tudo abaixo vem das decisões e desse prompt; vira regra depois que o resultado for aprovado.

### 8.1 Princípios
- **[regra]** Itens **realistas, low fantasy** (domínio D18). Uma espada encantada existe; uma espada de lava, não. Magia, quando há, é **sutil e inquietante**.
- **[regra]** A **raridade aparece na arte** pela **qualidade do trabalho, pelo material, pela idade e pela história** do item (domínio D18).
- **[regra]** A **cor de raridade** (D17) fica **só na interface**: nome do item, borda do slot, tooltip. Nunca pinte a cor da raridade no objeto (o incomum não é "verde", o raro não é "azul"; nem fita, nem gema colorida "de propósito"). Gemas são gastas e opacas; não acendem.
- **[proposta]** O ícone é entregue **sem moldura**: o slot e o anel de raridade são componentes de UI (o `ItemSlot` da I2, produto D26). Segue proposta até a S4: o prompt 01 da I2 (ícones de raridade) foi descartado e nenhum ícone de item foi gerado. O prompt 4 desenha uma moldura de ferro com linha colorida **só para testar** se a raridade se lê; em produção, não.
- **[regra]** Cada item fica a critério criativo do modelo dentro do padrão (exploração D15): descreva o item em 1 a 2 linhas e deixe a escada de raridade decidir o resto.

### 8.2 Escada de raridade
**[pendente]** Escada do prompt 4 (espada longa de uma mão), generalizada. Qualidade do ofício, material, ornamento, idade e cuidado; o sinal inquietante só nos dois últimos níveis.

| Raridade | Espada (prompt 4) | Poção (exemplo proposto) |
|---|---|---|
| Comum | Ferro simples, gume lascado, manchas de ferrugem, cabo de madeira com corda | Frasco de barro ou vidro turvo, rolha de cortiça, cera borrada |
| Incomum | Aço bem forjado, gume limpo, cabo de couro, guarda simples | Vidro soprado liso e transparente, rolha selada com cera |
| Raro | Obra de mestre ferreiro, canal fino, gravação sutil na guarda, pomo de qualidade | Vidro bem soprado, gargalo longo, selo de cera inteiro, cordão de couro |
| Épico | Lâmina de nobre antigo, incrustação de prata, inscrição no canal, pomo com gema gasta, marcas de idade e cuidado | Cristal lapidado, tampa de prata, monograma gasto |
| Lendário | Relíquia de ordem sagrada caída, inscrições de oração, pano de relíquia no cabo; a inscrição tem um brilho pálido quase invisível | Ampola de estanho de ordem caída, selo da ordem, brilho quase invisível no líquido |
| Mítico | Artefato amaldiçoado: lâmina enegrecida, cabo de osso amarelado, sangue seco que nunca saiu, um fiapo de sombra no gume. Perturbador, não vistoso | Ampola de osso ou vidro enegrecido, cera preta, líquido escuro e viscoso, um fiapo de sombra |

**Sinais de magia permitidos:** brilho pálido quase invisível numa inscrição; fiapo de sombra no gume; gema gasta. **Proibidos:** lava, fogo, chama, lâmina brilhando, neon, cristais, brilhos, partículas, formas fantasiosas exageradas.

### 8.3 Especificação do ícone
- **[proposta]** Tela quadrada (1:1), de preferência 512 px ou mais; exibida de 48 a 96 px. Item **centralizado, inteiro, com cerca de 10% de margem**, fundo transparente, **sem moldura, sem texto**.
- **[proposta]** Item na **diagonal, ponta para cima à direita**; itens compactos de frente. Mesma orientação em todos os itens da mesma família.
- **[regra]** Luz fraca do alto à esquerda, só para modelar a forma (prompt 4); sem sombra projetada.
- **[proposta]** **Legibilidade pequena:** contorno claro que sobrevive a 64 px; 2 a 3 tons por material; no máximo 3 a 4 detalhes pequenos; a silhueta identifica o tipo do item.
- **[proposta]** O item precisa **separar do slot escuro** (`sombra-ferro`): nunca o item inteiro em tons de sombra; use pelo menos 2 passos de luz.
- **Ícones de poder, efeito e status (hotbar, barra de efeitos):** mesma linguagem de tinta; fogo, sangue e sombra entram como **acento pequeno** na paleta de fogo ou de sangue. **[pendente]** O prompt 7 mostra os primeiros; efeitos são fora do escopo da v1.

---

## 9. Interface (HUD)
> **[regra]** Validada pela I2 em 2026-12-14. O HUD de referência (prompt 02 da I2, `docs/arte/prompts-i2/02-hud-sessao.md`, gerado no Gemini em 2026-12-13, no lugar do prompt 7b do moodboard) e o lote de peças (prompts 03 a 16) passaram no checklist da seção 12, e o dono aprovou em produção a página do design system e a tela inicial (produto D24 a D29). Seguem **[pendente]** só as peças que a I2 não entregou (9.3). A direção vem do produto D10 e D11.

### 9.1 Linguagem de materiais
**[regra]** Pegada **"inferno forjado"** (M1; produto D11): esqueleto de RPG clássico (hotbar, tooltips, painel de personagem, inventário) com pele dark fantasy "demoníaca".
- **Moldura:** ferro enegrecido forjado, rebites, **cantos em garra**.
- **Painel:** couro rachado escuro ou ferro escuro.
- **Runas** gravadas no metal, com **brilho de brasa**, pequeno e raro.
- **Acentos:** vermelho infernal e laranja queimado (`brasa`, `laranja`), em filetes finos.
- **Tipografia (prompt 7):** display com inspiração blackletter para títulos, serifa limpa e legível para estatísticas. **[regra]** Escolhidas pelo dono entre 6 candidatas OFL (produto D23, D24): **Pirata One** nos títulos (só títulos curtos, a partir de `--text-lg`, nunca em texto corrido, sempre em peso 400 e sem negrito sintético) e **Crimson Pro** nos textos, rótulos e números (`lining-nums tabular-nums`). Empacotadas pelo `@fontsource`, sem chamada a terceiros.
- **Não confirmado** (produto D11): pergaminho em telas de leitura e osso para corrupção. Fora desta versão.

### 9.2 Legibilidade primeiro
- **[regra]** Texto com contraste mínimo de **4,5:1** sobre o painel (vigiado por `tokens.test.ts`); fundo de painel `sombra-ferro` (`#1c1919`) ou `sombra-terra` (`#2c2721`). Cores de texto na seção 3.3.
- **[regra]** Cor de raridade só no nome (do item e do tooltip) e no anel do slot; a moldura de ferro e a faixa do tooltip não mudam de cor (produto D26).
- **[regra]** **Brilho** na UI: só em **runas e estados ativos**, de `brasa` até `laranja`, com raio pequeno (`--glow-active`). Nunca `nucleo`, nunca neon.
- **[regra]** Miolo das molduras **vazio e limpo**: o texto e o ícone entram depois, pelo código (o pipeline achata o miolo de cada peça).

### 9.3 Componentes (da I2) × material
**[regra]** Material por componente, **validado na I2** nos componentes entregues (coluna "I2", código em `apps/web/src/components/ui/`, todos na página `/design-system`); o que a I2 não entregou segue **[pendente]**:

| Componente | Material e forma | Estados | I2 |
|---|---|---|---|
| Moldura de janela | Ferro enegrecido, rebites, cantos em garra | normal | feito (`Frame`) |
| Painel | Couro rachado ou ferro escuro, miolo limpo | normal | feito (`Panel`, com véu escuro sobre o couro) |
| Botão | Placa de ferro com borda gasta; runa em brasa só no estado ativo | normal, hover, pressionado, desabilitado | feito (`Button`; as runas acendem no hover) |
| Tooltip de item | Painel escuro com faixa de título; nome na cor da raridade | normal | feito (`Tooltip`; faixa de ferro, só o nome colorido) |
| Slot de item | Moldura de ferro quadrada; anel interno na cor da raridade (UI) e marcas de raridade | vazio, cheio, selecionado | feito (`ItemSlot`) |
| Hotbar (prompt 7: 10 slots) | Faixa de ferro com slots quadrados e um orbe redondo em cada ponta | normal, selecionado | **[pendente]** (fora da I2) |
| Barra e orbe de vida | Moldura de ferro; vermelho profundo para vida (`#b23a30`); segundo recurso em verde doentio (`#5f7d38`) (prompt 7) | cheio, baixo, vazio | feito (`Bar`, `Orb`) |
| Ordem de turno e party frame | Faixa estreita de retratos pequenos em molduras de ferro; party frame com retrato, barra de vida e ícones de efeito com contador de turnos (prompt 7) | normal, ativo | **[pendente]** (fora da I2) |
| Dado d20 do pedido de rolagem | Dado grande no centro da tela; o brilho dele é efeito do motor, não arte da peça (prompt 7) | rolando, resultado | **[pendente]** (fora da I2) |
| Notificação, modal, campo de formulário | Mesma linguagem, mais discreta | normal, foco, erro | feito (`Notification`, `Modal`, `TextField`) |

### 9.4 Formato de entrega
**[regra]** (validado na I2) Uma peça por vez, **frontal, simétrica, ortográfica**, sem perspectiva, sem sombra externa; **fatiável em 9 partes** (cantos distintos, bordas retas que esticam, centro vazio); sem texto, letras, números ou ícones dentro (Template 5).

---

## 10. O que evitar
Lista objetiva. Qualquer item abaixo reprova o asset.

| Categoria | Evite |
|---|---|
| **Estilo** | Chibi ou proporção fofa (cabeça grande, olhos grandes); anime ou mangá; pixel art e ícone vetorial chapado de app; low-poly; render 3D, plástico, resina; fotorrealismo; pintura digital polida com gradiente liso (airbrush, pele de plástico); "high fantasy heroico" (armadura dourada impecável, pose de pôster, céu limpo) |
| **Cor e luz** | Saturação de desenho animado; azul, verde e roxo vivos no mundo; neon, glow, bloom, lens flare, feixes de luz; **lava, fogo ou chama em item comum**; **partículas e faíscas em tudo**; luz pintada (sombra projetada, brilho laranja no chão, rim light, vinheta); noite azulada |
| **Forma** | Simetria perfeita e arestas limpas (sem desgaste); formas fantasiosas exageradas (espada do tamanho do corpo, espinhos absurdos); cristais; gema que acende |
| **Câmera e formato** | Hexágonos e câmera 3/4 em battlemap (revogados, D24); perspectiva, fachada e ponto de fuga no battlemap; grade pintada no battlemap; torção de corpo e escorço na folha de peças |
| **Tom** | Gore explícito (a imagem-mestre sugere, não mostra vísceras); cenário limpo e arrumado; "fofo" de qualquer tipo |
| **Técnica** | Texto, letras, runas legíveis, logotipo, marca d'água, assinatura; UI dentro da cena; halo, franja de chroma key ou xadrez falso no recorte; cor de raridade ou moldura pintada no ícone; sombra e chão no PNG de boneco, criatura ou item |
| **Prompt** | **Citar jogos, estúdios ou artistas pelo nome.** Descreva as características (traço, paleta, luz, proporção) |

---

## 11. Template de prompt
Os templates estão em **inglês** (os modelos seguem melhor) e **podem ser colados direto no Gemini ou no ChatGPT**.

**Antes de colar**
1. Abra uma **conversa nova**.
2. **Anexe `docs/arte/moodboard/v1-cena-gemini.png`** (a imagem-mestre). Para boneco em outro estilo de armadura, folha de peças ou criatura de um bestiário já aprovado, anexe **também** o asset aprovado como **segunda imagem**.
3. Preencha os `[COLCHETES]` e apague as opções que não usa.
4. Gere de 3 a 4 variações, **rode nos dois modelos** quando a decisão for importante, e confira no checklist (seção 12). Descarte as que copiarem a composição, a grade hexagonal ou a luz da imagem-mestre.
5. Aprovado? Guarde o prompt, o modelo e a data junto do asset **[regra]** (`provenance.json`, exploração D31) e anexe o asset aprovado como referência 2 no próximo da série.

**Dicas de operação [proposta, a validar no primeiro lote]**
- Se o modelo puxar a câmera 3/4, a grade hexagonal ou o brilho do fogo da imagem-mestre, repita a frase "Do NOT copy" e acrescente "strictly top-down" ou "no glow".
- Se não houver fundo transparente de verdade (xadrez falso, fundo cinza), peça de novo com "flat solid pure magenta #FF00FF background" e recorte depois. A ferramenta de recorte e de limpeza de franja e halo é o `tools/art/build_ui_assets.py` (exploração D31).
- Para a mesma classe ou bestiário, mantenha a conversa aberta e peça variações dentro dela.
- **Nunca cite jogos, estúdios ou artistas pelo nome.** Os templates não citam; mantenha assim ao editar.

> O **Template 5** (peça de UI) foi rodado na I2, nos prompts 05 a 14 de `docs/arte/prompts-i2/`, e validado: as peças passaram no checklist e estão em produção. Os outros templates (1 a 4) ainda **não foram rodados**. São a v1: rode, avalie com o checklist e ajuste a bíblia onde falharem.

### Template 1 · Battlemap top-down
**Preencha:** o lugar e o conteúdo; interior em corte (o padrão, D24) ou exterior com telhado; o tamanho em casas; o chão e os detalhes; o formato. **Anexe:** imagem-mestre.

```
Use the attached image ONLY as the style reference. Copy its hand-painted look: heavy warm-black ink outlines of varied thickness, flat muted earth colors with hard-edged shading in 2 or 3 value steps, dry-brush texture, short hatching strokes for deep shadow, worn and weathered materials, grim low fantasy mood. Do NOT copy its camera angle, composition, characters, buildings, fire or its hexagonal grid.

Create a 2D tabletop battlemap of: [PLACE AND CONTENTS, e.g. a muddy village square, three ruined timber-frame houses, a collapsed stone chapel with a worn stairway, a gallows platform, a broken cart, barrels and crates, rubble, dead grass].
Camera: strictly top-down, 90 degrees straight down, orthographic, like a classic battlemap. No perspective, no vanishing points, no tilt. Never show the sides of walls or building facades: only roof tops, wall tops and floors, all drawn flat.
Buildings: [INTERIOR (default): roofs removed, thick wall tops seen from above, doorways and window gaps, plank or flagstone floors, furniture seen from above] or [EXTERIOR: every building keeps its roof, painted shingle by shingle with ink outlines, a few roofs broken open showing rafters and dark gaps].
Scale: made for a square grid of about [24 x 14] squares, but do NOT draw any grid, lines, rulers or numbers. One square is the space of one human. Every door is exactly one square wide, streets are 2 to 3 squares wide, a small house is about 5 x 5 squares, a barrel is about half a square, a cart is about 2 x 4 squares.
Ground: trampled mud, irregular cobblestones with ink outlines, shallow puddles drawn as flat shapes with a pale sliver of reflection, sparse dry grass tufts drawn with a few ink strokes, scattered debris. Vegetation is dead or dry and desaturated.
Light fixtures: braziers, torches and lanterns are drawn UNLIT (cold black iron, dark coals): no flames, no glow. The game engine adds fire and light later.
Walls and doors must be crisp and unambiguous (constant thickness, clear outline) so they can be traced for line of sight.
Lighting: flat, neutral, even ambient light, like an overcast dusk, mid-key exposure and clearly lighter than the reference image (which is a night scene). Only form shading on the objects themselves, with a weak light from the top-left. NO cast shadows on the ground or on other objects, NO glow, NO light pools, NO rim light, NO bloom, NO vignette, NO dark corners: dynamic lighting is added later by the game engine.
Palette: muted, warm, desaturated. Ink #0e0a08; shadows #1c1919, #2c2721, #3c2c21; mid tones #4c3c32, #4b4540, #604432, #69584b; lights #7d6c5c, #ad8d70; dried-blood red #69352a as the only red. No bright blue, green or purple.
Format: [16:9] image, highest resolution possible. No text, no UI, no logos, no watermark, no characters or creatures, no grid.
Avoid: perspective, isometric or 3/4 view, hexagons, photorealism, smooth airbrushed gradients, neon or magical glow, saturated cartoon colors, low-poly or glossy 3D render look, clean or heroic high-fantasy vibe.
```

### Template 2A · Boneco montado (referência)
**Preencha:** classe; porte; estilo de armadura. **Anexe:** imagem-mestre (para o estilo 2 ou 3 da mesma classe, anexe também o boneco aprovado do estilo 1).

```
Use the attached image ONLY as the style reference. Copy its hand-painted look: heavy warm-black ink outlines of varied thickness, flat muted earth colors with hard-edged shading in 2 or 3 value steps, dry-brush texture, worn and weathered materials, grim low fantasy mood, and the expressive, slightly grotesque proportions of its characters. Do NOT copy its camera angle, composition, poses, hexagonal grid or fire. [If a second image of an approved character is attached: keep the SAME body proportions and joint positions as that character, but with different armor.]

Create a full-body character design of: [CLASS, e.g. mercenary warrior], [BUILD, e.g. adult human, scarred, broad-shouldered], wearing [ARMOR STYLE, e.g. riveted breastplate over mail, leather straps, a tattered cloak and tabard].
Pose: neutral standing pose, perfectly frontal and symmetrical, weight even on both feet, feet slightly apart, arms hanging about 25 degrees away from the torso so no arm overlaps the torso, hands relaxed and EMPTY (the weapon is drawn separately), head level, grim neutral expression.
Camera: front view at chest height, orthographic, no perspective, no foreshortening, no body twist.
Proportions: realistic adult, about 7 heads tall, broad shoulders, slightly oversized hands and feet, weathered and slightly grotesque; never cute, never idealized.
Color regions for recoloring: the cloak and tabard cloth is ONE flat dried-blood red-brown (#69352a, with darker and lighter steps of the same hue), clearly separated from the armor by ink outlines, with no patterns or embroidery. Metal, leather, skin and wood keep their own colors. Do not use the cloth color anywhere else on the figure.
Lighting: flat, neutral, even ambient light, mid-key exposure. Only form shading on the figure itself, with a weak light from the top-left. NO cast shadow, NO ground, NO glow, NO rim light.
Palette: muted, warm, desaturated. Ink #0e0a08; steel from #5a4f47 to #c9af98; leather and wood #3c2c21 to #604432; pale skin #b8a898. No bright blue, green or purple.
Background: transparent (PNG with alpha channel). If transparency is not possible, a flat solid pure magenta #FF00FF background with no gradient and no shadow.
Format: 1:1 square image, the whole figure visible and about 85% of the image height, highest resolution possible. No text, no UI, no logos, no watermark.
Avoid: chibi or cute proportions, anime style, low-poly or glossy 3D render look, photorealism, smooth airbrushed gradients, neon or magical glow, saturated cartoon colors, heroic clean high-fantasy look, shiny gold armor.
```

### Template 2B · Boneco em partes (folha de peças)
**Preencha:** a arma e o item da mão livre; apague as peças que o boneco não tem. **Anexe, nesta ordem:** 1) imagem-mestre; 2) o boneco montado aprovado (2A).

```
Use the FIRST attached image ONLY as the style reference: copy its hand-painted look (heavy warm-black ink outlines of varied thickness, flat muted earth colors with hard-edged shading, worn materials). Use the SECOND attached image as the exact character model: same design, proportions, colors and ink line weight.

Redraw this exact character as a sheet of SEPARATE cut-out pieces for 2D puppet animation. Paint every piece complete, including the parts that are normally hidden by overlap (the end of the upper arm under the shoulder, the top of the thigh under the hip, the base of the neck, the back of the cloak).
Pieces: 1 head (with hair, hood or helmet); 2 torso; 3 pelvis and waist; 4 and 5 upper arms (left and right); 6 and 7 forearms with hands (left and right, relaxed open grip); 8 and 9 thighs (left and right); 10 and 11 shins with feet (left and right); 12 cloak or cape; 13 any loose cloth such as a tabard or robe hem; and, as separate pieces, 14 the main weapon [WEAPON, e.g. longsword] standing straight up with its tip pointing up, and 15 the off-hand item [OFF-HAND ITEM, e.g. round shield] seen from the front. [Delete the pieces this character does not have.]
Layout: every piece upright, in the same orientation as in the approved figure and at EXACTLY the same scale, placed in a loose grid with at least 5% empty space between pieces. No piece overlaps another, no assembled figure, no labels, no arrows.
Joints: every end that connects to another piece keeps a closed ink outline (a clean rounded or straight cut) and continues about 10 to 15 percent further, so the neighboring piece can cover it.
Color regions: the recolorable cloth is the same single flat red-brown as in the model, with no patterns; keep it identical on every piece.
Lighting: identical on all pieces: flat, neutral, even ambient light, with a weak light from the top-left for form only. NO cast shadows, NO glow, NO rim light.
Background: transparent (PNG with alpha channel). If transparency is not possible, a flat solid pure magenta #FF00FF background with no gradient and no shadow.
Format: [16:9 or 4:3] image, highest resolution possible. No text, no UI, no logos, no watermark.
Avoid: an assembled figure, overlapping pieces, changing the design, proportions or colors of the model, chibi or cute proportions, anime style, low-poly or glossy 3D render look, neon or magical glow, saturated cartoon colors.
```

### Template 3 · Criatura
**Preencha:** a criatura; o tamanho relativo a um humano; a postura. **Anexe:** imagem-mestre (e, opcional, uma criatura já aprovada do mesmo bestiário).

```
Use the FIRST attached image ONLY as the style reference. Copy its hand-painted look: heavy warm-black ink outlines of varied thickness, flat muted earth colors with hard-edged shading in 2 or 3 value steps, dry-brush texture, worn materials, grim low fantasy mood. Its demon is your anatomy reference: hulking, hunched, elongated limbs, cracked charcoal skin, oversized clawed hands, tattered rags. Do NOT copy its camera angle, composition, hexagonal grid or fire. [OPTIONAL, if a second image is attached: use the SECOND image as an approved creature of the same bestiary, with the same skin palette, line weight and level of detail.]

Create a full-body creature: [CREATURE, e.g. a gaunt plague ghoul: hairless, jaw too wide, ribs showing, long dragging arms ending in cracked claws, a frayed rope belt]. Size: about [1.3] times the height of a 1.8 m human, [hunched].
Pose: standing idle, menacing but neutral, slight three-quarter view toward the viewer, both feet and all limbs fully visible and not hidden, mouth closed or slightly open.
Camera: eye level, orthographic, no perspective distortion.
Design rules: slightly grotesque, elongated anatomy; one strong readable silhouette (it must still be recognizable as a solid black shape 64 px tall); warm accents kept minimal and only on the eyes, mouth or small cracks, in dull ember orange (#db7431), tiny, flat and without glow.
Lighting: flat, neutral, even ambient light, mid-key exposure. Only form shading on the creature itself, with a weak light from the top-left. NO cast shadow, NO ground, NO glow, NO rim light.
Palette: muted, warm, desaturated. Ink #0e0a08; skin #1c1919, #3c2c21, #4c3c32, #69584b; bone #ad8d70; dried-blood red #69352a for wounds. No bright blue, green or purple.
Background: transparent (PNG with alpha channel). If transparency is not possible, a flat solid pure magenta #FF00FF background with no gradient and no shadow.
Format: 1:1 square image, the creature about 85% of the image height, highest resolution possible. No text, no UI, no logos, no watermark.
Avoid: cute or chibi proportions, anime style, low-poly or glossy 3D render look, photorealism, exposed viscera, flames, glowing skin, neon, sparkles and particles, heroic clean high-fantasy look.
```

### Template 4 · Item ou ícone
**Preencha:** o item (1 a 2 linhas); a raridade em termos de ofício, material, idade e história (use a escada da seção 8.2). **Anexe:** imagem-mestre. **Pendente de validação** (seção 8).

```
Use the attached image ONLY as the style reference. Copy its hand-painted look: heavy warm-black ink outlines of varied thickness, flat muted earth colors with hard-edged shading in 2 or 3 value steps, short hatching strokes, worn and weathered materials, grim low fantasy mood. Do NOT copy its camera angle, composition, characters, hexagonal grid or fire.

Create ONE inventory icon of: [ITEM, e.g. a one-handed longsword].
Workmanship and history (this is what shows its rarity, NOT magic): [e.g. common: plain chipped iron, rust spots, simple wooden grip wrapped in cord].
Rules: a grounded, realistic low fantasy object. Rarity shows only through quality of work, materials, age, wear and history. Magic, if any, is subtle and unsettling (for example a barely visible pale shimmer in an inscription, or a faint wisp of shadow on the edge), never flashy. Gems are worn and dull; they do not glow.
View: side view, the item placed diagonally with its tip toward the upper right, centered, fully visible with about 10% empty margin, nothing cropped.
Detail: a clear ink outline that stays readable at 64 px, 2 or 3 flat tones per material, a few fine hatching strokes, no more than 3 or 4 small details.
Lighting: soft, even, with a weak light from the top-left only to model the form. NO cast shadow, NO glow, NO reflections of fire.
Palette: muted, warm, desaturated. Ink #0e0a08; iron and steel #4b4540 to #c9af98; wood and leather #3c2c21 to #604432; dried-blood red #69352a only as an old stain. No bright blue, green or purple; worn gems are dull, dark and opaque.
Background: transparent (PNG with alpha channel). If transparency is not possible, a flat solid pure magenta #FF00FF background with no gradient and no shadow. No frame, no border, no inventory slot, no text: the game interface draws the frame and the rarity color.
Format: 1:1 square image, highest resolution possible.
Avoid: lava, fire, flames, glowing blades, neon, crystals, sparkles, particles, oversized or exaggerated fantasy shapes, cartoonish game-like look, colored frames, text.
```

### Template 5 · Peça de UI
**Preencha:** a peça; o interior (transparente ou escuro); o formato. **Anexe:** imagem-mestre e, nas peças da mesma série, o HUD aprovado (`docs/arte/i2/ui-hud-v2.jpeg`, fora do git) como segunda imagem. **Validado na I2** (seção 9).

```
Use the attached image ONLY as the style reference for the hand-painted rendering: heavy warm-black ink outlines of varied thickness, flat muted colors with hard-edged shading, worn and weathered materials, grim mood. Do NOT copy its scene, camera angle, characters or hexagonal grid.

Create ONE user-interface asset for an original 2D dark fantasy tactical RPG: [PIECE, e.g. an empty square item slot frame, or a wide horizontal health bar frame, or a round resource orb frame, or a rectangular button in its normal state, or a tooltip panel frame with a header band, or a window frame with a title bar].
Material: blackened forged iron with rivets and claw-like corners, panels of cracked dark leather, runes engraved in the metal with a faint dull ember glow (small, rare, never neon). Hellfire red and burnt orange (#ae663b, #db7431) only as thin accents. Everything worn, scratched and aged.
View: flat, perfectly frontal, orthographic, straight and symmetrical. No perspective, no 3D render, no drop shadow, no outer glow.
Construction: designed to be sliced into 9 parts: distinct corner ornaments, plain straight edges that can be stretched, and an empty center. The inside is [fully transparent / flat dark #1c1919] so text and icons can be placed there later.
Readability first: strong contrast between the frame and the inside, a clean silhouette, no visual noise in the center.
Palette: ink #0e0a08; iron #1c1919, #2c2721, #4b4540; worn edge highlights #7d6c5c and #c9af98; leather #3c2c21 and #4c3c32.
Background: transparent (PNG with alpha channel). If transparency is not possible, a flat solid pure magenta #FF00FF background with no gradient and no shadow.
Format: [1:1 for square pieces, 16:9 for wide pieces] image, highest resolution possible. No text, no letters, no numbers, no icons inside, no logos, no watermark.
Avoid: glossy plastic or metallic 3D bevel look, neon, bright saturated colors, cartoon style, clean modern app UI, rounded friendly shapes, real game logos.
```

---

## 12. Checklist de aprovação de um asset novo
Um asset só entra se passar em todos os itens aplicáveis. Quem aprova é o dono.

1. **Mesma mão.** Lado a lado com a imagem-mestre, na mesma altura de tela, parece do mesmo autor: contorno, textura, desgaste.
2. **Traço.** Contorno de tinta quente quase preta (perto de `#0e0a08`), de espessura variável (mais grosso na silhueta e no lado de sombra, fino no interior), visível a 100%; sem contorno colorido nem fio uniforme de vetor.
3. **Paleta (mensurável).** Cores dentro da tabela da seção 3; nenhum azul, verde ou roxo vivo no mundo; vermelho só `sangue-seco`; laranja só no fogo e em acentos. **Alerta se a saturação mediana passar de 0,40 ou a R/B mediana de 1,6** (script abaixo; é alerta, não reprovação automática: veja 3.2).
4. **Luz (mensurável).** Passa no teste da tocha (4.4): sem sombra projetada, sem brilho de fogo, sem rim light, sem vinheta; sombreamento só de forma, em 2 ou 3 passos. **Luma média entre 0,22 e 0,32** (alvo inicial, regra do degrau; calibrar no primeiro lote).
5. **Câmera e escala, por tipo.** Battlemap: 90° ortográfico, sem fachada, **sem grade**, porta com 1 casa. Boneco: frontal ortográfico, pose neutra, cerca de 7 cabeças. Item: sem moldura, na diagonal, margem de cerca de 10%. Peça de UI: frontal, simétrica.
6. **Fundo e recorte** (boneco, criatura, item, UI). Alfa limpo, sem halo, franja nem xadrez falso; os quatro cantos transparentes; sem chão e sem sombra no PNG.
7. **Leitura pequena.** A silhueta (boneco, criatura, item) se identifica a 64 px de altura; o item se separa do slot escuro `#1c1919`.
8. **Sem proibidos.** Nenhum item da seção 10: nada de texto, logotipo, marca d'água, neon, lava, partículas, chibi, grade, cor de raridade.
9. **Regra do tipo.** Boneco: peças completas e separadas, sem sobreposição, mesma escala e luz, regiões tingíveis chapadas e separadas. Criatura: acento quente mínimo, chapado e sem brilho. Item: raridade pelo ofício, material, idade e história. UI: miolo vazio, sem texto, fatiável em 9.
10. **Coerência de série.** Ao lado de 2 assets já aprovados da mesma categoria, parece do mesmo lote (mesmo traço, mesma exposição).

**Medição rápida (opcional).** Para os itens 3, 4 e 6. Rode `python -I medir_asset.py asset.png` (salve o trecho fora do repo ou num scratchpad; não faz parte do repo).

```python
import sys
import numpy as np
from PIL import Image

a = np.asarray(Image.open(sys.argv[1]).convert("RGBA")).astype(np.float32) / 255
rgb, alpha = a[..., :3], a[..., 3]
px = rgb[alpha > 0.5]                                   # so pixels opacos
mx, mn = px.max(1), px.min(1)
sat = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1e-6), 0)
luma = 0.299 * px[:, 0] + 0.587 * px[:, 1] + 0.114 * px[:, 2]
vis = mx > 0.12
print("luma media:", round(float(luma.mean()), 3), "(alvo 0.22 a 0.32)")
print("saturacao mediana:", round(float(np.median(sat[vis])), 3), "(alerta acima de 0.40)")
print("R/B mediana:", round(float(np.median(px[vis, 0] / np.maximum(px[vis, 2], 1e-3))), 2), "(alerta acima de 1.6)")
print("cantos transparentes:", all(alpha[y, x] == 0 for y in (0, -1) for x in (0, -1)))
```

O trecho foi testado: na imagem-mestre dá luma 0,181, saturação 0,28 e R/B 1,39 (os cantos saem `False`, porque ela é opaca); num disco opaco de `barro` sobre fundo transparente, 0,25, 0,34 e 1,52, com os cantos `True`.

---

## 13. Pendências
**Depende do prompt 4 (ícones v2; na I2, `docs/arte/prompts-i2/01-icones-raridade.md`)**
- O dono descartou o prompt 01 na I2: estas pendências passam para a S4 (ícones de itens da demo).
- Validar a escada de raridade (8.2), a orientação diagonal e a legibilidade a 64 px.
- Confirmar o ícone **sem moldura** em produção (a moldura do prompt 4 é só teste).
- Conferir se a arma "na mão" (peça) e o ícone ficam coerentes.

**Depende do prompt 7b (HUD; na I2, `docs/arte/prompts-i2/02-hud-sessao.md`)**
- ~~Validar a linguagem de materiais, o nível de brilho das runas e a fatiabilidade em 9 partes (seção 9).~~ Feito na I2 (produto D24, D25).
- ~~Escolher as fontes (blackletter para título, serifa para estatística) na I2.~~ Feito: Pirata One e Crimson Pro (produto D23).
- Decidir o uso de pergaminho e osso (produto D11: não confirmado). Segue aberto.

**Depende da P35 (como o boneco aparece no mapa)**
- Token redondo, figura de cima ou miniatura de papel: define a vista dos bonecos (6.1), a base e a sombra da criatura (7.2) e se o `head` vira retrato.
- Se escolherem a vista de cima, há arte nova a gerar (não coberta nesta versão).

**Outras decisões abertas que afetam a arte**
- O telhado some quando alguém entra? Define se cada construção precisa de camada de telhado e de interior (5.3).
- Criaturas do catálogo em partes ou em PNG único (7.1); o "tratamento de token" do mestre (7.2) está **a confirmar**.
- Quais são as 3 a 4 classes da demo e quantos estilos cada uma tem (S3 e S4); se ancestralidade muda o boneco (personagem, em aberto); se rosto e cabelo voltam como variação (personagem D3, suspensa).
- Se a máscara tinge o metal ou só o tecido (6.7).
- ~~Cores de raridade finais, segundo sinal para daltônicos e tokens de UI (I2).~~ Feito na I2 (produto D24, D26).
- ~~Logo, tipografia, voz e manual da marca (I2).~~ Logo, tipografia e voz foram feitos na I2 (produto D24, D27); do manual da marca falta só o significado e a origem do nome. Camadas de verdade da tela inicial (S1; a I2 usou uma imagem única); efeitos de magia, ícones de efeitos e spritesheets (S6 e S7): **fora da v1**, ainda sem diretriz validada.

**Calibragens e técnica ainda não validadas**
- Exposição dos assets (regra do degrau, luma 0,22 a 0,32), limites de alerta de cor (saturação 0,40 e R/B 1,6) e luz de forma fixa do alto à esquerda: calibrar no primeiro battlemap e no primeiro boneco.
- Resolução dos assets (100 px por casa; boneco de 1000 a 1500 px) e **upscale** das saídas dos modelos.
- Como obter **alfa limpo** (resolvido para as peças de UI pelo pipeline, exploração D31) e **máscaras** (6.7) das saídas dos modelos (dicas da seção 11).
- ~~Convenção de pasta e nomes, proveniência (prompt, modelo, data) e onde ficam os assets aprovados (repo × bucket).~~ Feito na I2: `apps/web/src/assets/` e `provenance.json` (exploração D30, D31). Os termos de uso das imagens geradas foram liberados para o repo público (exploração D29).
- Vegetação viva (a imagem-mestre não tem verde); "sem grade pintada" (5.2) depende de confirmar na S5.

**Lote de validação sugerido (v1.1).** Transforma as propostas em regras: (1) prompt 4; (2) prompt 7b; (3) um battlemap exterior e um interior (Template 1); (4) uma classe: boneco montado em 2 estilos e a folha de peças (Templates 2A e 2B); (5) uma criatura (Template 3); (6) três ícones (Template 4); (7) duas peças de UI (Template 5). Critério: passar no checklist. Onde falhar, ajuste a bíblia. **Feito na I2:** (2), com o HUD (prompt 02 da I2), e (7), com as peças de UI (prompts 05 a 14). **Descartado:** (1). **Falta:** (3) a (6).

---

## Anexo A · Onde olhar na imagem-mestre
Coordenadas em px, `(x0, y0)` a `(x1, y1)`, na imagem de 2576 × 1449.

| O que | Região | O que estudar |
|---|---|---|
| Cavaleiro (placas, maça) | (690, 530) a (880, 815) | Contorno em metal, rebites, 3 tons de aço, ombreiras |
| Mago encapuzado | (880, 490) a (1070, 750) | Tecido rasgado, rosto de caveira, cajado, silhueta cônica |
| Besteiro | (520, 640) a (740, 880) | Couro e pano gastos, besta, aljava, silhueta diagonal |
| Guerreiro de capa vermelha | (700, 815) a (1010, 1115) | Pose ampla, capa rasgada, malha pontilhada, rosto de poucos traços |
| Demônio | (1380, 490) a (1680, 850) | Anatomia alongada, pele rachada, olhos de brasa, garras |
| Capela em ruínas | (1520, 40) a (2150, 700) | Pedra em blocos, arcos, hachura vertical nos vãos, trepadeira seca |
| Construção de enxaimel | (0, 0) a (560, 660) | Madeira, reboco, telhas, porta com ferragens, barril, vassoura |
| Casas do topo e telhado furado | (560, 0) a (1320, 420) | Telhas e caibros expostos, baú, tocha |
| Carroça e telhado do canto | (0, 1000) a (850, 1449) | Madeira velha, rodas com aro de ferro, mato |
| Cadáveres e cerca | (1350, 1050) a (2250, 1449) | Panos manchados, osso, sangue seco, estacas |
| Forca e plataforma | (2050, 560) a (2576, 1200) | Tábuas, corda, madeira podre, panos |
| Chão | (1100, 950) a (1750, 1330) | Paralelepípedos contornados, poça, barro, mato |
| Braseiro | (1290, 470) a (1400, 600) | Cesta de ferro (na imagem acesa; nos assets, apagada) |
| Bola de fogo | (1030, 740) a (1330, 960) | O ponto mais claro; efeito do motor |

## Anexo B · Como a paleta foi medida
Python 3.13, Pillow 12 (`python -I`), numpy, scipy (rótulos de conectividade) e scikit-learn (k-means). Os scripts foram temporários e **não estão no repo**; os passos abaixo bastam para refazer a medição se a imagem-mestre mudar.

1. **Leitura.** O PNG é indexado (256 cores). As 256 cores nativas e a contagem de pixels de cada uma foram lidas com `Image.getcolors()` e convertidas para CIELAB (D65). O limite de 256 cores é do arquivo, não do estilo; os assets finais não precisam ser indexados.
2. **Verificação cruzada.** `Image.quantize(16)` por MEDIANCUT (tudo escuro, perde o fogo), MAXCOVERAGE e FASTOCTREE (pegam o fogo, mas superestimam o preto) e k-means ponderado em Lab com k = 12 e 16. Nenhum serve sozinho, porque o fogo ocupa só 2% dos pixels.
3. **Estratos.** Por luma (BT.601): tinta (< 0,06), sombras (0,06 a 0,22), médios (0,22 a 0,40), luzes (≥ 0,40) e fogo (matiz 5° a 58° com S ≥ 0,55 e V ≥ 0,60, ou V ≥ 0,85). K-means ponderado em Lab em cada estrato, com k = 2, 4, 5, 3 e 4.
4. **Luz pintada.** Fontes de fogo localizadas pelos pixels mais claros: bola de fogo (1196, 810), braseiros (1349, 538) e (1926, 820), tocha (1239, 146). Saturação e R/B por anel de distância; a "área sem luz pintada" (mais de 800 px da bola de fogo, 350 px dos braseiros, 250 px da tocha) cobre 44% da imagem e serviu para marcar `#7c5034` e `#966d4e` como luz pintada.
5. **Acentos por máscara.** Manto: caixa (700, 840) a (920, 1030), matiz ≤ 18° ou ≥ 345° e S > 0,4, k-means com k = 3. Sangue seco dos cadáveres (`#442821`, `#68352d`) confirma a família. `aco-claro` (`#c9af98`) e o pálido dos rostos encapuzados (`#b8a898`): 98º percentil de luma em amostras de aço e de osso.
6. **Verificação.** Cada pixel foi atribuído ao token mais próximo em Lab. Com os 18 tokens e os 2 tons de luz pintada: ΔE76 médio 2,8; 92,6% a ΔE ≤ 6; 98,5% a ≤ 10; 99,8% a ≤ 15. Só com os 18 tokens: 3,0; 90,6%; 96,5%; 99,8%. A coluna "% da imagem" da seção 3.1 vem da atribuição com os 20.
7. **Traço.** Máscara das duas cores mais escuras (luma < 0,06); para cada pixel de tinta, o menor comprimento de corrida horizontal e vertical; massas maiores que 14 px descartadas; mediana e percentis por região.
8. **Proporções.** Lidas em recortes ampliados com uma grade de coordenadas sobreposta (erro de poucos pixels); alturas arredondadas. A relação de cabeças e o "20% maiores" das mãos são estimativas visuais.
9. **Cores de raridade (não medidas).** Calculadas em LCh e ajustadas para contraste mínimo de 4,5:1 (WCAG) sobre `#1c1919`; separação entre pares por ΔE76; simulação de protanopia, deuteranopia e tritanopia (matrizes de Machado 2009).
10. **Limites.** Uma única imagem, gerada por modelo (sem garantia de repetição); luz pintada do fogo contamina as cores perto dele; ΔE76 é uma métrica simples; as faixas de exposição e distribuição para assets são propostas, não medidas.
