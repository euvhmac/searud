# Grill: exploração (mapa, hexes, locais, assets, animação)
Atualizado em: 2026-12-13

## Contexto
Como os jogadores exploram o mundo que o mestre montou. A referência é Baldur's Gate (forma do sistema), com uma pegada de hexes "meio Civilization". O combate vem em seguida, em um registro próprio.

## Decisões
- **D1** · **O mapa é grande** (o mestre faz upload em JSON e o sistema renderiza com as estruturas), **arrastável**, com névoa: os jogadores não veem todos os hexes · firme
- **D2** · **Estruturas visíveis no mapa:** dá para ver o que é um prédio, um muro, uma casa de vila · firme
- **D3** · **O mestre edita hexes depois de renderizar** (as nuances de cada hex), sem precisar refazer o JSON · firme
- **D4** · **Hexes interativos configurados pelo mestre:** ex.: o jogador clica numa casa e, se o mestre configurou, precisa fazer uma jogada para interagir · firme
- **D5** · **Bonecos animados:** ver os personagens andando, soltando magia e lutando · firme (técnica em aberto)
- **D6** · **Grande acervo 2D pré-pronto** (muro, terreno, prédio, casa de vila, armas, poderes, itens, poções…). **Tudo gerado por nós (agentes)**, nada de packs de terceiros. É foco do projeto · firme
- **D7** · **Tudo é configurado pelo mestre, e a execução é automática.** Ex.: o mestre configurou que o hex da casa exige um teste de arrombamento com Agilidade; quando o jogador clica em "abrir", o teste rola sozinho do jeito configurado · firme
- **D8** · **Interior procedural.** Se o mestre não fizer upload do JSON do interior, o sistema gera sozinho a partir do tipo de estrutura (casa, prédio…), com variáveis: tamanho (de X a Y hexes), chance de mob (%), mobs permitidos (lista explícita ou por tipo, ex.: "só demônios" → todas as criaturas do tipo demônio), posição aleatória do mob (na porta ou mais para dentro) e sem aggro automático de cara. Vários tipos de ambiente · firme
- **D9** · **Hierarquia região → local (sub-mapa)** com escalas diferentes · firme
- **D10** · **Cada jogador anda com o próprio boneco**, também na região. Ficar junto ou se separar é decisão do grupo no roleplay; o sistema não impõe · firme
- **D11** · **Animação:** começar no nível 2 (sprites com ciclos: andar, atacar, conjurar, levar dano, morrer), com plano de evoluir para o nível 3 (paper doll: equipamento aparece no boneco) · firme
- **D12** · As ideias 1–8 do brainstorm de exploração foram aceitas: névoa por visão (explorado × visível), hex em camadas (terreno com custo, estrutura, interação, nota secreta), tipos de interação, transição animada para o local, saque animado, tempo de viagem + encontros aleatórios, marcador do jogador, editor do mestre com export para JSON · firme

- **D13** · **Imagens são geradas por outros modelos** que o usuário já tem (Gemini, ChatGPT/Codex, agentes no Antigravity). O papel do Claude é escrever a direção de arte e os prompts; o usuário dispara os agentes lá · firme (substitui a P18)

- **D14** · **Câmera 3/4 inclinada, como em Civilization VI** (P23 b): vê o telhado e a fachada, bonecos de corpo inteiro, hexes regulares · firme
- **D15** · **Processo de geração:** uma lista de coisas a gerar + um documento geral de direção de arte. Cada item (a foice mítica, a espada tal) fica a critério criativo do modelo, desde que siga o padrão visual do sistema, para nada destoar · firme

## Pesquisa: modelos 3D livres (2026-12-12)
O usuário pediu para procurar modelos 3D open source (reabre parcialmente a D6 "nada de packs"). Achados com licença **CC0** (uso comercial e repo público, sem atribuição obrigatória; confirmar no LICENSE.txt de cada download):
- **KayKit (Kay Lousberg):** Medieval Hexagon Pack (200+ tiles, construções e props hexagonais), Adventurers (personagens rigados e animados), Skeletons, Character Animations. É uma família inteira no mesmo estilo
- **Quaternius:** Universal Animation Library 1 e 2 (120+ e 130+ animações num rig humanoide universal), Ultimate Monsters (50 monstros animados), LowPoly Animated Monsters. Não foi confirmado nenhum demônio
- **Kenney:** Hexagon Kit (70+ modelos, glTF, tiles de caminho e rio) e Fantasy Town Kit (160+ peças)
- **Poly Pizza:** agregador; licença **por modelo** (muito CC-BY, que exige atribuição)
- Estilo: todos são **low-poly estilizados e "fofos"**, mais perto de WoW cartunesco do que do sombrio de Warhammer/BG3. Iluminação e pós-processamento escurecem o clima, mas as proporções continuam de brinquedo. Misturar famílias diferentes quebra a consistência

- **D16** · **Direção visual: dark fantasy / low fantasy, pesada.** O low-poly estilizado dos packs CC0 (KayKit, Quaternius, Kenney) **não serve como estilo final** (P25) · firme

- **D17** · **Foco em 2D** (direção B: 2D pintado dark fantasy). O 3D sai de cena para mapa, cenário e criaturas; o spike com pipeline 3D e os packs CC0 3D ficam descartados. Exceção em discussão: personagens dos jogadores em 3D (ver `.specs/personagem/grill.md`) · firme
- **D18** · **Criaturas do mestre via upload de PNG.** O mestre pode subir a imagem da criatura que criou, inclusive imagens que ele já tem (ex.: dos livros de Demon Lord e outros). Essas imagens são Conteúdo da campanha e nunca entram no repo público · firme
- Proposta do Claude (provisória): **dois níveis de animação.** Catálogo do sistema (personagens dos jogadores e criaturas nossas) = pinturas em partes com animação por recorte, prontas para paper doll. PNG enviado pelo mestre = "miniatura viva" com animação procedural automática (desliza, inclina, pulsa, treme ao levar dano) + efeitos. Um "tratamento de token" uniforme (base, sombra, contorno, correção de cor da campanha) faz imagens de estilos diferentes parecerem do mesmo mundo

- **D19** · **Referências visuais: Darkest Dungeon + Warhammer** (P26). Decadência, loucura, sujeira medieval, demônios. Próximo passo: moodboard em `docs/arte/moodboard-v0.md`, rodado no Gemini/ChatGPT · firme

## Referência: lofi-lobby (2026-12-12)
O usuário trouxe https://github.com/YudiG12/lofi-lobby (outra proposta: uma cidade lo-fi para conversar) pelo **visual do mundo**: "2D e 3D da forma que a gente pensou". O que é, tecnicamente:
- **HD-2D:** cidade 3D (three.js) vista de cima em 3/4 + personagens **2D (sprites) como planos iluminados** dentro da cena. Os sprites recebem luz e **projetam sombra real** de cada poste (ADR 003)
- **Truque da profundidade dos pés** (ADR 003): o sprite inteiro usa a profundidade dos pés, para não ser cortado pela parede de trás
- **Transparência em volta do próprio personagem** (ADR 027): o que está na frente dele fica meio transparente num círculo; em câmera 3/4, casas escondem personagens
- **Presets de qualidade gráfica** (ADR 020): sombras, efeitos de luz, chuva, resolução, limite de 30 fps; só no cliente
- **Cenas × estado global** (ADR 016): por cena, quem você vê, chat local e assentos; global, contas, amigos, moderação. É a mesma questão da "conformidade de estado por jogador"
- Clique no chão → anda desviando de obstáculos; ciclo dia/noite; chuva
- Processo: ADRs, PRD, spec, AGENTS.md, CLAUDE.md, CONTRIBUTING, template de PR, CI, revisão de PR por IA
- ⚠️ Os assets dele incluem material de Pokémon (cidade e sprites): **não reutilizar nenhum asset**. O código é MIT (estudar e reaproveitar técnicas é ok, mantendo o aviso de licença se copiar código)

- **D20** · **Mapa em HD-2D** (P29 a; revisa a D17): terreno hexagonal em 3D (geometria gerada por código + texturas pintadas pelos modelos de imagem), **prédios em 3D estático**, personagens, criaturas e PNGs do mestre como **sprites 2D iluminados**, com luz e sombra reais (tochas, bola de fogo). Objetos pequenos (barris, cercas, lápides) podem ser fachadas pintadas · firme
- **D21** · **Herdar do lofi-lobby** as técnicas e práticas listadas acima: profundidade dos pés, transparência em volta do personagem, presets de qualidade gráfica, cenas × estado global, clique para andar, clima, e o processo (ADRs, PRD, spec, AGENTS.md/CLAUDE.md, template de PR, CI, revisão por IA) · firme

- **D22** · **Interiores gerados ficam salvos:** entrar de novo é a mesma casa, e todos os interiores já gerados são guardados · firme

- **D23** · **Direção visual aprovada: variação 1 "tinta gótica"** (`docs/arte/moodboard/v1-cena-gemini.png`). "Se a gente conseguir replicar essa imagem a nível de software, é sensacional, é exatamente o que eu pensei." Dark fantasy / low fantasy pesado ("pegada Dark Souls") com um **toque cartunesco que dá muita vibe de RPG**: contorno de tinta grosso, materiais gastos, câmera 3/4, hex legível, bonecos com silhueta clara. Essa imagem é a **imagem-mestre** de estilo · firme

- **D24** · **Mudança por feedback de mestre (2026-12-12): mapa top-down com grid quadrado**, no formato de battlemap clássico (interiores visíveis de cima). **Revoga a D14** (câmera 3/4) e **o hexágono** em tudo (D1, D8, D10, D12 e os "hexes" do texto passam a ser casas quadradas). **A D20 (HD-2D) fica em revisão:** em top-down, a luz e a visão podem ser 2D, com paredes projetando sombra (estilo Foundry). A D23 (imagem-mestre) vale como **estilo** (traço de tinta, dark fantasy, toque cartunesco), não mais como formato de câmera · firme

- **D25** · **Revisão da D7/D8 por feedback de mestre** (ver `.specs/mestre/grill.md`, F1): portas e interiores **não precisam ser configurados um a um**. Qualquer porta pode gerar um interior na hora, e o conteúdo vem de uma **tabela de encontro** (por tipo de lugar, região ou sessão), não de uma porcentagem presa à porta. Configurar uma porta específica continua possível, mas é exceção. **O que aparece dentro é decisão do mestre** (mestre D6): o sistema sugere a partir da tabela e o mestre aplica, rola de novo ou ignora · firme

- **D26** · **O mapa é uma imagem** (mestre D17): battlemap enviado pelo mestre + grid calibrado + régua + névoa + bonecos. **Estacionados** (não descartados): mapa montado por peças, HD-2D (D20), interiores procedurais (D8, D22, D25), editor de casas. Encontros por localidade (mestre D8) continuam valendo: a localidade passa a ser uma área marcada sobre a imagem · firme
- **D27** · **Bíblia de arte v1 aprovada** (2026-12-13; fecha a I1): `docs/arte/biblia-v1.md` vale como base de toda a arte. O que está marcado como `[proposta]` ou `[pendente]` vira regra quando o lote de validação (seção 13) passar no checklist · decisão do dono · firme
- **D28** · **As imagens geradas pelo dono ficam no repo público** (2026-12-13): logo, molduras, texturas e fundos são criações do projeto, versionadas com o código, otimizadas (WebP) e com proveniência registrada (prompt, modelo, data). Assets de terceiros continuam fora do repo (produto D17) As saídas brutas ficam em `docs/arte/i2/` (ignorada pelo git); as otimizadas vão para a pasta que a spec da I2 definir. **Antes do primeiro commit de imagem**, conferir os termos de uso do Gemini e do ChatGPT para imagens geradas (ver Em aberto) · decisão do dono · firme
- **D29** · **Termos de uso das imagens geradas: liberado publicar no repo público** (2026-12-13; fecha o item do "Em aberto", o item (c) da fundação D27 e o R17(c) da S0). Os termos do Google dizem que o Google não reivindica a propriedade do conteúdo gerado, que pode gerar conteúdo semelhante para outras pessoas e que o uso é responsabilidade de quem gera. Vale para o lote da I2 e para a imagem-mestre `v1-cena-gemini.png`. Lote da I2 aprovado no checklist da bíblia (seção 12), com a emenda do couro e as franjas corrigidas no pipeline; o prompt 01 (ícones de raridade) foi descartado pelo dono. Proveniência: Gemini, 2026-12-13, para todas as imagens do lote · decisão do dono · firme

## Em aberto
- ~~**Termos de uso das imagens geradas** (Gemini, ChatGPT) para o repo público: verificar antes do primeiro commit de imagem (D28; fundação D27, item c).~~ · resolvido pela D29
- Como os personagens aparecem no mapa top-down: token redondo com retrato, figura vista de cima ou "miniatura de papel" (o boneco de corpo inteiro da imagem-mestre de pé sobre o mapa)?
- Diagonais no grid quadrado: custam 1 casa ou alternam 1-2? (ajuste das Regras)
- Telhados: somem quando alguém entra no prédio (interior visível só para quem está dentro)?
- Upload de mapas prontos (Dungeondraft, Inkarnate, artistas de battlemap) e import do Universal VTT voltam a fazer muito sentido
- Prova de replicação: recortar a cena em assets (chão, casa, capela, guerreiro, demônio) gerados no mesmo estilo e montar em HD-2D com luz do motor, para comparar lado a lado com a imagem-mestre
- O mestre pode pré-gerar, espiar e editar um interior antes dos jogadores entrarem? (fica para a fase do mestre)
- Remoção automática do fundo do PNG enviado (biblioteca a verificar: licença e peso)
- Proposta dos dois níveis de animação (catálogo por recorte × PNG do mestre como "miniatura viva") + tratamento de token: confirmar
- Loot procedural (chance de baú, itens por raridade) no mesmo esquema dos mobs?
- **Conformidade de estado por jogador** (deixar para depois, mas não esquecer): cada jogador só recebe atualizações do mapa onde está; ao entrar em outro mapa, carrega o estado atual dele (os bonecos já estão lá e aparecem quando a névoa do personagem chegar perto). Fluido, sem atraso, tudo atualizado para todos

## Estacionamento (ideias para depois)
- Tempo de viagem a partir da distância em hexes + encontros aleatórios por tipo de terreno (tabela do mestre) · sugestão do Claude
- Jogador marca um hex ("vamos para cá") como sugestão; o mestre decide · sugestão do Claude
- Saque: o item "voa" do baú para a bolsa com animação · sugestão do Claude
- Transição mapa → local com zoom animado na estrutura · sugestão do Claude
- Editor do mestre: pintar terreno, arrastar estruturas da biblioteca e exportar de volta para JSON · sugestão do Claude
- Paper doll: o equipamento do loadout aparece no boneco do mapa · sugestão do Claude
- Clima e hora do dia (iluminação global) · sugestão do Claude, escala

## Fora de escopo
