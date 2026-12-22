# Grill: domínio (campanha, sessão, mapas, bestiário, mestre × jogador)
Atualizado em: 2026-12-22

## Contexto
Como o mestre organiza o jogo: campanhas, sessões, mapas, criaturas. O que é feature de jogador e o que é feature de mestre. A fundação técnica (eventos em tempo real, estado autoritativo) está em `.specs/fundacao/grill.md`.

## Decisões
- **D1** · As features se dividem em duas trilhas: **jogador** (em boa parte o "básico" da pesquisa de mercado) e **mestre** (onde o usuário tem ideias próprias e está o diferencial) · firme
- **D2** · Formato aberto de mapa em JSON, com documentação clara, pensado para o mestre gerar o mapa na IA de preferência (Claude etc.) e só fazer upload · firme
- **D3** · Hierarquia: a **Campanha** é o conjunto de todas as sessões. O mestre cria cada **Sessão** dentro de uma Campanha. O nome escolhido foi "Campanha" (o mais comum), não "Jornada" · firme
- **D4** · Bestiário também entra via JSON documentado: o mestre parte da criatura do livro, junta com as próprias ideias e faz upload · firme
- **D5** · O sistema tem um **catálogo de modelos visuais** de criaturas. No JSON, uma palavra-chave (ex.: `"modelo": "ghoul"`) define a aparência, e o mestre só pensa nas regras e nos poderes · firme (2D × 3D em aberto)
- **D6** · **Blocos reutilizáveis**: poderes, armas e efeitos criados pelo mestre ficam salvos em uma biblioteca (ex.: aba "Poderes") e podem ser combinados em criaturas diferentes · firme

- **D7** · O estado vive na Campanha e continua de uma sessão para a outra; a Sessão é a "noite de jogo" que marca o log · firme
- **D8** · Ciclo de vida da Sessão, controlado pelo mestre:
  - `preparada` → `ao vivo` ⇄ `pausada` → `concluída`
  - **Pausada** (o grupo saiu no meio): na próxima vez, volta exatamente de onde parou, na mesma sessão
  - **Concluída** (input explícito do mestre): logs e tudo o que aconteceu ficam salvos, imutáveis; não há como voltar a ela
  - **Rejogar**: a partir de uma sessão (inclusive concluída), o mestre inicia uma sessão nova igual, partindo do ponto de início daquela. Fica a critério do mestre
  - Consequência técnica: snapshot do estado no momento em que a sessão é aberta
  - firme

- **D9** · Blocos (poderes, armas, efeitos) por **referência viva**: editar um bloco atualiza todas as criaturas que o usam. Para uma versão diferente, o mestre faz um "fork". Ao editar, o sistema avisa o impacto ("afeta 5 criaturas, 2 em cena") · firme
- **D10** · Rejogar restaura **tudo** ao snapshot (cenas, HP, itens, XP, Insanity, Corruption) e mostra antes um resumo do que vai ser desfeito. A sessão rejogada fica marcada como "não canônica" · firme (confirmado pelo usuário: XP, itens, tudo volta ao início da sessão)
- **D11** · **A Campanha define as regras de criação de personagem** (classes, ancestralidades e opções permitidas). Os jogadores entram e passam por uma **tela de criação de personagem** de verdade, dentro desses limites · firme
- **D12** · O produto é **bem mais completo que um tabuleiro** e diferente do que já existe (com nuances dos atuais) · firme (escopo e diferencial ainda por definir)

- **D13** · **Catálogo de itens do sistema:** muitos modelos visuais prontos (vários arcos, espadas etc.), em 2D. Itens têm **raridade**, e ao passar o mouse aparece um **tooltip com os status** (estilo WoW/Baldur's Gate). As classes não vêm do sistema: quem define é o mestre · firme

- **D14** · **Qualquer usuário pode criar uma campanha e ser o mestre dela** (os amigos também mestram) · firme
- **D15** · **Personagem pertence ao jogador + campanha e sobrevive à saída:** sair da campanha não apaga o personagem; voltar (com novo convite) retoma de onde parou · firme

- **D16** · **A biblioteca do mestre (poderes, itens, criaturas, efeitos) é da conta dele e vale para todas as campanhas**, para reaproveitar em outras mesas · firme
- **D17** · **Raridade em 6 níveis:** comum (cinza) · incomum (verde) · raro (azul) · épico (roxo) · lendário (amarelo) · mítico (vermelho) · firme

- **D18** · **Itens com aparência realista, low fantasy** (depois de ver os primeiros ícones gerados: "tá muito joguinho"). Uma espada encantada existe, uma espada de lava não. A raridade aparece na **arte** pela qualidade do trabalho, pelo material, pela idade e pela história do item; magia, quando há, é **sutil e inquietante**. As **cores de raridade** (D17) ficam na **camada de interface** (nome do item, borda do slot, tooltip), não no visual do objeto · firme

Decisões da **S1 (telas iniciais)**, aprovadas pelo dono em produção em 2026-12-22 (`https://searud.vhmac.com`). "S1 DP-nn" refere-se ao Apêndice A de `.specs/sprint-01/spec.md`.
- **D19** · **Ajustes iniciais de Regras por campanha (`SotDL` e `Livre`)** (2026-12-22; S1 DP-05; PR #38, #41, #44) · Conjunto validado por Zod (`z.strictObject` em união discriminada por `ruleset`, cumprindo produto D6–D8 sem expor remoção de atributos): em **`sotdl`**, `startingLevel` (`0` a `3`, padrão `0`), `useCorruption` (`true`), `useInsanity` (`true`), `startingEquipment` (`standard` | `gm_defined`, padrão `standard`) e `diagonalRule` (`one_square` | `alternating_1_2`, padrão `one_square`); em **`free`**, `allowPlayerFreeRolls` (`true`). `ruleset` permanece imutável após a criação/primeira sessão, enquanto `rulesetSettings` continua editável pelo mestre · decisão do dono · firme
- **D20** · **Convites de campanha (e-mail e link compartilhável), privacidade de e-mails e saída preservando vínculo** (2026-12-22; S1 DP-04, DP-06; PR #38, #40, #42, #45) · Convite por **e-mail** é normalizado em minúsculas, impede duplicata pendente (`409`) e convite para membro já ativo (`409`), e entrega na caixa de notificações interna do convidado (fundação D33). **Link compartilhável** (`S1 DP-06`): no máximo **1 link ativo** por campanha (índice parcial único), código de 16 bytes `base64url` (128 bits de entropia) armazenado em texto para o mestre poder copiar novamente na tela da campanha, expiração padrão de 7 dias (ou sem expiração quando `null`), revogável ou regenerável instantaneamente; aceitar via link marca convites pendentes por e-mail do mesmo usuário nessa campanha como aceitos. **Visibilidade de e-mails (`S1 DP-04`):** na tela da campanha, jogadores veem apenas o nome de exibição dos outros membros; e-mail de membros, lista de convites pendentes e link ativo ficam restritos ao mestre (além do próprio usuário ver o seu e-mail), e logs mascaram e-mails com `maskEmail`. **Sair da campanha (cumpre D15):** nunca apaga `campaign_members`; marca `status = 'left'` e `left_at = now()` (o mestre não pode sair da própria campanha, `409`); aceitar novo convite reativa a mesma linha (`rejoined: true`, `left_at = null`) · decisão do dono · firme
- **D21** · **Sessão agendada e abertura de entrada** (2026-12-22; S1 DP-07, DP-11; PR #38, #41, #45) · Na S1, cada campanha mantém no máximo **1 próxima sessão `prepared`** por vez (índice parcial único em `game_sessions`, podendo ser relaxado na S8 se houver preparo múltiplo). A entrada ("Entrar na sessão") só ativa quando `now >= scheduledFor` **e** o mestre liberou explicitamente a entrada (`entryOpenedAt !== null`), com reavaliação periódica na tela (`getSessionEntryState`). Antes da antessala em tempo real (S2), o botão ativo abre um modal informativo confirmando a entrada liberada · decisão do dono · firme

## Em aberto
- Item = modelo visual (catálogo) + stats (mestre/JSON) + instância (o item no inventário de alguém)? Mesmo padrão das criaturas
- Quais áreas o produto tem além da sessão (hub da campanha, criação de personagem, ficha/inventário, grimório, compêndio, lore/mapa-múndi, diário…)?
- O que é um mapa: imagem de fundo opcional + estrutura em JSON (hexes, terreno, estruturas, interações, notas) ou só estrutura renderizada pelo acervo?
- Vocabulário: Mapa (qualquer JSON) · Local (hex que leva a outro mapa) · Estado vivo (névoa, posições, baús abertos por campanha) · proposta, a confirmar
- Criatura: o mestre parte de uma criatura que ele mesmo cadastrou (do livro) e faz variações com diff "o que mudou"?
- Importar o formato Universal VTT (`.dd2vtt`/`.uvtt`)? Talvez menos relevante agora que o mapa é renderizado pelo nosso acervo

## Estacionamento (ideias para depois)
- Erros de validação do upload escritos para serem colados de volta na IA (caminho + o que está errado + como corrigir) · sugestão
- Prompt pronto / `llms.txt` com o schema, para o mestre colar na IA · sugestão
- Servidor MCP: a IA do mestre cria mapas e criaturas direto, sem upload · sugestão
- Encontros, NPCs e handouts no mesmo padrão "JSON documentado + IA" · sugestão

## Fora de escopo
- Distribuir no repositório os stat blocks dos livros de SotDL · sem licença aberta e o repo é público. O sistema traz o catálogo visual e o motor; as fichas dos livros o mestre cadastra na própria instância
