# Guia de Autoria de Conteúdo com IA · Searud (v1)

Este guia explica como criar **Criaturas**, **Itens**, **Efeitos**, **Ações**, **Classes**, **Battlemaps** e **Seeds de Campanha** em JSON para o motor de regras do Searud (`@searud/rules`), manualmente ou com o apoio de uma IA (Claude, ChatGPT ou Gemini).

Ele é autossuficiente: entregando **apenas este guia** e o arquivo `docs/schemas/v1/<tipo>.schema.json` correspondente à IA, ela consegue gerar JSON válido de primeira, aprovado na validação estrita (Zod) e no teste a seco (*dry-run*) do motor.

---

## 1. Visão rápida e regras de ouro

O Searud separa o sistema em três camadas:

1. **Motor (`@searud/rules`):** avalia fórmulas (AST pura, sem `eval`), aplica primitivas fechadas, controla duração de efeitos e emite logs com origem em português do Brasil.
2. **Regras (`sotdl` ou `free`):** definem os atributos e ajustes da campanha (`sotdl` usa os atributos fixos e boons/banes de Shadow of the Demon Lord; `free` — *Livre* — oferece apenas o motor de rolagens e contadores sem automação de regras).
3. **Conteúdo (100% do mestre):** classes, criaturas, itens, ações, efeitos, mapas e tabelas de encontro cadastrados em JSON declarativo.

### Schemas oficiais v1 (JSON Schema Draft 2020-12)

| Tipo de conteúdo | Arquivo do JSON Schema | Validador *dry-run* em `@searud/rules` |
|---|---|---|
| Efeito reutilizável | `docs/schemas/v1/effect.schema.json` | `validateAndDryRunEffect` |
| Ação isolada | `docs/schemas/v1/action.schema.json` | `validateAndDryRunAction` |
| Item de catálogo | `docs/schemas/v1/item.schema.json` | `validateAndDryRunItem` |
| Classe jogável (SotDL) | `docs/schemas/v1/character-class.schema.json` | `validateAndDryRunClass` |
| Criatura / Bestiário (SotDL) | `docs/schemas/v1/creature.schema.json` | `validateAndDryRunCreature` |
| Battlemap e encontros | `docs/schemas/v1/battlemap.schema.json` | `validateAndDryRunBattlemap` |
| Seed completa de campanha | `docs/schemas/v1/campaign-seed.schema.json` | `validateAndDryRunCampaignSeed` |

### Regras de ouro (não violar)

- **Vocabulário fechado e estrito:** todo objeto usa `"additionalProperties": false`. Não invente campos extras fora do schema.
- **Convenção de idioma (ADR 0007):**
  - **Chaves JSON:** inglês `camelCase` (`defaultDurationTurns`, `attackAttribute`, `damageType`, `visualModel`, `handPieceKey`).
  - **Discriminadores `kind`, enums, IDs/slugs, gatilhos, atributos e tags:** inglês `snake_case` minúsculo ASCII (`/^[a-z][a-z0-9_]{0,63}$/`), começando sempre por letra (ex.: `"catacomb_ghoul"`, `"deal_damage"`, `"on_turn_end"`, `"bleeding"`).
  - **Textos para humanos (`name`, `description`, `notes`, `narration`):** português do Brasil, com acentuação correta e tom *dark fantasy / low fantasy* realista.
- **Duração sempre finita:** todo efeito exige `defaultDurationTurns` (e opcional `durationTurns` em `apply_effect`) como inteiro entre **1 e 100**. Efeitos infinitos (`0` ou negativos) são rejeitados.
- **Empilhamento independente:** aplicar o mesmo efeito duas vezes gera duas instâncias independentes que rolam e expiram separadamente, em ordem de aplicação (FIFO).
- **Grid sempre quadrado:** em battlemaps, `grid.kind` é sempre `"square"` (hexágonos não existem no Searud).
- **Itens low fantasy:** a raridade (`common` até `mythic`) aparece na história, no material e no trabalho artesanal — a cor de raridade pertence apenas à interface.
- **Direitos autorais e segurança:** nunca copie stat blocks, nomes proprietários ou trechos de livros de RPG para arquivos do repositório público; crie nomes, descrições e números 100% originais. Nunca inclua e-mails reais, segredos ou binários de imagem no JSON.

---

## 2. Gramática de fórmulas e tabela de `@bindings`

Toda fórmula é uma string analisada em AST pelo motor, sem código arbitrário nem `eval`.

### 2.1 Sintaxe suportada

- **Inteiros:** `0`, `3`, `12`
- **Dados (`NdM` ou `dM`):** `1d20`, `d6`, `2d6`, `1d3`, `1d100`, `1d1000`, `1d10000` (até `100` dados por termo e até `100000` faces por dado).
- **Operadores aritméticos (com precedência padrão):** `+`, `-`, `*`, `/`, unários `+x`/`-x` e parênteses `( ... )`.
- **Funções embutidas:**
  - `floor(x)`, `ceil(x)`, `round(x)`, `abs(x)` — exatamente **1 argumento**.
  - `min(a, b, ...)`, `max(a, b, ...)` — entre **2 e 8 argumentos**.
- **Cláusulas de boons e banes (SotDL) ao final da expressão:**
  - Forma permitida: `1d20 + @agility + 1 boon`, `1d20 + @strength + 2 boons + 1 bane`, `1d20 + @will with 1 bane`, `1d20 + @intellect + @power boons`.
  - **Cancelamento 1:1:** o motor soma todos os boons e banes (fórmula + ação + efeitos/itens ativos), calcula `net = totalBoons - totalBanes`, rola `|net|d6` e soma (ou subtrai) **apenas o maior `d6`**.
  - **PROIBIDO escrever `- 1 bane` ou `- 2 boons`:** gera erro explícito `AMBIGUOUS_BOON_BANE_SIGN`. Use sempre `+ 1 bane` ou `with 1 bane` (o motor já subtrai o `d6` de banes automaticamente).
- **Divisão segura:** nunca permita divisor `0` (use `max(1, @level)` se dividir por atributo que pode ser zero).

### 2.2 Limites anti-DoS aplicados automaticamente

| Limite | Valor máximo |
|---|---|
| Comprimento da fórmula | `512` caracteres |
| Profundidade de AST / parênteses | `16` níveis |
| Total de nós na AST | `128` nós |
| Dados em um único termo `NdM` | `100` dados |
| Total de dados rolados numa avaliação (incluindo `d6` de boons/banes) | `200` dados |
| Faces por dado | `100000` faces |
| Argumentos em `min`/`max` | `8` argumentos |
| Segmentos em `@caminho` | `4` segmentos (proibidos: `__proto__`, `prototype`, `constructor`) |

### 2.3 Tabela completa de `@bindings` — Regras `sotdl`

> **Atenção:** no SotDL, `@strength`, `@agility`, `@intellect`, `@will` e `@perception` já retornam o **modificador** (`valor - 10`). Para o valor bruto, use o sufixo `_score`.

| Binding na fórmula | Valor retornado | Uso típico |
|---|---|---|
| `@strength` ou `@strength_mod` | `strengthScore - 10` | Ataques e testes de Força (`1d20 + @strength`) |
| `@agility` ou `@agility_mod` | `agilityScore - 10` | Ataques e testes de Agilidade (`1d20 + @agility`) |
| `@intellect` ou `@intellect_mod` | `intellectScore - 10` | Magias e testes de Intelecto |
| `@will` ou `@will_mod` | `willScore - 10` | Resistência mental e testes de Vontade |
| `@perception` ou `@perception_mod` | `perceptionScore - 10` | Testes de Percepção |
| `@strength_score` | Valor bruto efetivo de Força (`0..40`) | Cálculos proporcionais ou limiares |
| `@agility_score` | Valor bruto efetivo de Agilidade (`0..40`) | Defesa base sem armadura |
| `@intellect_score` | Valor bruto efetivo de Intelecto (`0..40`) | Base de Percepção |
| `@will_score` | Valor bruto efetivo de Vontade (`0..40`) | Referência de resistência |
| `@perception_score` | Valor bruto efetivo de Percepção (`0..40`) | Percepção passiva |
| `@defense` | Defesa efetiva atual | Referência defensiva |
| `@hp` | Vida atual (`0..maxHp`) | Mecânicas baseadas em vida restante |
| `@max_hp` | Vida máxima efetiva | Escalas baseadas na vitalidade total |
| `@healing_rate` | Taxa de cura (`floor(maxHp / 4) + bônus`, mín. `1`) | Fórmulas de cura (`@healing_rate`) |
| `@speed` | Deslocamento efetivo em casas do grid quadrado | Habilidades de mobilidade |
| `@power` | Poder efetivo (`0..10`) | Bônus de conjuração (`1d6 + @power`) |
| `@size` | Tamanho efetivo (`0.125..10`) | Escalas físicas |
| `@level` | Nível do personagem (`0` em criaturas) | Escalas por nível |
| `@difficulty` | Dificuldade da criatura (`0` em personagens) | Escalas de monstros |
| `@insanity` | Insanidade atual (`0` se `useInsanity: false`) | Efeitos mentais |
| `@corruption` | Corrupção atual (`0` se `useCorruption: false`) | Efeitos profanos |

### 2.4 `@bindings` — Regras `free` (*Livre*)

Em campanhas com `ruleset: "free"`, as fórmulas aceitam `@hp`, `@max_hp` e qualquer atributo numérico declarado em `customStats` da ficha, tanto plano (`@coragem`) quanto com prefixo (`1d20 + @custom.coragem`). **Deixe sempre um espaço antes de `@`** ao usar caminhos com ponto (ex.: `1d20 + @custom.coragem`).

---

## 3. Catálogo do vocabulário fechado

### 3.1 Seletores de alvo (`TargetSelector`)

| `kind` | Campos | Quando usar |
|---|---|---|
| `"self"` | — | O próprio ator da ação ou o portador do efeito no gatilho |
| `"target"` | — | Alvo único principal selecionado na ação |
| `"attacker"` | — | Quem causou o dano dentro de um gatilho reativo (`on_damaged`) |
| `"multiple"` | `maxTargets` (`1..20`) | Ação que escolhe até `N` alvos distintos |
| `"area"` | `shape`: `"square"` \| `"radius"`, `sizeSquares`: `1..20` | Ação em área medida em casas do grid quadrado |

### 3.2 Gatilhos de efeito (`TriggerEvent`)

| `event` | Momento em que dispara |
|---|---|
| `"on_apply"` | Imediatamente ao aplicar o efeito |
| `"on_turn_start"` | No início do turno do portador |
| `"on_turn_end"` | No fim do turno do portador (**padrão canônico para sangramento, veneno e queimadura**), antes de decrementar `remainingTurns` |
| `"on_hit"` | Quando o portador acerta um ataque |
| `"on_miss"` | Quando o portador erra um ataque |
| `"on_damaged"` | Quando o portador recebe dano efetivo `> 0` (com trava de recursão `MAX_TRIGGER_DEPTH = 3`) |
| `"on_expire"` | Quando `remainingTurns` chega a `0` e o efeito termina |

### 3.3 Primitivas atômicas (`AtomicEffect`)

1. **`deal_damage`**:
   - Campos: `kind: "deal_damage"`, `target`, `amount` (fórmula), `damageType`, `tags?` (0..12 tags).
   - `damageType` permitidos (14): `"physical"`, `"slashing"`, `"piercing"`, `"bludgeoning"`, `"fire"`, `"cold"`, `"lightning"`, `"acid"`, `"poison"`, `"necrotic"`, `"psychic"`, `"holy"`, `"bleed"`, `"untyped"`.
2. **`heal`**:
   - Campos: `kind: "heal"`, `target`, `amount` (fórmula), `tags?`.
3. **`apply_effect`**:
   - Campos: `kind: "apply_effect"`, `target`, `effect` (`EffectDefinition` completo), `durationTurns?` (`1..100`, sobrescreve `effect.defaultDurationTurns`).
4. **`remove_effect`**:
   - Campos: `kind: "remove_effect"`, `target`, `effectId?`, `tag?`, `mode: "oldest" | "all"`.
   - **Obrigatório** informar ao menos `effectId` ou `tag`.

### 3.4 Modificadores passivos (`PassiveModifier`)

Usados em `EffectDefinition.modifiers` e `ItemDefinition.equippedModifiers`:

1. **`modify_stat`**:
   - Campos: `kind: "modify_stat"`, `stat`, `operation`: `"add" | "multiply" | "min" | "max"`, `value` (`-1000..1000`), `perElapsedTurn?` (`boolean`, só permitido com `operation: "add"`, escala por `1 + elapsedTurns` enquanto ativo).
   - `stat` permitidos (10): `"strength"`, `"agility"`, `"intellect"`, `"will"`, `"perception"`, `"defense"`, `"max_hp"`, `"healing_rate"`, `"speed"`, `"power"`.
2. **`grant_boon`** e **`grant_bane`**:
   - Campos: `kind: "grant_boon" | "grant_bane"`, `count` (`1..10`), `appliesTo`: `"attacks" | "attribute_rolls" | "all_rolls" | "defenses_against"`, `filterAttribute?` (`"strength" | "agility" | "intellect" | "will"`), `filterTags?` (0..12 tags).
   - `"defenses_against"` aplica o boon/bane a **quem ataca o portador** (ex.: alvo desequilibrado concede `grant_boon` com `appliesTo: "defenses_against"`).
3. **`bonus_damage`**:
   - Campos: `kind: "bonus_damage"`, `amount` (fórmula), `damageType?`, `requiredTags` (array não vazio de 1..12 tags que devem estar todas presentes no dano/ação).

### 3.5 Modos de resolução de ação (`ActionDefinition.resolution`)

1. **`attack`**:
   - `attackAttribute?` (`"strength" | "agility" | "intellect" | "will"`) e/ou `rollFormula?` (pelo menos um é obrigatório; se omitir `rollFormula`, o motor usa `"1d20 + @<attackAttribute>"`).
   - `boons?` (`0..10`), `banes?` (`0..10`).
   - `defenseStat`: `"defense" | "strength_score" | "agility_score" | "intellect_score" | "will_score"`.
   - `onHit`: 1..10 `AtomicEffect` (obrigatório ter pelo menos 1).
   - `onMiss?`: 0..10 `AtomicEffect`.
2. **`challenge`**:
   - `attribute`: `"strength" | "agility" | "intellect" | "will" | "perception"`.
   - `targetNumber`: inteiro `1..40` (padrão `10` no SotDL).
   - `boons?`, `banes?`, `onSuccess` (0..10 efeitos), `onFailure?` (0..10 efeitos).
3. **`automatic`**:
   - `effects`: 1..10 `AtomicEffect` executados diretamente sem rolagem de acerto.

### 3.6 Restrições importantes por tipo de conteúdo

- **Itens (`item.schema.json`):**
  - `rarity`: `"common" | "uncommon" | "rare" | "epic" | "legendary" | "mythic"`.
  - `category` × `equipSlot` permitido:
    - `"weapon"` → `"main_hand" | "off_hand" | "two_hand"` (**exige `handPieceKey`**!).
    - `"armor"` → `"armor" | "head"`.
    - `"shield"` → `"off_hand"`.
    - `"consumable"` → `null` (sempre na bolsa; use `consumeOnUse: true` se gastar carga ao usar).
    - `"relic"` ou `"gear"` → qualquer slot (`main_hand`, `off_hand`, `two_hand`, `armor`, `head`, `accessory`) ou `null`.
- **Classes (`character-class.schema.json`):**
  - `armorStyles`: de **2 a 3** estilos com `id` únicos dentro da classe.
  - `startingEquipmentIds`: slugs que existam em `items` da campanha.
- **Criaturas (`creature.schema.json`):**
  - `actions`: ao menos **1** ação (até 20), com `id` únicos.
  - `passiveEffects?`: até 10 `EffectDefinition` aplicados automaticamente ao entrar em cena (com `id` únicos).
- **Battlemap e Tabelas de Encontro (`battlemap.schema.json`):**
  - `grid.kind` é obrigatoriamente `"square"` (`columns` e `rows` `4..200`, `cellSizePx` `32..512`).
  - Todas as coordenadas (`playerSpawns`, `interactions`, `localities.area`) devem ficar dentro de `0..columns-1` e `0..rows-1`.
  - Em `encounterTable`, `dice` deve ser um termo de dado puro (`"1d6"`, `"1d8"`, `"2d6"`) e `entries` deve cobrir **exatamente** todos os resultados possíveis `minRoll..maxRoll` sem nenhuma lacuna e sem sobreposição.
  - `outcome.kind` aceita `"creatures"`, `"ambient"`, `"npc"` (`attitude`: `"hostile" | "wary" | "neutral" | "friendly"`), `"hazard"` ou `"nothing"`.

---

## 4. Exemplos originais validados

Todos os exemplos abaixo são criações originais do Searud e passam integralmente pelos validadores *dry-run*.

### 4.1 Efeito periódico + maldição escalonada (`effect.schema.json`)

```json
{
  "id": "bleeding",
  "name": "sangramento",
  "description": "Ferimento aberto que drena sangue ao fim de cada turno.",
  "visualIcon": "bleeding",
  "tags": ["bleed"],
  "defaultDurationTurns": 2,
  "modifiers": [],
  "triggers": [
    {
      "event": "on_turn_end",
      "effects": [
        {
          "kind": "deal_damage",
          "target": { "kind": "self" },
          "amount": "1d3",
          "damageType": "bleed"
        }
      ]
    }
  ]
}
```

Exemplo de maldição com penalidade cumulativa por turno (`perElapsedTurn: true`):

```json
{
  "id": "rust_curse",
  "name": "maldição da ferrugem",
  "description": "Enrijece as juntas (-1 de Agilidade por turno) e reduz o deslocamento pela metade.",
  "visualIcon": "rust_curse",
  "tags": ["curse"],
  "defaultDurationTurns": 3,
  "modifiers": [
    {
      "kind": "modify_stat",
      "stat": "agility",
      "operation": "add",
      "value": -1,
      "perElapsedTurn": true
    },
    {
      "kind": "modify_stat",
      "stat": "speed",
      "operation": "multiply",
      "value": 0.5
    }
  ],
  "triggers": []
}
```

### 4.2 Criatura completa com ataque, efeito periódico e reação (`creature.schema.json`)

```json
{
  "id": "ash_wailer",
  "name": "Lamentador de Cinza",
  "description": "Vulto envolto em mortalha carbonizada cujo toque rasga a carne e espalha brasas quando ferido.",
  "visualModel": "ash_wailer",
  "difficulty": 25,
  "size": 1,
  "tags": ["undead", "fire"],
  "attributes": {
    "strength": 11,
    "agility": 12,
    "intellect": 9,
    "will": 13
  },
  "maxHp": 22,
  "defense": 13,
  "perceptionBonus": 1,
  "speed": 6,
  "power": 1,
  "actions": [
    {
      "id": "charred_talons",
      "name": "Garras Carbonizadas",
      "description": "Golpe rápido que abre cortes ardentes.",
      "tags": ["melee", "bleed"],
      "target": { "kind": "target" },
      "resolution": {
        "kind": "attack",
        "attackAttribute": "agility",
        "boons": 1,
        "defenseStat": "defense",
        "onHit": [
          {
            "kind": "deal_damage",
            "target": { "kind": "target" },
            "amount": "1d6 + 2",
            "damageType": "slashing"
          },
          {
            "kind": "apply_effect",
            "target": { "kind": "target" },
            "durationTurns": 2,
            "effect": {
              "id": "bleeding",
              "name": "sangramento",
              "description": "Ferimento aberto que causa dano ao fim do turno.",
              "visualIcon": "bleeding",
              "tags": ["bleed"],
              "defaultDurationTurns": 2,
              "modifiers": [],
              "triggers": [
                {
                  "event": "on_turn_end",
                  "effects": [
                    {
                      "kind": "deal_damage",
                      "target": { "kind": "self" },
                      "amount": "1d3",
                      "damageType": "bleed"
                    }
                  ]
                }
              ]
            }
          }
        ]
      }
    }
  ],
  "passiveEffects": [
    {
      "id": "ember_shroud",
      "name": "mortalha de brasa",
      "description": "Ao sofrer dano, projeta faíscas ardentes contra quem atacou.",
      "visualIcon": "ember_shroud",
      "tags": ["fire", "aura"],
      "defaultDurationTurns": 100,
      "modifiers": [],
      "triggers": [
        {
          "event": "on_damaged",
          "effects": [
            {
              "kind": "deal_damage",
              "target": { "kind": "attacker" },
              "amount": "1d3",
              "damageType": "fire",
              "tags": ["fire"]
            }
          ]
        }
      ]
    }
  ]
}
```

### 4.3 Item arma com bônus por tag (`item.schema.json`)

```json
{
  "id": "cinder_brand_mace",
  "name": "Maça Marcada de Forja",
  "description": "Cabeça de ferro escurecido gravada com runas gastas que aquecem em golpes de fogo.",
  "rarity": "rare",
  "category": "weapon",
  "equipSlot": "main_hand",
  "visualIcon": "cinder_brand_mace",
  "handPieceKey": "hand_cinder_brand_mace",
  "tags": ["melee", "fire"],
  "equippedModifiers": [
    {
      "kind": "bonus_damage",
      "amount": "1d3",
      "damageType": "fire",
      "requiredTags": ["fire"]
    }
  ],
  "grantedActions": [
    {
      "id": "forged_smash",
      "name": "Golpe de Forja",
      "description": "Pancada pesada com impacto incandescente.",
      "tags": ["melee", "fire"],
      "target": { "kind": "target" },
      "resolution": {
        "kind": "attack",
        "attackAttribute": "strength",
        "defenseStat": "defense",
        "onHit": [
          {
            "kind": "deal_damage",
            "target": { "kind": "target" },
            "amount": "1d6 + 1",
            "damageType": "bludgeoning",
            "tags": ["fire"]
          }
        ]
      }
    }
  ],
  "consumeOnUse": false
}
```

---

## 5. Templates de prompt para usar com IA

Anexe sempre este guia (`docs/regras/guia-conteudo-ia.md`) junto com o JSON Schema específico em `docs/schemas/v1/`.

### 5.1 Prompt — Gerar Criatura (`creature.schema.json`)

```text
Você está criando uma criatura 100% original para o VTT Searud (Regras SotDL, tom dark fantasy / low fantasy).
Anexei o guia `docs/regras/guia-conteudo-ia.md` e o JSON Schema `docs/schemas/v1/creature.schema.json`.

Pedido do mestre:
- Conceito da criatura: [DESCREVA AQUI, ex.: "cão esquelético coberto de cinzas que caça em ruínas"]
- Dificuldade aproximada: [ex.: 10, 25 ou 50]
- Mecânica marcante desejada: [ex.: "mordida com 1 boon que aplica sangramento por 2 turnos e reação ao sofrer dano"]

Regras obrigatórias:
1. Retorne APENAS um único objeto JSON válido (sem comentários, sem texto fora do bloco JSON).
2. Respeite estritamente `creature.schema.json` (additionalProperties: false, sem campos inventados).
3. Use chaves em inglês camelCase, IDs/slugs/tags/discriminadores em inglês snake_case e textos (name, description) em português do Brasil com acentuação correta.
4. Use apenas os @bindings oficiais do SotDL (ex.: @strength, @agility, @intellect, @will, @defense, @power). Nunca escreva "- 1 bane"; use "+ 1 bane".
5. Todo efeito precisa ter defaultDurationTurns inteiro entre 1 e 100.
6. Não copie nomes, textos ou fichas de nenhum livro de RPG existente; invente tudo de forma original.
```

### 5.2 Prompt — Gerar Item (`item.schema.json`)

```text
Você está criando um item 100% original de low fantasy sombrio para o VTT Searud.
Anexei `docs/regras/guia-conteudo-ia.md` e `docs/schemas/v1/item.schema.json`.

Pedido do mestre:
- Tipo e conceito: [ex.: "atadura embebida em ervas que cura 1d6 e remove sangramento" ou "espada rara de ferreiro de fronteira"]
- Raridade: [common | uncommon | rare | epic | legendary | mythic]

Regras obrigatórias:
1. Retorne APENAS um único objeto JSON válido conforme `item.schema.json` (additionalProperties: false).
2. Respeite a compatibilidade category × equipSlot:
   - weapon -> main_hand | off_hand | two_hand (OBRIGATÓRIO preencher handPieceKey!)
   - armor -> armor | head
   - shield -> off_hand
   - consumable -> equipSlot: null (use consumeOnUse: true se gastar carga)
   - relic / gear -> qualquer slot ou null
3. Descreva a raridade pelo material, idade, marcas de uso e trabalho artesanal — nunca cite cores de raridade na descrição.
4. Use apenas fórmulas válidas e @bindings oficiais do SotDL.
```

### 5.3 Prompt — Gerar Efeito / Maldição (`effect.schema.json`)

```text
Você está criando um efeito ou maldição 100% original para o VTT Searud.
Anexei `docs/regras/guia-conteudo-ia.md` e `docs/schemas/v1/effect.schema.json`.

Pedido do mestre:
- Conceito mecânico: [ex.: "maldição que enfraquece a agilidade em -1 por turno por 3 turnos e corta o deslocamento pela metade"]

Regras obrigatórias:
1. Retorne APENAS um único objeto JSON válido conforme `effect.schema.json` (additionalProperties: false).
2. Defina defaultDurationTurns inteiro entre 1 e 100 (efeitos infinitos são proibidos).
3. Para dano contínuo (sangramento, veneno, queimadura), use trigger "on_turn_end" com target { "kind": "self" }.
4. Se usar modify_stat com perElapsedTurn: true, a operação deve ser obrigatoriamente "add".
5. Use nome curto e natural em português do Brasil em `name` (pois aparece no log como "Baldo tomou 3 de dano, origem: <name>").
```

---

## 6. Validação *dry-run* e correção de erros

Antes de salvar qualquer JSON gerado manualmente ou por IA, passe o objeto pelo validador *dry-run* correspondente em `@searud/rules`. Ele executa **três camadas**:

1. **Schema Zod estrito (`jitless: true`):** tipos, limites anti-DoS, sintaxe da AST de fórmulas e chaves desconhecidas.
2. **Checagem semântica:** valida que todos os `@bindings` pertencem às Regras escolhidas (`sotdl` ou `free`), que não há IDs duplicados e que referências cruzadas (`startingEquipmentIds`, `creatureId`, `effectId`) existem.
3. **Execução simulada (*dry-run*):** instancia atores sintéticos com `createSeededRng(1)`, equipa itens, aplica efeitos, executa ações e roda `advanceTurnStart` + `advanceTurnEnd`, capturando erros de tempo de execução como divisão por zero (`10 / (@level - @level)`).

### Exemplo de uso em TypeScript

```ts
import { validateAndDryRunCreature } from '@searud/rules';

const resultado = validateAndDryRunCreature(jsonGeradoPelaIa);

if (!resultado.ok) {
  for (const issue of resultado.issues) {
    console.error(`[${issue.code}] ${issue.path}: ${issue.message}`);
    console.info(`  Sugestão: ${issue.suggestion}`);
  }
} else {
  // resultado.data está tipado, validado e testado a seco
}
```

### Ciclo de autocorreção com a IA

Se `resultado.ok === false`, copie a lista `resultado.issues` (cada item tem `path`, `code`, `message` e `suggestion` em português) e envie de volta para a IA:

```text
O validador dry-run do Searud rejeitou o JSON com os problemas abaixo.
Corrija apenas os campos indicados e devolva o JSON completo válido:

[COLE AQUI resultado.issues EM JSON]
```

### Códigos de erro mais comuns

| Código | Causa típica | Como resolver |
|---|---|---|
| `UNRECOGNIZED_KEYS` | A IA inventou um campo fora do schema | Remover a chave listada |
| `UNKNOWN_ATTRIBUTE` | Uso de `@agilidade` ou atributo inexistente no SotDL | Trocar pelo binding oficial da seção 2.3 (ex.: `@agility`) |
| `AMBIGUOUS_BOON_BANE_SIGN` | Fórmula com `- 1 bane` ou `- 2 boons` | Trocar para `+ 1 bane` ou `with 1 bane` |
| `DIVISION_BY_ZERO` | Divisor `0` em fórmula durante a simulação | Usar divisor positivo ou `max(1, @atributo)` |
| `INVALID_DURATION` | `defaultDurationTurns` igual a `0` ou ausente | Definir inteiro entre `1` e `100` |
| `INCOMPATIBLE_EQUIP_SLOT` | `equipSlot` incompatível com `category` | Ajustar conforme a tabela da seção 3.6 |
| `MISSING_HAND_PIECE_KEY` | Item `category: "weapon"` sem `handPieceKey` | Informar `handPieceKey` em `snake_case` |
| `ENCOUNTER_RANGE_GAP` / `ENCOUNTER_RANGE_OVERLAP` | Faixas da tabela de encontro não cobrem exatamente `minRoll..maxRoll` | Ajustar `rangeMin`/`rangeMax` sem lacunas nem sobreposições |
| `INVALID_GRID_KIND` | `grid.kind` diferente de `"square"` | Definir `"grid": { "kind": "square", ... }` |

### Regenerando os JSON Schemas após evoluir `@searud/rules`

Sempre que um schema Zod de Conteúdo em `packages/rules/src/` mudar, execute na raiz do monorepo:

```bash
node packages/rules/scripts/export-json-schemas.mjs
```

O teste `packages/rules/src/json-schema.test.ts` (rodado em todo `pnpm test` e `pnpm check`) garante que os 7 arquivos em `docs/schemas/v1/` permanecem idênticos a `buildContentJsonSchemas()`.
