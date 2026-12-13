# Grill · Ferramentas do mestre

## Contexto
Fase do mestre vem depois do lado do jogador no roadmap (produto D18), mas os feedbacks dos amigos mestres já vão sendo registrados aqui. **Feedback de mestre tem precedência** sobre as preferências do usuário (que é jogador e nunca mestrou).

## Feedbacks recebidos

### F1 · Encontros aleatórios em vez de conteúdo pré-definido (amigo mestre, 2026-12-12, áudio transcrito)
Resposta à ideia "porta configurada → rolagem → interior gerado com % de mob":
- Conteúdo pré-definido até funciona em alguns casos, mas **na maioria das vezes não**: as mesas não jogam com tudo definido antes. Forçar os jogadores para um lugar específico deixa o jogo chato ("não posso fazer nada").
- O que vai ser usado de verdade: **no painel do mestre**, opções para **rolar encontros aleatórios** e **definir tabelas de eventos**, mexendo nas configurações ali mesmo, durante a sessão.
- Exemplo: "30% de chance de nascer um demônio". A cada certo número de turnos o sistema rola na tabela, e o resultado pode ser: um demônio, um NPC, uma cena/evento cosmético, algo só para provocar tensão ("baitar"), etc.
- Citou o Cellbit (Ordem Paranormal). Interpretação a confirmar: o RPG dele funciona com cenas mais roteirizadas porque é um show feito para o público, não uma mesa tradicional.

### F2 · Ferramenta genérica + encontros atrelados à localidade (mesmo amigo mestre, 2026-12-12, texto)
> focar em coisas que são usáveis PRA TUDO, então é de fato tabela […] aí não importa se é casa, torre, qualquer coisa. Eu posso ter um JSON de localidade e atrelar encontros: `torre { morcegos vampiros, aparições, janelas rangem, filha do joalheiro }`. Aí tô lá de mestre, rolo o encontro aleatório, EU fico sabendo, vocês não. Na hora que eu achar que é o momento, uso o encontro.

### F3 · Regras como código, aplicadas na hora (mesmo amigo mestre, áudio do dia 2026-12-11)
- "Tem funcionalidades que nenhum outro tem e que seriam muito valiosas."
- **Ficha em JSON, atributos como parte do JSON:** o SotDL não usa os atributos do D&D, e com JSON dá para customizar para qualquer sistema.
- **Macros:** o mestre define o que é um ataque no SotDL ("é agilidade, não sei o quê"), escolhe o dado e o macro **puxa do JSON o atributo do personagem que está atacando**. "O Foundry faz isso, de uma forma um pouco pior."
- **Habilidades novas para monstros**, reutilizáveis na campanha, que não existem no livro, definidas em termos de dado e efeito. Ex.: maldição que envelhece, suga a agilidade e o personagem passa a se mover mais devagar.
- "É você ter a regra e poder aplicar ela no aplicativo na hora. É tipo digitar, entre aspas, o código da regra."

### F4 · Mapa simples; o valor está na automação (mesmo amigo, mesmo dia)
- "Não existe nada mais complexo em mapa do que uma imagem." Dá para ter régua interativa (quantos metros), "enfim, tem possibilidades". *(Leitura a confirmar: o mapa em si é uma imagem; o valor não está nele.)*
- **Contador de modificadores/efeitos:** tomou uma facada → sangramento na ficha → todo fim de turno aplica sozinho e manda no chat: "Baldo tomou 3 de dano, origem: sangramento".
- **Mestrar é exaustivo** quando a galera não se compromete com as regras: repetir por cinco sessões como se faz um ataque; ficar lembrando quem está sangrando, quem está com vida baixa. São horas que ele poderia gastar em ambientação e em NPCs melhores. É por isso que ele não quer mestrar.

### F5 · Ficha e atenção dos jogadores (mesmo amigo, mesmo dia)
- Criar ficha é chato.
- Jogador de grupo da internet já tem RPG como hobby e não pergunta nada durante a sessão. No grupo de amigos, perde-se **mais de meia hora explicando o que está acontecendo no combate**, porque a galera não presta atenção.

## Decisões
- **D1** · **Tabelas de encontro aleatório são ferramenta central do mestre** (F1). Cada linha tem chance/peso e um resultado de qualquer tipo: criatura(s), NPC, evento cosmético, cena de tensão, nada · firme
- **D2** · **O mestre cria e edita tabelas direto no painel da sessão**, sem sair do jogo, e pode rolar uma tabela quando quiser, com um botão · firme
- ~~**D3** · Rolagem periódica automática~~ · **revogada** pela D6
- **D6** · **Encontro é decisão do mestre, não script** (esclarecimento do usuário sobre o F1): a ferramenta sai do lado do jogador e vai para o painel do mestre. O sistema não rola nem aplica encontros sozinho: **o mestre decide quando rolar**, vê o resultado em segredo e decide se aplica, rola de novo ou ignora. A tabela é uma ajuda, não uma regra · firme
- **D4** · **Nada de forçar rota.** Conteúdo preparado é opcional; o sistema deve funcionar bem quando os jogadores vão para onde o mestre não previu · firme
- **D5** · As tabelas entram na **biblioteca do mestre** e valem para todas as campanhas (domínio D16) · firme

- **D7** · **Princípio: ferramentas genéricas, usáveis para tudo** (F2). Nada de mecânica específica por tipo de lugar (casa, torre, caverna): o mesmo mecanismo serve para qualquer localidade · firme
- **D8** · **Encontros são atrelados à localidade** no JSON dela (lista de encontros possíveis). Resolve a P39: a tabela vive no lugar, seja ele qual for · firme
- **D9** · **Um encontro pode ser de qualquer tipo:** criatura(s) (morcegos vampiros), aparição, evento de ambiente (janelas rangem), NPC nomeado (filha do joalheiro) · firme
- **D10** · **Rolar ≠ usar.** O mestre rola em segredo, o resultado fica guardado com ele (só ele sabe) e ele **usa o encontro quando achar que é o momento**. Até lá, os jogadores não veem nada · firme

- **D11** · **Encontro rolado e não usado fica guardado com o mestre**, inclusive para as próximas sessões, **até ele descartar** (P42) · firme

- **D12** · **A chance é um dado** (P41), como nas tabelas de mesa: a tabela tem um dado (ex.: `1d6`) e cada encontro ocupa um número ou uma faixa (`1-2` morcegos, `3` aparição…). Faixas maiores = mais chance. Sem faixas, o sistema distribui um número por encontro e usa o dado do tamanho da lista. A rolagem é um dado de verdade, visual e secreto (sessão D19) · firme

- **D13** · **O coração do produto é tirar a contabilidade das costas do mestre** (F3–F5): o sistema sabe as regras, aplica efeitos sozinho, avisa no chat com a origem e conduz o jogador na ação, para o mestre gastar a sessão em ambientação e NPCs · firme
- **D14** · **Ficha, atributos, habilidades e ações como dados (JSON) + fórmulas que referenciam a ficha** (ex.: ataque = `1d20 + @agilidade` + boons/banes). Vale para personagens e monstros. Coincide com a tese da pesquisa ("regras como dados") e com as camadas Motor/Regras/Conteúdo · firme
- **D15** · **O mestre cria regra nova na hora, durante a sessão** (habilidade de monstro, maldição), e ela fica reutilizável na biblioteca dele · firme
- **D16** · **Efeitos automáticos com mensagem no chat/log citando a origem** ("Baldo tomou 3 de dano, origem: sangramento"). Reforça sessão D2 e D21 · firme

- **D17** · **O mapa é uma imagem** (P44, leitura do F4 confirmada pelo usuário): battlemap enviado pelo mestre + grid + régua + névoa + os bonecos por cima. A geração procedural de mapas e interiores **cai de prioridade** (estacionada) · firme

## Em aberto
- Como o mestre escreve uma regra sem saber programar: fórmulas com autocompletar dos campos da ficha, editor visual de blocos, e/ou descrição em linguagem natural convertida por IA em regra (com prévia e teste antes de salvar)?
- Jogador guiado: o botão "Atacar" já sabe a regra (rola, soma, compara, aplica). O jogador não precisa saber como se ataca. Mostrar a "conta" no log para quem quiser aprender?
- Ao usar: criatura aparece onde o mestre clicar; evento de ambiente vira narração/som/efeito para quem está ali; NPC vira um token. Confirmar com o mestre
- Interior gerado ao abrir uma porta: a planta (cômodos, móveis) continua automática e só o conteúdo (mobs, NPCs) passa pelo mestre? Ou o mestre também aprova a planta?
- Lembrete opcional ("faz 1 hora de jogo, quer rolar encontro?") vale a pena, ou é ruído?
- Tabelas aninhadas: a linha "demônio" rola em outra tabela (qual demônio, quantos)?
- Confirmar a leitura da menção ao Cellbit

## Estacionamento
- Áudios transcritos de outros amigos mestres (o usuário já tem): entram aqui como F2, F3…
