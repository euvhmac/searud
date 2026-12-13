# Grill: sessão ao vivo (visual, dados, efeitos, turnos, desfazer)
Atualizado em: 2026-12-12

## Contexto
Como a sessão funciona na mesa: o que os jogadores veem, como rolam dados, como o mestre aplica efeitos e controla os turnos. Princípio do usuário: **não matar a parte imaginativa do RPG, e sim aprimorá-la**, aumentando o controle de jogadores e, sobretudo, do mestre, com algumas coisas automatizadas. Base técnica: eventos em tempo real (`.specs/fundacao/grill.md`, D10/D11).

## Decisões
- **D1** · O sistema amplifica a imaginação e não a substitui. O foco é o controle do mestre e dos jogadores, com automação onde ajuda · firme
- **D2** · **Efeitos aplicáveis pelo mestre** em um personagem com poucos cliques. Um efeito tem: nome, duração em turnos, visual no token (definível) e dado rolado a cada turno enquanto ativo (ex.: Sangramento, 3 turnos, 1d3/turno) · firme
- **D3** · **Dados do mestre:** qualquer expressão e qualquer tamanho de dado (1d2, 1d3, 1d10, 1d1000, 1d10000…) · firme
- **D4** · **Dados dos jogadores:** visuais, e o próprio jogador rola · firme
- **D5** · O jogador só rola no próprio turno, **exceto quando o mestre habilita**: o mestre solicita uma rolagem ("Baldo, rola 1d20"), o dado aparece para todos e só o jogador alvo consegue rolar · firme
- **D6** · **Tudo é reversível** pelo mestre (ex.: solicitou a rolagem para o jogador errado) · firme (mecanismo em aberto: desfazer × confirmação)
- **D7** · **Rodadas passam pelo mestre:** os jogadores fazem os turnos deles; quando o último joga, a vez volta para o mestre (pôr monstros, agir) e só então ele libera a próxima rodada. O mestre pode agir **a qualquer momento**, mesmo durante o turno dos jogadores: interromper, invocar um mob, pedir um teste · firme

- **D8** · **Qualquer ordem** dentro da fase dos jogadores: cada um age uma vez na rodada, na ordem que combinarem na call. A fase acaba quando todos tiverem agido e a vez volta para o mestre, que pode forçar o fim da fase se alguém sumir. A tela mostra quem já agiu e quem falta. (O usuário chegou a propor ordem fixa por nível de poder, mas mudou para esta opção) · firme
- **D9** · **Turno conjunto:** o mestre libera a tela de mais de um jogador para que façam um turno juntos. Conta como o turno de cada um naquela rodada · firme
- **D10** · **Pegar a vez:** um jogador de cada vez clica em "Meu turno", age e encerra; enquanto isso os outros aguardam. O turno conjunto (D9) é o mestre deixando dois ou mais pegarem a vez juntos · provisória (recomendação do Claude)
- **D11** · Visual: **2D agora**, na pegada de **Baldur's Gate** (a melhor referência da "forma do sistema": UI, tooltips, ficha, inventário, rolagens). 3D com personagens andando é escala, para lá na frente. A palavra-chave `"modelo"` mantém a porta aberta · firme
- ~~**D12** · Mapa em grid hexagonal~~ · **revogada** pela D22
- **D22** · **Mapa top-down com grid quadrado** (feedback de um amigo mestre, que tem precedência: "é bem melhor assim"). Referência: battlemap clássico visto de cima, com interiores visíveis · firme
- **D13** · **Cara de jogo, não de app:** interface no nível de World of Warcraft / Warhammer (inspiração de gênero, arte original), visualmente bonita e com bastante animação entre telas. O protótipo de 2026-12-12 ficou "cru" e desalinhado com a visão · firme

- **D14** · **Loadout do personagem durante a sessão** (estilo tela de personagem do WoW): o boneco no centro, os itens equipados em volta e os efeitos ativos com quantos turnos faltam · firme
- **D15** · **Dado no centro da tela**, clicável só quando habilitado. Quando o mestre pede uma rolagem, abre uma tela bonita e animada com o dado · firme
- **D16** · **Bolsa (inventário):** o jogador vê os itens; o tooltip mostra o que cada um faz; ele usa o item no turno dele; o item é consumido (sai da bolsa se era o último) e o uso aparece no log para todos · firme
- **D17** · **Itens podem gerar rolagens.** Existe um dado principal (o de ataque do personagem). **Quem define o que rola dado é o mestre**: algumas coisas são óbvias (usar uma corda = teste de Agilidade) e o mestre pode pôr interferências (modificadores) · firme
- **D18** · **Tudo muito animado e bem construído** · firme

- Nota: a P9 (modo exploração/combate **global** da sessão) foi substituída pela D2 de `.specs/combate/grill.md`: o combate é um encontro com participantes, não um modo da sessão. As regras de turnos (D7–D10) valem **dentro do encontro**

- **D19** · **O mestre pode rolar dados em segredo** (só ele vê; o log marca "só mestre") · firme
- **D20** · **"Desfazer" em vez de "Tem certeza?"** (resolve o mecanismo da D6). Confirmação só para o que é irreversível, como concluir a sessão · firme
- **D21** · **Efeitos repetidos acumulam como instâncias independentes**, cada uma com a própria duração; não somam nem renovam turnos. Ex.: Sangramento A (faltam 2 turnos) + novo Sangramento B (5 turnos) → 2 turnos com os dois rolando, depois 3 turnos só com o B. Sempre com duração, para não haver efeito infinito · firme

## Em aberto
- Fases rápido/lento do SotDL: rápidos (qualquer ordem) → mestre → lentos (qualquer ordem) → mestre?
- Fora de combate: o jogador pode rolar livremente ou só quando o mestre pede / quando uma interação configurada exige?
- Jogador pode desfazer alguma coisa? (Rolagem nunca: senão vira "rolar até dar bom")
- Efeitos: o tique acontece no início ou no fim do turno do alvo?

## Estacionamento (ideias para depois)
- Solicitação de rolagem com contexto: "Teste de Força · 1 bane (Frightened)", com boons/banes já calculados pelo sistema · sugestão do Claude
- Solicitar rolagem de vários jogadores de uma vez (teste em grupo) · sugestão do Claude
- Mestre "puxa a câmera" de todos para um ponto do mapa · sugestão do Claude
- Modo "teatro da mente": imagem em tela cheia + ambiente, sem grid · sugestão do Claude (lacuna nº 6 da pesquisa)
- Afflictions do SotDL (Frightened, Dazed…) vêm como efeitos prontos na biblioteca · sugestão do Claude

## Fora de escopo
