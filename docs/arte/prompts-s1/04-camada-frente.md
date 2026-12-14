# Camada 4 · Estrada, árvores mortas e lanterna (primeiro plano)

**Anexe, nesta ordem:**
1. `docs/arte/moodboard/v1-cena-gemini.png` (referência de estilo)
2. `apps/web/src/assets/scene/title-background.webp` (ou `docs/arte/i2/tela-inicial.jpeg`, referência da cena)

**Salve como:** `docs/arte/s1/camada-frente.png`
**Para que serve:** Camada mais próxima do parallax (`scene/title-layer-foreground.webp`), com a estrada torta, galhos/árvores mortas nas bordas, placa quebrada e a lanterna pendurada (cujo tremor de luz é feito em CSS por cima). O fundo magenta `#FF00FF` é removido pelo pipeline.

```
Use the FIRST attached image as the style reference: hand-painted heavy warm-black ink outlines of varied thickness, flat muted earth palette with hard-edged shading, short ink hatching, grim low fantasy mood. Do NOT copy its composition, characters, buildings, fireball or hexagonal grid.
Use the SECOND attached image as the exact scene reference: reproduce ONLY its foreground elements in the same positions and scale — the crooked muddy road winding up from the bottom edge, the gnarled dead trees and branches framing the far left and far right edges, the broken wooden signpost, and the hanging iron lantern near the road (with a small dull warm flame inside, NO wide glow halo over the background).

Paint ONLY the foreground parallax layer for a 2D title screen, 16:9 wide landscape, isolated as a clean cutout.
Content: foreground muddy earth, stones, dry grass tufts and the crooked road occupying the bottom ~28% of the frame; the broken signpost and hanging iron lantern rising cleanly from the foreground on the right-of-center side; gnarled dead tree trunks and overhanging bare branches framing the extreme right edge and lightly framing the bottom-left edge while keeping the left-center menu area completely open and unobstructed.
Exclude completely: NO sky, NO clouds, NO distant hills, NO castle or keep, NO village, NO mid-distance forest, NO characters. The entire upper and middle center of the canvas must remain empty magenta so the keep and sky layers show cleanly behind it.
Background: all open space around the road, signpost, lantern and branches MUST be a flat, solid, uniform pure magenta #FF00FF background with NO gradient, NO fog, NO glow spill onto the magenta, and crisp heavy ink outlines along every silhouette edge so it can be cleanly cut out.
Palette: ink #0e0a08; dark earth and bark #1c1919, #2c2721, #3c2c21; mud and dead wood #4c3c32, #604432, #69584b; pale highlights #7d6c5c, #ad8d70; tiny flame inside lantern #ae663b, #db7431. No bright blue, green or purple.
No text, no logo, no UI, no watermark.
Avoid: large orange glow halo around the lantern (glow is added by CSS), soft foggy edges against magenta, magenta reflections on bark, blocking the left-third menu area, photorealism, glossy 3D look.
```
