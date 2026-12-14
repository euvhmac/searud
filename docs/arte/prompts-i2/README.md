# Prompts da I2 (marca e design system)

Um prompt por arquivo. Para cada um:
1. Abra uma **conversa nova** no Gemini.
2. **Anexe a imagem-mestre** (`docs/arte/moodboard/v1-cena-gemini.png`).
3. Cole o bloco de código do arquivo.
4. Se gostar, salve a imagem em `docs/arte/i2/` com o nome indicado e me diga o modelo usado (Gemini ou ChatGPT) e a data: é a proveniência que acompanha a imagem no repo (exploração D28). Se não gostar, peça variações na mesma conversa ("make 3 more variations, same rules").

Não precisa otimizar nem recortar: eu converto para WebP, tiro o fundo magenta, fatio em 9 partes e confiro cada imagem no checklist da bíblia (seção 12) antes de entrar no repo.

**Ordem sugerida:** comece pelos dois de validação (01 e 02). Se o HUD (02) sair bom, ele vira a referência: nas peças de 05 a 14, anexe também a imagem do HUD como segunda imagem e cole antes do prompt esta linha: `The SECOND attached image is the approved HUD of this game: match its iron, leather, rivets, runes and line weight exactly.`

| # | Arquivo | Salve como |
|---|---|---|
| 01 | [Ícones de raridade (validação da bíblia, seção 8)](01-icones-raridade.md) | `docs/arte/i2/icones-v2.png` (descartado) |
| 02 | [HUD da sessão (validação da bíblia, seção 9)](02-hud-sessao.md) | `docs/arte/i2/ui-hud-v2.jpeg` |
| 03 | [Logo: emblema (símbolo sem texto)](03-logo-emblema.md) | `docs/arte/i2/logo-emblema-1.png` e `logo-emblema-2.png` |
| 04 | [Logo: letreiro "SEARUD"](04-logo-letreiro.md) | `docs/arte/i2/logo-letreiro.png` |
| 05 | [Moldura de janela (com barra de título)](05-moldura-janela.md) | `docs/arte/i2/moldura-janela.png` |
| 06 | [Painel de couro (fundo de conteúdo)](06-painel-couro.md) | `docs/arte/i2/painel-couro.jpeg` |
| 07 | [Botão em 4 estados](07-botao-estados.md) | `docs/arte/i2/botao-estados.png` |
| 08 | [Slot de item (vazio)](08-slot-item.md) | `docs/arte/i2/slot-item.png` |
| 09 | [Painel de tooltip (com faixa de título)](09-tooltip.md) | `docs/arte/i2/tooltip.png` |
| 10 | [Moldura de barra (vida e recursos)](10-barra-vida.md) | `docs/arte/i2/barra-moldura.png` |
| 11 | [Moldura de orbe (recurso redondo)](11-orbe.md) | `docs/arte/i2/orbe-moldura.png` |
| 12 | [Campo de formulário](12-campo-formulario.md) | `docs/arte/i2/campo-formulario.png` |
| 13 | [Faixa de notificação](13-notificacao.md) | `docs/arte/i2/notificacao.png` |
| 14 | [Divisor ornamental](14-divisor.md) | `docs/arte/i2/divisor.png` |
| 15 | [Ícones da interface (folha)](15-icones-interface.md) | `docs/arte/i2/icones-interface.png` |
| 16 | [Arte da tela inicial (cena completa)](16-tela-inicial.md) | `docs/arte/i2/tela-inicial.jpeg` |
