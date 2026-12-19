# Rooftop Shade — Build Plan

This file is the single source of truth for **what we build, in what order, and who is working on what**.
The story is in [STORY.md](STORY.md). The original pitch is `Fortress Assassin Game Plan.pdf` (where the
two disagree, STORY.md and this file win).

**Rule for every session (human or Claude):** read this file first, take a task from "Next up", mark it
in the **Work board** below, and update the board when you finish. Never edit a file another active task owns.

---

## 1. Decisions that are fixed

| Topic | Decision |
|---|---|
| Platform | Web browser, mouse and keyboard, Three.js r187 in `vendor/`, no build step |
| Assets | Everything generated in code (models, textures, sound). No downloaded models |
| View | First person with visible hands |
| Setting | Sangarh, a Mughal-style red sandstone fortress city (invented) |
| People | Stylised, faces mostly covered, recognised by clothes, walk and voice lines |
| Story | Fixed and linear: Prologue, 7 main missions (M1–M7), 1 ending |
| The kill | Only one way: secret passage into the Moon Chamber (M7) |
| Side quests | Exactly 5 (S1–S5). Each one makes a main mission easier, never changes the ending |
| Time | 3 days × 4 slots (Morning, Afternoon, Evening, Night). Main missions have fixed slots |
| Getting caught | Never restart. Azar wakes in the step-well prison and escapes. The escape costs a slot |
| Dialogue | Spoken between characters and Azar, not narrated |
| Play style | Mainly stealth. Fighting is simple and only works one-on-one (see 1a) |
| Weapon | One dagger, always carried, no slot. S5 swaps it for Daud's chisel for the final strike |
| Inventory | 4-slot tool belt (keys 1–4) for usable items. Story items go on the journal board, not in slots (see 1b) |

### 1a. Combat rules (decided 6 Dec 2026)

- **Controls:** left mouse = strike, right mouse = block, **E** = takedown.
- **Takedown:** silent, from behind on an unaware guard (already works), or from the front on a guard
  who is **stunned** (after a successful block or a few strikes).
- **One-on-one only.** A fight is loud: every guard within earshot becomes alert and joins in. Against
  two or more guards Azar loses quickly, so the right move is to run, hide or avoid the fight.
- **Losing a fight = captured**, never death: fade out, step-well prison, escape, the slot is lost.
- Guards fight back with simple attacks you can see coming (wind-up, then a swing or a spear thrust)
  that you can block or step away from.
- **M7 fight:** the story's fight in the Moon Chamber is the one scripted exception. The room is narrow,
  so the guards come at Azar one or two at a time. With S2 done it's only 2 guards.

### 1b. Inventory rules (decided 6 Dec 2026)

- **Dagger:** always on Azar, no slot needed.
- **Tool belt, 4 slots, keys 1–4:** items you use with your hands. Select with 1–4 or the mouse wheel,
  use with left mouse (when no guard is close, otherwise left mouse is a strike) or E at the right spot.
  - **Pebbles:** throw to make a noise and draw a guard away (always available, refill from the ground).
  - **Cord:** S1 kite fight.
  - **Sleeping draught:** M6, poured into the guards' water jars (from S3).
  - **Carried disguise prop:** tray, lamp or linen in M3 and M6. While it's in your hands, servant
    disguise holds.
- If the belt is full, picking up a new tool asks which one to swap.
- **Story items take no slot** and show up as pins on the journal board: Mir Bakhsh's list, the Wazir's
  letters, palace papers, the wax copy of the seal, the Kotwal's journal, Daud's drawings and chisel.
  The game checks them by itself (for example, carrying the palace papers opens the inner palace gate).

## 2. Open questions (need your answer before the stage that uses them)

| # | Question | Needed by | Suggested answer |
|---|---|---|---|
| ~~Q1~~ | ~~Combat and inventory~~ | — | **Answered:** simple one-on-one fights, 4-slot tool belt. See 1a and 1b |
| ~~Q2~~ | ~~Voices~~ | — | **Answered:** subtitles with speaker names first, voices maybe later |
| ~~Q3~~ | ~~City size~~ | — | **Answered:** paper quarter + bazaar + step-well + palace, prison and the Kotwal's house as small interiors. It must **feel open world** and leave room to add more districts later. **Size (decided 2026-12-06):** the walled city is about **600 m × 600 m** (target 500–700 m). Districts not built yet are far-only stand-ins inside the walls. The **countryside** round it (plain, fields, river, villages, hills, mountains) is a **backdrop only, not explorable**: cheap merged meshes for the city intro and rooftop views (`scenes/countryside.js`) |
| ~~Q4~~ | ~~Loading~~ | — | **Answered: hybrid.** The outdoor city (paper quarter, bazaar, step-well, palace outside) is one connected scene with no loading screens; far districts are cheap low-detail stand-ins that real districts can replace later. Small interiors (loft, prison, Kotwal's house, palace rooms) load as separate scenes behind a door or a short fade (see Stage 1) |
| ~~Q5~~ | ~~Graphics card~~ | — | **Answered:** built-in graphics, no dedicated GPU. Default to Low/Medium quality, keep far detail cheap (low-detail stand-ins, fog, few shadow-casting lights) |

---

## 3. Where we are now (6 Dec 2026)

- **Done — Stage 0, test courtyard:** movement, crouch, jump, ledge climb, one guard with patrol, sight,
  hearing, suspicion and alert, silent takedown, torches you can snuff, visibility gem, procedural
  textures, lighting, water, sound, quality settings. (See [README.md](README.md).)
- **In progress — character pass:** sculpted hands (`handmesh.js`) and guard head (`headmesh.js`) built in
  a background worker (`sculptworker.js`, `sculptpack.js`, `sdfmesh.js`), being wired into `hands.js`,
  `guard.js`, `player.js` and `main.js`. Inspect them in `lab.html?m=hand`.
- **Done — Stage 1, game skeleton** and **Stage 2, story systems** (see section 7 for how they fit).
- **Not started:** Stages 3–7.

---

## 4. Build order

Each stage ends with something **playable and tested** before the next one starts.
The first big goal is the **vertical slice: Prologue + hideout + M1, playable from start to end.**

### Stage 1 — Game skeleton (turn the test scene into a game)
- `main.js` today builds one courtyard. Split it into:
  - `game.js`: the loop, input, renderer, quality (what stays the same in every scene).
  - `scenes/`: one file per scene. Each exports `build()`, `update(dt)`, `dispose()`, spawn points and
    its doors (links to other scenes).
  - **Two kinds of scene (Q4 hybrid):**
    - **City** (`scenes/city.js`): one connected outdoor scene, split into district chunks (paper quarter,
      bazaar, step-well, palace outside). Chunks near the player are fully detailed; far ones switch to a
      cheap stand-in (skyline shapes, merged meshes, no shadows) and stop updating their guards.
      Distance haze hides the switch. A new district is added as a new chunk plus its stand-in.
    - **Interiors** (`scenes/loft.js`, `prison.js`, `kotwal-house.js`, `palace-*.js`): small separate
      scenes entered through a door or a story moment, with a short fade instead of a loading screen.
      The city stays built in memory while you are inside, so coming back is instant.
  - A scene switcher with a fade to black (short loading screen only on first load).
- The current courtyard becomes `scenes/courtyard.js` (kept as a test scene).
- Budget for built-in graphics (Q5): default quality Low/Medium, one shadow-casting sun, torches light
  without shadows except the nearest few.
- **Done when:** you can walk between two test chunks with no pause, see the far chunk swap to its
  stand-in, go through a door into an empty interior and back, and the courtyard still works.
- ⚠️ Touches `main.js`: start only after the character pass is finished.

### Stage 2 — Story systems (pure logic, can start now)
| System | File (new) | What it does |
|---|---|---|
| Campaign state | `src/campaign.js` | Day, slot, mission status, the 11 story flags, `times_caught`, prison rule, slot loss |
| Save / load | `src/save.js` | Saves campaign state to the browser (localStorage). One save, autosave at each slot |
| Dialogue | `src/dialogue.js` + `src/data/dialogue.js` | All lines from STORY.md as data. Plays them as subtitles with speaker names; lines can depend on flags |
| Objectives | `src/objectives.js` | Current goal text, mission steps, "mission complete" |
| Interaction | `src/interact.js` | "Press E to …" prompts for pick-up, talk, open, turn wheel, eavesdrop |
| Journal board | `src/board.js` | The hideout board: pins and red threads, opened with **J** or at the loft. Also holds the story items |
| Tool belt | `src/inventory.js` | 4 slots, keys 1–4 and mouse wheel, pick up / swap / use, story items routed to the board (see 1b) |
- **Done when:** a test page can run the whole 3-day calendar in text: finish missions, get caught,
  lose slots, set flags, save, reload, and the board shows the right pins.

### Stage 3 — Movement for rooftops and water
- Rooftop running and gap jumps, ledge shimmy (M2), climbing a well shaft (M2, prison escape).
- Swimming with a breath meter (M2, prison escape).
- Hiding spots: in the cart (Prologue), behind pillars, in crowds (later).
- Slow walk while leading someone (Firoz in M2).
- **Done when:** a test obstacle course with roofs, a ledge, a shaft and a flooded channel can be finished.

### Stage 4 — Stealth and people
- Many guards from data (patrol routes per scene), sharing alerts.
- NPC types: guard, civilian/crowd, named characters (Nur, Mir Bakhsh, Kotwal, Wazir, Firoz…) built from
  the same body with different clothes, walk and props (see the Cast table in STORY.md).
- **Follow / tail** a character (M1), **eavesdrop** within 4 m while crouched (M1, M3, M6).
- **Disguise:** servant uniform, carrying a tray/lamp/linen keeps guards calm; running or restricted areas
  raise suspicion (M3, M6).
- **Capture → prison:** fade out, wake in prison, escape, lose the slot.
- **Heat:** wanted posters and extra patrols after M2.
- **Combat** as in 1a: strike, block, stun, takedown, guard wind-up attacks, nearby guards join a fight,
  losing a fight sends you to prison. Dagger in the first-person hands.
- **Thrown pebbles** as a distraction the guards hear and investigate.
- **Done when:** the courtyard has 4 guards, a tail target to follow, you can win a one-on-one fight but
  lose a two-on-one, and getting caught sends you to a placeholder prison.

### Stage 5 — Locations
| Location | Used in |
|---|---|
| Caravan camp + city gate + alley | Prologue |
| Pigeon loft hideout (rooftop, paper quarter) | Between every mission, ending |
| Paper quarter rooftops | Prologue, S1, S2, S4 (Saeed) |
| Bazaar: cloth market, tea stall | M1, M2 (melon) |
| Step-well prison (flooded cells, channel, shaft, dyers' yard) | M2, every capture, S3 |
| Palace: service gate, east wing, Moon Chamber, Hall of Echoes | M3, M7 |
| Palace garden court (feast, golden scale) | M6 |
| Old step-well by the Sun Gate + the passage | M5, M7 |
| Kotwal's house | S4 |
| Stone-cutters' quarter, Hamid's workshop | S5 |
| Palace domes → city rooftop run | M7 escape |
- Outdoor places are chunks of the one city scene; prison, Kotwal's house, loft and palace rooms are
  interiors (Q4). Build them roughly first (grey blocks you can play in), then add detail later.

### Stage 6 — Missions, in story order
1. Prologue + hideout + M1 → **vertical slice. Stop and play-test here.**
2. M2 (prison + Firoz escape). Also gives the reusable prison escape.
3. M3, M4, M5.
4. M6, M7, ending.
5. Side quests S1–S5 (S1 and S4 can be built any time after M1).

### Stage 7 — Detail and performance pass
Props, crowds, sound and music, effects, menus, settings, frame rate checks on your computer.

---

## 5. Working in parallel without clashes

Two sessions must never edit the same file at the same time. Use these lanes:

| Lane | Files | Can run alongside |
|---|---|---|
| A. Characters & animation | `hands.js`, `handmesh.js`, `headmesh.js`, `guard.js`, `player.js`, `sdfmesh.js`, `sculpt*.js`, `lab.*` | B, C, D |
| B. Story systems (Stage 2) | new files only: `campaign.js`, `save.js`, `dialogue.js`, `objectives.js`, `interact.js`, `board.js`, `src/data/` | A, C, D |
| C. Level blockouts (Stage 5) | new files only: `src/scenes/*.js` | A, B (and D once Stage 1 exists) |
| D. Engine skeleton (Stage 1) | `main.js`, `index.html`, `ui.js` | B and C only. **Not with A** (A also touches `main.js`) |
| E. Look | `world.js`, `textures.js`, `lighting.js`, `effects.js`, `plants.js`, `audio.js` | A, B |

Wiring a new system into the game (`main.js`) is always a separate, short step done by one session at a time.

---

## 6. Work board

Update this table when you start or finish something.

| Task | Lane | Status | Who / session |
|---|---|---|---|
| Sculpted hands + guard head, wire into game | A | In progress | "Next steps" session |
| Story script | — | Done (STORY.md) | "Game story development" session |
| Build plan (this file) | — | Done | Planning session |
| Combat + inventory design (Q1) | — | Done (sections 1a, 1b) | You + planning session |
| Answer open questions Q2–Q5 | — | Done (section 2) | You |
| Campaign state + save (Stage 2) | B | Done: `src/campaign.js`, `src/save.js`, `src/data/campaign-data.js`, test page `campaign-test.html` (17 tests) | "Next steps" planning session |
| Dialogue + subtitles (Stage 2) | B | Done for Prologue + M1: `src/dialogue.js`, `src/data/dialogue.js`, test page `dialogue-test.html` (14 tests). Add M2–M7 and side-quest lines as each mission is built | "Next steps" planning session |
| Interaction prompts + objectives (Stage 2) | B | Done: `src/interact.js`, `src/objectives.js`, `src/data/objectives.js`, test page `interact-test.html` (13 tests + a top-down M1 walk-through). Steps exist for Prologue + M1; add the rest per mission | "Next steps" planning session |
| Journal board (Stage 2) | B | Done: `src/board.js`, `src/data/board.js`, test page `board-test.html` (10 tests). Rebuilt from the campaign save, so it needs no save of its own | "Next steps" planning session |
| Tool belt / inventory (Stage 2) | B | Done: `src/inventory.js`, `src/data/tools.js`, test page `inventory-test.html` (11 tests). **Stage 2 complete** | "Next steps" planning session |
| Combat + pebbles (Stage 4) | A | Reworked 8 Dec at the user's call ("like Minecraft's, realistic"): aim and click, blows land at once, knockback both ways, guards flinch and hit straight back, 5 blows knock a guard out (a falling blow counts double, a surprise blow too), Azar takes 5 jabs (10 strength, comes back after 5 s of peace), block = jabs from in front glance off. No wind-up/parry minigame, no stun-then-E. Two guards can now be beaten, just. Files: `src/combat.js`, `guard.js` (`FIGHT`, `fightStep`, `takeHit`, `knockOut`), `hands.js` (dagger, poses), `game.js`. Fighting guards: bazaar (city) and test courtyard; **not yet in the prison**. Pebbles everywhere; picking them up not built **Overhaul Phase 1 (8 Dec, play-test pending):** Minecraft-style recharge bar under the crosshair (full blow vs feeble spam), guards can't be hurt again for 0.45 s after a blow, red hurt flash, knocked up off their feet, hit-stop, gold sparks on a critical, ring when a guard is in reach, five hearts for Azar (0.5 s safe after a hit), health bar over a guard you've hit. Guards: heavy sweep (long wind-up; step back, block = blade knocked aside 0.7 s, or break it with a full blow), back-step when hurt, longer stagger when low. **Phase 2 (8 Dec, play-test pending):** alarm drums at the cloth lane gateway and the chowk (`src/scenes/bazaar-alarm.js`); with 2+ street guards hunting, one runs for the nearest drum (or a fighter at 40% strength breaks off, 60%); stop him and there's no city alarm; beaten for 2.6 s it rouses the whole bazaar, guards share Azar's position, 4 reserves come up the street in 2 waves of 2 (beatable, down for the day if knocked out), walk home once it's quiet. No lockdown (user's call); Phase 2 play-tested OK by the user. **Phase 3, spree fallout (8 Dec, play-test pending; `src/scenes/bazaar-unrest.js`):** townsfolk who see a fight, a man falling or a body (or hear the drum) scream, point Azar out (guards within 32 m come) and flee to the lane ends, then vanish; once half have gone the rest leave; nobody returns till the next day. A guard who finds a body raises the alarm. Downed guards come round after 2–3 min, get up, shout and hunt. High alert till the next day (2 men down in a day, a body found, a man waking, or the drum): every guard watches for Azar, 2 reserves walk extra beats, the drum takes less (1.3 s, runner sent sooner). No doors shut, nothing sealed; stall shutters not modelled (keepers just leave). Not chosen: wanted across days. Phase 4 (tuning, prison guards) planned. Plan doc: https://claude.ai/artifact/4wGF4GRqS2z9BNo7tYGpQG | Combat session (8 Dec) |
| Game skeleton / scene switcher (Stage 1) | D | Done: `src/game.js`, `src/main.js` (menus only), `src/scenes/` (`base.js`, `chunks.js`, `city.js`, `test-room.js`, `courtyard.js`). Stage 2 systems wired in. Small hooks added to `lighting.js` (interior options, sun follows the player, suspend/resume), `audio.js` (fountain optional), `world.js` (exports `Builder`) | "Next steps" session |
| Grey-box: pigeon loft + paper quarter rooftops | C | Done for the Prologue: `scenes/prologue.js` (camp, gate, cart ride, gate search, alley, two roofs), `scenes/loft.js` (loft interior), `scenes/figures.js` | "Next steps" session |
| Prologue playable (Stage 6.1, first part) | — | Done: camp → Nur → cart → gate search (hold C) → alley → roofs → loft → M1 starts, Nur pins Mir Bakhsh | "Next steps" session |
| Prologue sound pass 1 + mountain-line fix | — | Done: `audio.js` (per-scene sound, new synths), `scenes/city-sound.js`, sound specs in `loft.js` and `courtyard.js`, `countryside.js` | Sound session (7 Dec) |
| Getting caught | — | Done for now (section 8): found in the cart, `game.capture`, placeholder `scenes/prison.js`. Real prison with M2 | Sound session (7 Dec) |
| Prologue realism pass 1 (people, animals, buildings, camp) | — | Done: `src/people.js` (story people on the sculpted guard body, outfit options in `guard.js`), `src/animals.js` (resting camels, zebu ox), `scenes/dressing.js` (bastions, arched gate, parapets, jharokhas, tents, canopy, clutter), earth texture for the camp. More polish before M1 (user's call) | "Next steps" session |
| M1 piece 1: the bazaar (cloth market, chowk, tea stall, townsfolk) | C | Done, waiting for your play-test: `scenes/bazaar.js` replaces the test bazaar (chunk B) | M1 session (7 Dec) |
| M1 piece 2: Mir Bakhsh + captain (tail, eavesdrop, list, back to roofs) | — | Done, waiting for your play-test: `scenes/m1.js` (`M1Tail`) | M1 session (7 Dec) |
| M1 piece 3: bazaar guards (suspicion → chase → prison) | — | Done, waiting for your play-test: `scenes/bazaar-guards.js` (`BazaarGuards`), `M1Tail.spotted()` | M1 session (7 Dec) |
| Guard extras 1: takedowns on the bazaar guards (witnesses, bodies found) | — | Done, waiting for your play-test: `scenes/bazaar-guards.js`, `city.js` (section 7) | M1 session (7 Dec) |
| Guard extras 2: lookouts on the bazaar roofs | — | Done, waiting for your play-test: `scenes/bazaar-guards.js` (`ROOF_BEATS`), `collision.js` (`levelNav`) (section 7) | M1 session (7 Dec) |
| M3 piece 1: the palace (road, forecourt, service gate, interior) | C | Done 8 Dec, not play-tested: `scenes/palace-approach.js` (city), `scenes/palace.js` (interior, `PALACE` data). Next: piece 2, the servant disguise | M3 session (8 Dec) |

## 7. Next up (in order)

Stage 1 (game skeleton) and Stage 2 (story systems) are finished and wired together. `index.html` opens the
test city (two test districts, a door into a test room); `index.html?scene=courtyard` opens the Stage 0
courtyard with the guard.

**How Stage 1 works (for the next sessions):**
- `game.js` keeps everything shared: renderer, camera, player, hands, audio, the loop, input, menus, the
  fade-to-black scene switcher (`game.goTo(sceneId, spawnId)`) and the story systems. Scenes are listed in
  `SCENES` at the top of `game.js`.
- A scene (`scenes/base.js`) has its own THREE.Scene, collision, lights, spawns, doors and E prompts. It is
  built the first time it is entered and then kept; a scene that is not on screen frees only its
  post-processing buffers and shadow map, so going back through a door takes just the fade (about 0.5 s).
- The city (`scenes/city.js`) is one scene made of chunks (`scenes/chunks.js`): each chunk has a detailed
  version and a cheap stand-in (merged masses, flat material, no shadows). Closer than 45 m to a chunk's
  edge it is detailed; further than 55 m it switches to the stand-in. Chunk `update` (for guards later)
  only runs while detailed. The skyline and palace are far-only stand-ins.
- `Greybox` in `scenes/chunks.js` is the kit for Stage 5 blockouts: houses, sheds, crates, planks,
  stalls, doorways. Each piece adds its collider and its stand-in mass.
- E order: the scene's own actions (takedown, torches) first, then the generic prompts (doors, talk, board).
- Not done yet: the left mouse doesn't use belt tools (pebble throwing is Stage 4); guards exist only in the
  courtyard; collision checks every collider in the scene (fine now, about 165 in the city; add a spatial
  grid when real districts make it slow).

**The Prologue is playable** (Story button, or `index.html` with no `?scene`): the memory as painted
sepia pictures (src/memory.js), a flight over the city at night naming each place with a side map
(src/scenes/intro.js, Space skips), the caravan camp, Nur, Lakshmi Bai's cart, the gate search (hold C), the alley, the low wall and two
roofs, the pigeon loft. Finishing it saves, moves time to Day 1 Morning and starts M1; Nur in the loft gives
the first board pin.

**Realism pass 1 (done):** the user asked to polish the Prologue until it feels right before M1, starting
with people, animals, buildings and the camp.
- People (`src/people.js`): `Npc` dresses the courtyard guard's sculpted, animated body through the new
  `opts` of `Guard` (`outfit`: armour, shield, sword, spear, turban, coat, veil, beard, a head scarf
  (dupatta) and a long skirt; `colors`; `light` for lighter head/hand sculpts made in the worker, and no
  shadows from the sculpted head and hands). Npcs walk paths (`walkTo`), turn, look at things, talk (arm and
  head moves), point, and the guard levels and thrusts his spear. Level of detail: tiny parts hidden beyond
  12 m, skirts stop rippling beyond 18 m, poses every 2nd/3rd frame further out, nothing drawn beyond 48 m.
  Nur (indigo dupatta), Lakshmi Bai (saffron, red dupatta; walks beside her ox, talks to the guard at the
  gate, leaves up the street once the cart is in the alley), two gate guards (one searches, then walks back).
- Animals (`src/animals.js`): swept-tube camels resting on folded legs (chewing, looking about, rug and
  bags) and a zebu ox (hump, dewlap, horns, walking legs at the cart's speed, tail and ear flicks).
  Parts are merged per material (`mergeChildren`) so each animal is a handful of draw calls.
- Buildings and camp (`scenes/dressing.js`): round bastions with domed kiosks, the gate's pointed-arch
  facades with a jali screen and roundels, iron-studded gate leaves, the wall's plinth, string course and
  arrow slits; parapets with merlons, beam ends, eaves and jharokhas on the houses; a rope bed, pots and a
  washing line on the roofs. The camp is on trodden earth (new `earth` texture) with ridge tents and guy
  ropes, a canopy with a rug by the fire, a cooking pot on a tripod, firewood, fodder, sacks, water pots,
  a hitching rail and an abandoned cart.
- Cost measured in the camp (Low): about 340 draw calls and 460–510k triangles; people take about 0.7 ms
  of CPU per frame.
- Test screenshots: `window.__game.shot(name, fov)` saves the frame to `.claude/shots/<name>.png` through
  the dev server (`.claude/devserver.py`, port 8128).


**Night lighting (done):** `lighting.js` has time presets `TIMES = {dusk, night, day}` chosen by campaign part
(`timeForPart`: part 3 = night, 2 = dusk, else day); the city re-applies them on `campaign.on('slot')`. Night:
blue moonlight (shadows on), a sky shader with a moon, stars and a Milky Way, fog-tinted far haze, lit windows
(the `glow` material), stronger torches, and a final pass that cools and desaturates the dark areas. Torch lights
come from a pool of 6 real lights moved to the nearest torches every 0.3 s. Ambient fill (hemi 1.3) was tuned
so shadowed roofs stay readable. Prologue camp at night, on Low: about 377 draw calls, 396k triangles, about 9 ms
to render a frame in the test browser.

**Stylised people and animals (decision, in progress):** the user chose to stylise faces and animals on
purpose rather than chase photo-realism or import hand-made models. Done so far: Nur and Lakshmi Bai draw
the end of their head cloth across the lower face (`veil: true` in `OUTFITS`, people.js), so story faces
show only the eyes, like the veiled guards; story people's skin is matte without pores and their eyes are
dimmed (guard.js, `light` mode). Animals (animals.js) have one lofted body each (`loft`: elliptical
sections, hump built in), a matte painted hide (`stylise`: darker towards the ground, soft rim for fur),
and bright Rajasthani tack: the camels' tasselled blankets and pom-pom halters, the ox's painted
brass-tipped horns, bead collar, bell and tasselled brow band. Still weak: the camel reads as a barrel
from the side, and the ox's face is long. The user hasn't judged them in play yet.

**Third-party animals (done):** the user then asked for third-party models that fit this look. The ox and
camels are now low-poly models from Poly Pizza (`assets/models/`, credits and licences in
`assets/models/CREDITS.md`; **the camel is CC-BY: it must be credited in the game**). `src/glb.js` is a
small .glb reader (meshes, textures, skins, animations), because the vendored three.js has no GLTFLoader.
`preloadAnimals()` (animals.js, called in `game.build`) fetches them once; `makeZebu` and
`makeCamelRealistic` build from them and fall back to the code-built animals if a file fails to load.
The bull (Quaternius, CC0) plays its own Walk and Idle, blended by the cart's speed, and is dressed as a
white zebu (faceted hump, dewlap, red horns, bead collar, bell, brow band). The camel (static, standing)
gets a blanket fitted to its hump by raycasts, tassels and halter pom-poms. Camp at night: 358 draw
calls, 416k triangles. Faces: no free people models suit 1600s Rajasthan (they wear modern or Western
fantasy clothes), so only the heads are borrowed.

**Stylised heads (done):** the story people and guards (light-mode `Guard`, i.e. every `Npc`) wear a
head cut from Quaternius's Universal Base Characters (CC0; `assets/models/ubc/`, the male and female
Superhero full bodies with their skin and eye textures). `src/heads.js` (`loadHeads()`, called in
`game.build` beside `preloadAnimals`) loads them with `fetchGLTF` (glb.js now also reads .gltf + .bin),
cuts out the vertices the Head and neck_01 bones carry, and moves them so the eyes land on our
headmesh.js `EYES`; so the turbans and scarves fitted to our head still fit. The crown is tucked in,
the forehead top is trimmed under the scarf edge, and the neck base is pulled into a column that runs
into the collar. Skin is the model's texture tinted to each person's face colour with our skin
shading; real eyes and brows. Women's veils are off (they z-fought the new faces). Falls back to the
sculpted head if a file fails. Male body = bearded outfits, female = `beard: false`. Up close a thin
dark gap can still show inside a guard's collar opening.

**One face per person (done):** after "the face is too elongated, everyone has the same face",
`faceFor(heads, sex, seed)` (heads.js) reshapes the cut head per person, seeded by the Npc's name (so
Nur keeps her face in every scene): shorter lower face (0.82-0.95 of the base), jaw, cheeks, eye
spacing, nose depth/width/droop, lips, chin, brow height and thickness, skin and eye tint, hair colour
(some men grey). Men always get a moustache (curled Rajput, drooping or thin; tapered tubes laid on the
face) and 40% a beard (the jaw's skin, finely subdivided and lifted along its normals). One smooth field
moves skin, eyes, brows and hair together, so nothing separates. The head now turns about the top of the spine
(`guard.head` is that pivot, behind the jaw at ear-lobe height; everything on the head hangs from
`guard.headTop`). The head's skin and beard are SkinnedMeshes on two joints, `headTop` and `neck`
(heads.js `neckSkin`: the back of the neck blends from the collar up to the pivot, the front stops under
the jaw so the chin stays rigid), so the neck bends instead of swinging out of the collar. Heads of this
kind sit 2 cm lower than the sculpted head (their neck is longer) and the neck base is slimmed. The
model's nape bulged out behind the head and read as a lump when the head bent, so the back of the neck
is pulled in 30% below the skull. The poses put almost all of a look-down on the head joint (written for
the sculpted head); `Guard.spreadNeck()` (called last in `Npc.update`) hands 70% of the head's pitch to
the neck joint, so the neck tilts from its base instead of folding at the top. The neck below the jaw is also 20% narrower side to side
(it was wider than the jaw, so its sides showed past the jaw when a guard looked down at the player),
and its base column is 4.6 cm half-width.
**Sound pass 1 (done, 7 Dec):** every scene now brings its own sounds (`AudioEngine.setScene`, called by
`game.activate`; a scene's optional `sound` spec says what plays: wind level, indoor, crickets, pigeons,
the ground under foot, loops and timed events). Still all synthesised in `audio.js`. City and camp:
`scenes/city-sound.js`: campfire (a bigger, deeper crackle), quiet talk from the tents at night (a few
formant "voices" taking turns), camels grumbling, the ox's brass bell, hooves, snorts, the cart's creaking
axle and wheel rumble while it rolls, the gate's hinges and the boom when it shuts, packed-earth footsteps
in the camp; far off at night dogs, an owl and the watchman's call inside the walls (with an echo); by
day sparrows, crows and kites. Wind grows on the roofs and is muffled indoors. Loft: close cooing and wing
shuffles in the coops, quiet lamps. Torches/lamps are rebuilt per scene (before, only the first scene's
torches made sound). The user hasn't listened to it yet: tune by ear.

**Mountain line (fixed, 7 Dec):** by day a dark broken line ran along the mountain ridges. The mountain
rings were drawn double-sided, so the slopes facing away and thin folds (where the rows' wobble crosses)
were lit from behind. They are now one-sided, wound to face the city (`countryside.js buildMountains`).

**Faces and animals:** good enough for now (user, 7 Dec). Don't spend more time on them before M1.

**Skyline and far-off houses (done, 7 Dec):** the far city used to melt into the haze (at night: empty ground
with lamp dots floating on it; landmarks and mountains flat black). Now `scenes/farshade.js` paints detail
onto the stand-in boxes in the shader, with no extra triangles: walls darken down into the lanes, a plinth,
a cornice line under the roof, lighter lime-washed roofs, and rows of windows and the odd door on a
per-house grid of floors and bays (`aInfo` = roof height, window seed; seed < 0 = no windows). At night
about one window in five glows (`FAR.uNight`, set in `city.applyTime`). The pattern fades to its average
tone where a bay is under a few pixels, so it doesn't shimmer. These houses take a thinner fog of their own,
capped short of full (houses 0.5× the scene's density, max 0.82; landmarks 0.3×, max 0.7), so the city
stays a silhouette out to the walls. The cityscape (`cityscape.js`) and the chunks' far versions
(`Greybox.flushInto`, `farBox(…, win)`; `house()` gets windows) both use it. Window seeds have their own
random generators, so the layout of houses and detail is unchanged. The temple is now a faceted, curving
shikhara with an amalaka and a gold finial, plus a smaller tower over its hall. The mountains (fogless
`farMat`) get their haze as unlit light (`tintFar` in `chunks.js`: emissive = haze × k, lit colour × (1 − k)),
so at night they sit just darker than the plain instead of pitch black over a lighter band. Cost: the same
draw calls and triangles; the shader measured within noise (about 0.2 ms or less, Low).

Still to polish: nothing planned on the Prologue's look; the user's own play-test (sound by ear, frame rate) comes next.

**M1 (started 7 Dec).** Decisions (user, 7 Dec):
- **Spotted while tailing:** a suspicion meter fills while Mir Bakhsh can see Azar close behind him. Half
  full: he stops and looks round (a warning). Full: he shouts for the bazaar guards; they chase, and a grab
  is the step-well prison (prison rule: M1 is replayed after the escape, the next free slot is lost).
  Running and hiding can shake them.
- **Built piece by piece, with a play-test after each:** 1) the bazaar, 2) Mir Bakhsh and the captain,
  3) the bazaar guards.

**Piece 1, the bazaar (done, 7 Dec):** `scenes/bazaar.js` (`buildBazaar`, `addTownsfolk`; the spots the M1
script needs are in `BAZAAR`). From the street, a carved gateway opens into the **cloth market lane**
(x −3.5…3.5, z −90…−128): 16 shops, each a niche with side walls, a dark back wall with shelves of
rolled silk bolts, a raised gaddi under a white sheet with a bolster and opened-out cloth, lengths of cloth
hung from a pole, cloth awnings over the lane on every other shop, and living floors above on an overhang
with jharokhas, windows, beam ends and eaves. Halfway up on the west, the **west lane** doglegs to the
**chowk** (x −22…22, z −128…−151): the old well with its frame and pulley, a neem tree on a raised platform,
fruit/spice/pot stalls on three sides, and the **tea stall** in the north-east corner (thatched lean-to, clay
stove with glowing coals, brass kettle, clay cups, two charpais as benches, crates and sacks about 3 m
from the bench to crouch behind). The tall houses north of the chowk got doors, jharokhas and a cornice
on that side. The **east lane** (z −133…−138.5) runs out of the chowk to a **back lane** (x 34…40) south to
the street; a shed and a crate by the low house at its mouth are the climb back onto the roofs.
Townsfolk: 4 shopkeepers (the cloth merchant gestures as if talking) and 4 shoppers walking loops
through the lane, the west lane and the chowk in game time, stopping now and then to chat. Each person is
about 30k triangles, so the townsfolk use a 36 m draw distance (new `drawDist` option on `Npc`).
Cost on Low, in the lane looking north: about 350 draw calls and 670k triangles (the camp: 380 and 530k).
Not done yet: the cloth merchant's shop, the tea stall and the bench are ready for Mir Bakhsh and the
captain (piece 2); the route from the loft to the bazaar hasn't been walked end to end in play.

**Bazaar detail pass (7 Dec, user: "more detail and a little more realism in the shops and props"):**
`scenes/bazaar-props.js`. Printed cloth painted on canvases (bandhani, leheriya, two ajrakhs, sanganeri,
a check, chunri) on the woven normal map; the hung lengths, awnings, canopies and bolts use them. Each
shop now has a pigeon-hole cabinet of folded lengths and rolled bolts (`clothCabinet`), round bolsters, a
cash box with brass corners and a red ledger, a measuring rod, a brass lota and tumbler (`gaddiProps`), a
hanging brass oil lamp, a stone step up to the gaddi, stepped brackets under the beam, a marigold toran on
most fronts, a length half-unrolled over the edge, and sagging printed awnings with scalloped edges.
The chowk's stalls are `marketStall`s: a takhat on turned legs, bamboo poles lashed at the top, a sagging
printed canopy, woven baskets heaped with mangoes, pomegranates, bananas, limes, onions or potatoes,
brass bowls of spice and open sacks, clay pots, and a hanging balance. The lane has stone drains along
both sides, and straw, marigold petals and leaves on the ground; the tea stall has a thick ragged thatch,
a hanging lamp and a printed cloth at the back. Tiny props cast no shadows (`NO_CAST`, `gb.noCast`).
Cost on Low: lane about 390 draw calls and 750k triangles, chowk 350 and 790k (the bazaar itself is
about 160k; the rest is the city, the townsfolk at about 30k each, and the hands at 126k).


**Piece 2, Mir Bakhsh and the captain (done, 7 Dec):** `scenes/m1.js` (`M1Tail`, set up in `city.js`).
Mir Bakhsh (green turban, plum coat, a limp: one short slow step, the body dipping onto the bad leg) argues in
front of the cloth shop; coming within 9 m plays `m1.cloth_market` and finishes **find**. He limps up the lane,
the west lane and across the chowk to the tea stall (`ROUTE`), and at four corners stops and **looks back** the
way he came for 2.4 s. **Suspicion meter** (top left, "Mir Bakhsh"): fills while Azar is in his view (head
direction ±60°, 16 m, line of sight through `col.segmentBlocked`): fast within 3 m, slower further off,
×0.6 crouched, ×1.6 running; drains when unseen. Half full: he stops and stares at Azar for 3 s. Full: he shouts
for the guards (piece 3, below). More than 32 m away for 7 s ("lost"): a fade and the tail starts again
from the lane. At the stall he faces the captain
(red coat, white turban), so the crates behind him are cover; crouching within 4 m of him starts
`m1.tea_stall` (after 22 s they say it anyway); missing the key lines makes them go over it again. Heard:
**listen** done, pins *Firoz — step-well prison* and *Moon Chamber*. He leaves by the east lane, the list
falls at about x 30, and he goes down the back lane out of sight. E picks it up (`m1.list`, pins *Mir
Bakhsh's list* and *Servants hired*). Standing on any roof after that (feet above 2.4 m; the shed and
crate at the east lane's mouth) plays `m1.rooftop` and completes M1 (time moves to Day 1 Afternoon).
Test spawn: `city` scene, spawn `bazaar` (the street at the lane's gateway). To test M1 quickly: **Bazaar (M1)** on the start menu (or `index.html?scene=bazaar`) starts there with a
throwaway story already in M1 at "Find Mir Bakhsh" (the Prologue and Nur skipped, never saved; R returns to the gateway).
Checked by a scripted run (a bot 10 m behind him): suspicion peaked at about 0.34 during his looks back,
he reached the stall, the eavesdrop, list, roof and mission end all worked. Not checked: the limp and the
meter by hand, frame rate on your computer.

**Piece 3, the bazaar guards (done, 7 Dec):** `scenes/bazaar-guards.js` (`BazaarGuards`, set up in `city.js`
before `M1Tail`). Three of the Kotwal's men (red coats, the courtyard guard's AI from `guard.js`) walk beats:
the cloth lane (gateway ↔ chowk), round the chowk past the well and the tea stall, and the back lane. By
day they take no notice of Azar (`perceptive: false`, a new `Guard` option, with `route` and `chaseSpeed`).
When the meter fills, Mir Bakhsh stops, points and shouts (`m1.shout`, added to STORY.md: "Guards! Guards!
That one has been creeping after me since the cloth market!" / "You! Stop right there!"). The guards who
hear it (within 32 m of him, and always the nearest one) turn alert and run for Azar at 4.1 m/s (Azar runs
at 5): they see him (cone, line of sight, light) and hear his steps from then on (`city.guard.hear`). Within
arm's reach: `game.capture()`, the grab, the step-well prison, M1 replayed, the next free slot lost; the
guards go back to their beats. Out of sight for 7 s they go to where they last saw him, search, give up,
walk their beats again and stop looking (`perceptive` back off). **Guards join in** (user, 7 Dec: "make other
guards start helping when I run near them"): while the hunt is on, a guard still on his beat joins it when
Azar runs within 14 m of him, or walks within 7 m in front of him (±80°), with a clear line between them
and not up on a roof (`BazaarGuards.joinIn`); he shouts one of `bazaar.guard_join` and runs. Checked: walking
7–9 m behind a guard doesn't bring him in, running up behind him does at about 14 m, walking towards
him does at about 6 m. Once every guard has given up, the tail goes on ("They gave up
looking for you"), with the meter at a third so it fills again sooner. The top-right line shows the most
alert guard while they hunt him. Guards block the player like the courtyard guard (`extraColliders`).
The nav grid became rectangular (`NavGrid` `minZ`), is built per collider footprint (4 ms for the bazaar)
and A* uses a binary heap with a straight-line shortcut (a long path across the bazaar: about 3 ms).
Checked by scripted runs: spotted 2.5 m behind him → he stares, shouts, the lane guard grabs a standing
Azar in about 2 s → prison, M1 back to "Talk to Nur", guards reset; fleeing from the west lane through
the chowk and down the back lane to the street → they lose him and give up. Running straight at a guard
gets you caught (twice in testing). Cost: the three guards about 2.3–2.7 ms a frame of CPU here (mostly
their animation). Not yet: takedowns on these guards, guards on the roofs, more heat after a capture.

1. Check the frame rate on your computer at Low and Medium (F shows FPS), in the camp and in the bazaar.
2. M1, the rest of the vertical slice: the cloth market and tea stall (replace the test bazaar), Mir Bakhsh
   to follow (Stage 4: tail and eavesdrop), the dropped list, back to a rooftop.
3. In parallel: Stage 3 movement (gap jumps, shimmy, shaft climbing, swimming) and Stage 4 guards in the city.
4. Later: night lighting for Night slots (the Prologue is Night 0).

**Stage 3, movement (started 7 Dec; user: all the moves first, then the guard extras and night lighting).**
Built one move at a time, each play-tested: 1) gap jumps, 2) ledge shimmy, 3) shaft climbing, 4) swimming.
Test scene: **Movement course** on the start menu (`scenes/course.js`, `index.html?scene=course`), a row of
roofs with painted signs; the top-right line measures each jump.

**Piece 1, gap jumps (done, 7 Dec; waiting for the play-test):** in `player.js`. A running jump (Shift, over
3.5 m/s) leaves at 5.8 m/s with vy 5.2: about 3.6 m across a gap on the level (a walking jump about 1.6 m).
In the air you steer but keep the jump's speed. Coyote time 0.13 s after running off an edge; a jump pressed
up to 0.15 s before landing still counts. In the air **after a jump**, holding W (or Space) catches an edge in reach (user, 7 Dec: walking or running off a roof
without jumping must not carry you up the next one; it drops you) (top 0.42
to 2.2 m above the feet); after a long fall it is a **catch**: a 0.28 s hang looking up at the edge, a louder
noise, then the pull-up. Landing a drop faster than 8.5 m/s (about 2.3 m) while running forward: a **roll**
(0.6 s, the view tucks down and up, 55% of the noise, keeps going at 85% speed). Faster than 11 m/s (about
3.8 m) otherwise: a **stagger** (0.8 s, slow, no running, a weak jump). Never any damage (no death rule).
Checked by scripted runs on the course: 1.5 m walk jump clears; 2.5 m walking falls short and catches the
edge, running clears (3.6 m); 3.5 m running clears; the higher roof is caught and climbed; the drop running
rolls; the 5 m gap is caught; the tower: standing = stagger, running = roll. Not checked: how it feels by hand.
User: "feels right" (7 Dec). Not yet: hands/arms for the hang and the roll (they use the climb pose), a sound for the roll.

**Piece 2, hanging and the ledge shimmy (done, 7 Dec; waiting for the play-test):** in `player.js` (`hang` state,
`boxFace`, `hangOk`, `findGrip`, `startHang`, `updateHang`). Any climbable box edge can be hung from: the edge
line is the box's top edge on the side facing you. Ways in: Space under a ledge with no room on top (top 1.5 to
2.6 m above the feet; a reach up), jumping at one (after a jump only, top 1.3 to 2.3 m above), or crouch-walking
off a drop of more than 1.2 m (Azar lowers himself over the edge and turns to face the wall, 0.6 s). Hanging:
chest against the wall, eyes level with the edge, both hands on top (the hands use the climb grips). A/D
shimmy at 0.85 m/s (relative to facing the wall; the leading hand slides, quiet scuffs), onto the next block if
the edge carries on at the same height and plane. W/Space climbs up where there's room to crouch on top (else
"No room to climb up here"); S/C lets go (drop, no catching straight back on). Looking is free within 100°
of the wall. No grip timer yet. Course: a wall west of the roofs with a 0.25 m lip 4 m up (z -21 to -39.5), a
crate to start from and a window niche (2 m wide, 2.2 m high) at z -36 to climb in; the tower's edges for
lowering. Checked by scripted runs: grab from the crate, no room on the lip, shimmy to the niche, climb in, let
go, lower off the tower and climb back, the gap jumps unchanged; screenshots of the hands on the lip.
Not checked: how it feels by hand. Not yet: corners (wrapping round a building), a hop across a break in the lip.

**Shimmy pass 2 (7 Dec, user: "hands look really wrong, both move at once; I want one hand at a time"; "I need
a way back into the hang when I'm standing at the end of the building"):** each shimmy step is now three moves:
the leading hand lifts off (fingers open), reaches 0.3 m along and grips (0.24 s), the body slides under it
(0.3 s, a slight swing), then the trailing hand follows (0.22 s); about 0.45 m/s. Releasing A/D finishes the
step. The hands hold the top with their backs to you and the fingers over the edge (`HANG_ROT` in `hands.js`,
picked from screenshots), the moving hand rides in an arc (`hangGrip.lift`). Body against the wall
(`HANG_OFF` 0.2 m), eyes level with the edge (`HANG_DROP` 1.58). **E at an edge:** standing within a step of a
drop over 1.2 m and facing it, the prompt shows "E Hang from the edge" and E lowers you over and turns you to
the wall (`findEdgeHang`, `lowerToHang`; the outermost edge, so in the niche it's the lip, not the wall
behind). Crouch-walking off still works too. Checked by scripted runs (hand order, speed, niche and tower E,
prompt only when facing an edge) and screenshots.

**Shimmy pass 3, the hang itself (7 Dec, user: "the hands don't fit the ledge; drop the body a little,
realistic hand placement"):** the body hangs lower (`HANG_DROP` 1.95: eyes ~0.3 m under the edge, `HANG_OFF`
0.24) with the arms up over the head: while hanging the shoulders rise and come forward (`HANG.shY/shZ` in
`hands.js`) so the IK arms still reach. Each wrist sits just out from the edge (`HAND_OUT` 0.025, `HAND_UP`
0.022) with the palm flat on the top and the fingers along it, tips pressing (`HANG.curls`; a later line used
to override the hang curl, fixed). The world hides the hands while hanging or climbing (`game.handsOcclude`),
and an invisible box matching the held edge's collider is drawn only into the hands' depth mask
(`game.placeEdgeOccluder`, `OCCLUDER_LAYER`), so from below you see the forearms come up to the edge and the
fingers vanish over the top: one box, so it costs nothing on an integrated GPU. Checked with screenshots
(looking at the wall, up, sideways, mid-step) and scripted runs (crate grab, shimmy to the niche and climb in,
E hang at the tower and climb back, mantle, 1.5 m gap).

**Shimmy pass 4 (7 Dec, user: "sometimes my camera goes into the hand, sometimes the hands come out of the
dress"):** the shoulders and elbows were in the camera's frame, so turning your head while hanging swung an
arm through the view. While hanging they now belong to the body, which faces the wall (`HANG.shX/shY/shZ`
and an elbow pole in the wall's frame, `Arm.pole`), and you can turn your head 1.25 rad from the wall
(`HANG_LOOK`). Climbing up from a hang the hands no longer let go for a moment (`climb.fromHang`), and on
every climb the hands keep the palm-flat hang pose (`climb.yaw`) so they never dip into the edge, where the
edge occluder hid them and left empty bracers. Checked with screenshots (head turned both ways, up, down,
mid-shimmy, climb-up frames, mantle) and runs (niche climb-in, tower climb-back).

**Shimmy pass 5 (7 Dec, user: "make bigger steps with hands"):** a step is now 0.5 m (`SHIMMY_STEPS`, falling
back to 0.3 and 0.15 m where the edge runs out), slower per step (0.32 + 0.4 + 0.28 s, about 0.5 m/s overall).
The body leans 30% of the way towards the reaching hand while it reaches (`SHIMMY_LEAN`), and while hanging
the shoulder blade can slide out up to 0.16 m after a hand before the arm falls short (`Arm.stretch`,
`HANG.stretch`); without it the hands stopped 17 cm short of the edge. Checked: hands within 3.6 cm of their
grip all the way (that is the smoothing), niche climb-in, both ends of the lip, the tower edge.

**Shimmy pass 6 (7 Dec, user: "faster; and now I can see I don't have a body" -> "block the view of the body,
only hands needed"):** steps are quicker (0.2 + 0.25 + 0.18 s, about 0.8 m/s) and the hands follow their grips
faster while hanging (within 2 cm). No body is drawn; instead the view can't reach where it would be: while
hanging you can look down to -0.4 rad facing the wall, and less the further you turn your head (up to +0.1
fully aside, `HANG_PITCH_MIN/SIDE`), so your own shoulder and the empty space below it never show; the head
turns at most 1.1 rad from the wall (`HANG_LOOK`). Getting into the hang eases the view up rather than
snapping. Checked with screenshots trying to look straight down, and down while turned each way.

**Shimmy approved (7 Dec, user: "feels right; only in authored places should I be able to shimmy").** Hanging
and shimmying now only work on edges a level marks for it: a collider built with `{ hang: true }`
(`gb.block(..., { hang: true })`, `gb.house(..., { hang: true })`; `hangOk` refuses any other edge, so the
Space grab, the mid-air grab, E at an edge, crouch-walking off and shimmying round onto the next block all
follow it). Every other edge still works for climbing up (mantle, catching an edge after a jump). In the
course, the lip and the tower are marked. When building levels: mark the sills, lips and ledges meant for it,
and make them look like it.

**Piece 3, shaft climbing (done, 7 Dec; waiting for the play-test):** in `player.js` (`brace` state,
`findBrace`, `squareBrace`, `startBrace`, `updateBrace`, `braceExit`). In a gap 0.8 to 1.5 m wide whose walls
carry on above the head (a well shaft, a slot between houses), the prompt shows "E Brace and climb"; E squares
Azar up to the walls (measured from how far each wall is a little ahead and behind) and presses his palms and
feet against both sides. W (or Space) climbs: the lower hand slides up the stone, then the other, then the legs
push him 0.4 m (about 0.45 m/s, quiet scuffs). S slides down (1.1 m/s, a louder scrape every 0.22 s) and
stands him on the floor at the bottom. C lets go (falls). Nothing pressed: he holds (no grip timer yet). At
the top W pulls him out onto a rim in front, behind or to either side, the way he's looking first. Falling
down a shaft holding Space catches him (if falling slower than 10 m/s): a loud slip, about 1 m, then he holds.
Hands (`hands.js`, `BRACE`): palms flat on the side walls 0.45 m ahead, fingers up, shoulders fixed to the
body like the hang; a hand reaching up lifts off the stone and opens. Wall probes test only the colliders
within 2.5 m, and the prompt check runs every 6th frame. Course: a well shaft east of the start (7 m tall,
1.2 m inside, doorway at the bottom) and a 1.35 m slot between two 5 m houses further north. Checked by
scripted runs (square-up from three headings, up the shaft and out onto the rim, drop in and catch, slide to
the floor, let go, the slot with the exit sideways onto a roof, no prompt on the roofs or in the yard, gap
jump and lip grab unchanged) and screenshots at 16:9 (looking ahead, up, aside, mid-reach). Not checked: how
it feels by hand. Not yet: round shafts (ring colliders should work, untested), a grip/stamina limit, Firoz
following behind (M2).

**Shaft pass 2 (7 Dec, user: "I should not be able to see my body"):** no body is drawn, so while braced the
view stops short of where it would show: looking ahead you can tip down to -0.35 rad (the far wall and both
hands, not the legs spread to the walls below), turned fully to a wall only to +0.08 (`BRACE_PITCH_MIN/SIDE`,
the same idea as the hang); bracing eases the view up to that. The head now turns at most 1.2 rad from the way
the body faces (`BRACE_LOOK`; before, you could turn right round and look back along the gap). Checked with
screenshots looking down ahead and down at each wall: only the hands and forearms show.

**Shaft pass 3 (7 Dec, user: "the brace and climb is not working everywhere"):** two faults in `findBrace`.
It measured the gap only straight left/right of the view (and a quarter turn), so facing the gap at 30-60° it
measured diagonally, read it too wide and gave no prompt; and its wall probe reached only 1.0 m, so standing
close to one wall the far wall was "out of reach". Now it sweeps round in 10° steps at chest height, takes the
narrowest way across (then checks feet, hands and above the head on the best three), and the probes reach
1.5 m (`BRACE_MAX`). Measured over every spot (10 cm grid) and heading (15°): the well 89% → 100%, the slot
40% → 100%; no prompt in the yard, on the roofs or above the well; about 0.2 ms a check. Scripted: braced from
the slot hugging its west wall at 45° and climbed out onto the roof, four diagonal starts in the well, a
diagonal drop in holding Space caught. Not checked by hand.

**Guard extras, piece 1: takedowns on the bazaar guards (done, 7 Dec; waiting for the play-test).** The user
asked for the guard extras before the last two moves (shaft climbing, swimming), which wait until after.
In `scenes/bazaar-guards.js` (`tryTakedown`, `witnesses`, `findBodies`), wired into `city.js` (E and its
prompt). E from behind a bazaar guard who isn't alert (on his beat or searching): the courtyard's choke hold
(`guard.canTakedown`, `player.startTakedown`, 3.6 s). He stays down, out of every hunt and alarm, and no longer
blocks Azar, for the rest of the day: when the campaign moves to a new day he gets up and walks his beat
again (user, 7 Dec: "he wakes up the next day"; `wakeDowned` on the campaign's `slot` event), and a capture
still stands everyone up (`reset`). Not saved: a page reload stands him up too. **Witnesses** (Claude's call, open to change: a
choke in the busy bazaar by day shouldn't go unseen): checked every 0.2 s while it runs. A guard who sees it
(20 m, ±80°, line of sight; within 4 m whichever way he faces) turns alert and runs for Azar. A townsperson
who sees it (14 m, same rules) stops, points and cries out (`bazaar.witness`), and the guards within 32 m of
them come (always the nearest one, like Mir Bakhsh's shout). **Bodies:** a guard on his beat who sees a downed
comrade (12 m, ±70°) calls out (`bazaar.body_found`), goes to him and searches round about, seeing and hearing
Azar while he does; each body is found once. Checked by scripted runs: back lane, nobody near → down, no
alarm (screenshots of the hold and of him lying face down, spear dropped); the cloth lane by the silk seller
and the chowk by the spice seller → they cry out, the chowk guard runs in and grabs a standing Azar → prison,
escape, every guard back up; the lane guard finds the chowk guard's body, searches 5 s, goes back to his beat.
The quiet places for it are the back lane and the lane ends; the cloth lane and the chowk are nearly always
watched. Not yet: Mir Bakhsh reacting to a takedown, townsfolk finding bodies, hiding a body.
Next guard extras: 2) guards on the roofs, 3) more heat after a capture; then night lighting, then the shaft
climb and swimming.

**Guard extras, piece 2: lookouts on the bazaar roofs (done, 7 Dec; waiting for the play-test).** Two more
of the Kotwal's men (spear, no shield, dark turbans) walk beats on the roofs (`ROOF_BEATS` in
`scenes/bazaar-guards.js`): one on the east block behind the cloth lane's shops (6.2 m, walking a loop
12…20 × −126…−108), one on the roof west of the chowk (6.6 m, along its edge at x −22.9 and back). Rules
(Claude's call, open to change): they pay no heed to the crowd below, only to someone up on the roofs
(Azar's feet above 2.4 m, `ON_ROOF`); then they use the full guard AI (sight, hearing, suspicion, chase).
When one goes alert he shouts (`bazaar.roof_spot`) and the street guards within 32 m come too. **They keep
to their roofs:** each has a walking grid of his own (`levelNav` in `collision.js`): the roof at the start
of his beat and every roof joined to it by steps up to 0.45 m (the guard's own step), kept back 0.45 m from
every drop and wall; a target off it becomes the nearest cell on it, and with no way there he stops at the
edge. A move that would drop him more than 0.6 m is taken back. So a jump across a lane loses them, and
stepping down 0.4 m onto the next roof doesn't. Takedowns, witnesses (guards only see what's within 3 m of
their own height) and bodies work as on the street. The grids take about 75 ms to build at load (once).
Checked by scripted runs: Azar in the lane below → ignored; on the 5.8 m roof next to the east block → seen
in about 1 s, shout, the three street guards roused, the lookout steps down and grabs him; standing still on
the shop roofs across the cloth lane (16 m) → he grows suspicious, walks to his edge, searches, gives up,
back to his beat, never steps off; a takedown on the chowk lookout from behind (screenshot); his beat loops
without leaving the roof; no walkable step on either grid is over 0.46 m. Seen from the chowk only his spear
tip shows above the parapet; from the roofs he is in plain view. Cost: the two lookouts add about 1.5 ms of
CPU a frame (all five guards about 4 ms on this machine), worth watching on yours. Not yet: lookouts
noticing things in the street, lookouts by night, ladders or ropes that let them follow across a lane.

**Status 7 Dec (user):** swimming is done (piece 4 of Stage 3 movement). Guard extra 3, more heat after a
capture, is **cancelled**: no extra patrols or quicker guards after a capture (section 8b step 7 and the
Stage 4 "Heat" line no longer apply). Stage 3 still lists the slow walk while leading someone (Firoz, M2)
and hiding spots; next big piece is M2 (the real step-well prison and the Firoz escape).

## M2, *Below the Step-Well* (started 7 Dec)

Built piece by piece like M1, a play-test after each (Claude's order, open to change): 1) the prison and its
escape route, also used after every capture; 2) Firoz in the deepest cell, his talk, and leading him out
(he holds Azar's shoulder, Azar moves slower); 3) the mission round it: the loft talk, the melon and the
scripted capture, the Kotwal's line, dawn at the loft.

**Piece 1, the step-well prison (done, 7 Dec; waiting for the play-test).** `scenes/prison.js` replaces the
placeholder. Start it from the menu ("Step-well prison") or `index.html?scene=prison`; a capture lands in it
as before (`game.capture` → `wake`). The route:
1. **The cell**, one of four on the south side of the court. E at the grate: the third bar from the left
   bends aside (1.1 s, a screech the court jailer may hear: `hear`, 9 m).
2. **The court**, ankle-deep water, four pillars, the old step-well's terraces up to a square of night sky
   at street level (11.8 m). A jailer walks round it with a lamp (a torch that moves with him; about 30 s a
   round, pauses at two corners). The deepest cell, in the north wall, is Firoz's: locked and empty for now.
   The jailers' stair door (east) is barred.
3. **The sump**, deep water in the west corner, and the **overflow grate**: it stops 1.4 m above the bottom;
   dive (C) and swim under.
4. **The channel**, under the rock: 4.7 m to an air pocket, then 6.2 m more (lowest breath in a scripted
   run: 65%).
5. **The cistern**: steps up out of the water (0.4 m each) onto a landing; the lip runs along the south
   wall 2.2 m above it (Space to grab, D to shimmy west facing the wall, W at the niche to climb in). A
   second jailer walks a walkway along the north wall, 4.5 m up, 10 m across the water. A wall torch lights
   the first stretch past the landing.
6. **The well shaft**, 9 m (E to brace, W climbs, about 22 s to the top), then out onto the rim.
7. **The dyers' yard** (since pass 4: a night watchman, out through the gate): `campaign.escape()` (only if really caught), then
   the test city's square, as the placeholder did, until the yard is part of the city.

Rules (Claude's calls, open to change): the court jailer chases and grabs; the walkway jailer can't reach
you, so when he goes alert he shouts and you are taken 2.2 s later. Either way Azar is **thrown back in the
cell** with no extra cost (he is already caught), the jailers back on their beats, the bar to be worked
again. Takedowns from behind work on the jailers (E); a downed jailer's lamp stays lit on the floor.
Underground the dark is darker than outdoors: `lightLevel` is 0.06 lower than base.js gives, so in the
cistern's dark stretch a jailer who stares grows suspicious but doesn't spot you; under the torch he does
(scripted, the walkway jailer staring straight at Azar hanging on the lip: under the torch alert in about
3 s, the middle in about 7.5 s, the dark end never). The scene's ambient light was raised so the lip can be
seen on Low (what you see, not what the jailers see).
Checked by scripted runs (sim, Low): the bar; out of the cell; dive under the grate, the pocket, into the
cistern; up the steps; grab the lip, shimmy to the niche, climb in; brace and climb the shaft, out into the
yard, into the city; the court jailer seeing Azar in his path (alert in about 2 s), the grab, back in the
cell; both beats loop; a takedown on the court jailer. Screenshots of the court, the cistern and the yard.
Not checked by hand. Not yet: Firoz (piece 2); Arif for S3 (`escape({ rescueArif })` is ready); the yard
as a real place in the city; sounds of its own (the jailers' steps come from the guard code; drips only).

**Prison pass 2 (7 Dec, user: "brace and climb in many areas", "the light is too low to see the water",
"when I am shimmying, the 2nd guard just doesn't care").**
- **Brace everywhere:** `findBrace` (player.js) took a room's corner for a gap: the short line across a
  corner is 0.8–1.5 m, and the prison's walls are tall, so every corner offered "E Brace and climb". Now a
  gap counts only if a step of 0.3 m along it either way keeps it about as wide (±0.15 m; a shorter step
  where a wall is close, as at the end of a shaft), and it tries the 8 narrowest ways across, not 3, so the
  corner diagonals don't hide the real one. Checked by scanning the prison (no spot outside the shaft; 33
  of 36 points inside it) and the course (its shaft, the slot, the 1.5 m gap between the first two roofs;
  climbed the course shaft and out). About 0.4 ms a check, every 6th frame.
- **The water:** deep water is dark teal with a faint glow of its own; the court's ankle-deep water a
  fainter sheet that leaves the sump showing; the ambient light up again (hemi 0.34). Looks only: the gem
  and the jailers go by `lightLevel`.
- **The walkway jailer:** walking, he faces along the walkway, so the ledge was 70–90° off, at the edge of
  his view, and his pauses at the ends looked along it too. (The first pass's test had turned him to face
  the ledge.) His beat now has two stops where he steps to the edge and looks out over the water for 5 s:
  across from the torch (x −24.6) and across from the dark end (x −28.4). And two rules for the jailers
  only: `darkSight` 0.05 (a new Guard option, default 0.2 as before: how well he sees someone in no light),
  and a jailer who stays fully suspicious while still glimpsing Azar for 3 s is sure (alert), so he can't
  stand staring at him forever. Scripted, hanging still and the jailer on his beat: under the torch taken
  at 7 s; the half-lit middle, suspicious, he walks along to look, taken at 15.5 s; the dark end, never
  noticed (sight 0.02). Shimmying across as he walks away from the torch stop: in the niche in 12.5 s, he
  never noticed; going without waiting: made it with him at 62%.

**Prison pass 3 (7 Dec, user: "the lights should go with the first guard when he is falling"; then "now I
can't escape at all, the second guard is not letting me cross the shimmy").**
- **The jailers' lanterns** hang from the right hand (`placeLamp`, the hand joint `arms[1].hand`), with a
  small brass lantern round the flame: they swing as he walks, go up to his throat with his hand in a
  takedown, come down with him as he falls, and stay lit on the floor beside him (no jump when he lands).
- **The ledge was too hard** (the 3 s "sure" rule of pass 2 turned any suspicion into a capture, and the
  steps out of the water ran right across from his torch stop, half-lit). Now: he is sure only if he sees
  Azar clearly (sight > 0.09: lamplight, not a shape in the half-dark); his two stops at the edge are 3.5 s
  with a narrower look (±0.6 rad); the torch is dimmer (power 0.65, range 5.5); the steps out of the water
  are only at the landing's dark east end (x −21.2…−18.6); and the first time on the landing Azar thinks a
  hint (`prison.ledge_hint`: wait till he turns away, across the torchlight, the dark beyond is safe).
  Scripted, played like a person (up the steps, 3 s on the landing, a moment hanging before moving,
  shimmying in bursts with pauses, not waiting for him) from 6 moments of his round: through every time
  (his most: 78%). Hanging still under the torch: taken at 9 s; in the half-lit middle: not taken in 45 s
  (31%).

**Prison pass 4 (8 Dec, user: "the placement of the 2nd guard is not realistic, his reactions and all";
chose the yard well head).** Nobody keeps a night watch over stored water, so the walkway jailer is gone:
the cistern's walkway is empty and the torch over the lip is the only danger left there
(`prison.ledge_hint` rewritten). In his place, **the dyers' night watchman** in the yard at the top of the
shaft, guarding the vats (WATCH_BEAT): he leans by the gate under its lamp and **dozes** (32 s; sees
nothing, head down, hears only at half distance), then wakes and walks a slow round of the vats with his
lantern (about 40 s, a look at three corners) and back. Anything he hears wakes him, and once woken he
stays awake 45 s. Seen: he shouts "Thief!" (`prison.watch_spot`), chases (3.3 m/s) and grabs: thrown back
in the cell. No instant capture from far off any more. The way out is now **the yard gate** in the east
wall (a short dark lane beyond), not stepping off the rim. Azar's thought at the top of the shaft:
`prison.yard_hint`. Test spawn `yard`. Scripted: crouching past him while he dozes, out of the gate, he
never stirred; walking past woke him at 2.2 m; standing in his path on his round: suspicious at 5 m,
alert at 3 m, caught. Not played by hand.

**The dyers' quarter (8 Dec, user: "add it to the game", chose "north, by the step-well").** The escape
used to drop Azar in the test city's square; now the city has the yard (`scenes/dyers-quarter.js`). The
bazaar's east lane runs on through a gap in the tall houses (x 40…48, city.js `row(..., gap)`) as the
**dyers' lane**, 138 m east (chunk E), then north 70 m (chunk D) past the **dyers' yard** gate to a
**forecourt** in front of the old step-well's colonnade wall (its gateway barred for now; the step-well
district itself comes later). The yard is the prison scene's yard moved to street level (offset +208,
−192): the same walls, gate, vats, cloth lines, lamp and stool; its well head is boarded over. Lined with
tall unclimbable houses that carry their own far stand-ins; the far city keeps out of it (`DYERS.keepOut`
in cityscape.js). Escaping, Azar comes out of the gate into the lane (spawn `dyersGate`), with a message
pointing the way to the bazaar. Scripted: gate to the bazaar's east lane in 32 s at a run, nothing in the
way; the lane walls, the yard walls and the colonnade wall hold; the yard and the forecourt reached; the
whole escape from the prison yard lands at the gate. Not yet: the watchman in the city's yard (for S3,
sneaking back in), the well shaft open from this side, frame rate checked on the user's machine.

**Piece 2a, Firoz (8 Dec, user: "Yes, Firoz next").** Firoz sits in the deepest cell, in the knee-deep
water, a white cloth over his eyes; he turns his head to footsteps. E at his grate: the talk from STORY.md
(M2 steps 3–4, `m2.firoz_meet`), then Azar's thought that the cell is locked and the jailers hang their
keys by the stair door (`m2.keys_hint`). The keys hang on a peg by the stair door, in its lamp's light, on
the jailer's beat (E: a jingle he may hear at 3.5 m). E at the grate again: it unlocks and swings open
(loud: heard at 9 m, like the bar). Firoz gets up out of the water, steps out into the court and reaches
for Azar (`m2.firoz_take`). **Leading** (`player.leading`): Azar walks at 1.25 m/s (crouched 0.94), no
running, no jumping; Firoz follows in Azar's own steps, his hand out to the shoulder, 1.0–1.3 m behind;
his steps in the water can be heard (3.5 m). The court jailer sees Firoz as well as Azar (the same sight
rules, Firoz standing tall, in his own light). If Azar swims, climbs or gets more than 2.4 m ahead, Firoz
stops and waits; walk back up to him and he takes the shoulder again. Caught: Firoz back in his cell,
locked, the keys back on the peg (he remembers the talk). Firoz is in the prison only in M2 (or started
from the menu), never after `firoz_rescued`. Scripted: unlock to following in about 10 s; with Shift
held still 1.25 m/s; following south and west through the court; at the sump he waits on the edge
(x −2.6) while Azar swims; the jailer, with Firoz standing in the court in lamplight, spotted him and
the capture followed. Not played by hand. **Not yet (piece 2b):** bringing him through the channel,
along the ledge and up the shaft; the rescue counting for M2.

**Piece 2b, Firoz through the water, the ledge and the shaft (8 Dec, user chose "tow, pull up, haul").**
- **Tow:** Azar swims off from Firoz's side and Firoz takes his belt (`m2.firoz_tow`): `player.towing`
  makes the swim 0.75× and the breath run down 1.35× (no fast swimming). Firoz lies in the water in
  Azar's wake (no nav, no colliders: Azar's own path, so under the grate and through the channel).
  Scripted: sump to the air pocket, breath at 53%; pocket to the cistern, at 43%.
- **The ledge:** Azar out of the water onto the landing: Firoz lets go (`m2.firoz_wall`) and swims slowly
  along the south wall under the lip to below the niche (about 22 s), then treads water there. From the
  niche, E: Azar pulls him up (2.7 s, `m2.firoz_pull`, a scrape and splash heard at 6 m). Out of the water
  anywhere else (or a blackout), Firoz is put beside Azar on dry ground.
- **The shaft:** when Azar braces, Firoz says there's a rope on the well up top (`m2.firoz_shaft`). The
  yard's well now has a windlass (two posts, a beam, a drum and a handle; the city's yard got one too). Up
  top, E: let the rope down; Firoz walks into the shaft and takes hold; E: wind. Standing at the handle it
  takes 9 s; step away and he hangs where he is. Each turn creaks (heard at 10 m): the dozing watchman
  hears it only at half that (his post is 8.6 m from the well), so winding while he dozes is safe and
  winding while he's awake on his round brings him to look. On the rim: `m2.firoz_up`.
- **Out:** the yard gate only lets Azar out with Firoz on his shoulder ("Not without Firoz",
  `m2.not_without`); the dark lane outside the gate now ends in a solid wall (before, walking on fell off
  the map). Out with him: the city at the dyers' gate, "Out of the dyers' yard, with Firoz".
- The jailer and the watchman see Firoz too, except in the water and down the shaft.
Scripted run end to end (jailers switched off for the moves, then checked separately): tow through the
channel, onto the landing, Firoz to the niche, pulled up, led to the shaft, the rope, the haul (paused
when stepping away), led to the gate, out into the city. Not played by hand; how he looks swimming (a
standing figure laid flat, legs walking) not checked on screen. **Next: piece 3** (the loft talk, the
melon and the scripted capture, the Kotwal, dawn at the loft, `firoz_rescued`).

**Piece 3, the mission round it (8 Dec).** M2 now has steps (`data/objectives.js`): talk to Nur → steal a
melon where a patrol can see → let them catch you → find Firoz → let him out → get out with him → back to
the loft. Lines from STORY.md M2 (`m2.loft`, `m2.kotwal`, `m2.dawn`) plus four small new ones (also in
STORY.md): `m2.melon_unseen`, `m2.thief`, `m2.lost_them`, `m2.cell`.
- Loft (`loft.js`): Nur's evening talk ('nur:m2'). Dawn (`dawn()`): Azar comes in with Firoz, Nur turns,
  'm2.dawn', the last step ends M2 (campaign sets `firoz_rescued`, heat +1, the board pins appear, time moves
  to Day 2 Morning). Firoz stays in the loft from then on, by the bedroll (blind: turns his head to Azar).
- City (`scenes/m2.js`, `M2City`): a basket of melons in front of the chowk's fruit stall (−8.85, −131.7),
  on the chowk patrol's beat and in view of the cloth-lane guard at the lane's mouth. E takes one; only a
  street guard who sees it (16 m, 75° either side, nothing between) makes it a theft: he shouts and comes
  (full guard AI). Nobody watching: Azar puts it back. Running till they give up undoes the step.
- `game.capture()` in M2 is the scripted capture (not counted, costs nothing; any grab in M2 counts, even
  before the melon). After the grab's fade Azar is held in the chowk, arms held, chin lifted; the Kotwal
  (`OUTFITS.kotwal`) and two men; 'm2.kotwal'; fade → `game.toDeepCells()` → the cell, `prison.wake` (scripted:
  banner, 'm2.cell').
- Prison: talking to Firoz, unlocking him and going out with him tick the steps; going out with him in M2
  fades to the loft at dawn instead of the city (the walk home over the roofs is a fade).
Scripted run end to end in the browser (theft seen by the cloth-lane guard, chase, grab, Kotwal, cell,
Firoz steps, dawn, M2 done, pins, flag). Known: a reload mid-M2 starts M2 from its first step (mid-mission
progress isn't saved); the Kotwal's face is dark at night; the alarm drum (combat overhaul) can still be
beaten during the melon chase.
Menu button **Prison break (M2)** (`?scene=m2`): a throwaway story at Day 1 Night, M2's first step, in the loft (never saved).

## M3, *The Servant's Thread* (started 8 Dec)

8 Dec: the user played M1 and M2, said polishing can wait, and chose to go on to M3. Build order (Claude's, same
rhythm as M2): 1) the palace, 2) the servant disguise (uniform, carrying a task item, suspicion in servant and
restricted areas; M6 reuses it), 3) the mission round them (Firoz's talk, the inspection, the lamps, the
mirror, the eavesdrop in the Hall of Echoes, out before the gates close, the board).

**Piece 1, the palace (8 Dec, built, not play-tested).**
- City (`scenes/palace-approach.js`, chunks P1, P2, P3, PF): a gali out of the chowk's north side (x 10…13, under
  a house where it leaves the chowk; the ring of tall houses has a gap there), a jog west along a cross lane
  (z −182…−178), then the royal avenue north (x −6…6, about 200 m, lamps every 24 m) to the forecourt in front of
  the precinct's south wall (z −396.5). In the wall: the great gate (x 0, shut, bastions, arched facade) and
  the service gate (x 33…36) under a striped awning, with a bench and a rope line for the workers. E at its
  door goes in. About 45 s at a run from the chowk. The stand-in palace (cityscape.js) lost its south wall's
  middle and gatehouse (now real) and its lowest terrace starts behind the wall.
- Interior (`scenes/palace.js`, scene `palace`, menu button **Palace (M3)**, `?scene=palace`): the service court
  (open sky, verandah, tank, Mir Bakhsh's table by the gate), the linen store (linen, brass trays, spare
  lamps on shelves), the servants' passage, the east wing corridor (five lamp niches), two chambers (a lamp
  each), the Moon Chamber (silver walls, a dome with a round oculus and its shaft of light, the king's takht,
  the great mirror with a hairline seam beside its frame), the servants' stair down, and the Hall of Echoes
  under the Moon Chamber at y −5 (twelve pillars, a brass grille under the mirror). The palace builds all
  its own floors: `col.groundPlane = false` (new in `collision.js`) turns off the ground at y 0 there.
- **Made big and grand (9 Dec, at the user's request; same layout, about twice the size):** the service court is
  32 × 14 m with 10 m walls, pilasters, a tall verandah and a long marble pool with five fountain jets; the
  east wing is a grand gallery 8 m wide and 8 m high (gilt frieze, hanging lanterns, pilasters, lamp niches now
  in front of the wall); the chambers are 8 × 14 m and 7 m high; the Moon Chamber is 14 × 24 m and 13 m to
  the ceiling under a dome about 22 m high with gold ribs, two gilded colonnades, a runner to a 3.2 × 5 m
  mirror (now on the north wall at z −42, seam x 34.83); the Hall of Echoes is 26 × 26 m with 36 pillars.
  The servants' passage is 10 m long (z −10…0). Zone and mirror data in `PALACE` were moved to match.
- **Outside made grand too (9 Dec):** the precinct wall is 22 m high (was 12) with seven round towers carrying
  chhatris; the great gate is 8.4 m wide with 26 m bastions, a stepped platform and a gatehouse above it
  (windows, a central balcony with a dome, four chhatris); the forecourt is now a maidan 140 × 60 m (z −396.5…−336,
  the royal avenue ends at z −336) with two lamp towers and flagstaffs; the far stand-in palace was raised
  (terraces to 52 m, the great dome's finial at 105 m). The interior is still only the service wing (about
  50 × 45 m) of a 256 × 142 m precinct: more wings (the Hall of Audience, the zenana, the garden court for M6)
  come with their missions.
- **Hall of Audience (Diwan-i-Aam, 9 Dec):** the palace had no great hall (the Hall of Echoes is only a cellar). Now
  a 60 × 44 m, 14 m high hall (x 52…112, z −36…8) east of the gallery, through a portal in the gallery's east end and a
  short vestibule. A nave and two aisles on 16 gilded columns, a red runner, hanging lanterns, lamp stands, tall
  niches, and at the far end the throne under a gold canopy on a three-step dais in a jali niche. Three domes on its
  roof. Zones: `audience` (kind `task`) and `vestibule` (`servant`). Pieces 2 and 3 can use it for the Weighing.
- `PALACE` holds what pieces 2 and 3 need: zones (`servant`, `task`, `restricted`), the store's items, the
  inspection spot and the line, the mirror and the seam, the hall's pillars. `scene.lamps` are the 7 unlit
  lamps (`lightLamp(id)`).
- Known: the mirror shows no real reflection (too costly on built-in graphics), only a dim sheen; the
  hall is lit more than "half dark" (the day's ambient light reaches every room); no people yet.

## 8. Getting caught (planned and built 7 Dec 2026; the real prison comes with M2)

The story's rule (STORY.md "Prison rule"): never a restart and never death. Getting caught fades out, Azar
wakes in the step-well prison and escapes, and the escape costs one free slot (`campaign.caught()` already
does the slot maths). The plan has three parts: the Prologue, the capture moment for the rest of the game,
and the prison until M2 is built.

### 8a. Prologue (Night 0): thrown out, try again

There are no slots to lose before Day 1, and nobody knows Azar yet, so in the Prologue the guards throw him
out instead of jailing him. Walking up to the gate on foot already works this way (warn, shove twice, seize,
wake by the fire with Nur). Still missing:
1. **Found under the sacks.** During the spear search, each spear thrust while Azar isn't holding still is a
   strike (today it only warns). Strike 3: the guard yells, rips the sacks off, the two guards drag Azar out
   (same seize view as on foot), Lakshmi Bai protests ("He paid me to carry spice, not thieves!").
   Fade, Azar wakes by the fire, Nur: a new "found in the cart" line. The cart and Lakshmi Bai go back to the
   camp and the cart can be tried again. `campaign.timesCaught` is not counted.
2. **Hint after the second failure:** Nur adds one line of advice ("Breathe slowly. Don't move when the
   spear goes in.").
3. Sounds: the sacks thrown off (cloth thumps), the guards' shout, the drag (feet scraping on stone).

### 8b. The capture moment (M1 on; built with Stage 4 guards in the city)

1. **What counts as caught:** a fully alert guard gets within arm's reach (he grabs), Azar loses a
   one-on-one fight, or two or more guards close in during a fight.
2. **The grab (about 1.5 s, player has no control):** the guard's grab gesture, the view jerks and is
   pulled down, hands drop, red flash, the guard's line ("Got you, rat!"; a few variants per guard type),
   the alert sound. Nearby guards walk over. Then a fade to black.
3. **Under the black:** a short line over black text, e.g. "Taken to the step-well prison."
   `campaign.caught()` runs here and the save is written, so quitting can't undo it.
4. **What Azar keeps: everything** (user's decision, 7 Dec): the dagger, the belt tools and the story
   items. Nothing is taken when he is caught.
5. **Wake-up:** in the cell, one of the 3 `prison.wake` lines (STORY.md, chosen by `times_caught`), a
   message saying what the capture cost ("You lost: Day 2 afternoon, the kite fight"), and the board shows
   that slot crossed out.
6. **The escape:** the same route as M2 (loosen the bar, swim the channel, the ledge past the jailer, up the
   well shaft, out in the dyers' yard). If S3 is unlocked and not done, Arif can be taken out on the way.
   `campaign.escape()` runs on reaching the yard; time moves on as the rule says.
7. **After:** guards' heat in the district where he was caught stays up for the rest of the slot (more
   patrols, quicker to notice); the board shows the next thing to do.

### 8c. Before the prison exists

M1 comes before M2, so M1 can catch Azar before the prison is built. Until then a **placeholder prison**:
one small dark interior scene (`scenes/prison.js`) with a cell, a grate and a door, a wake-up line and an
E prompt "Escape (placeholder)" that runs `campaign.escape()` and drops Azar in the dyers' yard area of the
test city. M2 replaces it with the real step-well.

### 8d. Build order

1. 8a (found under the sacks) — small, finishes the Prologue.
2. The grab and fade (8b 1–3) together with Stage 4 city guards, plus the placeholder prison (8c).
3. The real prison escape with M2 (8b 4–7).

**Built (7 Dec):**
- 8a: `prologue.js` `foundInCart()` / `thrownOutOfCart()` (3 moves while the spear goes in; Nur's hint from
  the second time). "Moving" = not holding C, or looking around (mouse), or pressing W/A/S/D, Space or Shift
  (`motion`, `MOVED`), lines in STORY.md and `data/dialogue.js` (`prologue.cart_found`, `cart_thrown_out`,
  `cart_hint`), `objectives.undo()` so the cart step can be done again.
- 8b 1–5: `game.capture({ by })` (grab view, guard line `capture.grab`, fade, `campaign.caught()` with
  autosave, into the prison, wake line, what it cost). The mission's restart no longer shows a "New
  mission" banner (`objectives.start(id, { restart })`). A reload while in prison starts in the cell
  (`storyStart`). The courtyard guard calls it once the story is past the Prologue (else the test reset).
- 8c: `scenes/prison.js`, placeholder cell (ankle-deep water, grate with the loose third bar, the jailer's
  lamp, drips and far footsteps). E at the bar: `campaign.escape()`, out into the test city's square, the
  waiting mission's objectives start again.
- Not yet: guards in the city calling `game.capture` (Stage 4). More alert guards after a capture (7):
  cancelled by the user (7 Dec). The real escape route: built, M2 piece 1 (see "M2" above).

