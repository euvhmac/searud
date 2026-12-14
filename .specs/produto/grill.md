# Grill: produto (visão, pitch, diferencial)
Atualizado em: 2026-12-13

## Contexto
O que o produto é e por que é diferente. Surgiu depois que o primeiro protótipo (2026-12-12) ficou "cru" e desalinhado: o usuário quer bem mais que um tabletop.

## Decisões
- **D1** · **Pitch** (palavras do usuário, condensadas): vai além de um tabletop. É um sistema que **amplifica e melhora a forma de jogar RPG** e **facilita muito a vida e o controle do mestre**. Tagline proposta pelo Claude, a confirmar: *"Baldur's Gate com um mestre de verdade, e com regras que o mestre escreve."* · firme (a tagline é provisória)
- **D2** · **Sem sistema embutido.** O produto não "é SotDL" nem herda todas as regras de um sistema. **Quem define tudo é o mestre**: ele traz coisas dos livros que tem (ex.: livros do Demon Lord) e muda o que quiser. É escalável pelos inputs (criação de personagem, mapas, criaturas, itens em JSON) · firme
- **D3** · **Sessão com cara de jogo:** os jogadores veem os próprios personagens **andando pelas casas** conforme clicam, com **animação das skills**. Baldur's Gate é a referência brutal, mas com um mestre de verdade definindo as coisas e numa escala bem menor · firme
- **D4** · 2D agora; 3D é escala futura (ver `.specs/sessao-ao-vivo/grill.md` D11) · firme

- **D5** · **Três camadas: Motor · Regras · Conteúdo** (une a D2 com "escolher a engine"):
  - **Motor:** nosso, genérico e invisível. É a física do jogo (dados, modificadores, tags, efeitos, turnos, hexes, eventos, animações)
  - **Regras:** o mestre **escolhe** ao criar a campanha (ex.: SotDL). Definem **como as coisas acontecem**: ordem acerto → dano, boons/banes, limiar de sucesso, turnos rápido/lento, economia de ações, **quais atributos existem**, cálculo de Defesa. Moram no repo público (só mecânica, sem texto de livro). As Regras publicam o schema do Conteúdo, que vira a documentação da IA do mestre
  - **Conteúdo:** 100% do mestre. Classes, ancestralidades, itens, criaturas, poderes, mapas, loot. Começa vazio; vem dos livros e das ideias dele
  - firme (P19)
- **D6** · **O mestre edita as Regras por ajustes expostos** (P20 b), sem decisões que quebrem o jogo. "Tudo o mestre pode editar" dentro das Regras escolhidas, **exceto os atributos**: quais existem é definido pelas Regras e o mestre não desativa (o usuário revisou isso). **A progressão (subida de nível, pontos ganhos) quem define é o mestre** · firme
- **D7** · **As Regras não podem ser trocadas depois da primeira sessão.** Os ajustes continuam editáveis · firme (P21)
- **D8** · **Regras no lançamento: SotDL + "Livre"** (só o motor, sem automação de regras; o mestre decide os resultados na mão). D&D 5e (SRD, licença aberta) fica como candidato futuro · firme (P22)
- **D9** · **Como uma campanha começa** (fecha a P11): o mestre escolhe as Regras, faz os ajustes e preenche o Conteúdo do zero, com a IA ou importando pacotes de conteúdo que já tenha · firme

- **D10** · **Front-end inteiro com cara de jogo dark fantasy / low fantasy, "demoníaco"**: pegada Diablo + Warhammer em toda a aplicação, não só no mapa. Baldur's Gate e WoW seguem como referência de **estrutura** de interface (hotbar, tooltips, painel de personagem, inventário) · firme

- **D11** · **Material da interface: pegada Diablo** (M1, inferno forjado: ferro enegrecido, couro rachado, runas em brasa, vermelho infernal) · firme (P28). O uso pontual de pergaminho em telas de leitura e de osso para corrupção não foi confirmado

- **D12** · **Sem tagline com nomes de outros jogos.** Baldur's Gate, WoW, Diablo e Warhammer são referências **internas**. O projeto terá **nome próprio, branding e manual da marca** · firme
- **D13** · **Telas e jornada** (do usuário, em ordem):
  1. **Tela inicial** com cara de menu de jogo (pegada BG): login com Google (SSO), opções e configurações "bem jogo"
  2. Daí: **criar uma campanha** (vira o mestre dela) ou **entrar numa existente** (por convite)
  3. **Convite → caixa de notificações → aceitar → "Minhas campanhas"**
  4. **Sair da campanha:** ela some para o jogador. O personagem fica salvo; se voltar (só com novo convite), volta no nível e no estado em que parou
  5. **Tela da campanha:** histórico das sessões anteriores (rever os mapas sem andar, o que aconteceu, as criaturas mortas). Sessões concluídas não podem ser reiniciadas pelo jogador. Mostra **data e hora da próxima sessão**; o botão de entrar só ativa na data/hora e quando o mestre libera
  6. Entrou: cai direto no mapa e na tela que o mestre configurou para aquela sessão
  - firme
- **D14** · **Desenvolvimento por sprints seguindo a jornada:** primeiro sprints de fundação (instanciar tudo: repo, CI/CD, infra, auth), depois tela por tela: tela inicial e login → parte do mestre → parte dos jogadores → combate e o resto. O usuário quer ver a jornada tomando forma desde o começo · firme

- **D15** · **Nome curto e "soft"**, como Foundry: no máximo 5 ou 6 letras, que transpareça o que estamos construindo · firme (nome em aberto)
- **D16** · **O começo do projeto é dedicado à identidade:** direção de arte, front-end, brand, manual da marca, cores e design system, antes das sprints de funcionalidade · firme
- **D17** · **Projeto interno e não comercial.** O usuário aceita usar assets de terceiros com os créditos. Combinado com o Claude: assets de terceiros ficam fora do repo público (num bucket da instância, carregados em tempo de execução); o repo guarda código e assets próprios ou livres · firme

- **D18** · **Ordem do roadmap:** identidade → fundação → telas iniciais (tela inicial, login, criar campanha / entrar em campanhas de outros) → tudo do lado dos jogadores e de como o jogo e as sessões funcionam → **depois, as nuances do mestre**. Para essa fase o usuário tem áudios transcritos de amigos mestres, que viram funcionalidades a discutir. O objetivo é facilitar muito o controle e as possibilidades do mestre, bem personalizável · firme

- **D19** · **Caminho (b): construir o nosso** (P43). Núcleo de mesa no nível do Foundry + diferencial em **regras executáveis fáceis de escrever + automação que alivia o mestre + jogador guiado** (mestre D13–D16). Ideia aceita: regra descrita em linguagem natural e convertida por IA, com prévia e teste · firme
- **D20** · **Roadmap revisado** (P45; atualiza a D18): identidade → fundação → telas iniciais → **motor de regras** (ficha em dados, fórmulas que leem a ficha, efeitos automáticos com origem no log) → sessão ao vivo e lado do jogador → combate → ferramentas do mestre · firme

- **D21** · **O nome do projeto é Searud** (P31). Endereço: **searud.vhmac.com** (subdomínio do domínio do usuário, DNS na Hostinger, apontando para o Cloud Run) · firme
- **D22** · **A I2 espera a arte gerada** (2026-12-13): a pele da interface (molduras, painéis, botões, slots, barras) vem das imagens que o dono gera com a imagem-mestre anexada, fatiadas em 9 partes, e não de uma pele desenhada em CSS ou SVG. Fica mais fiel à imagem-mestre, e a I2 só começa quando o lote de arte dela passar no checklist da bíblia · decisão do dono · firme
- **D23** · **Fontes da interface: Pirata One nos títulos e Crimson Pro nos textos e números** (2026-12-13), escolhidas pelo dono entre as 6 candidatas OFL da página do design system (I2-02) · decisão do dono · firme

## Em aberto
- ~~Questão estratégica~~ · resolvida pela D19. Histórico: o usuário suspeita que os amigos mestres querem "algo mais parecido com o Foundry". Se for isso, por que não usar o Foundry (que já tem tabelas roláveis, grid quadrado, luz e visão, e um sistema de SotDL da comunidade)? Caminhos: (a) usar o Foundry e construir módulos; (b) construir o nosso com o núcleo de mesa no nível do Foundry + diferenciais; (c) híbrido. Próximo passo proposto: perguntar aos mestres o que eles usam hoje e o que falta ou incomoda. **Atualização:** os áudios do amigo mestre (mestre F3–F5) apontam para (b): ele cita funcionalidades "que nenhum outro tem" e diz que o Foundry faz macros "de forma pior". O diferencial seria **regras executáveis fáceis de escrever + automação que alivia o mestre + jogador guiado**. A confirmar com o usuário
- Manual da marca do Searud (significado/origem do nome, logo, voz)
- Dependência: o lado do jogador precisa de conteúdo (mapa, criaturas, classes) antes das ferramentas do mestre existirem. Proposta: uma campanha de demonstração carregada por JSON (seed)
- Convites: só para e-mails da whitelist? Quem administra a whitelist (só o dono da instância)?

## Estacionamento (ideias para depois)
- Abertura de sessão cinematográfica: título do capítulo + recap "na sessão anterior…" gerado do log · sugestão do Claude
- Teste de perícia no estilo BG3 (d20 grande no centro, DC e modificadores listados) para a solicitação de rolagem do mestre · sugestão do Claude

## Fora de escopo
- Escala e fidelidade de Baldur's Gate (3D completo, personagens com fluidez cinematográfica) · por ora
