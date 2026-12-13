# Moodboard v0: direção visual

**Objetivo:** ver o "dark fantasy pesado" antes de escrever a bíblia de arte. São **3 variações** do mesmo estilo-base (referências: Darkest Dungeon + Warhammer), cada uma com **1 cena de jogo** + **1 teste de ícones**.

**Como usar**
1. Cole cada prompt no Gemini e no ChatGPT (vale comparar os dois modelos).
2. Salve as imagens em `docs/arte/moodboard/` com o nome `v1-cena-gemini.png`, `v1-icones-chatgpt.png` etc.
3. Me avise: eu abro as imagens, comparamos e destilamos a bíblia de arte a partir da favorita (ou de uma mistura).

**Por que os prompts estão em inglês:** os modelos de imagem seguem melhor instruções em inglês.

**Por que os prompts não citam "Darkest Dungeon" nem "Warhammer" pelo nome:** descrever as características do estilo (traço, paleta, luz, proporção) gera uma arte **nossa**. Citar o jogo tende a copiar a identidade dele, e alguns modelos recusam ou limitam esse tipo de pedido.

---

## Base comum (cole antes de cada variação)

```
Concept art for an original 2D dark fantasy tactical RPG played on a hexagonal grid.
Camera: fixed 3/4 top-down view, about 45 degrees, like a strategy game. We see both the
roofs and the facades of buildings, and characters full body. A subtle hexagonal grid is
etched into the ground (worn lines, not glowing).
Scene: night, a ruined medieval village rotting under a demonic plague. Mud, broken carts,
a collapsed chapel, gallows, corpses under cloth, torches and braziers as the only warm
light. Four adventurers stand on separate hexes. One of them, a scarred human warrior in
dented plate armor and a ragged red cloak, is casting a fireball toward a hulking demon
with cracked charcoal skin, too many teeth and burning eyes, standing three hexes away
near the chapel. The fireball is the brightest thing in the image and lights the
surrounding hexes orange.
Characters are small relative to the scene (as in a strategy game), with strong, readable
silhouettes.
Format: 16:9, no text, no UI, no logos, no watermark.
Avoid: cute or chibi proportions, anime style, low-poly or glossy 3D render look,
saturated cartoon colors, clean or heroic high-fantasy vibe.
```

## Variação 1: "Tinta gótica"

```
Style: hand-painted 2D illustration with heavy black ink outlines of varied thickness,
flat muted colors with hard-edged shadows, strong chiaroscuro where large areas fall into
pure black, a slightly grotesque and elongated anatomy, subtle parchment/paper grain.
Palette: bone white, dried-blood red, bruised purple, ash grey, with the fire as the only
warm saturated color. Mood: dread, madness, decay.
```

## Variação 2: "Óleo sujo medieval"

```
Style: painterly oil-on-canvas look with visible brush strokes, grime, rust, mud and soot
on everything, realistic proportions, heavy weathered materials (leather, iron, rotten
wood, wet stone). Palette: brown, umber, slate grey and sickly green, desaturated, with
the fire and torches as warm accents. Mood: brutal, filthy, grim medieval warfare.
```

## Variação 3: "Mistura: tinta + óleo, frio × fogo"

```
Style: painted 2D illustration combining confident black ink outlines on characters and
creatures with textured, painterly oil-like backgrounds. Cold, desaturated blue-grey night
palette everywhere; fire, embers and the demon's eyes are the only warm colors, creating a
strong cold/warm contrast. Grounded, slightly exaggerated proportions. Mood: oppressive,
heavy, every light source feels precious.
```

---

## Teste de ícones (rode com o estilo de cada variação)

Troque `[ESTILO]` pelo parágrafo "Style:/Palette:" da variação.

```
Inventory icon sheet for an original 2D dark fantasy RPG. [ESTILO]
Show the SAME one-handed longsword five times in a row, from left to right representing
item rarity: common (plain, chipped iron), uncommon (better forged, leather grip),
rare (etched runes, faint cold glow), epic (blackened steel, purple corruption veins),
legendary (demonic relic, molten cracks, ember particles).
Each sword sits inside an identical square inventory frame made of dark iron; the frame's
border color/glow changes by rarity (grey, green, blue, purple, orange).
Transparent or flat dark background, centered, consistent lighting from the top-left,
no text.
```

---

## Teste de interface (UI)

A interface inteira segue o dark fantasy "demoníaco". O **esqueleto** vem de BG3/WoW (hotbar, tooltips, painel de personagem) e a **pele** vem de Diablo/Warhammer. Rode o prompt com cada material abaixo.

```
Game UI mockup for an original 2D dark fantasy tactical RPG, 16:9 screenshot of the
in-session HUD over a dim hex map (the map is blurred, the UI is the focus).
Elements: bottom-center action hotbar with 10 square skill slots (fire, blade, shield,
potion icons) and two round resource orbs at its sides (health in deep red, a second
resource in sickly green); top-center turn order bar with 5 small character portraits;
left side party frames with portraits, health bars and small status-effect icons with
turn counters; one item tooltip open showing an epic longsword (name in a purple header,
stats lines, a short flavor text line), and a large d20 die glowing in the center of the
screen as if a roll was just requested by the game master.
UI material: [MATERIAL]
Typography: sharp blackletter-inspired display font for titles, clean readable serif for
stats. Readability first: text must be legible, strong contrast on dark panels.
No real game logos, no real text other than short placeholder words.
```

**Materiais** (troque `[MATERIAL]`):
- **M1, Inferno forjado:** `blackened forged iron frames with rivets and claw-like corners, cracked leather panels, runes engraved in the metal glowing like embers, hellfire red and burnt orange accents.`
- **M2, Grimório imperial:** `stained and torn parchment panels, wax seals, chains, tarnished dark gold filigree, ink splatters, blood-red ribbons, a grim religious-military feel.`
- **M3, Relíquia profana:** `bone and horn frames, stitched dark leather, teeth and spine motifs kept subtle, dried blood stains, dim purple-red corrupted glow.`

---

## O que observar ao comparar
- **Peso:** passa a sensação de decadência e perigo, ou parece só "escuro"?
- **Leitura:** dá para distinguir aliados, inimigo e hexes de relance? (Na mesa isso importa mais que o detalhe.)
- **Fogo:** a magia "explode" na tela? É o momento de tensão do jogo.
- **Ícones:** a raridade é óbvia em meio segundo? O estilo continua legível em tamanho pequeno?
- **Viabilidade:** o modelo consegue repetir o estilo? (Teste rodar o mesmo prompt duas vezes.)
