@AGENTS.md

# Claude Code · Searud

O conteúdo do projeto está no `AGENTS.md`, importado acima. Aqui fica só o que é específico do Claude Code.

## Idioma
Responder ao usuário em **português do Brasil, com acentuação correta**, em todas as mensagens e relatórios finais, não só nos documentos. Código, commits e branches seguem em inglês (ver "Convenções" no `AGENTS.md`).

## Skill `grill-me` (`.claude/skills/grill-me/SKILL.md`)
Entrevista o usuário uma pergunta por vez, com recomendação e ideias, e registra as decisões em `.specs/<tema>/grill.md`. Usar com critério, **não o tempo todo**:
- **Sessão completa:** quando o usuário pedir (`/grill-me <tema>`), quiser brainstorm, refinar uma feature ou alinhar algo antes de escrever specs, docs ou regras novas.
- **Rodada curta (3 a 5 perguntas):** por iniciativa própria, só na fase de planejamento, quando uma decisão importante estiver vaga. Avisar antes ("vou te grelhar rapidinho sobre X") e voltar ao que estava fazendo.
- **Não usar** para perguntar o que os logs ou o repo já respondem (citar a fonte) nem durante a execução de uma spec aprovada: a decisão já foi tomada, e uma lacuna vira "decisão proposta" no relatório final.
- Registrar nos checkpoints e no fim, não a cada pergunta. O grill produz decisões, não código nem a spec final. No encerramento, perguntar onde materializar (spec em `.specs/`, doc em `docs/` ou regra no `AGENTS.md`, ou no `CLAUDE.md` se for só do Claude Code) e só escrever depois da escolha.
