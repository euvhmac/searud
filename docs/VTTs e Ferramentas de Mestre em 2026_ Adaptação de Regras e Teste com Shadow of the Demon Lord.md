# VTTs e ferramentas de mestre em dez/2026: o básico, os diferenciais e as lacunas, com foco em adaptação de regras e teste com Shadow of the Demon Lord

**Resposta curta:** nenhum VTT resolve bem a adaptação de regras. Falta um jeito de modelar um sistema, ou uma regra da casa, sem programar, com automação de verdade e sem quebrar a cada atualização. O "tabuleiro" (mapas, tokens, névoa, dados, fichas) já é commodity. Para um VTT novo voltado ao seu grupo de SotDL, a aposta certa é um motor de regras bom, não gráficos melhores.

## TL;DR

- **O básico está resolvido e não diferencia ninguém.** Mapas, tokens, fog of war, iluminação dinâmica, dados, fichas, rastreador de iniciativa e handouts existem em quase todos. Nem o Foundry v14 (abril de 2026) mudou isso: o grande recurso novo dele são os Scene Levels, ou seja, ainda é inovação de tabuleiro. Para SotDL, Foundry (sistema `demonlord`), Fantasy Grounds (ruleset oficial) e Roll20 (sheet da comunidade) já tratam boons/banes e turnos rápidos/lentos. Nenhum deles serve de base para criar *outro* sistema com facilidade.
- **A adaptação de regras se divide em quatro modelos, e nenhum é bom ao mesmo tempo para quem não programa e para quem quer automação profunda.** Os quatro são: (a) construtores sem código, como o Custom System Builder do Foundry ou Simple Worldbuilding; (b) builder visual com JavaScript (Let's Role); (c) SDK/código completo (sistemas Foundry em JS, Roll20 Beacon SDK); e (d) herança de rulesets em Lua/XML (CoreRPG do Fantasy Grounds). As maiores reclamações vêm da fragilidade desse código. Módulos quebram a cada versão do Foundry, e scripts do Roll20 quebraram com Jumpgate e com as fichas Beacon.
- **Recomendação de MVP:** dá para fazer em Python/FastAPI um VTT 2D enxuto (mapa, tokens, fog manual, chat/log de rolagens, journal com visibilidade por jogador) apoiado em três peças diferenciadas. A primeira é um motor de dados com modificadores declarativos; boons/banes são o primeiro teste. A segunda são fichas e regras definidas como dados versionados, com camadas de "regras da casa" sobre o sistema base, à moda do CoreRPG. A terceira é um rastreador de combate com fases configuráveis (rápido/lento). Iluminação dinâmica, 3D, áudio posicional, voz e IA ficam para depois. Voz, deixe com o Discord.

## 1. Panorama e status atual

| Ferramenta | Plataforma | Preço atual (fonte, data) | Foco principal | Agnosticismo de sistema |
|---|---|---|---|---|
| **Foundry VTT** | Servidor próprio (Node/Electron) ou host terceirizado; jogadores no navegador | Licença única de US$ 50 por mestre; hospedagem à parte\[1\]\[2\] | Tático + automação profunda via sistemas/módulos | **Alto**: núcleo agnóstico; sistemas são pacotes. Na própria estatística do Foundry, "Simple Worldbuilding System" é o 6º sistema mais jogado e "Custom System Builder" o 10º\[3\] |
| **Roll20** | Navegador (Jumpgate) | Free (sem iluminação dinâmica, 100 MB); Plus US$ 5,99/mês (iluminação dinâmica, 4 GB); Pro US$ 10,99/mês (Mod API)\[4\] | Mercado de massa, conteúdo oficial, D&D | **Médio-alto**: centenas de sheets da comunidade; API só no Pro |
| **Fantasy Grounds (VTT, ex-Unity)** | Desktop (Win/Mac/Linux, Steam) | **Gratuito desde nov/2025** (anunciado na FG Con 2025); conteúdo e rulesets comerciais pagos\[5\] | Automação de regras com conteúdo licenciado | **Alto, mas técnico**: CoreRPG + rulesets em camadas (Lua/XML) |
| **Owlbear Rodeo 2.x** | Navegador | Nestling grátis (200 MB, 2 salas); Fledgling US$ 3,99/mês; Bestling US$ 7,99/mês\[6\] | Minimalismo: mapa, token, link | **Total, por omissão**: não tem regras; tudo via extensões\[6\] |
| **Alchemy RPG** | Navegador + app desktop | Tier grátis; Alchemy Unlimited US$ 8/mês ou US$ 88/ano (FAQ do Kickstarter da Alchemy, 2023; preço atual não verificado) | Cinematografia, teatro da mente, streaming | **Médio**: muitos sistemas licenciados; "sem código" segundo usuários |
| **TaleSpire** | Desktop 3D (Steam, Win/macOS), Early Access | Compra única de US$ 24,99 no Steam (preço de lançamento anunciado pela Bouncyrock) | Imersão 3D com miniaturas e cenários montáveis | **Baixo**: "Customizable Rule System" ainda está como *planejado* no roadmap\[7\] |
| **Quest Portal** | Navegador + mobile (iOS/Android) | Core US$ 2,99/mês ou US$ 29,99 único; Pro US$ 9,99/mês ou US$ 89,99/ano (IA)\[8\] | Story-driven, mobile, IA de apoio ao mestre\[9\] | **Médio**: vários sistemas; foco em fichas |
| **Let's Role** | Navegador + mobile | "Play Pass": Basic grátis (125 MB); Explorer €2/mês, Traveler €5/mês, Adventurer €9/mês; "todas as funcionalidades" grátis\[10\] | Fichas e sistemas criados pela comunidade | **Alto**: System Builder visual + JavaScript\[11\] |
| **Shard Tabletop** | Navegador | Free; Adventurer US$ 2,99/mês; Gamemaster US$ 5,99/mês; GM Pro US$ 9,99/mês\[12\] | D&D 5E / Tales of the Valiant | **Baixo**: só família 5E, mas com as ferramentas de edição dos próprios devs\[13\] |
| **World Anvil** | Navegador | Freeman grátis (conteúdo público); Master US$ 7/mês; Grandmaster US$ 12/mês (com IA); Sage US$ 34/mês\[14\] | Worldbuilding e wiki de campanha | Statblocks de "100+ sistemas"; integração com Foundry\[15\] |
| **Kanka** | Navegador | Grátis com entradas e campanhas ilimitadas; Owlbear US$ 4,99, Wyvern US$ 9,99, Elemental US$ 24,99\[16\] | Wiki de campanha/lore | Agnóstico (não tem regras); código "source-available"; oferece acesso a servidor MCP\[17\] |
| **Syrinscape** | Apps + Web Player | SuperSyrin US$ 12,99/mês ou SoundSets avulsos\[18\] | Áudio ambiente e trilha | N/A; integra com Foundry e Fantasy Grounds\[19\] |

**Mudanças de status relevantes (fato documentado):**
- **Foundry:** v13 estável trouxe a reformulação de UI (ApplicationV2), medição ao arrastar token e tipos de movimento (andar, voar, escalar...), que "game systems will leverage... to adapt them to their own particular game rules".\[20\]\[21\] A v14 estável saiu em 1º de abril de 2026 com Scene Levels (o antigo módulo Levels entrou no núcleo).\[22\]\[23\] A versão estável atual é a v14.364 (junho de 2026).\[24\] Os Measured Templates foram eliminados e substituídos por Template Regions, e as Active Effects foram reformuladas.\[25\]
- **Roll20:** desde novembro de 2025, Jumpgate é a única forma de criar jogos novos. As fichas Beacon SDK são a nova infraestrutura.\[26\] A Roll20 comprou a Demiplane em junho de 2024 e integrou as fichas Demiplane ao Jumpgate em alpha público (fevereiro de 2025).\[27\]\[28\]
- **Fantasy Grounds:** virou gratuito. Nas palavras de Doug Davison, presidente da SmiteWorks: "By removing the license barrier, we're making Fantasy Grounds more accessible".\[5\]\[29\]
- **Owlbear Rodeo:** a 2.3 trouxe o motor de dynamic fog na GPU (Warp Core) e uma extensão oficial gratuita, a Dynamic Fog.\[30\] A 2.4 (maio de 2026) trouxe detecção automática de fog para assinantes.\[31\]
- **Alchemy:** está ativo, com releases semanais. A v1.43 (outubro de 2026) lista "Lumen opens to every GM", pins de mapa e dados espaciais com som. A v1.44 trouxe streaming para Twitch e a v1.45, para YouTube "for every GM", além de reações com emoji.\[32\] Fechou em 2026 licenças como Blades in the Dark e Vampire: The Masquerade V5.\[33\]\[34\] Atraso em entregas a parceiros é fato registrado: a editora de Root escreveu "Alchemy is behind schedule right now" em junho de 2026.\[35\]
- **Quest Portal:** está ativo e reestruturou os planos (Core/Pro). O antigo tier grátis acabou, dando lugar a 30 dias de teste.\[9\]\[36\]\[37\] No Google Play, tem 3,4 estrelas em 221 avaliações.\[38\]
- **TaleSpire:** ainda está em Early Access, com patches em 2026 (desempenho em fevereiro, áudio dos "Symbiotes" em novembro), integração com TitanCraft e localização em andamento.\[39\]\[40\]\[41\]\[42\]

## 2. Matriz de features × ferramentas

Legenda: ✅ nativo · 🧩 via módulo/extensão · ◐ parcial/limitado · ❌ ausente. É uma avaliação consolidada a partir de documentação e reviews; células sem fonte direta refletem o consenso das fontes consultadas.

### Lente 1: jogadores e imersão

| Feature | Foundry | Roll20 | FG | Owlbear | Alchemy | TaleSpire | Quest Portal | Let's Role | Shard |
|---|---|---|---|---|---|---|---|---|---|
| Mapas/tokens/grid | ✅ | ✅ | ✅ | ✅ | ◐ (tático fraco) | ✅ 3D | ✅ | ✅ | ✅ |
| Iluminação dinâmica/visão | ✅ | ✅ (pago) | ✅ | 🧩 (Dynamic Fog oficial) | ❌ | ◐ (linha de visão do grupo) | ◐ | ◐ | ◐ |
| Fog of war | ✅ | ✅ | ✅ | ✅ | ❌ no modo tático | ◐ | ✅ | ✅ | ✅ |
| Multinível/elevação | ✅ (v14) | ◐ | ◐ | ❌ | ❌ | ✅ 3D | ❌ | ❌ | ❌ |
| Dados 3D/animados | 🧩 (Dice So Nice) | ✅ | ✅ | 🧩 (Dice oficial) | ✅ (Spatial Dice) | ✅ | ✅ | ✅ | ✅ |
| Fichas interativas | ✅ (por sistema) | ✅ | ✅ | 🧩 | ✅ | ❌ | ✅ | ✅ | ✅ (5E) |
| Áudio ambiente | ✅ (playlists) | ✅ (jukebox) | ◐ | 🧩 | ✅ (trilha por cena) | ✅ | ◐ | ◐ | ◐ |
| Áudio posicional | ✅ (sons no mapa) | ❌ | ❌ | 🧩 (Murmur) | ❌ | ◐ | ❌ | ❌ | ❌ |
| Cenas cinematográficas | 🧩 | ❌ | ❌ | 🧩 (Owlbear Cinematic) | ✅ (motion overlays) | ◐ (modo cinematográfico) | ◐ | ❌ | ❌ |
| Voz/vídeo embutidos | ✅ (A/V WebRTC) | ✅ | ❌ | 🧩 (Sending) | ❌ | ❌ | ◐ | ❌ | ❌ |
| Streaming/espectador | 🧩 | ◐ | ❌ | ❌ | ✅ (Twitch/YouTube) | ◐ | ❌ | ❌ | ❌ |
| Mobile | ◐ (navegador) | ◐ | ❌ | ✅ | ◐ | ❌ | ✅ (app) | ✅ (app) | ✅ (responsivo) |

### Lente 2: ferramentas do mestre

| Feature | Foundry | Roll20 | FG | Owlbear | Alchemy | TaleSpire | Quest Portal | Let's Role | Shard |
|---|---|---|---|---|---|---|---|---|---|
| Journal/handouts com permissão por jogador | ✅ | ✅ | ✅ | 🧩 | ✅ | ❌ | ✅ | ✅ | ✅ |
| Compêndios | ✅ | ✅ | ✅ (forte) | ❌ | ✅ | ❌ | ✅ | ◐ | ✅ |
| Construtor de encontros | ◐/🧩 | ◐ | ✅ | ❌ | ◐ | ❌ | ◐ | ❌ | ✅ |
| Combate/iniciativa | ✅ | ✅ | ✅ | 🧩 | ◐ | ◐ | ✅ | ◐ | ✅ |
| Automação de regras | ✅ (sistema/módulos) | ◐ (API no Pro) | ✅ | 🧩 | ◐ | ❌ | ◐ | ◐ (JS) | ✅ (5E) |
| Macros | ✅ (JS) | ✅ | ✅ | 🧩 (Owlbear Codeo) | ❌ | ❌ | ❌ | ◐ | ◐ |
| Gestão de lore/campanha | ◐ (journals) | ◐ | ✅ | ❌ | ✅ ("universes") | ❌ | ✅ | ◐ | ✅ |
| Calendário | 🧩 (Simple Calendar) | ❌ | ✅ | ❌ | ❌ | ❌ | ◐ | ❌ | ❌ |
| IA (geração, regras, resumo/transcrição) | 🧩 (comunidade) | ❌ | ❌ | 🧩 | ? ("Lumen", sem doc confirmada) | ❌ | ✅ (Pro) | ❌ | ❌ |

**Ferramentas de apoio:** o **World Anvil** tem templates de artigo, mapas, linhas do tempo, árvores genealógicas, statblocks, assistente de IA no Grandmaster,\[43\]\[44\] API e integração com Foundry.\[15\]\[45\] O **Kanka** tem, segundo a própria página de recursos, "about 20 different categories" de entidades, menções `@`, mapas, calendários, permissões de jogador, exportação total e servidor MCP; não tem IA nem transcrição. O **Syrinscape** tem Web Player que transmite áudio para os jogadores em qualquer VTT e integração profunda com Foundry (o módulo oficial foi testado na v13 em 2025) e com Fantasy Grounds.\[19\]\[46\]

### Lente 3: adaptação de regras (prioritária)

| Critério | Foundry | Roll20 | FG | Owlbear | Alchemy | TaleSpire | Quest Portal | Let's Role | Shard |
|---|---|---|---|---|---|---|---|---|---|
| Ficha sem código | 🧩 (Custom System Builder, Simple Worldbuilding) | ❌ (HTML/CSS) | ◐ (MoreCore/CoreRPG) | ❌ | ◐ | ❌ | ◐ | ✅ (visual) | ◐ (editores de conteúdo 5E) |
| Fórmulas/expressões de dados | ✅ | ✅ | ✅ | 🧩 | ◐ | ◐ | ◐ | ✅ | ✅ |
| Scripting/SDK | ✅ JS (API completa) | ✅ sheet workers + Mod API (Pro) + Beacon SDK | ✅ Lua/XML | ✅ SDK de extensões (JS/TS) | ❌ público | 🧩 Symbiotes | ❌/MCP | ✅ JS | ◐ |
| Herança/camadas de regras | ◐ (módulos sobrepõem sistema) | ❌ | ✅ (ruleset layering + extensões) | ❌ | ❌ | ❌ | ❌ | ❌ | ◐ (fork de conteúdo) |
| SotDL pronto | ✅ `demonlord` | ✅ sheet comunidade | ✅ ruleset oficial | ❌ | ❌ (não encontrado) | ❌ | ❌ (não encontrado) | ✅ sistema comunidade | ❌ |

## 3. Abordagens de adaptação de regras: prós, contras e teste com SotDL

### Por que SotDL é um bom teste
SotDL usa d20 + modificador. Cada boon ou bane é um d6: rola-se o número líquido de dados e só o *maior* resultado é somado (boons) ou subtraído (banes), e boons e banes se cancelam um a um.\[47\] O combate alterna **turnos rápidos** (só uma ação) e **lentos** (ação + movimento). Há trilhas de **Insanity** e **Corruption** e **afflictions** que injetam banes, como Frightened, que impõe 1 bane nas rolagens de ataque e de desafio.\[47\] Isso testa quatro capacidades de um motor de regras: (1) um operador de dados não trivial (pool → "keep highest" → sinal), (2) agregação de modificadores de várias fontes com cancelamento, (3) uma ordem de iniciativa por fases e não por número, e (4) estados que alteram rolagens.

### Modelo A: construtor sem código (Foundry Custom System Builder/Simple Worldbuilding; Let's Role no layout)
- **Prós:** a curva de aprendizado é a menor, e há demanda real: os dois construtores genéricos estão no top 10 de sistemas mais jogados do Foundry em 2026.\[3\]\[48\]
- **Contras:** trava em regras procedurais. Boons/banes como "keep highest d6 com sinal" até cabem numa fórmula (ex.: `1d20 + mod + (boons>banes ? {N}d6kh1 : -{N}d6kh1)`), mas o cancelamento automático por fontes diferentes (afflictions, talentos) e a iniciativa rápido/lento exigem código.
- **Veredito:** é o ponto de entrada, mas sozinho não basta.

### Modelo B: builder visual + JavaScript (Let's Role)
- **Prós:** layout e dados não precisam de código. O site oficial diz: "use Javascript for advanced functionality". Existe um sistema SotDL da comunidade (autor Fatlus, com tradução PT-BR), com magias e usos de talento rastreados por "pips".\[49\]\[50\]
- **Contras:** o próprio autor admite que ficou "almost a year" sem atualizar. A automação é a que o autor escreveu e depende de uma pessoa. A migração para o System Builder v2 foi anunciada em 2022 e não consegui confirmar se foi concluída.\[50\]\[51\]
- **Veredito:** é o modelo mais próximo do que você quer, mas sem versionamento nem camadas de regras da casa.

### Modelo C: SDK/código completo (sistemas do Foundry em JS; Roll20 sheet workers/Beacon SDK; extensões do Owlbear)
- **Prós:** poder total. O sistema `demonlord` do Foundry mostra isso. O rastreador de combate "shows FAST/SLOW turns for each Actor", ao rolar iniciativa você é perguntado se o turno é rápido ou lento, e Health/Insanity vão para o token.\[52\] Damage, Insanity e Corruption se ajustam com clique. Há também integração com Dice So Nice, Token Action HUD e Automated Animations.\[52\] Existe um construtor guiado de personagem SotDL para v14 (sistema demonlord 6.1.x).\[53\]
- **Contras:** o sistema "doesn't provide Ancestries, Talents and Spells as content", por causa da licença.\[52\] Mais grave ainda é a fragilidade. No Roll20, a maioria dos mods que mexem em fichas "will not work with a sheet created using Beacon", e scripts populares como ChatSetAttr ficaram incompatíveis.\[54\]\[55\] No Foundry, a reclamação recorrente é que "a minor Foundry version bump breaks half the table's workflow".\[56\] A v14 removeu até um tipo fundamental de documento (Measured Templates).\[25\] A sheet SotDL do Roll20 é antiga e frágil: no próprio fórum, boons/banes "do work, but they are not intuitive", e já houve bug com o prompt de boons/banes.\[57\]\[58\]
- **Veredito:** é o teto de automação, mas cobra manutenção contínua.

### Modelo D: herança de rulesets (CoreRPG do Fantasy Grounds)
- **Como funciona (doc oficial):** "Ruleset layering allows an entire ruleset to be inherited, and then overriden as needed." O exemplo da documentação é PFRPG → 3.5E → CoreRPG. Para qualquer asset, "the last defined version... is the one that gets used", e extensões funcionam como camadas aplicadas por último. As extensões ativadas pelo mestre são baixadas automaticamente pelos jogadores.\[59\]\[60\]
- **Prós:** é o melhor modelo conceitual para regras da casa: um sistema base mais uma camada fina de alterações. O ruleset oficial de SotDL (outubro de 2022, por Damian Hupfeld, Kevin Heffernan e Allen Dodge) é o suporte mais completo encontrado.\[61\] Na ficha, você ajusta boons e banes, eles "cancel each other out and only the remaining boon or bane dice are thrown", e há campos de boons/banes permanentes por arma e magia.\[62\] O site oficial lista afflictions e o rastreamento de combate como cobertos.\[63\]
- **Contras:** a sobrescrita é por asset inteiro (XML/Lua), não por regra. O usuário precisa de "basic knowledge of computer scripting languages (FG uses LUA) and... XML files".\[64\] A UI é datada e o conteúdo fica preso à plataforma.\[65\]
- **Veredito:** é a ideia certa com a tecnologia errada. Vale copiar o conceito, não a implementação.

### O que isso significa para o seu produto
Todas as ferramentas tratam regras como **código ou template de UI**. Nenhuma trata regras como **dados declarativos versionados com camadas**. O desenho que eu recomendo tem quatro peças:
1. **Esquema do sistema** (atributos, trilhas como Insanity/Corruption, condições) em JSON/YAML validado por Pydantic.
2. **DSL de dados** com operadores extensíveis. `boonbane(n)` = `n`d6 keep highest com sinal; o cancelamento é feito por um agregador de modificadores e não pela fórmula.
3. **Efeitos declarativos**, por exemplo `Frightened: +1 bane em ataques e desafios`. O padrão é o das Active Effects do Foundry, mas sem JS.
4. **Ganchos em script sandboxed** só para o que sobrar, mais **camadas** (`base: sotdl@1.0` + `house: nossa-mesa@3`) com diff legível.

Isso ataca ao mesmo tempo a curva de aprendizado (Modelo A), o poder (Modelo C) e a herança (Modelo D), e ainda reduz a quebra entre versões, porque dados migram melhor que código.

## 4. Reclamações recorrentes (opinião da comunidade, separada de fato)

- **Foundry:** reclamam da hospedagem e do port forwarding ("home routers vary wildly") e da quebra de módulos a cada versão, "the most common pain point in long campaigns".\[56\] *Fato:* o fundador Andrew Clayton ("Atropos") reconhece o problema e, segundo o verbete da Wikipedia, afirma que a equipe "will reduce module breakage between updates in the future". A complexidade do ecossistema é citada ao mesmo tempo como força e como frustração para iniciantes.
- **Roll20:** o desempenho é ruim em alguns mapas ("On some maps the game is completely unplayable now", em thread recente), Jumpgate quebrou scripts como PathMath e Ping Buddy, e as fichas novas expõem poucos valores aos mods.\[55\]\[66\]\[67\]\[68\] O custo também incomoda: o API exige o Pro. Em conta de um review de terceiros, três anos de Pro anual dão cerca de US$ 330, contra US$ 50 do Foundry. O armazenamento grátis é de 100 MB.\[1\]
- **Fantasy Grounds:** as queixas são curva íngreme, UI datada ("probably the UI is the worst thing on FG") e compras presas à plataforma.\[65\]\[69\]
- **Owlbear Rodeo:** não tem fichas nem automação próprias;\[70\] tudo depende de extensões de terceiros, como "Sheet from Beyond".\[71\]\[72\]
- **Alchemy:** o modo tático é fraco. No post "Alchemy VTT: Changing Gold Into Lead" do blog Numtini (14/01/2025), sobre aventuras de Dragonbane: "there's no fog of war and the NPCs aren't placed on the tactical map".
- **TaleSpire:** não tem fichas nem regras configuráveis, e o fog of war é fraco ou manual.\[73\]\[74\] Nota: a crítica de "sem fog" está parcialmente datada, porque linha de visão do grupo e persistência de fog foram implementadas.\[75\]
- **Quest Portal:** a nota no Google Play é dividida (3,4 estrelas).\[38\] A mudança para planos pagos com período de teste encerrou o uso gratuito.\[8\]\[9\]
- **SotDL em geral:** o conteúdo (ancestralidades, talentos, magias) quase nunca vem pronto. O sistema Foundry não traz conteúdo, e no FG ele vem em pacotes pagos.\[52\]\[76\]

## 5. Lacunas do mercado e oportunidades

1. **Regras da casa como camada de primeira classe.** Só o FG tem layering, e em Lua/XML. Falta "fork + diff + versionar" de regras, por exemplo: "nossa mesa usa Insanity com limiar diferente; mostre o que mudou em relação ao livro".
2. **Um meio-termo entre sem código e código.** Hoje se pula de formulário para JS/Lua sem nada no caminho. Uma DSL declarativa com operadores de dados extensíveis cobriria uns 90% de SotDL sem script.
3. **Estabilidade entre versões.** É a dor nº 1 de Foundry e Roll20. Um esquema versionado com migrações automáticas é um diferencial real.
4. **Iniciativa não numérica.** Fases (rápido/lento), cartas (Savage Worlds, Dragonbane) e iniciativa "popcorn" são remendos sobre trackers numéricos; o `demonlord` emula as fases dentro do tracker padrão.\[52\]
5. **IA ancorada no *seu* sistema e na *sua* campanha.** O Quest Portal Pro já grava sessões, transcreve e se conecta a Claude/ChatGPT via MCP, e o Kanka expõe um servidor MCP.\[17\]\[37\] Mas ninguém junta transcrição, regras da casa, estado do combate e lore no mesmo grafo. Para um AI engineer, esse é o diferencial mais natural.
6. **Tático e teatro da mente no mesmo produto.** O Alchemy é cinematográfico e fraco no tático;\[77\] Foundry e Roll20 são o contrário.\[78\]
7. **Áudio posicional nativo e integrado à cena.** Hoje ele existe como extensão (Murmur no Owlbear) ou como serviço externo pago (Syrinscape).\[79\]
8. **Hospedagem sem atrito e sem lock-in.** O Foundry exige self-hosting; Roll20 e FG prendem conteúdo à plataforma; o Kanka mostra que exportar tudo é valorizado.\[80\]

## 6. Lista de referência classificada (para encaixar suas ideias e as dos seus amigos)

**Básico (todo VTT tem; precisa existir, mas não diferencia):**
- mapa com grid quadrado/hex e upload de imagem
- tokens com barras (HP etc.)
- fog of war manual
- rolador de dados com expressões
- chat/log de rolagens
- fichas de personagem
- rastreador de iniciativa
- journal/handouts com permissão por jogador
- notas secretas do mestre
- régua de medição
- convite por link

**Diferencial (alguns têm, e bem feito):**
- iluminação dinâmica/visão (Foundry, FG, Owlbear via extensão)
- cenas multinível (Foundry v14)
- dados 3D (Alchemy Spatial Dice, Dice So Nice)
- cenas cinematográficas e trilha por cena (Alchemy)
- streaming integrado (Alchemy)
- 3D real (TaleSpire)
- compêndios com conteúdo oficial (FG, Roll20)
- herança de rulesets (FG CoreRPG)
- system builder com JS (Let's Role)
- ecossistema de módulos (Foundry, Owlbear)
- app mobile (Quest Portal, Let's Role)
- IA com transcrição e MCP (Quest Portal Pro)
- wiki com exportação total e MCP (Kanka)
- áudio posicional (Foundry, Murmur)

**Lacuna (ninguém resolve bem):**
- regras da casa como camada versionada com diff
- DSL declarativa intermediária entre formulário e script
- estabilidade de extensões entre versões
- iniciativa por fases/cartas como conceito nativo
- IA que conhece o ruleset da mesa e o estado da sessão
- teatro da mente e tático no mesmo fluxo
- self-host simples sem lock-in

## 7. Recomendação de escopo do MVP (grupo pequeno de amigos)

**Princípio:** construa o motor de regras primeiro e o tabuleiro "bom o suficiente". O Foundry já ganhou a corrida do canvas, com seis anos de iluminação, regiões e níveis, e competir ali é caro e sem retorno.

**MVP (v0.1–v0.3):**
1. **Sala por link** com WebSocket (FastAPI) e estado autoritativo no servidor. Persistência simples (Postgres/SQLite) e assets em S3.
2. **Canvas 2D:** mapa, grid, tokens com barras, **fog manual** (revelar/ocultar) e régua.
3. **Motor de dados** com parser próprio e operador `boonbane`, cancelamento automático e log explicando a rolagem ("3 boons − 1 bane = 2d6, maior = 5 → +5").
4. **Sistema como dados:** esquema SotDL (atributos, Health, Insanity, Corruption, afflictions como efeitos) com **uma camada de regras da casa** por cima.
5. **Ficha gerada a partir do esquema**, editável e com rolagens clicáveis.
6. **Combate por fases configuráveis**, com rápido/lento como preset do SotDL.
7. **Journal** com visibilidade por jogador e notas secretas.
8. **Voz:** use o Discord. Nenhum dos líderes de nicho depende de voz própria.

**v0.4–v1 (depois que o grupo usar de verdade):**
- iluminação dinâmica e visão
- segundo sistema para provar o agnosticismo (algo bem diferente, como PbtA ou Savage Worlds com cartas)
- hooks de script em sandbox
- importação de conteúdo
- áudio ambiente por cena
- **IA:** resumo de sessão a partir do log estruturado e da transcrição, consulta de regras sobre o *seu* ruleset e exposição de um servidor MCP

**Deixar para bem depois ou nunca:**
- 3D
- marketplace
- streaming/espectador
- app mobile nativo (um navegador responsivo basta)
- multinível
- voz e vídeo próprios

## Caveats

- **Preços e status mudam rápido.** Os números vêm de páginas oficiais quando possível (Roll20, Quest Portal, Let's Role, Kanka, Owlbear, blog oficial) e, no resto, de agregadores de 2026 (Shard, World Anvil, Alchemy), que podem estar defasados.
- **"Lumen" do Alchemy:** aparece nas notas de versão, mas não consegui confirmar se é um recurso de IA; trate como desconhecido.
- **Reclamações** vêm de fóruns, Steam e blogs, algumas anteriores a 2025. Elas indicam temas recorrentes, não o estado exato de hoje. Sites de review "SEO" e concorrentes (dbotmaker, rollquest, ttrpgstack) foram usados só como apoio.
- **Matriz de features:** é uma consolidação que mistura documentação e avaliação. Células "◐" são julgamentos e devem ser validadas com um teste prático antes de decisões finais.
- **SotDL:** não há licença aberta. O sistema Foundry existe com permissão do autor e sem conteúdo.\[52\] Um VTT seu deve modelar as mecânicas e deixar o conteúdo para o grupo inserir a partir dos livros que possui.

## Fontes

1. [Roll20 Review 2026: Is It Worth It?](https://dbotmaker.io/review/roll20)
2. [Foundry vs Roll20 vs Owlbear Rodeo](https://www.ttrpg-games.com/blog/foundry-roll20-owlbear-rodeo-which-virtual-tabletop-fits-group)
3. [Year in Review: Sixth Anniversary Edition](https://foundryvtt.com/article/year-in-review-2026/)
4. [Feature Breakdown](https://help.roll20.net/hc/en-us/articles/360037774633-Feature-Breakdown)
5. [Fantasy Grounds virtual tabletop (VTT) is now free to play](https://www.gamingonlinux.com/2025/11/fantasy-grounds-virtual-tabletop-vtt-is-now-free-to-play/)
6. [Free VTT Comparison: Roll20, Foundry, Owlbear Rodeo & More vs FreeVTT](https://freevtt.com/about/free-virtual-tabletop)
7. [TaleSpire](https://feedback.talespire.com/roadmap/373)
8. [Quest Portal Pro - Quest Portal VTT](https://www.questportal.com/product/for-game-masters)
9. [Quest Portal VTT - Apps on Google Play](https://play.google.com/store/apps/details?id=com.questportal.app&hl=en)
10. [Play Pass: get the most out of your games!](https://lets-role.com/play-pass)
11. [System Builder](https://lets-role.com/feature/system-builder)
12. [Shard Tabletop - VTT Wiki](https://rpgvirtualtabletop.wikidot.com/shard-tabletop)
13. [Blog of the Valiant: Shard Tabletop is the Best ToV VTT](https://blogofthevaliant.blogspot.com/2025/06/shard-tabletop-is-best-tov-vtt.html)
14. [Best AI Tools for Dungeon Masters in 2026 - DM Tools AI](https://dmtoolsai.com/best-ai-tools-for-dungeon-masters-in-2026/)
15. [World Anvil alternative: features and prices compared · RollSummary](https://rollsummary.com/alternatives/world-anvil)
16. [Is Kanka Free? Kanka Pricing, AI and Alternatives](https://dmscribe.com/alternatives/kanka)
17. [Kanka — Worldbuilding & RPG Campaign Manager](https://kanka.io/)
18. [DND Sounds & Music](https://syrinscape.com/store/501-owlbear-battle/)
19. [Support](https://syrinscape.com/faq/)
20. [Release 13.341](https://foundryvtt.com/releases/13.341)
21. [Year in Review: Five-Year Anniversary Edition](https://foundryvtt.com/article/year-in-review-2025/)
22. [Release 14.359](https://foundryvtt.com/releases/14.359)
23. [Foundry VTT Levels Tutorial: How to Build Multi-Story Scenes in v14](https://foundrymods.com/how-to/foundry-v14-levels)
24. [Foundry VTT](https://en.wikipedia.org/wiki/Foundry_VTT)
25. [Release 14.356](https://foundryvtt.com/releases/14.356)
26. [VTT Quality of Life & Feature Improvements](https://help.roll20.net/hc/en-us/articles/25289127045143-VTT-Quality-of-Life-Feature-Improvements)
27. [Newsletter: February 28, 2025](https://blog.roll20.net/posts/newsletter-february-28-2025-public-alpha-demiplane-roll20-integration-march-ama-beacon-sdk-sheet-updates-more/)
28. [Demiplane (company)](<https://en.wikipedia.org/wiki/Demiplane_(company)>)
29. [Fantasy Grounds](https://en.wikipedia.org/wiki/Fantasy_Grounds)
30. [Realtime Dynamic Fog - 2.3 Launch Week - Day 3](https://blog.owlbear.rodeo/owlbear-rodeo-2-3-release-week-day-3/)
31. [Owlbear Rodeo 2.0 Dev Log 6](https://blog.owlbear.rodeo/owlbear-rodeo-2-0-dev-log-6/)
32. [Alchemy RPG](https://app.alchemyrpg.com/)
33. [Month of Darkness 2026 - Day 27 Oaths & Ashes release trailer and V:TM, built for Alchemy VTT, is now live on Humble! - Paradox Interactive](https://www.paradoxinteractive.com/games/world-of-darkness/news/month-of-darkness-2026-day-27)
34. [Run Scores, Live With The Consequences: Blades in the Dark Arrives on Alchemy RPG](https://www.rascal.news/blades-in-the-dark-alchemy-rpg-vtt/)
35. [Project Updates for Root: The Roleplaying Game—Ruins and Rolls on BackerKit Page 1](https://root-the-roleplaying-game-ruins-and-expeditions.backerkit.com/hosted_preorders/project_updates)
36. [Quest Portal VTT - Apps on Google Play](https://play.google.com/store/apps/details?id=com.questportal.app&hl=en_US)
37. [Pricing](https://www.questportal.com/pricing)
38. [Quest Portal VTT - Free APK Download for Android](https://www.appbrain.com/app/quest-portal-vtt/com.questportal.app)
39. [Patch - The 'cool your jets' release · TaleSpire update for 25 February 2026 · SteamDB](https://steamdb.info/patchnotes/22077554/)
40. [TaleSpire roadmap update reveals TitanCraft deal and future character creator](https://www.geeknative.com/216128/talespire-roadmap-update-reveals-titancraft-deal-and-future-character-creator/)
41. [Steam Community :: TaleSpire](https://steamcommunity.com/app/720620)
42. [TaleSpire Patches · SteamPeaks](https://steampeaks.com/app/720620/talespire/patches)
43. [World Anvil review (2026): features, pricing, pros and cons for GMs](https://masterlens.io/reviews/world-anvil)
44. [Best AI World Building Tools for Fantasy Writers and GMs - DM Tools AI](https://dmtoolsai.com/best-ai-world-building-tools-for-fantasy-writers-and-gms/)
45. [World Anvil — features, pricing and alternatives](https://ai.info/tools/world-anvil)
46. [Anyone using Foundry VTT? - General Chat - Join the Fun at the Syrinscape Forum](https://forum.syrinscape.com/t/anyone-using-foundry-vtt/22745)
47. [SHADOW OF THE DEMON LORD - PLAYER CHEAT SHEET ATTACK ROLLS](https://i.4pcdn.org/tg/1568572475658.pdf)
48. [How to create my first system? · Help Center](https://lets-role.com/help/en/system-builder/my-first-system)
49. [Let's Role · Where your stories come to life](https://lets-role.com/)
50. [Shadow of the Demon Lord · Play with this system](https://lets-role.com/system/shadow-of-the-demon-lord-8083)
51. [News, and questions/answers · Blog](https://lets-role.com/blog/news-questions-answers-may-2022-56)
52. [GitHub - Xacus/demonlord: Shadow of the Demonlord for FoundryVTT. · GitHub](https://github.com/Xacus/demonlord)
53. [GitHub - Drakknar/awesome-vtt-sotdl-builder: A guided character builder for Shadow of the Demon Lord, in the style of Hero Mancer: one window walks ancestry, attributes, paths, magic, professions and languages, background tables and starting equipment with a live preview, and levels existing characters up. Uses the ancestries, paths, spells an · GitHub](https://github.com/Drakknar/awesome-vtt-sotdl-builder)
54. [Community Forums: Jumpgate Mod Compatibility](https://app.roll20.net/forum/post/12197052/jumpgate-mod-compatibility)
55. [Community Forums: MOD API issues in Jumpgate w/ TOkens](https://app.roll20.net/forum/post/12099109/mod-api-issues-in-jumpgate-w-slash-tokens/?pageforid=12099126#post-12099126)
56. [Foundry VTT Review: Best Features, Pain Points, and Who Should Buy It - Advanced RPGs](https://advancedrpgs.com/foundry-vtt-review-best-features-pain-points-and-who-should-buy-it/)
57. [Community Forums: \[Shadow of the Demon Lord\] Official SotDL Character Sheet](https://app.roll20.net/forum/post/2616499/shadow-of-the-demon-lord-official-sotdl-character-sheet)
58. [Community Forums: Bug on the Shadow of the Demon Lord sheet](https://app.roll20.net/forum/post/5743378/bug-on-the-shadow-of-the-demon-lord-sheet)
59. [Developer Guide - Extensions - Fantasy Grounds Customer Portal - Fantasy Grounds](https://fantasygroundsunity.atlassian.net/wiki/spaces/FGCP/pages/996645657/Developer+Guide+-+Creating+Extensions)
60. [Ruleset - Layering - Fantasy Grounds Customer Portal - Fantasy Grounds](https://fantasygroundsunity.atlassian.net/wiki/spaces/FGCP/pages/996644522/Ruleset+-+Layering)
61. [Shadow of the Demon Lord for Fantasy Grounds](https://www.fantasygrounds.com/store/product.php?id=IPFGSDLSECORE)
62. [Shadow of the Demon Lord Character Sheet - Fantasy Grounds Customer Portal - Fantasy Grounds](https://fantasygroundsunity.atlassian.net/wiki/spaces/FGCP/pages/2120187916/Shadow+of+the+Demon+Lord+Character+Sheet)
63. [Shadow of the Demon Lord Virtual Tabletop](https://www.fantasygrounds.com/vtt/shadow-of-the-demon-lord/)
64. [Fantasy Grounds VTT](https://steamcommunity.com/app/1196310/discussions/0/3127164600313387021)
65. [Fantasy Grounds Review, Pricing & Alternatives (2026)](https://www.ttrpgstack.com/tools/fantasy-grounds/)
66. [Community Forums: Project Jumpgate: officially out of beta](https://app.roll20.net/forum/post/12191234/project-jumpgate-officially-out-of-beta/?pageforid=12384895)
67. [Community Forums: parse error from Path Math api](https://app.roll20.net/forum/post/12068756/parse-error-from-path-math-api)
68. [Community Forums: Severely Degraded Map Loading Performance](https://app.roll20.net/forum/post/12633843/severely-degraded-map-loading-performance/?pageforid=12633843#post-12633843)
69. [Fgu ui \[Archive\] - Fantasy Grounds Message Boards](https://www.fantasygrounds.com/forums/archive/index.php/t-52636.html)
70. [Roll20 vs Foundry vs 7 More VTTs Compared](https://www.scriptoriumgm.com/blog/best-virtual-tabletop-vtt-systems)
71. [Owlbear Rodeo Review, Pricing & Alternatives (2026)](https://www.ttrpgstack.com/tools/owlbear-rodeo/)
72. [Owlbear Rodeo Notes: GM-Only Notes, Journals, Handouts](https://dmscribe.com/guides/owlbear-rodeo-notes)
73. [TaleSpire: 69% positive sentiment — worth it?](https://vaporlens.app/app/720620/tale_spire)
74. [Roll20 vs. TaleSpire: A DM's Perspective — brianwschneider.com](https://brianwschneider.com/blog/2021/roll20-vs-talespire-a-dms-perspective)
75. [Bouncyrock Entertainment - News](https://bouncyrock.com/news/articles/talespire-dev-log-268)
76. [Shadow of the Demon Lord RPG Bundle for Fantasy Grounds](https://www.fantasygrounds.com/store/productbundle.php?bundleid=SOTDLBUNDLE)
77. [Expert GM-Led Alchemy RPG Adventures](https://storyforgers.com/platforms/alchemy-rpg/)
78. [Best Virtual Tabletop (2026): 7 Tools Compared](https://www.ttrpgstack.com/best/virtual-tabletop/)
79. [All extensions](https://owlbear.rogue.pub/extensions)
80. [Kanka vs World Anvil (2026): Free World Anvil Alternative & Comparison](https://kanka.io/kanka-vs-worldanvil)
