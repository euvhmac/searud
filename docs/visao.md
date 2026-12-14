# Searud · Visão do produto

> Consolidação de 2026-12-12. Descreve o Searud só com as decisões **vigentes**. Os logs em `.specs/` são o histórico (inclusive o que foi revogado, estacionado ou ficou em aberto); este documento é o resultado, escrito para quem vai contribuir sem ter lido os logs.

**Como ler as origens.** Entre parênteses vai a decisão de onde cada afirmação vem: `(sessão D21)` é a D21 de `.specs/sessao-ao-vivo/grill.md`, e `(mestre F4)` é o feedback F4 de `.specs/mestre/grill.md`. Os logs guardam decisões revogadas (riscadas ou com "revoga a Dx") e textos antigos; aqui valem só as vigentes.

| Sigla | Arquivo |
|---|---|
| produto | `.specs/produto/grill.md` |
| fundação | `.specs/fundacao/grill.md` |
| stack | `.specs/fundacao/stack.md` |
| domínio | `.specs/dominio/grill.md` |
| sessão | `.specs/sessao-ao-vivo/grill.md` |
| exploração | `.specs/exploracao/grill.md` |
| combate | `.specs/combate/grill.md` |
| personagem | `.specs/personagem/grill.md` |
| mestre | `.specs/mestre/grill.md` |
| roadmap | `.specs/roadmap.md` |

**Seções:** 1 O que é · 2 Para quem e por quê · 3 Princípios · 4 Modelo · 5 Jornada e telas · 6 Sessão ao vivo · 7 Mapa e exploração · 8 Combate · 9 Personagem · 10 Ferramentas do mestre · 11 Visual · 12 Arquitetura e infra · 13 Roadmap · 14 Em aberto · 15 Ideias estacionadas

## 1. O que é o Searud

O Searud é uma mesa virtual de RPG que roda no navegador, feita para um grupo de amigos e com Shadow of the Demon Lord (SotDL) como primeiro sistema. Ele vai além de um tabletop: amplifica a forma de jogar, com uma sessão que tem cara de jogo (personagens animados andando pelo mapa, skills com animação, dado no centro da tela), e facilita muito a vida e o controle do mestre (produto D1, D3). Não traz um sistema embutido: o motor é genérico, o mestre escolhe e ajusta as Regras da campanha e preenche o Conteúdo (classes, criaturas, itens, mapas) (produto D2, D5). Com as regras escritas, o Searud as aplica na hora, avisa no log a origem de cada efeito e conduz o jogador na ação, para o mestre gastar a sessão em ambientação e NPCs (mestre D13). É um projeto interno e não comercial, com repositório público onde os amigos contribuem por PR (produto D17; fundação D4).

## 2. Para quem e por quê

### Para quem
- Um grupo de amigos, em **uma instância** (single-tenant): "escalável" quer dizer arquitetura bem pensada, não volume de usuários (fundação D1, D9). O acesso é por login Google com whitelist de e-mails (fundação D3).
- **Qualquer usuário pode criar uma campanha e ser o mestre dela**; os amigos também mestram (domínio D14). As features se dividem em duas trilhas, a do jogador e a do mestre (domínio D1).
- Os amigos da área de tecnologia contribuem por PR no repositório público (fundação D4).
- O dono do projeto é jogador e nunca mestrou. Por isso o feedback dos amigos mestres tem precedência sobre as preferências dele (mestre, contexto).

### A dor do mestre e a resposta do produto
Vem dos áudios e textos de um amigo mestre (mestre F1–F5):

| Dor | Resposta do Searud |
|---|---|
| **Contabilidade:** lembrar quem está sangrando, quem está com a vida baixa | Efeitos com duração, aplicados sozinhos, com aviso no log e a origem ("Baldo tomou 3 de dano, origem: sangramento") (mestre D16; sessão D2, D21) |
| **Explicar regras:** repetir por cinco sessões como se faz um ataque; mais de meia hora explicando o combate porque a galera não presta atenção | O botão de ação já sabe a regra e conduz o jogador, que não precisa saber como se ataca (produto D19; mestre D13; roadmap S7) |
| **Ficha chata de criar** | Criar personagem é escolher a classe e, no máximo, trocar cor e estilo da armadura (personagem D5) |
| **Regras que o livro não tem** (habilidade de monstro, maldição) | O mestre escreve a regra na hora e ela fica na biblioteca (mestre D15) |
| **Mesas que não jogam com tudo definido antes** | Tabelas de encontro que o mestre rola e decide usar, sem forçar rota (mestre D4, D6) |

Mestrar é exaustivo quando a mesa não se compromete com as regras: sobram menos horas para ambientação e NPCs melhores, e segundo esse mestre é por isso que ele não quer mestrar (mestre F4). Daí o coração do produto: **tirar a contabilidade das costas do mestre** (mestre D13).

### A experiência do jogador
- Uma sessão com **cara de jogo, não de app**: dark fantasy em toda a interface, com bastante animação entre telas (produto D10; sessão D13).
- **Bonecos animados:** o jogador vê o próprio personagem andando conforme clica, soltando magia e lutando (produto D3; exploração D5).
- **Dado no centro da tela**, loadout com o boneco e os itens equipados, bolsa com tooltips, e tudo muito animado (sessão D14–D18).
- **Guiado:** não precisa dominar as regras para jogar (produto D19; mestre D13). O sistema amplifica a imaginação e não a substitui (sessão D1).

### Por que construir o nosso
- A pesquisa de mercado em `docs/` ("VTTs e Ferramentas de Mestre em 2026…"; contexto, não decisão) conclui que o tabuleiro (mapas, tokens, névoa, dados, fichas) já é commodity e que nenhum VTT resolve bem a adaptação de regras: todos tratam regras como código ou template de interface, e nenhum como dados declarativos.
- A decisão foi **construir o nosso**: núcleo de mesa no nível do Foundry, mais o diferencial, que é ter regras executáveis fáceis de escrever, automação que alivia o mestre e jogador guiado (produto D19). O mestre consultado já citou funcionalidades "que nenhum outro tem" (mestre F3), e as regras como dados coincidem com a tese da pesquisa (mestre D14).

## 3. Princípios

1. **Não truncar o jogo.** O sistema nunca impõe por mecânica o que é decisão de roleplay: ficar junto ou se separar é do grupo (exploração D10), a ordem dos turnos dos jogadores é combinada na call (sessão D8), o mestre pode agir a qualquer momento (sessão D7) e conteúdo preparado é opcional (mestre D4).
2. **Feedback de mestre tem precedência.** O dono é jogador e nunca mestrou; quando um amigo mestre discorda, vale o mestre (mestre, contexto). Foi assim com o formato do mapa (sessão D22) e com os encontros (exploração D25).
3. **O mestre decide; o sistema sugere e automatiza a contabilidade.** A tabela de encontros é uma ajuda, não uma regra (mestre D6, D13; exploração D25).
4. **Ferramentas genéricas, usáveis para tudo.** Nada de mecânica específica por tipo de lugar: o mesmo mecanismo serve para casa, torre ou caverna (mestre D7).
5. **Regras como dados.** Ficha, atributos, habilidades e ações são JSON, e as fórmulas referenciam a ficha (mestre D14). O motor tem vocabulário fechado de primitivas (stack).
6. **Tudo é evento.** O que acontece na sessão (mover token, rolar dado, mudar HP) é um evento propagado em tempo real para todos, com experiência fluida e clara (fundação D10, D11).
7. **O servidor é a verdade.** RNG e visibilidade só no servidor; a memória do servidor é cache (stack).
8. **Sem sistema embutido.** O Conteúdo é 100% do mestre; o repositório traz só mecânica (produto D2, D5).
9. **Cara de jogo, não de app,** na aplicação inteira e não só no mapa (produto D10; sessão D13).
10. **Desfazer em vez de "tem certeza?".** Confirmação só para o que é irreversível (sessão D20).
11. **Custo e simplicidade.** Custo sempre analisado, arquitetura escalável e sem over-engineering, nem no código nem no que é provisionado (fundação D8).
12. **Repo público, conteúdo fora.** Textos e stat blocks dos livros, imagens enviadas pelo mestre e assets de terceiros não entram no repositório (fundação; domínio; produto D17; exploração D18).
13. **Plano, spec, agente.** Nenhum agente roda sem plano aprovado e spec escrita (fundação D18). Código em inglês; documentação em português (fundação D17).

### Fora de escopo
- Conteúdo dos livros de SotDL no repositório (ancestralidades, magias, stat blocks): sem licença aberta e o repo é público. As mecânicas entram no código; o conteúdo é cadastrado pelo grupo na própria instância (fundação; domínio).
- A escala e a fidelidade da principal referência de jogo (3D completo, personagens com fluidez cinematográfica), por ora (produto; ver seção 11).
- Self-host com um botão para outros grupos: descartado por ora, mas o design single-tenant não impede (fundação).
- Uso comercial: o projeto é interno e não comercial (produto D17).

## 4. Modelo do produto

### 4.1 Três camadas: Motor, Regras e Conteúdo (produto D5–D9)

| Camada | O que é | De quem é |
|---|---|---|
| **Motor** | A física do jogo: dados, modificadores, tags, efeitos, turnos, grid, eventos, animações. Genérico e invisível | Nosso (código) |
| **Regras** | Como as coisas acontecem: ordem acerto → dano, boons/banes, limiar de sucesso, turnos rápido/lento, economia de ações, quais atributos existem, cálculo de Defesa. Publicam o schema do Conteúdo, que vira a documentação da IA do mestre | Moram no repo público (só mecânica, sem texto de livro); o mestre escolhe ao criar a campanha |
| **Conteúdo** | Classes, ancestralidades, itens, criaturas, poderes, mapas, loot. Começa vazio e vem dos livros e das ideias do mestre | 100% do mestre |

- **Regras no lançamento:** SotDL e **Livre** (só o motor, sem automação de regras; o mestre decide os resultados na mão) (produto D8).
- O mestre edita as Regras por **ajustes expostos**, sem decisões que quebrem o jogo. Tudo é editável dentro das Regras escolhidas, **exceto os atributos**: quais existem é definido pelas Regras. A **progressão** (subida de nível, pontos ganhos) é definida pelo mestre (produto D6).
- As Regras **não podem ser trocadas depois da primeira sessão**; os ajustes continuam editáveis (produto D7).
- **Como uma campanha começa:** o mestre escolhe as Regras, faz os ajustes e preenche o Conteúdo do zero, com a IA ou importando pacotes de conteúdo que já tenha (produto D9).

### 4.2 Campanha, sessões e ciclo da sessão (domínio D3, D7, D8, D10, D11, D15)
- A **Campanha** é o conjunto de todas as sessões; o estado vive nela e segue de uma sessão para a outra. A **Sessão** é a "noite de jogo" e marca o log. O mestre cria cada Sessão dentro de uma Campanha.
- A Campanha define as regras de criação de personagem (classes, ancestralidades e opções permitidas), e os jogadores criam o personagem dentro desses limites (ver seção 9).
- O personagem pertence ao jogador + campanha e sobrevive à saída: voltar, com novo convite, retoma de onde parou.
- **Ciclo da sessão**, controlado pelo mestre: `preparada → ao vivo ⇄ pausada → concluída`.
  - **Pausada:** o grupo saiu no meio; na próxima vez a sessão volta exatamente de onde parou.
  - **Concluída:** input explícito do mestre; logs e tudo o que aconteceu ficam salvos e imutáveis, sem volta. É o tipo de ação que pede confirmação (sessão D20).
  - Ao abrir a sessão, o sistema guarda um **snapshot** do estado.
  - **Rejogar:** a partir de uma sessão, inclusive concluída, o mestre inicia uma sessão nova igual, partindo do início daquela; fica a critério do mestre. Restaura tudo (cenas, HP, itens, XP, Insanity, Corruption), mostra antes um resumo do que será desfeito, e a sessão rejogada fica marcada como "não canônica".

### 4.3 Biblioteca do mestre e blocos
- A **biblioteca** é da conta do mestre e vale para todas as campanhas dele: poderes, itens, criaturas e efeitos (domínio D16), mais as tabelas de encontro (mestre D5) e as classes (roadmap S8).
- **Blocos reutilizáveis:** poderes, armas e efeitos ficam salvos e podem ser combinados em criaturas diferentes (domínio D6).
- **Referência viva:** editar um bloco atualiza todas as criaturas que o usam. Para uma versão diferente, o mestre faz um **fork**. Ao editar, o sistema avisa o impacto ("afeta 5 criaturas, 2 em cena") (domínio D9).

### 4.4 Catálogo do sistema e raridade
- O sistema traz um **catálogo de modelos visuais**. Em criaturas, uma palavra-chave no JSON define a aparência (ex.: `"modelo": "ghoul"`) e o mestre só pensa nas regras e nos poderes (domínio D5). Em itens, são muitos modelos prontos em 2D (vários arcos, espadas etc.) (domínio D13). As classes não vêm do sistema: quem define é o mestre (domínio D13).
- Itens têm **raridade** em seis níveis e, ao passar o mouse, um **tooltip com os status** (domínio D13, D17):

| comum | incomum | raro | épico | lendário | mítico |
|---|---|---|---|---|---|
| cinza | verde | azul | roxo | amarelo | vermelho |

- Os itens têm aparência **realista, low fantasy**; magia, quando há, é sutil e inquietante. A raridade aparece na **arte** pela qualidade do trabalho, pelo material, pela idade e pela história do item, e a **cor** de raridade fica só na camada de interface (nome do item, borda do slot, tooltip) (domínio D18).

## 5. Jornada e telas
_Sprints I2 (protótipo da tela inicial), S1 (telas iniciais) e S2 (antessala)._

A jornada, em ordem (produto D13):
1. **Tela inicial**, com cara de menu de jogo: login com Google, opções e configurações "bem jogo" (roadmap S1: áudio, qualidade gráfica e conta). Só e-mails da whitelist entram (fundação D3).
2. **Criar uma campanha** (quem cria vira o mestre dela, escolhe as Regras, SotDL ou Livre, e os ajustes expostos; roadmap S1) **ou entrar numa existente**, por convite.
3. **Convite, caixa de notificações, aceitar, "Minhas campanhas".**
4. **Sair da campanha:** ela some para o jogador. O personagem fica salvo; se voltar (só com novo convite), volta no nível e no estado em que parou.
5. **Tela da campanha:** histórico das sessões anteriores (rever os mapas sem andar, o que aconteceu, as criaturas mortas); sessões concluídas não podem ser reiniciadas pelo jogador. Mostra a data e a hora da próxima sessão, e o botão de entrar só ativa na data e hora e quando o mestre libera.
6. **Antessala** (roadmap S2): os jogadores entram e se veem; o mestre clica em "Abrir sessão" e todos passam juntos pela transição.
7. **Mapa:** cai direto no mapa e na tela que o mestre configurou para aquela sessão.

O desenvolvimento segue a jornada: a fundação vem primeiro e depois tela por tela, para ver a jornada tomando forma desde o começo (produto D14).

## 6. Sessão ao vivo
_Sprints S2 (núcleo de tempo real) e S6 (dados, ações e efeitos)._

### Turnos
As regras de turno valem **dentro do encontro de combate**, não como um modo global da sessão (sessão, nota; combate D2).
- **Rodadas passam pelo mestre:** os jogadores fazem os turnos deles; quando o último joga, a vez volta ao mestre (pôr monstros, agir) e só então ele libera a próxima rodada. O mestre pode agir **a qualquer momento**, mesmo durante o turno dos jogadores: interromper, invocar um mob, pedir um teste (sessão D7).
- **Qualquer ordem:** na fase dos jogadores, cada um age uma vez por rodada, na ordem que combinarem na call. A fase acaba quando todos agiram, e o mestre pode forçar o fim se alguém sumir. A tela mostra quem já agiu e quem falta (sessão D8).
- **Turno conjunto:** o mestre libera a tela de mais de um jogador para que façam um turno juntos; conta como o turno de cada um na rodada (sessão D9).
- **Pegar a vez** (provisória): um jogador de cada vez clica em "Meu turno", age e encerra, enquanto os outros aguardam (sessão D10).

### Dados e pedidos de rolagem
- **Mestre:** qualquer expressão e qualquer tamanho de dado (1d2, 1d3, 1d10, 1d1000, 1d10000…) (sessão D3). Pode rolar **em segredo**: só ele vê, e o log marca "só mestre" (sessão D19).
- **Jogador:** dados visuais, e o próprio jogador rola (sessão D4). Só rola no próprio turno, **exceto quando o mestre habilita** (sessão D5).
- **Pedido de rolagem:** o mestre solicita uma rolagem a um jogador (ex.: "rola 1d20"); o dado aparece para todos e só o jogador alvo consegue rolar (sessão D5).
- O **dado fica no centro da tela**, clicável só quando habilitado; quando o mestre pede uma rolagem, abre uma tela bonita e animada com o dado (sessão D15).
- O resultado vem do servidor, o único com RNG, e o dado só anima até ele. O dado é 2D animado no Pixi; o 3D fica para depois (stack).
- **Itens podem gerar rolagens.** Existe um dado principal (o de ataque do personagem), e quem define o que rola dado é o mestre: algumas coisas são óbvias (usar uma corda é um teste de Agilidade) e o mestre pode pôr interferências (modificadores) (sessão D17).

### Efeitos
- O mestre aplica um efeito em um personagem com **poucos cliques**. Um efeito tem nome, duração em turnos, visual no token (definível) e um dado rolado a cada turno enquanto ativo (ex.: Sangramento, 3 turnos, 1d3 por turno) (sessão D2).
- **Efeitos repetidos acumulam** como instâncias independentes, cada uma com a própria duração; não somam nem renovam turnos. Ex.: Sangramento A (faltam 2 turnos) + novo Sangramento B (5 turnos) = 2 turnos com os dois rolando, depois 3 turnos só com o B. Todo efeito tem duração, para não haver efeito infinito (sessão D21).
- A aplicação é **automática e cita a origem** no chat e no log: "Baldo tomou 3 de dano, origem: sangramento" (mestre D16, F4). O momento do tique, no início ou no fim do turno do alvo, segue em aberto (seção 14).
- Os efeitos ativos, com os turnos que faltam, aparecem no loadout do personagem (sessão D14).

### Desfazer
- Tudo é reversível pelo mestre (ex.: pediu a rolagem para o jogador errado). O mecanismo é **"Desfazer"**, não "Tem certeza?"; confirmação só para o que é irreversível, como concluir a sessão (sessão D6, D20). No servidor, desfazer é um evento compensatório no log (roadmap S2).

### Log
- Tudo o que acontece na sessão é um evento, gravado num log append-only que serve a histórico, reconexão, replay e IA (fundação D10, D11).
- O log mostra a origem dos efeitos (mestre D16), o uso de itens da bolsa aparece para todos (sessão D16) e as rolagens secretas aparecem marcadas "só mestre" (sessão D19).

## 7. Mapa e exploração
_Sprint S5 (mapa e exploração)._

- **O mapa é uma imagem:** um battlemap enviado pelo mestre, com grid calibrado, régua, névoa e os bonecos por cima (exploração D26; mestre D17, F4).
- **Top-down com grid quadrado**, no formato de battlemap clássico visto de cima, com interiores visíveis (sessão D22; exploração D24). O mapa é arrastável (exploração D1), com pan e zoom (roadmap S5).
- **Névoa por visão:** cada jogador vê só o que o próprio boneco enxerga, e o mestre vê tudo (roadmap S5), com a distinção entre explorado e visível (exploração D12). Visão e névoa são impostas no servidor: o cliente nunca recebe a posição de um token oculto, e o cálculo de visão é código compartilhado entre servidor e cliente, em `packages/vision` (stack; roadmap S5).
- **Movimento por clique**, com UI otimista (roadmap S5). Cada jogador anda com o **próprio boneco**, também na região; ficar junto ou se separar é decisão do grupo no roleplay, e o sistema não impõe (exploração D10).
- **Bonecos animados:** ver os personagens andando, soltando magia e lutando (exploração D5), com ciclos de andar, atacar, conjurar, levar dano e morrer (exploração D11). No MVP são sprites com tweens por código (respiração, tranco, avanço); depois, animação por recorte, com Spine (stack; personagem D6).
- **Interações configuradas pelo mestre, execução automática:** se o mestre configurou que a casa exige um teste de arrombamento com Agilidade, ao clicar em "abrir" o teste roda do jeito configurado (exploração D4, D7). Portas e interações configuráveis entram na S5 (roadmap). Quem clica no dado fora de combate segue em aberto (ver seção 14).
- **Localidades:** áreas marcadas sobre a imagem do mapa, cada uma com o JSON dela, onde ficam os encontros possíveis (exploração D26; mestre D8, ver seção 10).
- **Região e local:** a hierarquia região → local (sub-mapa), com escalas diferentes, segue como decisão (exploração D9); os logs ainda não a detalham para o mapa-imagem.
- **Régua interativa** para medir distâncias (mestre F4; roadmap S5).

## 8. Combate
_Sprint S7 (combate)._

- **O combate é um encontro com participantes, não um modo global da sessão.** Quem entra depende das nuances do mob (quem ele "agrou"); quem está fora segue na exploração (espreitar, preparar algo etc.) (combate D2). Aqui, "encontro de combate" é isso, e não deve ser confundido com os encontros de tabela da seção 10.
- **Estado "em combate" por personagem:** ao entrar, **a tela dele muda** e aparecem as skills e ações que ele pode usar (combate D1). Quem está fora continua na tela de exploração (combate D10).
- **Quem está fora age uma vez por rodada** enquanto existir um combate ativo, sem entrar na ordem do encontro nem esperar a vez de ninguém (combate D11).
- **Ações:** usar skills, tentar evadir, correr ou fugir etc.; cada ação tem o seu dado, seguindo os padrões do sistema definido pelo mestre (combate D3).
- **Resolução visual e interativa:** o jogador clica na skill e no alvo, o dado gira e mostra o valor, o boneco solta a magia no alvo, o sistema resolve internamente se acertou e o alvo faz uma animação padrão (ex.: desvio), com um texto sobre ele ("Desvio") (combate D4).
- **Acerto → dano:** primeiro gira o dado de acerto e, se acertar, o de dano; os dois são visíveis (combate D6).
- **Modificadores ativos entram sozinhos** na rolagem: se algo aumenta o dano de fogo, soma automaticamente; se não houver, é só o dado-base da skill (combate D5).
- **Texto flutuante** sobre o alvo: dano por tipo, "Crítico!", "Desvio", "Resistiu", cura (combate D7).
- **Os mobs são controlados pelo mestre**, que joga pelas criaturas (combate D9).
- **Fim do combate:** automático quando não sobra inimigo, ou o mestre encerra, por exemplo se o inimigo fugiu do campo (combate D8).
- **Turnos do encontro:** valem as regras da seção 6 (o grupo age em qualquer ordem; a vez volta ao mestre). O botão de ação (atacar, magia, esquivar) já sabe a regra (roadmap S7).
- **Entrada no combate** sugerida pelo sistema e confirmada pelo mestre é a proposta do roadmap S7; no log de combate ela segue em aberto.

## 9. Personagem
_Sprint S4 (personagem)._

- Os personagens dos jogadores são **"nossos"**: criação e visual próprios do sistema, não um PNG enviado (personagem D1).
- **Criar personagem é escolher a classe.** A classe muda a roupa inteira do boneco e os itens iniciais que ele segura (clicou em mago, vem a roupa de mago e um cajado imponente) (personagem D4). Depois, no máximo, o jogador troca a **cor** e o **estilo da armadura** (personagem D5).
- O boneco é uma **ilustração 2D** no estilo da imagem-mestre, **pintada em partes e animada por recorte**, com **2 ou 3 estilos de armadura por classe** e **cor da armadura trocada por máscara** no shader (personagem D6).
- A **arma equipada aparece no boneco**, no mapa e no loadout: cada arma do catálogo tem duas versões, o ícone e a versão "na mão" (peça do recorte). Armadura e elmo seguem o estilo e a cor da criação; trocar armadura e elmo peça por peça é uma evolução futura, que exige todas as armaduras desenhadas sobre o mesmo esqueleto (personagem D7).
- **Classes e ancestralidades são Conteúdo do mestre**, e a Campanha define as opções permitidas (produto D5; domínio D11, D13).
- A **ficha** é dados (JSON) e se recalcula pelas Regras, por exemplo ao equipar outra arma (mestre D14; roadmap S4).
- **Loadout** durante a sessão, no estilo da tela de personagem de um RPG clássico: o boneco no centro, os itens equipados em volta e os efeitos ativos com quantos turnos faltam (sessão D14).
- **Bolsa (inventário):** o jogador vê os itens, o tooltip mostra o que cada um faz, ele usa o item no próprio turno, o item é consumido (sai da bolsa se era o último) e o uso aparece no log para todos (sessão D16). O tooltip traz os status e a raridade (domínio D13).
- O personagem sobrevive à saída da campanha (domínio D15).

## 10. Ferramentas do mestre
_Sprints S3 (motor de regras), S8 (biblioteca e encontros) e S9 (regras ao vivo e IA)._

### Encontros e tabelas
Aqui, "encontro" é algo que **pode acontecer** num lugar (não confundir com o encontro de combate da seção 8).
- **Encontro é decisão do mestre, não script.** O sistema não rola nem aplica encontros sozinho: o mestre decide quando rolar, vê o resultado em segredo e decide se aplica, rola de novo ou ignora. A tabela é uma ajuda, não uma regra (mestre D6).
- **Tabelas de encontro** são ferramenta central. Cada linha é um encontro de qualquer tipo: criatura(s), aparição, evento de ambiente ("janelas rangem"), NPC nomeado, evento cosmético, cena de tensão ou nada (mestre D1, D9).
- **A chance é um dado:** a tabela tem um dado (ex.: `1d6`) e cada encontro ocupa um número ou uma faixa (`1-2` morcegos, `3` aparição…); faixas maiores têm mais chance. Sem faixas, o sistema distribui um número por encontro e usa o dado do tamanho da lista. A rolagem é um dado de verdade, visual e secreto (mestre D12).
- **Rolar não é usar:** o resultado fica guardado com o mestre, que usa o encontro quando achar o momento; até lá os jogadores não veem nada. Um encontro rolado e não usado fica guardado, inclusive para as próximas sessões, até o mestre descartar (mestre D10, D11).
- **Genérico e atrelado à localidade:** a lista de encontros possíveis vive no JSON da localidade, seja ela uma torre, uma casa ou qualquer outra coisa (mestre D7, D8), e a localidade é uma área marcada sobre a imagem do mapa (exploração D26).
- O mestre **cria e edita tabelas direto no painel da sessão**, sem sair do jogo, e rola com um botão (mestre D2). As tabelas ficam na biblioteca e valem para todas as campanhas (mestre D5).
- **Nada de forçar rota:** o sistema funciona bem quando os jogadores vão para onde o mestre não previu (mestre D4).

### Regras ao vivo
- **Ficha, atributos, habilidades e ações são dados (JSON)**, e as fórmulas referenciam a ficha (ex.: ataque = `1d20 + @agilidade`, mais boons/banes); vale para personagens e monstros (mestre D14). Com JSON dá para customizar a ficha para qualquer sistema (mestre F3).
- **Macros:** o mestre define o que é um ataque (qual atributo, qual dado) e o macro puxa da ficha o atributo de quem está atacando (mestre F3).
- **Regra nova na hora:** durante a sessão o mestre cria uma habilidade de monstro ou uma maldição (ex.: uma maldição que envelhece, suga a agilidade e deixa o personagem mais lento), definida em termos de dado e efeito, e ela fica reutilizável na biblioteca (mestre D15, F3).
- **Jogador guiado:** o botão de ação já sabe a regra (rola, soma, compara, aplica) e o jogador não precisa saber como se ataca (mestre; roadmap S7).

### IA
- **Regra descrita em linguagem natural e convertida por IA**, com prévia e teste antes de salvar (produto D19). Por baixo, a IA gera JSON dentro do vocabulário fechado de primitivas, validado com Zod e testado a seco antes de ser salvo (stack). Meta da S9: o mestre escreve "maldição que envelhece: −1 de agilidade por turno durante 3 turnos e anda metade", aprova a prévia e aplica no jogador em menos de um minuto (roadmap S9).
- A IA é do mestre: o endpoint é só dele, com limite de taxa e teto de gasto (stack; roadmap S9).
- **Conteúdo com uma IA:** o schema do Conteúdo, publicado pelas Regras e exportado como JSON Schema, vira a documentação da IA do mestre; a meta da S3 é que essa documentação permita gerar uma criatura válida com uma IA (produto D5; roadmap S3).
- O recap das sessões pode, opcionalmente, ser gerado por IA (roadmap S10).

### Biblioteca e uploads
- O Conteúdo entra por **JSON documentado**: o mestre parte do que tem nos livros, junta com as próprias ideias e faz upload (domínio D4; produto D9). Quem define tudo é o mestre (produto D2).
- **Imagens:** o mapa é uma imagem de battlemap. O mestre também pode subir a imagem de uma criatura que criou, inclusive imagens que já tem; elas são Conteúdo da campanha e nunca entram no repo público (exploração D18).
- A biblioteca reúne criaturas, itens, poderes, efeitos, classes e tabelas, com upload de JSON e de PNG, **mão de encontros** guardada até o mestre descartar e **sessões preparadas** (mapa, encontros, NPCs) (roadmap S8). Meta do marco M4: o mestre prepara e improvisa tudo dentro do sistema, sem editar JSON na mão.
- Antes da S8 haverá uma rodada com os áudios transcritos de outros amigos mestres, que viram funcionalidades a discutir (produto D18; roadmap S8).

## 11. Visual
_Detalhes em `docs/arte/`. Sprints I1 (nome e bíblia de arte) e I2 (marca e design system)._

- **Direção:** dark fantasy / low fantasy pesado, "demoníaco", em **2D pintado**, com um toque cartunesco que dá vibe de RPG: contorno de tinta grosso, materiais gastos, silhueta clara (exploração D16, D17, D23; produto D10).
- **Imagem-mestre:** `docs/arte/moodboard/v1-cena-gemini.png` (variação 1, "tinta gótica"), aprovada pelo dono. Vale como **estilo** (traço de tinta, dark fantasy, toque cartunesco). A câmera 3/4 e o grid hexagonal da cena **não** valem para o produto, que é top-down com grid quadrado (exploração D23, D24); o mesmo vale para os prompts de cena do moodboard v0 em `docs/arte/`.
- **Interface:** cara de jogo na aplicação inteira. O esqueleto vem de RPGs clássicos (hotbar, tooltips, painel de personagem, inventário) e a pele é dark fantasy no material "inferno forjado": ferro enegrecido, couro rachado, runas em brasa, vermelho infernal (produto D10, D11). Muita animação entre telas (sessão D13).
- **Itens:** realistas e low fantasy, com a raridade na arte e a cor só na interface (domínio D17, D18; ver 4.4). **Personagens:** ilustrações 2D por classe, pintadas em partes e animadas por recorte (personagem D6; ver seção 9). **Criaturas:** modelo do catálogo ou PNG enviado pelo mestre (domínio D5; exploração D18).
- **Referências internas** (produto D12; exploração D19): a estrutura da interface vem de Baldur's Gate e WoW; a pele, de Diablo e Warhammer; o clima de decadência, loucura, sujeira medieval e demônios, de Darkest Dungeon e Warhammer. São referências de trabalho, **nunca** tagline, slogan ou nome de produto. O projeto tem nome próprio (Searud) e terá branding e manual da marca (produto D12, D21).
- **Como as imagens são feitas:** por modelos de imagem que o dono já usa. O time escreve a direção de arte e os prompts e o dono dispara (exploração D13). Cada item fica a critério criativo do modelo, desde que siga o padrão visual do sistema, para nada destoar (exploração D15). Os prompts descrevem o estilo em vez de citar jogos pelo nome (ver `docs/arte/moodboard-v0.md`).
- **Bíblia de arte v1 (I1):** imagem-mestre, traço, paleta, iluminação, itens realistas, battlemap top-down, bonecos por classe, o que evitar e template de prompt com a imagem-mestre anexada. **Marca e design system (I2):** logo, paleta, tipografia, voz e tom, tokens e componentes base (botão, moldura, painel, tooltip de item, slot com raridade, barra/orbe de vida, notificação, modal, campo de formulário) (roadmap).
- **Assets:** acervo 2D gerado por nós (exploração D6). Assets de terceiros, se houver, ficam fora do repo público, num bucket da instância e carregados em tempo de execução (produto D17). Nenhum asset do lofi-lobby, o projeto de referência, é reutilizado (exploração, nota sobre o lofi-lobby).

## 12. Arquitetura e infra (alto nível)
_Versões, alternativas e justificativas: `.specs/fundacao/stack.md`. Sprint S0._

- **Web, sem instalar nada** (fundação D2). TypeScript em tudo, monorepo pnpm com `apps/web`, `apps/server` e os pacotes `rules` (motor), `shared` (protocolo e schemas) e `vision` (visão e névoa) (stack; roadmap S0).
- **Front:** React 19 + Vite, HUD em DOM/CSS e mapa em PixiJS imperativo. **Back:** Fastify + WebSocket com protocolo próprio (sequência, replay, heartbeat). **Banco:** Postgres com Drizzle (stack).
- **Estado autoritativo no servidor + log de eventos append-only** (não é event sourcing puro). Comando ≠ evento; o servidor filtra por jogador antes de enviar; eventos numerados em sequência; eventos persistentes × efêmeros (ex.: cursor e régua); UI otimista (fundação D11; roadmap S2).
- **A memória do servidor é cache, nunca a verdade:** cada evento é persistido antes de ser transmitido (`UNIQUE (session_id, seq)`) e a instância se reidrata por snapshot + eventos (stack). **Sem deploy durante sessão ao vivo:** o deploy não publica se houver sessão ao vivo (stack; roadmap S0).
- **Motor de regras com vocabulário fechado:** efeitos e gatilhos são primitivas fechadas; fórmulas são strings convertidas em AST por gramática própria, sem `eval`; o RNG é injetado e fica só no servidor. O evento já carrega o resultado (stack; roadmap S3).
- **Infra no GCP, com Terraform, tudo em `us-central1`:** Cloud Run (no máximo uma instância), **Postgres em Docker numa VM e2-micro Always Free**, GCS, Secret Manager, Artifact Registry e alerta de orçamento. Custo estimado de **~US$ 0–3/mês**, ao preço de ~150 ms de latência (aceitável num jogo por turnos com UI otimista) e do Postgres sob nossa responsabilidade, com snapshots agendados e `pg_dump` diário no GCS (fundação D5, D12, D15; stack).
- **Endereço:** `searud.vhmac.com` (produto D21; fundação D16). **Auth:** login Google (OIDC) + whitelist de e-mails no banco (fundação D3; stack). **Assets:** servidos pelo próprio app com cookie de sessão, a partir de um bucket privado (stack).
- **CI/CD:** todo PR passa por gates de qualidade e segurança (lint, typecheck, testes, build, CodeQL, dependency review, secret scanning) e, se um falhar, fica bloqueado; o merge na `main` dispara o deploy automático por GitHub Actions + GCP (fundação D6, D7; roadmap S0).
- **Segurança do repo público:** acesso do GitHub ao GCP restrito ao repositório e à `main`, nunca `pull_request_target` com checkout do PR, actions fixadas por SHA, CODEOWNERS em `.github/` e `infra/`, secret scanning com push protection; tfvars, e-mails, assets de terceiros e dados do Spine ficam fora do repo (stack).
- **Processo:** plano → spec em arquivo → agente executando (fundação D18); código em inglês e documentação em português (fundação D17); práticas herdadas do lofi-lobby: ADRs, PRD, spec, `AGENTS.md` e `CLAUDE.md`, template de PR, CI e revisão de PR por IA (exploração D21).

## 13. Roadmap resumido
Fonte: `.specs/roadmap.md` (status no arquivo: proposta para aprovação, de 2026-12-12). Cada sprint é definida por **escopo, não por prazo** (projeto de hobby, ritmo variável): termina quando o "pronto quando" é verdade em produção e vira um `.specs/sprint-XX/` com spec e tarefas antes de começar.

Ordem (produto D20): identidade → fundação → telas iniciais → motor de regras → sessão ao vivo e lado do jogador → combate → ferramentas do mestre. O começo do projeto é dedicado à identidade (produto D16). Na data desta consolidação ainda não há código no repositório.

| Sprint | Tema | Pronto quando (resumo) |
|---|---|---|
| I1 | Nome e bíblia de arte | O dono aprova a bíblia de arte v1 (o nome, Searud, já está decidido) |
| I2 | Marca e design system | A página navegável do design system e o protótipo da tela inicial estão aprovados |
| S0 | Fundação técnica | **M1 · No ar:** o dono e um amigo logam na URL, um e-mail fora da whitelist é barrado e um PR de teste de um amigo passa nos gates e é publicado pelo merge |
| S1 | Telas iniciais | O dono cria uma campanha, convida um amigo, ele aceita pela notificação e os dois veem a campanha com a próxima sessão agendada |
| S2 | Núcleo de tempo real | **M2 · Mesa aberta:** 5 abas na antessala; derrubar a instância no meio não perde nada e todos reconectam sozinhos |
| S3 | Motor de regras I | Ficha em dados, fórmulas, efeitos com duração e log com origem; campanha de demonstração por JSON (3–4 classes, alguns demônios, itens, um battlemap) |
| S4 | Personagem | Um amigo cria um mago, vê o cajado na mão, equipa outra arma e a ficha recalcula pelas Regras |
| S5 | Mapa e exploração | Dois jogadores andam pela vila, cada um vê só o que o seu boneco enxerga, e o mestre vê tudo |
| S6 | Dados, ações e efeitos | O mestre pede um teste, o jogador rola, toma sangramento e o log mostra a origem |
| S7 | Combate | **M3 · Sessão 1 jogável:** uma sessão real de SotDL do começo ao fim com o grupo, com o conteúdo da demo via JSON e só o Discord ao lado (critério de MVP da fundação) |
| S8 | Biblioteca e encontros | O mestre monta a próxima sessão inteira sem editar JSON na mão |
| S9 | Regras ao vivo e IA | **M4 · O mestre no controle:** uma regra escrita em português é aprovada na prévia e aplicada ao jogador em menos de um minuto |
| S10 | Crônicas | O grupo revê a Sessão 1 e um jogador arrasta a linha do tempo (histórico, replay do mapa, recap, rejogar sessão) |

- A S3 é biblioteca pura e pode correr em paralelo com a S1 e a S2. A S8 só começa depois do M3 e depois da rodada com os áudios dos amigos mestres.
- **Trilha de arte** em paralelo, dirigida pelo dono com os modelos de imagem: logo, molduras e texturas de UI (I2); arte da tela inicial (S1); bonecos de 3–4 classes em partes, com 2–3 armaduras cada, e ícones de itens da demo (S4); um battlemap da vila (S5); ícones de efeitos, spritesheets de magias e 4–6 demônios em PNG (S6–S7).
- As pendências que travam sprints estão listadas na seção 14.

## 14. Em aberto

Perguntas sem resposta nos logs, agrupadas por tema. Nada aqui é decisão. Onde a pendência trava uma sprint, o roadmap diz qual.

### Produto, marca e acesso
- **Manual da marca:** significado e origem do nome, logo e voz (produto; a I2 propõe logo, paleta, tipografia, voz e tom).
- **Convites e whitelist:** convites só para e-mails da whitelist? Quem administra a whitelist, só o dono da instância? Trava a S1 (produto; roadmap).
- **Regras de PR:** quantas aprovações exigir (fundação). O CODEOWNERS de `.github/` e `infra/` já está previsto (stack; roadmap S0).
- **Áreas do produto além da sessão:** hub da campanha, criação de personagem, ficha e inventário, grimório, compêndio, lore e mapa-múndi, diário… quais existem? (domínio)
- **Conteúdo para começar:** o lado do jogador precisa de conteúdo (mapa, criaturas, classes) antes de as ferramentas do mestre existirem; a proposta é uma campanha de demonstração por JSON (seed), já prevista na S3 (produto; roadmap).
- ~~**Licença das imagens geradas** pelos modelos de imagem (termos de uso dos provedores) para o repo público: verificar (exploração).~~ Liberado (exploração D29).
- **Outros mestres:** os áudios transcritos de outros amigos mestres ainda não foram registrados nos logs (mestre).

### Motor, Regras e Conteúdo
- **Como o mestre escreve uma regra sem saber programar:** fórmulas com autocompletar dos campos da ficha, editor visual de blocos e/ou descrição em linguagem natural convertida por IA. A última já foi aceita (produto D19) e o roadmap S9 propõe as três, mas a combinação não está decidida (mestre).
- **Gramática das fórmulas:** gerador de parser Peggy ou Chevrotain (stack).
- **Item:** é modelo visual (catálogo) + stats (mestre/JSON) + instância (o item no inventário de alguém)? Mesmo padrão das criaturas (domínio).
- **Variações de criatura:** o mestre parte de uma criatura que ele mesmo cadastrou (do livro) e faz variações, com um diff "o que mudou"? (domínio)
- **Vocabulário:** Mapa · Local · Estado vivo (névoa, posições, baús abertos por campanha), proposta a confirmar (domínio).
- **Tags** em skills, itens e efeitos (fogo, arcano, corpo a corpo) para modificadores por tag, como "+1d6 em skills de fogo" (combate).
- **Economia de ações** configurável nas Regras (ex.: SotDL: turno rápido = 1 ação OU movimento; turno lento = ação + movimento) (combate).
- **Fases rápido/lento do SotDL:** rápidos (qualquer ordem) → mestre → lentos (qualquer ordem) → mestre? Trava a S7 (sessão; roadmap).

### Sessão ao vivo
- **Fora de combate:** o jogador pode rolar livremente, ou só quando o mestre pede ou quando uma interação configurada exige? (sessão)
- **Desfazer pelo jogador:** ele pode desfazer alguma coisa? Rolagem nunca, senão vira "rolar até dar bom" (sessão).
- **Tique dos efeitos:** no início ou no fim do turno do alvo? (sessão). Os exemplos do mestre e da stack usam o fim do turno, mas a decisão não foi tomada.
- **"Pegar a vez"** ("Meu turno") é uma recomendação provisória (sessão D10).
- **Mostrar a "conta"** da regra no log, para quem quiser aprender como o ataque foi calculado? (mestre)
- **Lembrete opcional** ao mestre ("faz 1 hora de jogo, quer rolar encontro?"): vale a pena ou é ruído? (mestre)

### Mapa e exploração
- **Como os personagens aparecem no mapa:** token redondo com retrato, figura vista de cima ou "miniatura de papel" (o boneco de corpo inteiro, de pé sobre o mapa)? Trava a S4 e a S5 (exploração; roadmap).
- **Diagonais no grid quadrado:** custam 1 casa ou alternam 1-2? É um ajuste das Regras. Trava a S5 (exploração; roadmap).
- **Telhados:** somem quando alguém entra no prédio, com o interior visível só para quem está dentro? (exploração)
- **O que é automático ao abrir uma porta.** Trava a S5 (roadmap; mestre).
- **Mapas prontos:** upload de mapas de ferramentas e artistas de battlemap (Dungeondraft, Inkarnate…) e importação do Universal VTT (`.dd2vtt`/`.uvtt`) "voltam a fazer muito sentido" com o mapa-imagem (exploração; domínio).
- **Fundo do PNG:** remoção automática do fundo da imagem enviada (biblioteca a verificar: licença e peso) (exploração).
- **Loot procedural** (chance de baú, itens por raridade) no mesmo esquema dos mobs? (exploração)
- **Estado por jogador** (deixar para depois, mas não esquecer): cada jogador só recebe atualizações do mapa onde está; ao entrar em outro mapa, carrega o estado atual dele, e os bonecos que já estão lá aparecem quando a névoa do personagem chegar perto (exploração).

### Combate
- **Entrar e sair do combate:** aggro automático (raio ou percepção configurados na criatura), decisão do mestre, ou sugestão do sistema com confirmação do mestre? O roadmap S7 parte da última (combate; roadmap).
- **Entrar depois:** um personagem de fora que ataca ou ajuda alguém do encontro passa a participar? (combate)
- **Vários combates** simultâneos no mesmo mapa? (combate)

### Personagem
- **Classes do mestre e boneco:** cada classe que o mestre cria escolhe um boneco ou traje do catálogo e itens iniciais da biblioteca dele? (personagem)
- **Ancestralidade** criada pelo mestre (humano, orc, goblin…) muda o boneco? O catálogo precisa de classe × ancestralidade? (personagem)
- **Rosto, cabelo e barba:** os presets estão suspensos; ainda fazem sentido como variação? (personagem)

### Ferramentas do mestre
- **Ao usar um encontro:** a criatura aparece onde o mestre clicar, o evento de ambiente vira narração, som ou efeito para quem está ali e o NPC vira um token? Confirmar com o mestre (mestre).
- **Tabelas aninhadas:** a linha "demônio" rola em outra tabela (qual demônio, quantos)? (mestre)
- **Leitura de uma menção** do amigo mestre (F1) a um RPG específico: a interpretação é que ele funciona com cenas mais roteirizadas porque é um show feito para o público, não uma mesa tradicional. Confirmar (mestre).

### Visual e arte
- **Pergaminho e osso:** o uso pontual de pergaminho em telas de leitura e de osso para corrupção não foi confirmado (produto D11).
- **Dois níveis de animação:** catálogo do sistema com pinturas em partes e animação por recorte, e o PNG do mestre como "miniatura viva", com animação procedural automática e um "tratamento de token" uniforme (base, sombra, contorno, correção de cor da campanha): confirmar (exploração).
- **Moodboard** de ícones realistas e de HUD: a fechar na I1 (roadmap).

## 15. Ideias estacionadas

Registradas para depois. **Não são plano** e não devem orientar o que se constrói agora.

### Mapa montado por peças, HD-2D e interiores procedurais
Estacionados, não descartados, quando o mapa passou a ser uma imagem (exploração D26; mestre D17). A geração procedural de mapas e interiores caiu de prioridade.
- **Mapa montado por peças,** com acervo de muros, terrenos, prédios e casas de vila, **editor de casas** e editor do mestre (pintar terreno, arrastar estruturas da biblioteca, exportar de volta para JSON).
- **HD-2D:** terreno e prédios em 3D estático, com personagens, criaturas e PNGs do mestre como sprites 2D iluminados, com luz e sombra reais (tochas, bola de fogo) (exploração D20). Junto ficam as técnicas do lofi-lobby pensadas para esse tipo de cena (profundidade dos pés, transparência em volta do personagem; exploração D21) e a "prova de replicação": recortar a imagem-mestre em assets e montar em HD-2D para comparar lado a lado.
- **Interiores procedurais:** o sistema gera o interior a partir do tipo de estrutura (casa, prédio…); qualquer porta pode gerar um interior na hora, com o conteúdo vindo de uma tabela de encontro e o mestre decidindo o que aplicar; os interiores gerados ficam salvos (exploração D8, D22, D25). Perguntas que acompanham: o mestre pode pré-gerar, espiar e editar um interior antes de os jogadores entrarem? A planta é automática ou o mestre também a aprova? (exploração; mestre)
- **Luz dinâmica 2D** com paredes projetando sombra, levantada como possibilidade para o mapa top-down (exploração D24).

### Exploração
- Tempo de viagem a partir da distância em casas, com encontros aleatórios por tipo de terreno (tabela do mestre; o mestre decide quando rolar, mestre D6).
- Jogador marca uma casa ("vamos para cá") como sugestão; o mestre decide.
- Saque animado: o item "voa" do baú para a bolsa.
- Transição do mapa para o local com zoom animado na estrutura.
- Paper doll completo: o equipamento do loadout aparece no boneco do mapa, peça por peça (exploração; personagem D7).
- Clima e hora do dia (iluminação global).

### Sessão e mestre
- Abertura de sessão cinematográfica: título do capítulo e recap "na sessão anterior…" gerado do log (produto).
- Teste de perícia com d20 grande no centro, dificuldade e modificadores listados, para o pedido de rolagem do mestre (produto).
- Pedido de rolagem com contexto ("Teste de Força · 1 bane"), com boons/banes já calculados pelo sistema (sessão).
- Pedido de rolagem para vários jogadores de uma vez (teste em grupo) (sessão).
- Mestre "puxa a câmera" de todos para um ponto do mapa (sessão).
- Modo "teatro da mente": imagem em tela cheia com ambiente, sem grid (sessão).
- Afflictions do SotDL como efeitos prontos na biblioteca (sessão).
- Replay da sessão e "previously on…" gerados a partir do log (fundação); o roadmap já propõe recap e replay do mapa na S10.
- Regras do D&D 5e (SRD, licença aberta) como candidato futuro, ao lado de SotDL e Livre (produto D8).

### Conteúdo e IA
- Erros de validação do upload escritos para serem colados de volta na IA: caminho, o que está errado e como corrigir (domínio).
- Prompt pronto ou `llms.txt` com o schema, para o mestre colar na IA (domínio).
- Servidor MCP: a IA do mestre cria mapas e criaturas direto, sem upload (domínio).
- Encontros, NPCs e handouts no mesmo padrão "JSON documentado + IA" (domínio).

### Combate e interface
- Barra de ações (hotbar) na parte de baixo: Atacar (arma equipada), Poderes, Itens da bolsa, Mover, Evadir, Fugir, Esconder-se, com os indicadores de recurso (ação, movimento) acendendo e apagando (combate).
- Chance de acerto em % ao passar o mouse sobre um alvo (d20 + modificador + boons/banes contra a Defesa) (combate).
- Transição para combate: vinheta na borda da tela, faixa "Combate!", barra de ordem dos turnos deslizando no topo e troca de música (combate).
- Retratos dos participantes do encontro na lateral, com Health e efeitos (combate).
- Dado do alvo, pequeno e flutuando sobre ele (com transparência), com opção de o mestre esconder (combate).
