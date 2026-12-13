# Spec P1 · Visão consolidada do Searud
Status: aprovada em 2026-12-12 · executor: agente Sonnet (esforço máximo)

## Objetivo
Escrever `docs/visao.md`: o produto **Searud** descrito de forma limpa, só com as decisões **vigentes**, legível para os amigos devs que vão contribuir no repo público. Os logs de grill em `.specs/` são o histórico; este documento é o resultado.

## Contexto
Searud é um VTT (mesa virtual de RPG) web, pessoal, para um grupo de amigos, começando por Shadow of the Demon Lord. O dono do projeto é jogador e AI engineer e nunca mestrou. Em 12/12/2026 foram tomadas dezenas de decisões, e muitas foram **revogadas** depois, principalmente por feedback de amigos mestres, que tem precedência.

## Fontes (ler todas por completo antes de escrever)
- `.specs/produto/grill.md`
- `.specs/fundacao/grill.md` e `.specs/fundacao/stack.md`
- `.specs/dominio/grill.md`
- `.specs/sessao-ao-vivo/grill.md`
- `.specs/exploracao/grill.md`
- `.specs/combate/grill.md`
- `.specs/personagem/grill.md`
- `.specs/mestre/grill.md`
- `.specs/roadmap.md`
- Contexto (não é decisão): a pesquisa original em `docs/` sobre VTTs e Shadow of the Demon Lord

Todos os caminhos são relativos a `C:\Users\Windows\Desktop\prj-rpg-mesa\`.

## Regras de consolidação
1. **Decisão revogada não entra.** Quando uma decisão diz "revoga a Dx", "revisa a Dx" ou aparece riscada (`~~`), vale a mais nova. Casos conhecidos (confira cada um nos arquivos, a lista não é exaustiva):
   - grid hexagonal e câmera 3/4 → hoje é **top-down com grid quadrado** (battlemap);
   - personagem em 3D → hoje é **ilustração 2D por classe, animada por recorte**;
   - mapa HD-2D, mapa montado por peças e interiores procedurais → hoje **o mapa é uma imagem** enviada pelo mestre; os outros estão **estacionados**;
   - rolagem periódica automática de encontros → hoje **encontro é decisão do mestre**;
   - Cloud SQL em São Paulo → hoje **Postgres numa VM e2-micro grátis em `us-central1`**.
2. Itens **estacionados** podem aparecer numa seção curta "Ideias estacionadas", sem tratá-los como plano.
3. Itens **em aberto** vão para a seção "Em aberto", agrupados por tema, sem inventar respostas.
4. **Não inventar** funcionalidades nem detalhes. O que não está nos arquivos não entra.
5. Citar a origem das decisões importantes de forma leve, ex.: "(sessão D21)", "(mestre D13)".

## Estrutura (ajustar se fizer mais sentido)
1. O que é o Searud: pitch em 3–5 frases, sem citar outros jogos como tagline (as referências são internas)
2. Para quem e por quê: a dor do mestre (contabilidade, explicar regras, rastrear efeitos) e a experiência do jogador (cara de jogo dark fantasy, bonecos animados, dado no centro)
3. Princípios: não truncar o jogo, feedback de mestre tem precedência, ferramentas genéricas, regras como dados, tudo é evento etc.
4. Modelo: Motor · Regras · Conteúdo; Campanha → Sessões e ciclo da sessão; biblioteca do mestre; blocos por referência viva + fork; raridade
5. Jornada e telas: tela inicial → campanhas → convite → tela da campanha → antessala → mapa
6. Sessão ao vivo: turnos, dados, pedidos de rolagem, efeitos, desfazer, log
7. Mapa e exploração
8. Combate
9. Personagem
10. Ferramentas do mestre: encontros, regras ao vivo, IA
11. Visual: aponta para `docs/arte/` e para a imagem-mestre `docs/arte/moodboard/v1-cena-gemini.png`
12. Arquitetura e infra em alto nível: aponta para `.specs/fundacao/stack.md`
13. Roadmap resumido: aponta para `.specs/roadmap.md`
14. Em aberto · Ideias estacionadas

## Entregas
- `docs/visao.md`, em português do Brasil com acentuação correta, preferencialmente entre 250 e 500 linhas.

## Critérios de aceite
- Nenhuma decisão revogada aparece como vigente.
- Toda afirmação do documento tem respaldo num dos arquivos-fonte.
- As seções "Em aberto" e "Ideias estacionadas" existem e batem com os logs.
- Um dev que nunca leu os logs entende o que é o produto, como funciona e em que ordem será construído.

## Restrições
- Não editar nenhum outro arquivo. Não rodar comandos que alterem nada.
- Não incluir e-mails de pessoas, conteúdo de livros de RPG (stat blocks, textos) nem nomes de jogos comerciais como slogan.

## Relatório final do agente
Caminho do arquivo, contagem de linhas, e **a lista de contradições ou ambiguidades encontradas nos logs e como cada uma foi resolvida**.
