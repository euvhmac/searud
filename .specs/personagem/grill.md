# Grill: personagem do jogador (criação, loadout, visual)
Atualizado em: 2026-12-12

## Contexto
Os personagens dos jogadores: tela de criação (dentro das regras da campanha, ver `.specs/dominio/grill.md` D11), loadout estilo WoW (`.specs/sessao-ao-vivo/grill.md` D14) e como aparecem no mapa 2D dark fantasy (`.specs/exploracao/grill.md` D16–D18).

## Decisões
- **D1** · **Os personagens dos jogadores são "nossos"**: criação e visual próprios do sistema, não um PNG enviado · firme
- **D2** · **3D como fonte, 2D no mapa** (P27 a): criação de personagem e loadout em 3D (girar, ver o equipamento no corpo). No mapa, o boneco é renderizado em 2D no ângulo 3/4 com um shader "pintado", incluindo as animações (andar, atacar, conjurar). Trocar o equipamento refaz o render · firme

- **D3** · **Criador v1 simples, por presets:** sem sliders (nada de aumentar nariz ou olho). Presets de rosto, cabelos, barbas e cor do cabelo · firme
- **D4** · **O foco é a escolha da classe:** escolheu a classe, muda a roupa inteira do boneco e os itens iniciais que ele segura (clicou em mago → roupa de mago + um cajado imponente) · firme

- **D5** · Depois de ver a imagem-mestre: **"se os bonecos forem aqueles, não precisa nem ter criação de personagem"**. Basta escolher a classe, e o sistema mostra o boneco 2D no estilo da imagem; no máximo o jogador troca a **cor** e o **estilo da armadura** · firme (consequência para a D2 do 3D em aberto)

- **D6** · **O 3D sai do projeto** (P33; revoga a D2). Personagem = **ilustração 2D no estilo da imagem-mestre**, pintada em partes e **animada por recorte** (como Darkest Dungeon), com **2 ou 3 estilos de armadura por classe** e **cor da armadura trocada por máscara** no shader. O mapa HD-2D segue usando geometria 3D só internamente (chão e prédios recebendo luz); tudo o que o jogador vê é ilustração · firme
- D3 (presets de rosto, cabelo, barba) fica **suspensa**: com o boneco por classe, avaliar se rosto e cabelo ainda fazem sentido como variação

- **D7** · **A arma equipada aparece no boneco** (P34 a): no mapa e no loadout, o personagem segura a arma que estiver equipada. Cada arma do catálogo tem duas versões: ícone + versão "na mão" (peça do recorte). Armadura e elmo seguem o estilo e a cor da criação; trocar armadura e elmo peça por peça fica para uma evolução (b), que exige todas as armaduras desenhadas sobre o mesmo esqueleto · firme

## Em aberto
- Classes são Conteúdo do mestre: cada classe que o mestre cria escolhe um boneco/traje do catálogo + itens iniciais da biblioteca dele? (fase do mestre)
- Ancestralidade criada pelo mestre (humano, orc, goblin…) muda o boneco? O catálogo precisa de classe × ancestralidade?

## Estacionamento (ideias para depois)
- ~~Pré-render de 3D para 2D~~ · descartado com a D6

## Fora de escopo
