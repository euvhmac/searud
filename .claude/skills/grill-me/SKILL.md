---
name: grill-me
description: Entrevista o usuário a fundo sobre uma ideia, feature ou plano até os dois chegarem ao mesmo entendimento. Percorre cada galho da árvore de decisões, uma pergunta por vez, e a cada pergunta dá uma recomendação e sugere ideias. Use quando o usuário pedir para ser entrevistado ou "grelhado", quiser fazer brainstorm, refinar uma feature ou alinhar algo antes de escrever specs (.specs/), docs ou CLAUDE.md. Também use por iniciativa própria na fase de planejamento quando uma decisão importante estiver vaga, com uma rodada curta e não uma sessão inteira.
---

# Grill-me

Entreviste o usuário até que vocês dois tenham **o mesmo entendimento** da ideia. Não é um questionário. É uma conversa em que você pressiona onde está vago e contribui com ideias próprias.

## Dois modos

- **Sessão completa:** o usuário pediu (`/grill-me <tema>`). Percorra a árvore inteira do tema.
- **Rodada curta:** você percebeu, no meio do planejamento, que uma decisão está vaga. Avise ("vou te grelhar rapidinho sobre X") e faça de 3 a 5 perguntas só sobre aquele ponto. Depois volte ao que estava fazendo. Não transforme toda conversa em entrevista.

## Antes de perguntar

1. Leia o que já existe: `docs/`, `.specs/`, `CLAUDE.md`, o código e logs de grill anteriores (`.specs/**/grill.md`).
2. **Não pergunte o que o repositório já responde.** Se a resposta está lá, cite a fonte e só peça confirmação quando houver dúvida.
3. Monte para você a árvore de decisões do tema: os galhos e quais decisões dependem de quais. Comece pelas decisões que destravam as outras (raiz → folhas).

## Formato de cada pergunta

Uma pergunta por vez. Junte no máximo 2 ou 3 quando forem tão acopladas que não faz sentido separar.

```
**P<n> · <galho da árvore>**
<pergunta direta, com um cenário concreto quando ajudar>

- **Minha recomendação:** <resposta> (<por quê, em uma frase>)
- **Alternativas:** <A> · <B> (trade-off de cada uma em poucas palavras)
- **Ideia:** <opcional: algo que o usuário talvez não tenha considerado>
```

Quando as opções forem poucas, discretas e mutuamente exclusivas, pode usar a ferramenta `AskUserQuestion` com a recomendação como primeira opção. Para perguntas abertas, use texto normal.

## Como conduzir

- **Pressione o que está vago.** Respostas como "depois a gente vê", "tanto faz" ou "algo tipo X" pedem concretização. Peça um exemplo ou proponha um cenário real (por exemplo, "na sessão de sábado, o jogador fica Frightened no meio do combate: o que aparece na tela dele?").
- **Aponte contradições** com decisões anteriores, citando a decisão (ex.: "isso conflita com a D3").
- **Teste os extremos:** o que acontece quando dá errado, com volume, offline, com um jogador novo?
- **Sugira ativamente.** A cada 3 ou 4 perguntas, ou quando enxergar uma oportunidade, traga ideias: padrões conhecidos, como concorrentes resolvem, simplificações, cortes de escopo. Deixe claro que é sugestão: quem decide é o usuário.
- **Discorde quando for o caso.** Não concorde por educação. Se a ideia tem um problema, diga qual e proponha outro caminho.
- **Aceite "não sei" ou "decide você".** Registre a sua recomendação como decisão **provisória** e siga em frente.
- **Não invente fatos** sobre ferramentas, bibliotecas ou mercado. Pesquise ou marque como hipótese.
- **Não escreva código nem a spec final durante o grill.** O grill produz decisões, não artefatos.

## Checkpoints

A cada 5 decisões, mais ou menos, mostre um resumo curto:

- **Decidido:** D1…Dn, uma linha cada
- **Em aberto:** o que ainda falta
- **Estacionamento:** ideias boas que ficaram para depois

Pergunte se quer seguir, aprofundar um galho ou parar.

## Registro

Mantenha o log em `.specs/<tema>/grill.md` (use o tema em kebab-case). Atualize em cada checkpoint e no fim, não a cada pergunta.

```markdown
# Grill: <tema>
Atualizado em: <AAAA-MM-DD>

## Contexto
<2-4 linhas: o que é e por que importa>

## Decisões
- **D1** · <decisão> · <motivo> · [firme | provisória]

## Em aberto
- <pergunta> (bloqueia: D?)

## Estacionamento (ideias para depois)
- <ideia> · <origem: usuário | sugestão do Claude>

## Fora de escopo
- <item> · <motivo>
```

## Encerramento

Encerre quando os galhos relevantes estiverem resolvidos ou quando o usuário pedir. Faça três coisas:

1. Mostre o resumo final (decidido / em aberto / estacionamento).
2. Atualize o `grill.md`.
3. Pergunte onde materializar as decisões: spec da feature em `.specs/`, docs em `docs/` ou regras no `CLAUDE.md`. Só escreva depois que o usuário escolher.
