# Rooftop Shade: AAA-feel audit and roadmap

Audit date: 9 Dec 2026. Scope: everything in `src/`, `index.html`, `vendor/`, `assets/`, the docs (`PLAN.md`,
`STORY.md`, `README.md`), the graphify graph, and the project memory notes.

**How the numbers were measured.** The game ran in the built-in browser on this machine, which reports
`ANGLE (Intel, Intel(R) HD Graphics 4600 Direct3D11)`. That is a 2013 Haswell integrated GPU, so the
measurements below are on the owner's real target hardware, not an estimate. Window 1024 × 768 CSS px,
device pixel ratio 1, quality **Low**, so the canvas renders at 870 × 652 (0.85 × 1024 × 768).
Frame times come from `requestAnimationFrame` intervals while the window was visible (bazaar, camp,
rooftops, loft). For the prison and the palace the window was in the background, so only draw calls and
triangles are reported there, and those findings say so. Screenshots marked "live capture" were taken in
this session and were not saved to the project; screenshots with a path are the ones already in
`.claude/shots/`.

Labels used: **Critical / High / Medium / Low** severity; effort **S** under 2 h, **M** about half a day,
**L** 1–3 days, **XL** more (whole phases in section 6 use a larger scale, stated there); **assumption**, **estimate** or **est.** marks anything not measured or read in code.

---

## 1. Executive summary

### Where the game stands

The project is further along than most browser prototypes: a real story system with tests, a district
chunk system, a far-city shader that paints windows onto stand-in boxes, authored climbing and hanging,
sculpted skinned hands with two-bone IK, guard AI with sight, hearing, light level and search, synthesised
positional sound, a city intro flyover, and a lot of careful tuning. The gap to "studio game" is mostly in
**how it is drawn and dressed**, and in **frame rate on the owner's own GPU**.

| Area | Score /10 | One-line reason |
|---|---|---|
| Visuals | 5 | Good bones (weathered procedural stone, dusk and night skies, lit windows, far-city shader), but box architecture, a washed-out pink palette, heavy fog by day, no ambient occlusion or bounce, and mixed asset styles |
| Characters / animation | 4 | Clever procedural rig, but every person is 39 rigid parts (lathe tubes and a bell-shaped robe), no clips, mannequin look; faces from Quaternius heads are decent |
| Game feel | 6 | Movement is already well tuned (coyote time, jump buffer, landing spring, roll, FOV kick, hit-stop, shake, sparks); missing surface dust, readable stealth cues, interaction feedback |
| UI | 3 | Functional debug-style HUD in system Georgia, a developer start screen, overlapping labels, "Guard: Calm · 0%" text readouts |
| Audio | 5 | Impressively broad synthesis (footsteps per surface, camels, crowds, fire), positional; thin synthetic timbres, no reverb zones, no mix buses |
| Performance | 3 | **Low quality runs at about 20–24 fps in the bazaar** on the HD 4600 (target 40); camp about 52 fps, loft about 56 fps |
| Presentation | 4 | City flyover with cards and a map, sepia memory reel, fades; no letterbox, no reusable cutscene system, no title or credits screens |

### The 10 highest impact-per-effort moves

1. **Collapse each person from ~34 draw calls to ≤ 6** by merging every rigid body part that shares a
   material into one skinned mesh bound to the existing joints (rigid weights), and sharing one material
   set per costume. People are 377 of the bazaar's 534 main-pass draw calls (measured). Effort L.
2. **Cut the first-person hands from 126k to about 28k triangles** by sculpting at a coarser cell
   (`src/sculptworker.js:18`, `0.0016` → `0.0034`), and NPC hands from 15.6k to about 4k per person
   (`0.0045` → `0.008`). Effort S.
3. **Remove the post-processing chain** (`src/lighting.js:311-359`): render straight to the canvas, draw the
   hands with a depth clear, move the grade into the material shaders and the vignette, fade and red
   flash into CSS. Saves about 4 ms a frame on Low (measured 42 → 38 ms), saves a half-float render
   target, and satisfies the no-post rule. Effort M.
4. **Quality tiers with auto-detect and a frame-time governor.** First run currently defaults to
   **Medium** (`src/quality.js:64`), which turns on GTAO, bloom and 2× MSAA on an integrated GPU. Effort M.
5. **Bake vertex ambient occlusion and sky visibility into the building kit** (`Builder` in `src/world.js:125`,
   `Greybox` in `src/scenes/chunks.js`). The single biggest look improvement available, at zero runtime
   cost. Effort L.
6. **One "Sangarh" material family**: one shader patch (weathering + vertex AO + shadow tint + grade) and a
   shared material registry. The city scene has **659 distinct materials** and 111 shader programs
   (measured); target under 80 materials and under 30 programs. Effort L.
7. **Per-mission lighting recipes** as data, re-tuned warmer and with more contrast, and day fog cut from
   density 0.011 to about 0.004 (`src/lighting.js:189`; at 0.011, 100 m is 70% fog). Effort M.
8. **Silhouette kit for the architecture**: chamfered blocks, chajja eaves, cornices, cusped arches, domes,
   beam ends; swap plain boxes on hero facades first. Effort XL, done area by area.
9. **UI design system and a credits screen** (the camel model is CC-BY and must be credited in game:
   `assets/models/CREDITS.md`; there is no credits screen yet). Effort L.
10. **Fixed-timestep simulation** and removal of the 50 ms frame clamp (`src/game.js:496`), which makes the
    game run in slow motion whenever a frame takes over 50 ms; the bazaar's slowest 10% of frames measured
    53–66 ms. Effort M.

---

## 2. Tech stack and inventory

### Stack (ground truth)

Three.js **r187** vendored in `vendor/three/` (`three.module.js` + `three.core.js`, 2.13 MB unminified,
MIT), plus seven addons (EffectComposer, RenderPass, ShaderPass, OutputPass, UnrealBloomPass, GTAOPass,
Reflector, BufferGeometryUtils, RoundedBoxGeometry, SimplexNoise). **No build step**: native ES modules
through an import map (`index.html:46-48`), served by `serve.py` or `.claude/devserver.py` (no
compression, no caching). WebGL 2 is required (`index.html:139`). No physics or audio library: collision,
navigation (A* on a grid) and sound (Web Audio synthesis) are all hand-written. Assets load through a
custom glTF reader (`src/glb.js`), because the vendored three.js has no GLTFLoader. Node v24.16.0 is
installed on this machine (checked); Blender, gltfpack and toktx are not on the PATH.

### Rendering pipeline today

- `WebGLRenderer({ antialias: false, stencil: false })`, sRGB output, **ACES Filmic** tone mapping, exposure
  per time preset (`src/game.js:63-67`). Camera FOV 75°, near 0.05 m, **far 4500 m** (`src/game.js:69`).
- Every frame, at every quality: RenderPass into a **half-float** target (MSAA by quality) → GTAO
  (Medium/High) → HandsPass (second render of the hands layer after a depth clear) → Sanitize (full-screen
  NaN repair) → Bloom (Medium/High) → OutputPass (tone map and sRGB) → FinalShader (split-tone grade, night
  desaturation, vignette, red flash, fade, film grain) (`src/lighting.js:311-359`, `469-495`).
- One sun/moon `DirectionalLight` with a single PCF shadow map over a 54 × 54 m box that follows the player,
  snapped to texels (`src/lighting.js:194-203`, `231-244`). A hemisphere light. A PMREM environment built
  from a fake "courtyard" scene (`src/lighting.js:139-164`). `FogExp2`. A pool of up to 6 point lights
  handed to the nearest torches every 0.3 s (`src/lighting.js:210-221`, `377-399`).
- Three time presets, `dusk`, `night`, `day`, chosen by the campaign slot (`src/lighting.js:85-114`).
- Materials: `MeshStandardMaterial` almost everywhere (68 constructor sites), CPU-generated procedural
  textures uploaded as `DataTexture`s (`src/textures.js:596-632`), a weathering shader patch for tiling
  breakup, damp, streaks and dust (`src/textures.js:661-731`); Lambert for far stand-ins and countryside;
  custom shaders for sky, flames, water.

### Code inventory (21,866 lines of JS)

| System | Files (lines) | Notes |
|---|---|---|
| Shell, loop, menus | `game.js` (534), `main.js` (142), `ui.js` (103), `quality.js` (69), `index.html` | `Game` is a god object: renderer, loop, input, capture flow, fades, story wiring |
| Rendering and look | `lighting.js` (495), `textures.js` (731), `effects.js` (367), `plants.js` (246), `campfire.js` (199), `scenes/farshade.js` (109) | Post chain, sky, procedural textures, particles |
| World building | `world.js` (887), `merge.js` (37), `scenes/chunks.js` (276), `scenes/city.js` (261), `scenes/cityscape.js` (251), `scenes/countryside.js` (301), `scenes/dressing.js` (327) | Boxes, lathes, extrusions, merged per material |
| Areas | `scenes/prologue.js` (793), `bazaar.js` (442), `bazaar-props.js` (408), `climb-quarter.js` (190), `dyers-quarter.js` (145), `palace-approach.js` (209), `palace.js` (633), `prison.js` (1007), `loft.js` (246), `course.js`, `courtyard.js`, `test-room.js` | |
| Characters | `guard.js` (1285), `people.js` (252), `heads.js` (323), `headmesh.js` (212), `handmesh.js` (342), `sdfmesh.js` (280), `sculptworker.js`, `sculptpack.js`, `animals.js` (563), `glb.js` (168), `scenes/figures.js` | Procedural rig + sculpted SDF hands + cut Quaternius heads |
| Player | `player.js` (1287), `hands.js` (477), `combat.js` (596), `collision.js` (424) | |
| Story systems | `campaign.js`, `save.js`, `dialogue.js`, `objectives.js`, `interact.js`, `board.js`, `inventory.js`, `note.js`, `memory.js` (464), `scenes/intro.js` (216), `data/*` | Data-driven, with HTML test pages |
| Mission scripts | `scenes/m1.js` (490), `m2.js`, `bazaar-guards.js`, `bazaar-alarm.js`, `bazaar-unrest.js` | |
| Audio | `audio.js` (654), `scenes/city-sound.js` | All synthesised |

### Asset inventory

| Asset | Size | Source and licence | Used for |
|---|---|---|---|
| `assets/models/ubc/Superhero_{Male,Female}_FullBody.gltf/.bin` | 1.77 MB | Quaternius UBC, CC0 | Heads only (cut at the neck, `src/heads.js`) |
| `T_Superhero_*_Dark*.png`, `T_Eye_Brown.png` | 2.74 MB | same | 2048² skin textures for heads a few pixels tall |
| `assets/models/bull.glb` | 1.04 MB | Quaternius, CC0 | The zebu ox (animated Walk/Idle) |
| `assets/models/camel.glb` | 59 KB | Poly by Google, **CC-BY 3.0** (credit required) | Camels |
| `assets/_download/ubc/UBC_Standard.zip` | 129 MB | Quaternius UBC Standard | Not served; contains only the Superhero male and female bodies plus hairstyles (checked) |
| Procedural textures | generated at start | code | 15 sets: sandstone, buffstone, paving, wood, 3 cloths, metal, marble, terracotta, earth, leather, skin, jali, misc |
| Sculpted hands and guard head | generated at start in 3 workers | code | 2.9–4.1 s of worker time per page load (console) |

### Measured load and payload

- Source JS 1.16 MB raw (359 KB gzipped), three.js 2.13 MB raw (about 420 KB gzipped), addons 160 KB,
  models 5.6 MB. Everything loads before the first frame: about **9.1 MB uncompressed**; the Python
  server sends it uncompressed.
- About **90 separate module requests**, in a waterfall (network log). `game.js:29-35` statically imports
  every scene (palace, prison, course) even when starting in the bazaar.
- Ready to play from page open: **7.5 s** on Low (textures 512, workers sculpting in parallel, city built
  in 3.6 s, bazaar roof nav grids 139 ms).
- Two **404s on every load**: `assets/models/ubc/T_Hair_1_BaseColor.png` and `T_Hair_2_BaseColor.png`
  (referenced by the .gltf files, not copied from the zip).

### Measured frame cost (HD 4600, Low, 870 × 652)

| Place | Draw calls (all passes) | Triangles | Median frame | Slowest 10% |
|---|---|---|---|---|
| Bazaar gateway, day, looking up the cloth lane | 684–718 | 1.07–1.20 M | **42–51 ms (20–24 fps)** | 53–66 ms (one sample 300 ms) |
| Caravan camp, day | 387 | 643k | 19.2 ms (52 fps) | 22 ms |
| Caravan camp, night | 447 | 652k | 20.1 ms | 23 ms |
| Paper quarter roof, dusk | 343 | 640k | 21.2 ms | 22 ms |
| Pigeon loft | 81 | 294k | 17.8 ms (56 fps) | 19.7 ms |
| Prison cell (window hidden: counts only) | 215 | 374k | not measured | |
| Palace service court (window hidden: counts only) | 97 | 344k | not measured | |

**Where the bazaar frame goes** (measured by swapping the render path at runtime, nothing saved):

| Experiment | Median | What it shows |
|---|---|---|
| Normal (composer chain) | 42.0 ms | baseline with the simulation frozen |
| Render straight to canvas, no composer | 38.2 ms | the post chain costs about **4 ms** on Low |
| Also skip the shadow-map render | 34.6 ms | the shadow pass is **147 draw calls, about 150k triangles, about 3.6 ms** |
| Render at pixel ratio 0.2 | 28.2 ms vs 39 ms | only about 11 ms is pixel fill: the frame is **vertex and draw-call bound** |

**Main-pass draw calls in that bazaar view, by owner:**

| Owner | Draw calls | Triangles |
|---|---|---|
| 11 people (townsfolk, guards, Mir Bakhsh) | **377** (34 each) | **428k** (39k each) |
| First-person hands | 24 | **135k** (two 63k-triangle sculpted hands) |
| Bazaar chunk (all architecture and props) | 51 | 136k |
| Far skyline stand-ins | 30 | 144k |
| Everything else | ~30 | ~20k |

One person, broken down: 39 meshes, 46k triangles, of which a 13.4k head/turban mesh and two 7.8k sculpted
hands; 17 meshes cast shadows. CPU: one simulation step costs 4.4 ms, of which 3.8 ms is the scene update
(people and guard animation and AI). JS heap 115–130 MB. City scene totals: 1,583 meshes, 1,253 geometries
(551 non-indexed, because `src/merge.js:20` calls `toNonIndexed()` before merging), **659 materials**,
**111 shader programs**, 1,196 colliders, about 68 MB of textures at Low of which about 45 MB is the two
2048² Quaternius skin PNGs.

**Conclusion:** the 40 fps Low target is reachable without giving anything up visually. Items 1–3 of the
top-10 list remove about 360 draw calls and 500k triangles from the bazaar view. Estimate (assumption,
derived from the measured breakdown): about 170 main + 60 shadow draw calls and about 450k triangles, which
should land near 18–22 ms (45–55 fps) before any further work.

---

## 3. Style bible

### 3.1 Style decision

| Option | (a) AC / Prince of Persia feel | (b) 40 fps on HD 4600 | (c) No post-processing | (d) Mixed-source consistency | (e) Fit with the repo today | Verdict |
|---|---|---|---|---|---|---|
| 1. Soft painterly (hand-painted textures, baked light, gradient ramps) | Medium: reads as storybook, less "real city" | Good | Good | Good if everything is repainted | Poor: needs a texture painter for every surface; baked light fights per-mission lighting and the dynamic sun shadow the stealth system needs | No, as the whole style |
| 2. Toon / cel with banded light | Poor: cartoon, far from AC/PoP | Good | Outlines need post or an inverted hull (doubles draw calls) | Good | Poor: exposes the box geometry even more | No |
| 3. Semi-realistic PBR | Good on paper | **Poor**: realism needs SSAO, GI, high texel density and dense props; the HD 4600 is already at 20 fps | Poor: realism without AO/bloom looks flat | **Poor**: mixed sources clash most under realism | Partly: it is what the code does now, which is why it looks "almost but flat" | No |
| **4. Hybrid "painted light" stylised realism (recommended)** | **Good**: warm sun, strong silhouettes, believable stone, the AC Origins / PoP 2008 middle ground | **Good**: everything baked into vertices or done per material | **Good** | **Good**: one material family, palette lock, vertex AO on every asset | **Good**: keeps `MeshStandardMaterial`, the weathering patch, the procedural textures and the sculpts | **Yes** |

**Verdict: hybrid "painted light".** Physically based lighting response (so per-mission suns, torches and
shadows just work), with **painterly, palette-locked, low-frequency albedo**, **baked vertex AO and sky
visibility**, **tinted shadows** and a **soft wrap on cloth and skin**. Detail comes from silhouette and
light, not from high-frequency texture.

**How close the current look is:** about 60%. The weathering patch, the sandstone generator, the night sky
and the far-city shader are already in this style. The smallest set of changes to reach it:

1. Lock the palette (section 3.2): re-tint sandstone, plaster, cloth and **Azar's hands** (`src/hands.js:226`
   uses `0xf0ddd0`, a pale pink, while every person in the city has `0xb3866c`–`0xc4a08a` skin:
   `src/guard.js:112`, `src/people.js:19-36`).
2. Switch tone mapping from ACES Filmic to **Neutral** (`THREE.NeutralToneMapping`, in r187), which keeps
   albedo hues true; ACES shifts the red sandstone to salmon pink, which is the "washed pink" seen in the
   bazaar capture.
3. Vertex AO and sky visibility on the building kit (section 6, Phase 1).
4. Shadow tint and per-mission hemisphere colours (section 3.4).
5. Day fog density 0.011 → 0.004 with colour from the mission recipe.

### 3.2 Palette specification

sRGB hex values. Convert to linear in code with `new THREE.Color('#hex')` (three converts sRGB hex to the
linear working space).

**Architecture**

| Token | Lit albedo | Shade variant | Use |
|---|---|---|---|
| `stone.red` | `#A65F44` | `#8C4E38` | Red sandstone walls, bastions, palace precinct |
| `stone.red.dust` | `#C08A6A` | | Dust on up-facing red stone |
| `stone.buff` | `#C9A27A` | `#AE8962` | Carved stone: jharokhas, brackets, arches, chhatris |
| `plaster.lime` | `#E2D2B6` | `#CDBB9C` | Lime-washed houses (paper quarter, dyers) |
| `plaster.ochre` | `#D6A867` | `#BD8F52` | Bazaar house fronts (variety within one family) |
| `plaster.indigo` | `#7D8DB0` | `#66779C` | Rare accent wash (doors, one house per lane) |
| `marble.white` | `#EDE6DA` | `#D8CFC0` | Palace interiors |
| `wood.teak` | `#7A5A3E` | `#5E4430` | Beams, shutters, balconies |
| `wood.dark` | `#4A3324` | | Doors, cart frames |
| `terracotta` | `#A85A3A` | | Pots, roof tiles |
| `ground.earth` | `#B08A64` | | Packed earth (camp, lanes) |
| `ground.paving` | `#A88068` | | Paving (bazaar, palace avenue) |

**Metals and accents:** `brass #C89B4A` (metal 1, rough 0.35), `iron #3D3833` (metal 0.7, rough 0.6),
`gold.leaf #D4A84E` (palace only), `silver #C9CCD2` (Moon Chamber walls).

**Dyes (cloth):** `indigo #2F3A6B`, `madder #8E2A22`, `saffron #D98A1E`, `turmeric #D9A92A`,
`leaf #4F6B3A`, `muslin #E8E0CF`, `plum #5A2E48`, `rose #C8607A`. Rule: each lane uses at most three dyes
plus muslin, so saturated cloth reads as accent, not noise.

**Skin:** `skin.azar #A97C5E` (first-person hands), NPC range `#7A5038` to `#C4A08A`. One skin shader for
everyone.

**Foliage:** `neem #4E6A34`, `neem.shade #33482A`, `dry.grass #B79C62`, `bougainvillea #B8306A`.

**UI tokens:** section G.

**Per-mission palette variants** are carried by the light, not by the albedo: the albedo tokens above never
change; each mission recipe (3.4) sets sun colour, hemisphere sky and ground, shadow tint and fog.

### 3.3 Shading model specification: "Sangarh Lit"

One material family built on `MeshStandardMaterial` with one `onBeforeCompile` patch, extending the existing
`weather()` patch (`src/textures.js:661-731`) rather than replacing it. Feature switches are `#define`s so
the number of programs stays small (one program per define combination; target under 30 in a scene).

| Feature | How | Cost on HD 4600 |
|---|---|---|
| **Baked vertex data** `aBake` (vec4, Uint8 normalised) | x = ambient occlusion, y = sky visibility, z = edge wear / hold mask, w = per-object variation seed | 4 bytes per vertex; about 1 MB for the city at today's 1.47 M vertices |
| **Ambient** | hemisphere and environment light multiplied by `mix(1, aBake.x, uAO)`; hemisphere sky/ground blend biased by `aBake.y` (deep lanes get more ground bounce, roofs more sky) | 3–4 ALU per fragment |
| **Warm bounce** | `uBounce` (mission colour, e.g. `#C07A52` by day) added to ambient by `(1 - aBake.y) * up-facing ground proximity` | 2 ALU |
| **Shadow tint** | capture the sun's shadow factor once in `lights_fragment_begin` (the r187 chunk computes it for directional light 0) and add `(1 - shadow) * uShadowTint * uSunIntensity * 0.12` to indirect diffuse, so shadows go violet at dusk and blue at noon instead of grey | no extra texture fetch |
| **Wrap diffuse** (cloth, skin, foliage: `SANGARH_WRAP`) | `NdotL' = saturate((NdotL + w) / (1 + w))`, w = 0.25 cloth, 0.35 skin | 2 ALU |
| **Cloth translucency** (`SANGARH_TRANSLUCENT`) | back-lit awnings and laundry: `max(0, dot(-N, L)) * 0.35 * albedo * sun` | 3 ALU |
| **Weathering** | the existing damp, streak, dust, tiling breakup | as today |
| **Grade** (replaces `FinalShader`) | in `tonemapping_fragment`: split-tone (cool shadows `uShadowGrade`, warm highlights `uHighGrade`) and night desaturation, then Neutral tone mapping, then sRGB | about 10 ALU; replaces a full-screen pass |
| **Far LOD** (`SANGARH_FAR`) | beyond 40 m: no normal map, constant roughness; the existing `farshade.js` already does this for stand-ins | saves texture fetches |

**Rejected:** normal maps on anything smaller than 0.5 m at Low (no visible gain at 870 px wide); metalness
maps (one value per material is enough); per-pixel AO from textures (use vertices).

### 3.4 Per-mission lighting recipes

Fixed mood per mission; no day-night cycle. Each recipe is one entry in a new `src/data/lighting.js`
replacing `TIMES` (`src/lighting.js:85-112`). Free slots (side quests) use the slot default noted in the last
rows. Sun elevation and azimuth in degrees (azimuth 0 = north, 90 = east). Intensities match the current
scale (day sun 4.2, night moon 0.62). All values are starting points to tune by eye in the benchmark views.

| Recipe | Story use | Sun / moon | Hemisphere sky / ground / intensity | Shadow tint | Fog colour, density | Sky zenith / horizon | Exposure | Notes |
|---|---|---|---|---|---|---|---|---|
| `moonrise` | Prologue, Night 0 | moon el 25 az 120, `#9DB4E8`, 0.7, shadows on | `#1E2A4A` / `#2A1E18` / 1.2 | `#1A2238` | `#0E1424`, 0.006 | `#04070F` / `#1B1A2A` + moon glow | 1.35 | Campfire is the hero light (`#FF8A3C`); gate arch glow kept |
| `bazaarMorning` | M1, Day 1 Morning | sun el 22 az 75, `#FFD9A8`, 4.0 | `#9DB8E0` / `#C08860` / 0.75 | `#6E6A8E` | `#E8D6BE`, 0.0045 | `#4F86C6` / `#F2D9B6` | 1.0 | Long shadows across the cloth lane; sun shafts through awning gaps (geometry, section A.6) |
| `stepwellNight` | M2, Day 1 Night (city part) | moon el 60 az 150, `#8FA6D8`, 0.55 | `#141C30` / `#1E1610` / 1.1 | `#141A2C` | `#0B1020`, 0.007 | `#03050C` / `#121626` | 1.35 | Torch pools dominant |
| `underground` | Prison, cistern, M5 passage | none (`sun: false`) | `#10141A` / `#1A120C` / 0.35 | n/a | `#06090C`, 0.05 | n/a | 1.2 | Minimum ambient so the floor reads at luminance ≥ 0.02 on Low; water glow `#1E5A5A` |
| `preDawn` | M2 ending at the loft, M7 escape | sun el −4 az 80 (no shadows), hemi only + rim | `#3A4470` / `#3A2A2A` / 1.0 | `#2A3050` | `#4A4A68`, 0.005 | `#1E2448` / `#C98A6A` | 1.15 | Rooftop run: silhouettes against a warm horizon |
| `palaceAfternoon` | M3, Day 2 Afternoon | sun el 55 az 220, `#FFF1D8`, 4.6 | `#A8C4EC` / `#D9B48A` / 0.9 | `#50608C` | `#DCD2C4`, 0.003 | `#3E78C4` / `#E6DCCC` | 0.95 | Marble interiors: env 0.9; oculus light shaft card in the Moon Chamber |
| `goldenLoft` | M4, Day 2 Evening (dialogue) | sun el 6 az 255, `#FF9A50`, 3.0, through the loft window | interior: `#3A2C28` / `#2A1A12` / 0.5 | `#3A2440` | `#2A1A14`, 0.02 | n/a | 1.1 | One window shaft with dust motes; faces lit by it |
| `drownedDoor` | M5, Day 2 Night | no moon (new moon), stars only | `#0C1020` / `#100C08` / 0.9 | `#0C1020` | `#05070E`, 0.008 | `#020308` / `#0A0C16` | 1.4 | Torches only; the most "Thief-like" mission |
| `weighingFeast` | M6, Day 3 Evening | sun el 3 az 260, `#FF7A3A`, 2.6 | `#5A4A78` / `#8A5040` / 0.9 | `#4A3060` | `#A06A5A`, 0.004 | `#2C2A5A` / `#FF9A5A` | 1.05 | Hundreds of lamps as instanced emissive flames + the 6-light pool |
| `moonChamber` | M7, Day 3 Night | full moon el 70 az 180, `#B8C8F0`, 0.9 | `#1A2240` / `#201810` / 1.2 | `#182040` | `#0A1020`, 0.006 | `#02040C` / `#141A2E` | 1.3 | Silver walls, oculus moon shaft (additive cone mesh) |
| `dawn` | Ending | sun el 4 az 85, `#FFB070`, 3.2 | `#7A88B8` / `#A87058` / 0.9 | `#5A4A70` | `#D8B49A`, 0.004 | `#5A76B0` / `#FFC890` | 1.0 | |
| Slot default: Morning / Afternoon / Evening / Night | side quests in free slots | `bazaarMorning` / `palaceAfternoon` / current `dusk` retuned / `stepwellNight` | | | | | | Morning and Afternoon are currently the same `day` preset (`src/lighting.js:114`) |

### 3.5 Asset-consistency pipeline

Goal: whatever the source (code, Quaternius, Poly Pizza, a Blender model), every asset ends up with
Sangarh materials, palette colours, baked vertex AO, metre scale, and a budget.

**Folders and names**

```
assets-src/                     (not served; .blend, source zips, raw downloads; move assets/_download here)
  characters/  props/  arch/  animals/  anims/  textures/  audio/
public/assets/                   (served, built output only)
  chr_guard_kotwal.glb  prop_brass_lota_a.glb  arch_jharokha_b.glb  anim_ual_locomotion.glb
  tex/trim_sandstone_red.ktx2   audio/amb_bazaar_day.ogg
tools/
  blender/restyle.py  build-assets.mjs  bake-textures.mjs  bake-sculpts.mjs
```

Prefixes: `chr_`, `prop_`, `arch_`, `ani_` (animals), `anim_` (clip libraries), `fx_`, `tex_`, `trim_`,
`amb_`, `sfx_`, `ui_`. Lower snake case, a letter suffix for variants.

**Scale, axes, pivots:** 1 unit = 1 m, +Y up, models face +Z. Props: pivot at the centre of the base.
Characters: pivot between the feet. Building modules: on a 0.5 m grid, pivot at the bottom-left-front
corner. Doors: pivot on the hinge.

**Budgets (triangles; texture size per tier Low / Medium / High)**

| Kind | LOD0 | LOD1 | LOD2 | Texture | Material slots |
|---|---|---|---|---|---|
| Character, body + clothes | 8,000 | 3,000 | 800 | 512 / 1024 / 1024 atlas | 1 (atlas) + skin |
| First-person hands (both) | 28,000 (Low) / 48,000 (High) | | | 512 / 1024 | 2 |
| Animal | 4,000 | 1,500 | 500 | 512 / 1024 | 1 |
| Hero prop (well, cart, takht) | 3,000 | 800 | | trim sheet | ≤ 2 |
| Small prop | 500 | 150 | | palette atlas | 1 |
| Building module | 4,000 | 600 (stand-in) | | trim sheet | ≤ 3 |

**Texel density:** architecture 256 px/m at Low, 512 px/m at Medium and above (today's sandstone is
`S/2` px per metre: `src/textures.js:74`). Characters about 400 px/m. Today the Quaternius face texture is
2048² on a head about 25 cm tall, roughly 8,000 px/m, thirty times the walls: shrink it to 512².

**Steps (all run on this Windows machine)**

1. **Licence intake.** CC0, CC-BY (credit) or OFL only. Add a line to `assets/CREDITS.md` and to the in-game
   credits list (`src/data/credits.js`, new). Reject "editorial", "non-commercial" or unclear licences.
2. **Blender restyle** (Blender 4.x portable zip unpacked to `tools/blender/`, run headless):
   `tools\blender\blender.exe -b -P tools\blender\restyle.py -- in.glb out.glb --kind prop`.
   The script applies transforms, sets the pivot by kind, deletes the source materials and assigns
   Sangarh slot names (`stone.red`, `wood.teak`, `cloth.madder`…) by a name map or by nearest palette
   colour of each face, re-UVs flat-coloured low-poly sources onto the shared 256 × 256 palette atlas
   (`tex_palette.png`: one 16 × 16 swatch per token), bakes ambient occlusion into a colour attribute (Cycles,
   32 samples, 0.8 m distance), decimates to the budget (Decimate collapse, keeping UV seams), and exports
   glTF with `KHR_mesh_quantization`.
3. **Optimise** with glTF-Transform (`npm i -D @gltf-transform/cli`):
   `npx gltf-transform optimize out.glb public/assets/prop_x.glb --compress meshopt --texture-compress ktx2`,
   plus `weld`, `dedup`, `prune`, `resize --width 1024`.
4. **Texture compression** with KTX-Software (`toktx`, Windows installer adds it to the PATH), driven by
   glTF-Transform (the procedural textures use `ktx2-encoder` instead, the same encoder from npm; Phase 2): ETC1S quality 128 for albedo and palette, UASTC level 2 + RDO for normal maps. The HD 4600
   reports `WEBGL_compressed_texture_s3tc` and `EXT_texture_compression_bptc` (checked), so Basis transcodes
   to BC1/BC3/BC7 here: 4–8× less GPU memory than today's RGBA8 `DataTexture`s.
5. **Runtime restyle.** Load with three's `GLTFLoader` + `KTX2Loader` + `MeshoptDecoder` (copy from the r187
   tag, same version as the vendored build), replacing `src/glb.js`. On load, `restyle(scene)` swaps every
   material for the shared Sangarh instance with the same slot name, so no foreign material can survive.
6. **Review** with the checklist below, in `lab.html?m=<asset>` under all mission recipes.

**Approval checklist (every new asset)**

- [ ] Licence recorded in `assets/CREDITS.md` and the credits screen data.
- [ ] Metre scale, +Y up, faces +Z, pivot per kind.
- [ ] Triangles within budget at every LOD; LODs present for anything over 1,000 triangles.
- [ ] Only Sangarh material slots; colours within 6% of a palette token (checked by script on the atlas).
- [ ] Vertex AO baked; no lighting baked into textures (no painted highlights or cast shadows).
- [ ] Texel density within ±50% of the kind's target.
- [ ] Silhouette reads at 20 m in the `bazaarMorning` and `moonrise` recipes (screenshot both).
- [ ] Era check: no modern or Western-fantasy clothing, metals, typography; 1600s Rajasthan/Mughal.
- [ ] Shadow casting only if larger than 0.3 m; small parts `castShadow = false`.
- [ ] Draw calls: one per material slot; merged with neighbours where static.

**Assets that cannot be made to fit** (photo-scanned, painted-in lighting, wrong era, or far over budget):
use them only as reference for a code-built or Blender-built replacement, or drop them. The current
faceted countryside tree crowns and the chowk's low-poly neem (`.claude/shots/n2-chowk.png`) fail the
checklist and should be rebuilt (section I).

---

## 4. Findings by area

Each finding: **what exists → what is wrong → evidence → fix**, with severity, the cost on the HD 4600, and
the tier it belongs to. "Live capture" means a frame I captured from the running game during this audit
(described in section 2); `.claude/shots/*.png` are screenshots already in the repo.

### A. Rendering and visual fidelity

**A1. A post-processing chain runs every frame, at every tier. High.**
Exists: RenderPass into a half-float target, HandsPass, a NaN-repair pass, OutputPass and FinalShader run even
on Low; GTAO and bloom are added on Medium/High (`src/lighting.js:311-359`). Wrong: it breaks the no-post rule,
costs about 4 ms on Low (measured 42 → 38 ms median), allocates an 870 × 652 RGBA16F target plus its copies,
and forces MSAA through a render target. Fix: render straight to the canvas:

```js
renderer.autoClear = true;  camera.layers.set(WORLD);   renderer.render(scene, camera);
renderer.autoClear = false; renderer.clearDepth();
renderOccluderDepth();      camera.layers.set(HANDS);   renderer.render(scene, camera);
```

(the HandsPass logic without the pass). Tone mapping then happens inside each material, which three does when
rendering to the canvas. The split-tone and night desaturation move into the Sangarh grade chunk (3.3).
Vignette, fade to black and the red hurt flash become CSS layers over the canvas (a `radial-gradient` div, a
black div animated by `opacity`, a red edge vignette). Film grain is dropped; the sky shader gets one line of
dither (`col += (hash(gl_FragCoord.xy) - 0.5) / 255.0;`) to stop banding, which was the grain's job
(`src/lighting.js:491`). Anti-aliasing: `antialias: true` on the context from Medium up; changing it needs a new
renderer, so a tier change that toggles it applies on reload. Cost: −4 ms on Low. All tiers. **With this, no
full-screen pass remains, so no optional effect is needed.**

**A2. Tone mapping shifts hues. Medium.** ACES Filmic (`src/game.js:66`) pushes saturated reds toward
orange-pink and flattens bright sandstone: this is the washed salmon look of the bazaar by day (live
capture). Fix: `THREE.NeutralToneMapping` (in r187) plus the grade in 3.3; retune exposure per recipe. Cost:
none. All tiers.

**A3. Fog washes out the day. High (look).** `FogExp2` with density 0.011 in every scene and time
(`src/lighting.js:189`): about 26% fog at 50 m and 70% at 100 m, so the palace dome up the avenue is nearly
invisible by day (bazaar live capture), and the city loses depth instead of gaining it. Fix: density per recipe
(day 0.003–0.0045, section 3.4) and **height falloff** in the fog chunk
(`fogFactor *= exp(-max(0.0, vWorldY - uFogBase) * uFogFalloff)`), so lanes keep a soft haze while roof lines
and towers stay crisp: the layered aerial perspective of AC cityscapes. The far skyline's own haze (`tintFar`,
`src/scenes/chunks.js:119-145`) is kept and driven from the same recipe. Cost: 2 ALU. All tiers.

**A4. No ambient occlusion or bounce on the architecture. High (look).** GTAO is off on Low and nothing is
baked, so corners, eaves, lane floors and wall bases all get the same ambient (`.claude/shots/prison-court.png`;
bazaar and camp live captures: walls read as flat cards). Fix: bake `aBake` (3.3) per vertex when a chunk is
built, in code, so no Blender is needed for code-built geometry. Per vertex of each merged chunk:
1. **Contact AO** from height above the ground below it: `ao *= mix(0.55, 1.0, smoothstep(0.0, 1.2, y - groundY))`.
2. **Crease AO** from the distance to the nearest collider face in front of the vertex (along its normal,
   within 1 m), using a uniform grid over `col.colliders` (the same grid J7 wants for collision).
3. **Sky visibility** from 8 fixed rays (straight up plus 7 around a 50° cone), 25 m long, against the same grid.
4. **Overhang:** faces pointing down get `ao = 0.45`.

Run it in the existing worker pool (`src/sculptpack.js`) and cache the result in IndexedDB keyed by a hash of
the chunk source; from Phase 2 it is baked at build time instead. Cost: zero per frame, one vertex attribute;
the first build is slower (estimate +1–2 s on this CPU), then cached. Chunks need indexed geometry for this to
stay cheap (A9). All tiers.

**A5. One shadow map over 54 m, PCF, 147 shadow draw calls in the bazaar. Medium.** The sun's box is ±27 m
(`src/lighting.js:200`): at 1024² on Low that is 5.3 cm a texel. Each person casts shadows from up to 17
meshes (`src/guard.js:149`). Fix:
1. A **shadow-only proxy** per character: one capsule-and-cone mesh (about 300 triangles) on a `SHADOW_ONLY`
   layer that the main camera does not render and `sun.shadow.camera.layers` does (three tests object layers
   against the shadow camera); body parts get `castShadow = false`. Shadow calls per person: 17 → 1.
2. Small props already skip shadows; keep that.
3. **Blob contact shadows** under people and animals (one instanced quad, multiply blend, radial gradient):
   grounds characters where the shadow map is soft or absent (interiors on Low).
4. Tiered extent and map size (section 5).
5. High/Ultra: a second far map (1024², 150 m, updated every 4th frame) for long dusk shadows across the
   roofs.

Cost: Low −2 ms (estimate from the measured 3.6 ms shadow pass). Tiered.

**A6. Light shafts, lamps and emissives. Medium.** Lit windows (`glow`, `src/scenes/chunks.js:101`) and the night
lamps already work well (`.claude/shots/n2-chowk.png`); the Moon Chamber has an oculus shaft (an open cylinder,
`src/scenes/palace.js:402-408`). Missing: sun shafts through awning gaps, the loft window, temple doors. Fix:
generalise the palace shaft into an `fx_shaft` helper: an open cone with an additive vertical gradient whose
intensity fades by `1 - abs(dot(viewDir, shaftAxis))` so it disappears edge-on, plus dust motes concentrated
inside it. Lamps: a small additive halo quad per lamp (instanced) fakes bloom without post. Cost: about
0.1–0.3 ms per screen-filling shaft (overdraw); Low allows two on screen. All tiers, counts tiered.

**A7. The environment map comes from a fake courtyard and is rebuilt on time changes. Low.** `buildEnvironment`
renders a cylinder "courtyard" into PMREM (`src/lighting.js:139-164`) and again on every time change
(`src/lighting.js:269`), a visible hitch. Fix: one PMREM per recipe at load, from the sky shader plus the
recipe's ground and wall colours, cached by recipe id. All tiers.

**A8. 659 materials in one scene. High (performance and consistency).** `matFromSet` builds a new material on
every call (`src/textures.js:635-656`) and each `Guard` makes about 20 (`src/guard.js:106-128`). 111 shader
programs result. Fix: a material registry keyed by `slot + options` that returns shared instances; per-person
colour comes from the costume atlas or `aBake.w`, not new materials. Target under 80 materials and under 30
programs in the city. All tiers.

**A9. Geometry: boxes, and merges that inflate vertex counts. High (look), Medium (performance).** The kit is
`BoxGeometry`, lathes and extrusions (`src/world.js:19-124`) merged per material. Silhouettes are flat: facades
are planes with box windows and roofs are slabs (bazaar, camp and rooftop live captures). `mergeStatic` calls
`toNonIndexed()` first (`src/merge.js:20`), so smooth lathed and rounded parts grow up to 6× in vertex count, and
551 of 1,253 geometries in the city are non-indexed. Fix: (1) merge **indexed** (`mergeGeometries` handles
indexed input when every part is indexed; index the few non-indexed parts with `mergeVertices` first); (2) the
silhouette kit (Phase 4): chamfered blocks (3–5 cm bevel on every architectural box over 1 m), a chajja (sloped
stone eave on brackets) on every roof line, a moulded cornice profile extruded along wall tops, cusped arch
frames, chhatri domes, parapets with merlons, projecting beam ends, and **wall lean and wobble** (top vertices
moved ±2–4 cm by noise) so nothing is ruler-straight. Cost: chamfers add about 12 triangles a box; with indexed
merges the bazaar's triangle count stays about the same (estimate). All tiers.

**A10. Texture tiling and resolution. Medium.** Paving repeats every 4 m (README "honest notes"), only softened
by the weathering patch. All textures are generated on the CPU at start as RGBA8 `DataTexture`s. Fix: run the
same generators once in Node (`tools/bake-textures.mjs`) and write KTX2 (4–8× less GPU memory); add **trim
sheets**: one 1024² sandstone sheet with rows for ashlar, a carved band, a cornice moulding, a jali strip and a
worn lip, so a cornice is a UV strip rather than more geometry. Gain: load −2 s, GPU memory about −40 MB at Low.

**A11. Depth precision. Low.** Near 0.05 m and far 4,500 m (`src/game.js:69`) is a 90,000:1 range: with a 24-bit
buffer the depth error is about 0.3 m at 500 m and metres at 2 km, where the city wall meets the countryside.
The HD 4600 exposes `EXT_clip_control` (checked) and r187 has `new WebGLRenderer({ reversedDepthBuffer: true })`
(name checked in the vendored build): use it, falling back when unsupported. Cost: none.

**A12. Sky and horizon. Low.** The sky shader is good: clouds, stars, Milky Way, a moon with seas
(`src/lighting.js:19-77`). Add a horizon heat band by day (a brighter, slightly desaturated strip at
`h ∈ [0, 0.04]` with slow noise, reading as distant shimmer without a refraction pass), dithering (A1) and
recipe-driven colours (3.4). Real heat distortion needs a copy of the scene, which the no-post rule excludes: skip.

**A13. Wind and cloth. Medium.** Plants sway (`src/plants.js:13-22`); awnings and the turban tail use simple
waves. Fix: one shared `SANGARH_WIND` vertex chunk (world-position noise; weight from a vertex attribute, or from
UV.y for hanging cloth) for awnings, laundry (`laundry()`, `src/scenes/climb-quarter.js:112`), pennants on the
palace towers, the neem canopy, tent flaps and robe hems. Cost: about 10 ALU per vertex on those meshes only.
Low: cloth near the player; Medium+: all.

**A14. Particles. Low.** `ParticleSet` uses one `Points` per set (`src/effects.js:60-80`): already batched.
Missing: footstep dust, landing dust, roll dust, pebble impact dust, water rings, birds. Fix: one pooled
`fx_puff` set (64 particles, recycled), spawned from step and land events with the surface type (earth: tan
puff; stone: small grey; water: ring plus droplets). Birds: an instanced flock (20–40 instances, wing flap in the
vertex shader, one draw call) over the loft and the bazaar. Cost: 1–2 draw calls. Counts tiered.

**A15. Visual inconsistencies (complete list found).**

| # | Where | Inconsistency | Fix |
|---|---|---|---|
| 1 | `src/hands.js:226` vs `src/people.js:17-36` | Azar's hands `#F0DDD0` (pale pink) beside NPC skin `#7A5038`–`#C4A08A` | `skin.azar #A97C5E` |
| 2 | Chowk neem (`.claude/shots/n2-chowk.png`), countryside crowns (`src/scenes/countryside.js:212`, Lambert) | Faceted low-poly foliage beside textured PBR stone | Clustered card foliage with the wrap shader (section I) |
| 3 | `assets/models/camel.glb` (822 triangles); ox hump `flatShading = true` (`src/animals.js:528`) | Faceted animals beside 63k-triangle sculpted hands | Smooth normals now; 3–4k-triangle animals through the pipeline (D) |
| 4 | Far stand-ins (`MeshLambertMaterial`, `src/scenes/chunks.js:119-145`) vs near chunks (Standard) | Shading model and colour change at the 45–55 m swap | Same Sangarh material with `SANGARH_FAR`; colours from the detailed chunk's average albedo |
| 5 | Quaternius head skins 2048² vs walls 256 px/m | 30× texel-density gap | 512² heads (3.5) |
| 6 | Printed cloth canvases (`src/scenes/bazaar-props.js`) | Saturated prints with no limit per lane | Dye tokens, at most three dyes per lane |
| 7 | People bodies (lathe tubes, bell robe) vs sculpted hands with nails | Mannequin bodies with realistic hands | Skinned characters (D) |
| 8 | UI: Georgia, monospace key caps, green/yellow/red dots (`index.html:10-44`), system-ui on the board (`src/board.js:109-132`) | Three type systems, none period | Design system (G) |
| 9 | Loft interior (live capture) | One wood texture on walls, ceiling and floor; orange cast | Plaster, timber frame and floor materials per surface; `goldenLoft` recipe |

### B. Style decision

Covered in section 3.1 (decision table and verdict: hybrid "painted light" stylised realism), 3.2 (palette),
3.3 (shading) and 3.4 (lighting recipes).

### C. Style-unification pipeline

Covered in section 3.5 (folders, naming, budgets, restyle steps, acceptance checklist).

### D. Characters, animation and first-person presence

**D1. Current rig. High.** `Guard` builds a hierarchy of `Group` joints (hips, thighs, knees, ankles, spine,
chest, neck, head, shoulders, elbows, wrists) with rigid meshes hung on them (`src/guard.js:159-392`);
`mergeStatic` merges same-material siblings per joint. Measured: 39 meshes, 46k triangles and 34 draw calls per
person. Story people wear a cut Quaternius head (`src/heads.js`, a `SkinnedMesh` on 2 joints); hands are 17-bone
`SkinnedHand`s (7.8k triangles each). Robes are deformed on the CPU every frame (`deformSkirts`,
`src/guard.js:1237`).

**D2. Animation. High.** Fully procedural: stride matched to speed so the planted foot doesn't skate
(`src/guard.js:1037-1062`), idle weight shifts, breathing, arm swing, spear carry and levelling, fight jab and
sweep, drum beating, a posed takedown and fall, eyes that lead the head. No clips and no blending between
authored motions; turning on the spot slides (README). It is careful engineering but cannot reach "believable":
no anticipation, follow-through or weight in transitions, and every new action is new code.

**D3. Recommendation: the Quaternius UBC rig with Universal Animation Library clips.**
- **Why this rig:** the project already ships UBC heads (CC0) and the UBC Standard zip. Quaternius publishes the
  Universal Animation Library (120+ clips) and Universal Animation Library 2 (130+ clips), both CC0 and made for
  the same humanoid rig, so most clips need **no retargeting** (confirm bone names on the first import).
  Mixamo is the fallback for gaps (free with an Adobe account, usable in games, raw files not
  redistributable); its clips need retargeting with `SkeletonUtils.retargetClip` or in Blender.
- **Proportions:** the Standard zip holds only the **Superhero** male and female bodies (checked). Those
  shoulders and chests are too heroic for townsfolk. Either adjust in Blender (shrink clavicle and upper-arm
  rest bones, sculpt the chest down about 10%, re-bind) or obtain regular proportions (open question 3).
- **Clothes:** a garment kit modelled in Blender on the UBC body with weights transferred from the body (Data
  Transfer modifier): jama/angarkha (long, flared), short kurta, patka sash, salwar and dhoti, three turban
  shapes, dupatta, chahar-aina breastplate, juttis, shawl. One 1024² palette atlas per role; colour variants by
  UV offset, not new materials. Body parts hidden under clothes are deleted per outfit. Budget 8,000 triangles
  a finished character (3.5).
- **Robes in motion:** the skirt is skinned to the thighs with smoothed weights plus 2–3 skirt bones driven by a
  cheap spring in code (the `deformSkirts` idea applied to 3 bones instead of every vertex).

**Clip plan per character type** (UAL clip names differ; the mapping lives in `src/data/anims.js`)

| Type | Locomotion | Idle variety | Actions | Reactions |
|---|---|---|---|---|
| Guard (spear) | walk, alert walk (spear levelled), run, turn in place 90° L/R and 180°, fight strafe | idle, look around, shift weight, adjust turban, lean on spear | spear jab, heavy sweep (wind-up, swing, recover), block, grab, point and shout, beat drum, crouch to search | flinch (additive), stagger, knock-back, knock-out fall, get up, takedown victim (synced with the hands), lying downed |
| Townsfolk | walk at 3 speeds, carry-on-head walk, flee | idle, paired talk, haggle, sit on a charpai, squat at a stall, sweep | buy, hand over, pick up, point | flee start, cower, look at |
| Story people (Nur, Mir Bakhsh's limp, the Kotwal, blind Firoz) | walk, limp (Mir Bakhsh), shuffle with a hand out (Firoz) | one signature idle each | three talk gestures, drop an item (list), pull up (Firoz), tread water and float (Firoz tow) | |
| Animals | camel walk, kneel, kneel and chew; ox walk and idle (already in `bull.glb`) | head turns; tail and ear flicks (procedural, additive) | | |

**Animator** (new `src/anim/animator.js`):
1. **Locomotion layer:** a 1D blend of idle, walk and run by speed; playback rate = `speed / clipSpeed` so feet
   don't slide; turn-in-place clips when |turn rate| > 1.2 rad/s and speed < 0.3 m/s, otherwise a yaw lean.
2. **Upper-body layer:** clips filtered to spine-and-above tracks (spear carry, levelled, jab, sweep, talk,
   point) over locomotion, crossfade 0.15–0.25 s.
3. **Additive layer:** breathing, flinch, hit react (`AnimationUtils.makeClipAdditive`).
4. **Procedural layer after the mixer** (keeps today's best code): head look-at with eye lead, spear aim at
   the target, foot correction on steps (one ray down per foot, pelvis lowered by the lower foot), turban tail
   and sash springs.
5. **State → clip table** (data): calm → walk and idle variety; suspicious → alert walk and look around; search
   → slow walk and crouch-look; alert → run; fight → jab, sweep, block, flinch; takedown → victim clip in sync
   with the hands; down → lying idle; recovery → get up. Crossfades 0.2 s, except a hit (0.05 s) and a
   knock-out (0.1 s).
6. **Interface for the AI:** `body.setLocomotion(speed, turnRate)`, `body.setStance('calm'|'alert'|'fight')`,
   `body.play(action, opts)`, `body.lookAt(p)`, `body.aim(p)`. The AI in `guard.js` (perception, states, paths,
   fight decisions) works against this interface unchanged (K3).

**Cost (estimate from typical three.js figures, scaled to this CPU):** three already skins on the GPU (bone
matrices in a texture). CPU cost is the mixer plus bone matrices, about 0.06–0.1 ms per character with about 25
bones (NPCs lose finger bones; story people keep them for close-ups), so 15 characters ≈ 1–1.5 ms against
today's measured 3.8 ms scene update. Draw calls: 1–2 per character. LOD: under 12 m full rate; 12–25 m update
every 2nd frame; 25–40 m every 4th frame with the LOD1 mesh and no shadow proxy; hidden beyond 40 m (Low) to
60 m (Ultra). At moderate density (at most about 15 people in view) no instancing or GPU crowd technique is
needed; if the M6 feast needs a crowd, far feasters become baked vertex-animation instances (one draw call),
High/Ultra only.

**Cheap interim step (Phase 1): rigid skinning.** Keep the procedural rig, but turn the joint `Group`s into
`Bone`s and merge every part that shares a material into one `SkinnedMesh` whose vertices carry the index of the
bone they hung from (weight 1). The animation code keeps setting the same rotations
(`armL.shoulder.rotation.set(...)` works on a `Bone`). With one shared material set per costume, a person drops
from 34 draw calls to about 6 (robe, coat, skin, metal, leather, cloth accents), and shadows go to the proxy
(A5). This is what lets Low reach 40 fps before the full character work; it is thrown away when D3 lands, so
keep it small.

**D4. First-person hands and held items. High.**
Exists: sculpted, skinned 17-bone hands with sleeves and bracers, two-bone IK, procedural poses for idle, walk,
climb, hang, shimmy, brace, takedown, strike, block, dagger (`src/hands.js`; PLAN shimmy passes 1–6). Wrong: 63k
triangles a hand (measured; `src/sculptworker.js:18`), re-sculpted on every load (2.9–4.1 s of worker time),
pale pink skin (A15 #1), the dagger reads as a thin stick (`.claude/shots/c-strike.png`), the idle pose holds
both palms up and open (bazaar live capture), and strikes have no authored key poses, so they read mechanical.

| Action | Procedural (keep or add) | Authored key poses (pose library) |
|---|---|---|
| Idle, walk, sprint, crouch | bob, sway, look lag (spring, max 0.04 rad), breathing, sprint pump | relaxed idle: one hand low near the dagger hilt, the other half-closed; crouch: both forward, ready |
| Look | sway from look rates (`lastLook`, `src/player.js:934`), clamped ±3 cm | |
| Landing, roll, stagger | landing dip (exists, `src/player.js:1236-1239`), hands pushed down by impact | roll: hands tuck (2 keys) |
| Climb, mantle, hang, shimmy, brace | existing IK to grips (the best part: keep) | none |
| Vault (proposed, section 9) | IK: one palm planted on the obstacle | |
| Dagger draw, stab, slash, block | trail by velocity, impact kick | 3–4 keys each: anticipation (pull back 0.12 s), strike (0.08 s), follow-through (0.15 s), recover; block raises the forearm across |
| Takedown | existing synced hold | keep |
| Pebble throw | arc from the hand | wind-up, release |
| Belt tools (cord, draught, disguise props: tray, lamp, linen) | hold offsets per item | carry pose per item; pour for the draught; tray on the left palm at shoulder height |
| Interact (door, grate bar, windlass) | IK to the point (reuse the climb grips) | grip shape per kind (bar, handle, rope) |
| Caught | camera shake, hands dropped (exists in `capture`) | hands pulled back (2 keys), then hidden |

**Pose library** (`src/data/hand-poses.js`): a pose is the wrist position and rotation per hand in camera space,
a finger-curl vector (5 values plus spread) and an optional elbow pole; a move is keys `[{ t, pose, ease }]`,
played by blending the procedural result toward the keyed pose with weight curves. No Blender and no clips: it
extends the existing pose blending in `src/hands.js`.

**Hand budget and baking:** sculpt cell 0.0034 for Low (estimate about 14k triangles a hand from the cell-size
ratio), 0.0024 Medium, 0.0016 High; bake all three to `chr_hands_{low,med,high}.glb` in Phase 2 and stop
sculpting at runtime. NPC hands: cell 0.008 (about 2k triangles) until the UBC body's own hands replace them.

### E. Camera, movement and game feel

**Already good (keep):** coyote time 0.13 s and jump buffer 0.15 s (`src/player.js:34`); catch after a fall;
roll and stagger on hard landings; landing dip spring (`src/player.js:1236-1239`); smoothed step-ups (`eyeLag`,
`src/player.js:1091`, `1235`); FOV kick +5° at a run (`src/player.js:1166`, `1272-1273`); strafe lean; bob scaled
by speed and crouch; mouse spikes over 400 px ignored (`src/player.js:97-102`); hit-stop and shake on blows
(`src/combat.js:225-226`); sparks; a limited view while hanging and bracing so the absent body never shows
(PLAN shimmy pass 6).

| # | Finding | Severity | Fix | Effort; tier |
|---|---|---|---|---|
| E1 | **Variable timestep with a 50 ms clamp** (`src/game.js:496`): under 20 fps the game runs in slow motion, and jump distances and guard reaction times depend on frame rate | High | Fixed 60 Hz simulation with an accumulator (at most 4 steps a frame); interpolate the camera and hands for rendering | M; all |
| E2 | FOV fixed at 75° (`src/player.js:1272`) | Medium | FOV setting 65–95° (vertical FOV kept, widened with aspect); hands keep their own fixed 60° FOV in their render so they don't stretch | S; all |
| E3 | No invert-Y, no key remapping; crouch is C toggle or Ctrl hold only | Medium | Settings: invert Y, crouch toggle/hold, remap table on `KeyboardEvent.code`, saved in localStorage | M; all |
| E4 | Pointer lock without raw input (`src/main.js:57`, `91`; `src/game.js:444`) | Low | `requestPointerLock({ unadjustedMovement: true })` where supported, falling back | S |
| E5 | No dust from steps, landings or rolls | Medium | A14 puffs by surface | S |
| E6 | Mantle and climb use one motion; no vault over low obstacles at a run | Medium | A running vault over 0.6–1.1 m obstacles (section 9): 0.35 s, one palm planted, keeps 80% speed | M |
| E7 | Landing reaction is a dip only | Low | Small pitch kick (0.02–0.06 rad by impact) and a short roll on side landings | S |
| E8 | Hurt feedback is a full-frame red tint inside the post chain (`src/lighting.js:489`) | Medium | CSS red edge vignette, stronger on the side the blow came from; a suspicion-yellow edge toward an off-screen watcher | S |
| E9 | Stealth cues: a "?"/"!" sprite with a fill ring over each guard in Georgia (`src/guard.js:443-478`) and the visibility gem; nothing for an off-screen watcher; noise has no feedback | High | (1) restyle the ring as a brass arc (G); (2) chevrons at the screen edge toward watchers off-screen; (3) after a loud action a faint ring sized by the noise radius (the noise events already carry it); (4) the gem becomes a lamp (G) | M; all |
| E10 | Interaction prompt is a centred "E" box at 62% height (`index.html:33-34`) | Medium | Prompt anchored at the target (projected, clamped to the screen), verb in small caps, a fill ring for holds | S–M |
| E11 | Success and failure are banners and text only | Medium | Short stingers (H), a gold flourish on the objective line, a brief slow-down (time scale 0.6 for 0.3 s) on a takedown finish | S |
| E12 | No `visibilitychange` handling: audio keeps playing in a hidden tab; the paused game keeps rendering at full rate (`src/game.js:507`) | Medium | Suspend the AudioContext when hidden; render the paused frame once, then at 10 fps | S |

### F. Cinematics and presentation

**Exists:** the city intro flyover (`src/scenes/intro.js`): key views on a timed spline with title, kicker text
and a mini-map, Space to skip, the HUD hidden by a `rs-cinematic` body class (`src/scenes/intro.js:68`); the
memory reel, painted sepia pictures on a 2D canvas cross-fading per dialogue line (`src/memory.js`); fades;
scripted scenes in mission code (the Kotwal in `src/scenes/m2.js`, Nur at `src/scenes/loft.js`); the capture
view (`src/game.js:238-289`). **Missing:** letterbox, a reusable cutscene runner and data format, camera rails
other than the intro's, a title sequence, mission cards, mission summaries, credits. **Severity: High** for the
"studio feel", since every story beat today plays in the plain gameplay view.

**Cutscene system** (new `src/cine/`):
- `CutscenePlayer` takes control through the existing `game.control` hook (as the intro and the cart ride do),
  adds `rs-cinematic`, slides in **letterbox bars** (two CSS divs to 2.39:1 over 0.6 s), plays the tracks, and
  hands control back with a 0.4 s ease from the last camera pose to the eyes (the intro already lands this way).
- **Data format** (`src/data/cutscenes.js`), one object per cutscene:

```js
m2_kotwal: {
  skippable: true, letterbox: true, recipe: 'stepwellNight',
  camera: [                                   // Catmull-Rom through keys; 'eyes' = the player's eye pose now
    { t: 0,   pos: 'eyes', look: 'actor:kotwal.head' },
    { t: 2.5, pos: [-4.2, 1.7, -136.0], look: 'actor:kotwal.head', fov: 50, ease: 'inOut' },
    { t: 7,   pos: [-3.1, 1.65, -134.8], look: 'actor:kotwal.head', fov: 45, shake: 0.2 },
  ],
  actors: [ { id: 'kotwal', play: 'walk', path: [[-6, -140], [-4.8, -137]], at: 0 },
            { id: 'kotwal', play: 'talk_point', at: 3.2 } ],
  lines:  [ { at: 2.8, id: 'm2.kotwal' } ],   // existing dialogue ids; durations from the reading time
  sfx:    [ { at: 0.2, id: 'sfx_crowd_gasp', pos: 'actor:kotwal' } ],
  end:    { fade: 'black', then: 'toDeepCells' },
}
```

(positions above are placeholders for the format, not measured.)
- **First-person rule:** Azar's body is never shown. Cutscenes are **eyes shots** (the camera stays in Azar's
  head with authored head turns; hands visible and posed from the pose library, or hidden when held) or
  **cut-aways** where Azar is out of frame (the other speaker, establishing shots, the palace exterior). No
  over-the-shoulder shots, since there is no body to show.
- **Authoring tool:** a dev-only camera recorder behind `?dev`: fly the free camera, K drops a key (position,
  look target, FOV), P previews, X copies the JSON. About one day of work; it turns each cutscene into an hour of
  authoring instead of code.
- **Skipping:** hold Space for 0.6 s (a ring fills) so a tap doesn't skip by accident; skipping applies the
  cutscene's `end` state (flags, positions).

**Beats that deserve cinematics** (from STORY.md and `src/data/campaign-data.js`):

| Beat | Treatment |
|---|---|
| Title sequence | 3D rail over the Sangarh skyline at `moonrise`, slow push toward the palace, logo; loops behind the title menu |
| Prologue memory reel and city flyover (exist) | Restyle cards to the UI system; add letterbox |
| M1: Mir Bakhsh and the captain at the tea stall | Eyes shot, letterbox, slow push in while eavesdropping |
| M2: the Kotwal in the chowk (exists as script) | Convert to data; eyes shot looking up at him |
| M2: dawn at the loft with Firoz | Eyes, then a cut-away of the rooftops at `preDawn` |
| M3: the Moon Chamber mirror and the seam | Eyes shot with a slow FOV narrowing (75° → 40°) |
| M4: Nur's revelation at the loft | The emotional core: eyes shots and framed reverse angles on Nur in `goldenLoft` light |
| M6: the Weighing (the king on the golden scale) | Establishing crane cut-away, then eyes |
| M7: the Moon Chamber, the king, the trap | Eyes; time scale 0.5 for the strike beat |
| M7: escape over the domes | Gameplay, with one establishing cut-away at the start |
| Ending at dawn | Rail pulling out over the city at `dawn`; credits roll over it |
| Every mission | Title card at the start; summary card at the end (G) |

### G. UI, HUD and menus

**Inventory** (all DOM over the canvas): start menu with developer text and test-scene buttons
(`index.html:63-87`); pause menu with quality, FPS, vision cone, sensitivity, volume, reset, reload, restart
story (`index.html:92-106`); crosshair dot; "E" prompt; visibility gem with a "VISIBILITY" label; breath bar;
top-right status line; message line; FPS panel; help line; objectives HUD (`src/objectives.js`); tool belt
(`src/inventory.js`); hearts and the strike-recharge bar (`src/combat.js:30-38`, `81-84`, `576`); subtitles
(`src/dialogue.js`); the note view (`src/note.js`); the journal board (`src/board.js`); memory reel and intro cards.

| # | Finding | Severity | Evidence | Fix |
|---|---|---|---|---|
| G1 | "VISIBILITY" label and the help line overlap at 1024 px wide | Medium | `index.html:38` (bottom 8 px, centred) vs `index.html:43` (bottom-right); camp and loft live captures | Help line moves to the pause menu; new layout below |
| G2 | Developer start screen | High | `index.html:63-87` | Title screen: Continue, New story, Settings, Credits; test scenes behind `?dev` |
| G3 | Georgia, monospace key caps and system-ui | High | `index.html:10`; `src/board.js:109-132` | Self-hosted OFL fonts (below) |
| G4 | Debug readouts in play ("Guard: Calm · 0%"), vision-cone toggle | Medium | `src/ui.js:75-80`, `index.html:44` | Dev panel behind `?dev`; the status line becomes an area/time card shown on entering an area |
| G5 | DOM written every frame (`innerHTML`, gem styles) | Low (perf) | `src/ui.js:61-80`, called from `src/game.js:470-475` | Write on change only |
| G6 | No settings for subtitles, audio buses, controls or accessibility | High | `index.html:92-106` | Settings screen (below) |
| G7 | No credits screen although the camel is CC-BY | High (licence) | `assets/models/CREDITS.md` | Credits screen fed by `src/data/credits.js` |
| G8 | HUD text relies on text-shadow alone over bright scenes | Medium | `index.html:33-44` | Feathered umber backing plates |

**Design system**
- **Fonts** (self-hosted woff2, Latin subset, about 30–60 KB each): **Rozha One** (OFL; high-contrast display face
  from the Indian Type Foundry, with Devanagari) for titles and mission cards; **Alegreya** (OFL; calligraphic
  serif made for long reading) for subtitles, notes and the journal; **Alegreya Sans SC** (OFL) for labels,
  prompts and key caps.
- **Colour tokens:** `ui.ink #F3E6CC` (text), `ui.ink.dim #BFA98A`, `ui.parchment #E9D7B0`, `ui.umber #2A1A12`
  (plates at 80% alpha), `ui.lacquer #8E2A22`, `ui.gold #C9963E` (frames, focus), `ui.indigo #2F3A6B`;
  detection states `ui.calm #A7B98A`, `ui.suspicious #E2B23A`, `ui.alert #D8452E`, which also differ by **shape**
  (open arc, filling arc with a dot, closed ring with a bar) for colour-blind players.
- **Icons:** one SVG sprite (`public/ui/icons.svg`), ink-brush strokes on a 24 px grid: pebble, cord, draught,
  tray, lamp, linen, dagger, eye, ear, flame, lotus (life), pin, journal, key caps. Base shapes may come from
  game-icons.net (CC-BY 3.0, credited) redrawn in the brush style, or be drawn in Inkscape.
- **Ornament:** a cusped (multifoil) arch frame as an SVG `border-image` for every panel; a thin gold rule with
  a lotus centre as divider; jali-pattern corners. One frame style everywhere.
- **Motion:** panels fade and rise 8 px over 220 ms (`cubic-bezier(.2,.7,.2,1)`); hover brightens the gold rule
  and slides it 4 px; press darkens for 80 ms; screens cross-fade 300 ms; nothing bounces;
  `prefers-reduced-motion` respected.
- **HUD layout:** top-left objective (title in Rozha One, step in Alegreya); top-centre area and time card on
  entry only; bottom-left tool belt as a leather strip with four pouches (the selected pouch lifts and glows);
  bottom-centre **visibility lamp**, a small brass oil lamp whose flame grows with light level (replaces the gem
  and its label); above it breath as a thin indigo line draining from both ends; life as five lotus marks above
  the belt, shown only during a fight and for 4 s after. Crosshair: a 3 px dot shown only in a fight or when
  aiming a throw.
- **Detection:** the over-guard ring becomes a brass arc; off-screen chevrons at the screen edge (E9).
- **Subtitles (first-class):** Alegreya at three sizes (24/30/36 px at 1080p, scaled to the window); speaker
  name in small caps in a per-speaker colour; umber plate at 60% (adjustable 0–100%); at most 2 lines of 42
  characters; a ◂ or ▸ marker when the speaker is off-screen.
- **Screens:** loading (a mission-recipe image, a tip, progress drawn as an arch outline filling); pause (Resume,
  Journal, Settings, Restart from last save, Title); settings tabs: Graphics (tier with Auto, render scale,
  shadows, draw distance, FOV, frame cap), Audio (master, ambience, effects, interface), Controls
  (sensitivity, invert Y, crouch toggle/hold, remap), Accessibility (subtitle size, plate opacity, speaker
  colours, camera shake 0–100%, head bob 0–100%, reduce flashing, colour-blind detection shapes), Credits.
  No world map is needed: the journal board covers planning; the intro's mini-map style can become a journal
  page.
- **Mission card and summary:** start card (mission number in Rozha One, title, a one-line situation, the
  recipe's sky as background); end card (what was learned as new journal pins, time of day moved, captures
  and their outcome, side-quest progress), with no score or rank (section 9).
- **Diegetic touches** suited to first-person stealth: the visibility lamp; the belt as a physical strip;
  tapping J shows the objective as a paper slip in Azar's hand (hold J for the full board).

### H. Audio (ambience and SFX only)

**Exists:** a Web Audio engine that synthesises everything (`src/audio.js`): noise buffers (white, brown,
crackle, water), wind with LFOs, per-scene loops on a scene bus with cross-fades (`src/audio.js:52-97`), HRTF
panners for positioned sounds (`src/audio.js:174-180`), one-shots, footsteps and landings by surface, guard
steps, camels, ox bell, hooves, dogs, owls, the watchman's call with echo, crowd murmur from formant voices
(`src/audio.js:531`, `587`), underwater muffling, and a compressor on the master (`src/audio.js:15-21`).
City sounds are placed per area in `src/scenes/city-sound.js`. It is a solid base for beds and detail.

| # | Finding | Severity | Fix | Cost |
|---|---|---|---|---|
| H1 | No mix buses: one-shots go straight to the master; one volume slider | High | Buses `ambience`, `sfx`, `foley` (Azar's own steps, cloth, breath), `ui`, each with a gain and a setting; UI and story stingers duck ambience by 4 dB | S |
| H2 | No reverb: the prison, the palace hall and the loft sound like the street | High | One `ConvolverNode` per acoustic zone type (lane, courtyard, hall, cistern, small room) with impulse responses generated in code (exponentially decaying filtered noise, 0.4–3.5 s, decorrelated stereo), so no files are needed; scenes declare zone boxes with a send level; sends cross-fade over 0.5 s | M; about 1–2% CPU for two active convolvers (estimate) |
| H3 | No occlusion | Medium | Positioned loops (torches, fountains, crowd beds) and guard steps get a low-pass set from `col.segmentBlocked` between listener and source, checked every 0.25 s | S |
| H4 | HRTF for every positioned one-shot (`src/audio.js:176`) | Low (CPU) | HRTF only for close, important sounds (guards, voices, pebble landings); `equalpower` for distant one-shots; pooled panners | S |
| H5 | Synthesised timbres are thin for close foley (steps, cloth, dagger, doors, grate bars) | High | Recorded samples for close foley (section 8), 4–8 variations each, random pitch ±4% and gain ±2 dB; synthesis stays for beds and procedural detail (wind, fire, water) | M–L |
| H6 | Listener orientation uses yaw only (`src/audio.js:196`) | Low | Use the camera's full forward and up vectors | S |
| H7 | No loudness standard | Medium | Ambience beds −30 to −26 LUFS integrated, close foley peaks at −8 dBFS, alerts −14 LUFS short-term, UI −20 LUFS; normalise with ffmpeg `loudnorm` in the asset build | S |

**Format and loading:** Opus in `.ogg` (decoded by desktop Chrome, Edge and Firefox), 96 kbps stereo for beds,
48–64 kbps mono for one-shots; decoded per area into `AudioBuffer`s. Memory: a decoded 60 s stereo bed at 44.1 kHz
is about 21 MB, so keep beds to 20–30 s loops and layer them. Download target: about 2 MB of audio per area.

**Ambience layers per area** (P = positioned)

| Area | Bed | Detail one-shots | Mood variants |
|---|---|---|---|
| Caravan camp | open-plain wind; city murmur from the gate (P) | campfire (P), camels (P), tent talk (P), ox bell, cart axle | `moonrise`: crickets, owl, distant jackals |
| Rooftops | high wind rising with height (exists); flags | pigeons (P at coops), kites (day), a dog below, a door below, laundry flap (P) | dusk: watchman's call (exists), cooking sizzle from courtyards |
| Bazaar | layered crowd (near haggling P, far murmur); cloth flap | brass tumblers, scale pans (P), tea kettle (P), cart wheels, sweeping, sparrows | morning busy; night empty: cats, dripping drains |
| Dyers' quarter | water in vats (P), dripping cloth | wringing cloth, pestle grinding indigo | night: watchman's snore, lantern creak (P) |
| Step-well prison | cistern room tone: low drone, drips with long reverb | chains, jailer's keys (P), splashes, the grate bar, distant coughing | `underground` only |
| Palace | large-hall room tone, fountains (P), court birds by day | servants' slippers on marble, trays; at the M6 feast a crowd of feasters and scale-chain clanks | M7: near-silent hall, wind through the oculus |
| Loft | pigeons (exists), timber creaks | paper rustle at the board, lamp crackle | `goldenLoft`: street sounds rising through the window |
| Countryside (heard from the wall) | wind over fields | jackals, a distant well wheel | |

No music anywhere, per the fixed decision; the feast has no musicians audible as music.

**Alert stingers (SFX):** suspicion: a short rising brass "ting" with a breath; alert: a struck bronze bowl with a
low drum hit; lost them: a soft falling chime; caught: the existing grab burst with a gong swell; each under
1.5 s.

### I. World content and density

**Readability rules for the whole city**
- **Climbable reads as timber and worn lips.** Authored holds (`climbFace`, `hang: true` boxes,
  `src/scenes/climb-quarter.js:5-43`) get one visual language: projecting teak beam ends, stone sills and string
  courses with a **pale worn top edge** (the `aBake.z` wear channel lightens the top 4 cm toward `#E8DCC4` and
  adds dust), and rope-worn dark streaks below hang edges. Plain plaster stays smooth and unmarked. No UI
  highlight. This keeps the "authored hang spots only" rule and makes it readable.
- **Hiding reads as shade and cloth:** awning shadows, cloth bales, charpais stood on end, haystacks at the camp
  (PLAN Stage 3 lists hiding spots as not built).
- **Guard beats have anchors:** each patrol stop gets a visible reason (a lamp, a shrine niche, a water pot) so
  the player can predict where a guard pauses.

| Area | What the live view shows | Keep / improve | Add (purpose) | Cut |
|---|---|---|---|---|
| Caravan camp and South gate (Prologue) | Gate and bastions are a strong landmark; the camp floor is a flat empty plane (camp live capture) | Gate arch glow at night; tents | Scrub and dry-grass tufts with wind to break the plane; cart ruts and trodden paths leading to the gate (navigation); two more fires as light pools for the stealth tutorial; a queue of three camels at the gate (the cart queue of the story) | The scattered boxy buildings outside the wall: one walled serai block instead, or none |
| Paper-quarter rooftops and climbing quarter | Flat roofs at one or two heights; grey and flat at dusk (rooftop live capture); the loft is hard to spot | Climb holds, laundry, planks | A pigeon-loft silhouette (tall lattice coop with a flag) visible from the camp and bazaar as the "home" landmark; kites over the roofs by day (ties into the "Rooftop Eyes" side quest); water tanks, chhatris and stair huts for vertical variety | Roofs that are bare slabs: each gets at least one of parapet, chhatri, stair hut or water tank |
| Bazaar (M1, M2 melon) | The cloth lane is the strongest place in the game: awnings, shops, depth | Cloth stalls, awnings, the well and neem in the chowk | Sun shafts through awning gaps (A6); a shrine niche with a lamp at each lane bend (guard anchors); two ambient events: a cart pushing through (blocks a lane for 8 s: a timing tool) and a tea seller's call (draws townsfolk: a cover moment) | Identical repeated stalls in the chowk (vary heights and canopies); the low-poly neem (rebuild) |
| Dyers' quarter and yard | A long, plain lane of tall unclimbable houses (PLAN: 138 m east, 70 m north) | Vats and cloth lines in the yard | Dyed cloth hung across the lane at three points (indigo, madder, turmeric) as colour landmarks that also break sightlines; coloured stains in the drains; one climbable route to the roofs midway (a shortcut to the bazaar) | Length: shorten the run or add a bend with a view of the step-well colonnade |
| Palace approach (avenue, maidan) | Very large and empty (avenue about 200 m; maidan about 140 × 60 m) | Lamp towers, flagstaffs, the great gate | Trees or chhatri kiosks along the avenue (rhythm and cover); a dry fountain channel down the middle; gate guards with a visible rhythm; a queue of servants with baskets at the service gate (M3 disguise context) | Unused maidan space: a garden parterre, or shrink it |
| Palace interior | Grand scale: service court, gallery, chambers, Moon Chamber, Hall of Audience, Hall of Echoes | Gold ribs, colonnades, jali niche, the oculus shaft | Marble inlay (trim sheet), lamp niches lit per recipe, doorway curtains with wind, servants on routines (M3 and M6 disguise need them) | Rooms with nothing in them until their mission is built: close them |
| Step-well prison | Readable silhouettes (`.claude/shots/prison-court.png`), but the cell is near-black on Low (live capture) | The route, the water, the jailer's lantern | `underground` recipe ambient floor; lantern highlights on wet stone (low roughness on damp parts via `aBake`); carved terrace detail (the oldest structure in the city) | |
| Loft | One wood texture everywhere; orange cast (live capture) | The board, the coops | Plaster walls with a timber frame, a rug, a window with the `goldenLoft` shaft, Firoz's bedroll corner | |
| Countryside backdrop | Cheap merged meshes; faceted tree crowns | Mountain ridges, river | Fields as vertex-colour gradients on the ground mesh; tree crowns as two-card impostors | Anything walkable beyond the camp (the existing rule) |

**Moderate life budget** in view at once: 6–12 people, 0–3 animals, one bird flock, 2–4 moving cloth sets, one
ambient event. Anything beyond that is cut, not hidden.

### J. Performance, scaling and loading

Measurements are in section 2. Items beyond those already covered (A1, A5, A8, A9, D3, D4):

| # | Finding | Severity | Fix | Gain |
|---|---|---|---|---|
| J1 | People dominate draw calls and triangles: 377 calls and 428k triangles for 11 people in the bazaar view (measured) | Critical | Rigid-skin merge, shared materials, shadow proxies, LOD (D3) | about −320 calls and −340k triangles (estimate) |
| J2 | First-person hands: 24 calls, 135k triangles (measured) | High | Cell sizes (D4) | about −100k triangles |
| J3 | Shadow pass: 147 calls, about 150k triangles, 3.6 ms (measured) | High | Proxies and tiers (A5) | about −100 calls |
| J4 | Far skyline: 30 calls, 144k triangles (measured) | Medium | Merge into 4–6 meshes by distance band; cap stand-in tessellation (the temple spire and domes are the heavy parts) | about −20 calls, −80k triangles |
| J5 | A chunk merged per material is one mesh across the whole district, so frustum culling can't help | Medium | Split merges into 20 × 20 m cells per material | −20–40% chunk triangles when looking down a lane (estimate) |
| J6 | Per-frame allocations: `player.pos.clone()` each frame a guard sees Azar (`src/guard.js:777`); quaternions and eulers per guard per frame (`src/guard.js:1150-1153`); vectors in `Lighting.follow` (`src/lighting.js:231-244`) and `lightLevel` (`src/scenes/base.js:79-96`) | Medium | Module-level scratch objects; `copy()` into stored vectors | Fewer GC pauses (the 53–66 ms slow frames) |
| J7 | Collision is brute force over 1,196 colliders: 36 µs per line-of-sight test, 32 µs per ground query (measured) | Medium | A uniform 4 m grid shared by collision, sight tests and the AO bake | 10–20× faster queries (estimate) |
| J8 | Every guard in detailed chunks runs full AI every frame | Low | Perception at 10 Hz beyond 20 m, 30 Hz within; animation by the LOD table (D3) | −1–2 ms CPU (estimate) |
| J9 | 111 shader programs compile on first sight | Medium | Material registry (A8); `renderer.compileAsync` behind the loading screen for the next area | No first-sight hitches |
| J10 | The paused game renders at full cost (`src/game.js:507`) | Low | E12 | Laptop heat and battery |
| J11 | Every scene stays in memory once built (`src/game.js:179-192`) | Low | Keep the city and the current interior; dispose interiors not visited for 10 minutes; rebuild from cache | Lower memory on 4 GB machines |
| J12 | All scenes are imported eagerly; about 90 module requests; ready at 7.5 s (measured) | High | Vite build with code-split scenes; baked sculpts and textures; see section 5 | Ready in about 3 s (estimate) |
| J13 | WebGPU | n/a | Stay on WebGL 2: three's WebGPU renderer would mean porting every `onBeforeCompile` patch to TSL, and this GPU class gains nothing. Re-evaluate later | |

### K. Code quality and architecture

**What is good:** small modules per system; data-driven story systems with HTML test pages; the scene
abstraction (`src/scenes/base.js`); the chunk system; test hooks (`window.__game.sim`, `shot`, `setView`) that make
scripted verification possible; honest comments throughout.

| # | Finding | Severity | Fix (the minimum the roadmap needs) |
|---|---|---|---|
| K1 | `Game` mixes renderer, loop, input, the capture flow, fades and story wiring (`src/game.js`, 534 lines) | Medium | Extract `render/renderer.js` (direct rendering, tiers, resize) and `loop.js` (fixed step) in Phases 0–1; leave the rest |
| K2 | Materials built per call and per instance | High | Registry (A8), Phase 3 |
| K3 | `Guard` (1,285 lines) mixes model, animation, perception, AI states, fighting and takedowns | High | Split into `GuardBrain` (perception, states, paths, fight decisions) and `GuardBody` (model, animation, indicator) behind the interface in D3, before Phase 5; `Npc` uses `GuardBody` only |
| K4 | `Player` (1,287 lines) mixes input, movement, climbing, hanging, bracing, swimming and the takedown camera | Low | Leave it (it works and is well commented); only move input reading into an `Input` module for remapping (E3) |
| K5 | No asset manager: `glb.js`, `heads.js`, `animals.js` each fetch; nothing is disposed | Medium | `AssetManager` (GLTF + KTX2 + meshopt, reference counts, dispose), Phase 2 |
| K6 | Collision has no spatial index | Medium | Grid (J7) |
| K7 | Variable timestep | High | E1 |
| K8 | Listeners added in constructors and never removed (`src/player.js:89-105`, `src/combat.js:130-138`, `src/game.js:388-404`) | Low | Fine for a single-page game; centralise in `Input` when doing E3 |
| K9 | Mid-mission progress isn't saved (PLAN M2 notes) | Medium | Save the mission step id with the campaign at each objective tick; restore by step |
| K10 | Docs drift: PLAN section 1 still says "No downloaded models", and the README describes the Stage 0 courtyard with GTAO and bloom | Low | Update when Phase 2 lands |

Functional bugs found during the audit are listed in section 10.

---

## 5. Quality tiers and auto-scaling

### 5.1 Tier table

Low is the baseline: **40 fps on an Intel HD 4600-class GPU** at 1080p output (the internal resolution is lower,
see render scale). Medium, High and Ultra target 60 fps on their own hardware classes. Costs are for the
bazaar view on the HD 4600 unless marked; "est." means estimated, not measured.

| Setting | Low | Medium | High | Ultra | Notes and HD 4600 cost |
|---|---|---|---|---|---|
| Hardware class | Intel HD/UHD 4xx–6xx | Iris Xe, Radeon iGPU (Vega/680M) | GTX 1060–1660, RX 580 | RTX 2060+, RX 6600+ | |
| Render scale (of CSS px × DPR, DPR capped at 1.5) | 0.75 (min 0.6 under the governor) | 0.9 | 1.0 | 1.0 (DPR to 2) | Fill cost measured about 11 ms at Low's current scale; 0.75 of 1080p ≈ 1.17 Mpx. The canvas is upscaled by the browser at no cost |
| Anti-aliasing | none | context MSAA | context MSAA | context MSAA | No FXAA/TAA (they are post passes). Foliage cards use alpha-to-coverage where MSAA is on, dithered alpha test on Low. Toggling MSAA applies on reload |
| Tone mapping and grade | Neutral + grade in materials | same | same | same | No post at any tier |
| Shadow map | 1024², ±20 m, re-rendered only when the texel-snapped box moves (≥ 4 m of travel) | 2048², ±30 m, every frame | 2048², ±40 m, every frame, plus a far map 1024² at ±75 m every 4th frame | 4096² near + far map 2048² | Lighting is a fixed mood per mission, so static shadows on Low only need re-rendering when the box moves: about −3 ms on most frames (est.), a 3 ms frame every few seconds |
| Character shadows | blob only | proxy in the map + blob | proxy + blob | proxy + blob | Proxies: 1 shadow call per person |
| Shadow filtering | PCF (hardware 2×2) | PCF | PCFSoft | PCFSoft | |
| Point lights (torch pool) | 2 | 4 | 6 | 8 | Fixed count per tier so programs don't recompile |
| Detail chunk distance (in/out) | 35/45 m | 45/55 m (today) | 60/70 m | 80/90 m | Each 10 m adds about 15–25% chunk triangles (est.) |
| People: full-rate animation within | 8 m | 12 m | 16 m | 20 m | LOD table in D3 |
| People: draw distance, max in view | 35 m, 8 | 45 m, 12 | 60 m, 16 | 80 m, 20 | |
| Particles (count multiplier) | 0.4 | 0.7 | 1.0 | 1.5 | |
| Max texture size (KTX2 → BC7, or BC1/BC3) | 512 | 1024 | 1024 | 2048 | The HD 4600 supports BPTC and S3TC (checked) |
| Anisotropy | 2 | 4 | 8 | 16 | |
| Wind and cloth | near the player only | all cloth | all + grass | all + extra grass tufts | |
| Grass and tuft density | 0.4 | 0.7 | 1.0 | 1.3 | |
| Water reflection | env map + Fresnel | env map + Fresnel | planar at 0.35 res for the prison and palace pools when visible | planar at 0.5 res | Planar reflection is an extra scene render, not a screen-space effect |
| First-person hands (triangles per hand) | about 14k (cell 0.0034) | about 28k (cell 0.0024) | 63k (cell 0.0016) | 63k | Baked per tier (D4) |
| Character LOD bias | LOD1 from 12 m | LOD1 from 18 m | LOD1 from 25 m | LOD1 from 35 m | |
| Light shafts on screen | 2 | 4 | 6 | 8 | About 0.1–0.3 ms each when screen-filling |
| Frame cap | 40/60/off | 60/off | off | off | User setting; Low defaults to 60 with dynamic resolution |

**Estimate for Low after Phase 1** (bazaar gateway view): about 170 main-pass draw calls and 0 shadow calls on
most frames, about 450k triangles, 18–22 ms a frame (45–55 fps). This is an estimate built from the measured
per-owner costs in section 2 (people, hands, shadow pass, composer); the Phase 1 benchmark must confirm it.

### 5.2 Auto-detect, benchmark and governor

1. **First guess from the GPU string** (`WEBGL_debug_renderer_info` → `UNMASKED_RENDERER_WEBGL`; Chrome reports
   the ANGLE string, e.g. the one measured here):

   | Pattern (case-insensitive) | Tier |
   |---|---|
   | `SwiftShader`, `llvmpipe`, `Software`, `Microsoft Basic Render` | Low, plus a warning that hardware acceleration is off |
   | `Intel.*(HD\|UHD) Graphics` | Low |
   | `Iris(\(R\))? (Xe\|Plus)`, `Radeon(\(TM\))? Graphics`, `Vega \d+`, `6[0-9]0M`, `7[0-9]0M` | Medium |
   | `Apple M\d` | High |
   | `GTX (9\|10\|16)\d\d`, `RX (4\|5)\d\d`, `Arc A3` | High |
   | `RTX`, `RX (6\|7\|9)\d\d`, `Arc A[57]` | Ultra |
   | anything else | Medium, then benchmark |

2. **Benchmark on first run** (and when the GPU string or the major build version changes): while the title
   screen's 3D rail plays, render 120 frames at the guessed tier and take the median frame time. Step down a
   tier if the median exceeds the tier's budget by 15% (Low: 25 ms; others: 16.7 ms); step up one tier if it is
   under 55% of the budget. GPU timer queries (`EXT_disjoint_timer_query_webgl2`) are used when the browser
   exposes them, wall-clock frame times otherwise. Store the result with the GPU string in localStorage.
3. **Governor at runtime (dynamic knobs, not whole tiers):** a rolling 3 s window of frame times. If the 75th
   percentile is over budget × 1.15 for 3 s, step one knob down, in this order: render scale −0.05 (down to the
   tier minimum), people full-rate distance −2 m, detail chunk distance −5 m, particles −0.1. If it is under
   budget × 0.7 for 10 s, step one knob back up. 10 s cooldown after any change; no changes during cutscenes
   (apply on the next cut) or in the first 2 s after an area load.
4. **Manual override:** choosing a tier in Settings turns off automatic tier changes; dynamic resolution stays a
   separate toggle (on by default at Low, off above). A "Re-run benchmark" button resets to Auto.

### 5.3 Load and payload budget

| Item | Today (measured) | Target (est.) |
|---|---|---|
| Code | 1.16 MB source + 2.13 MB three.js, about 90 module requests, no compression | about 0.7 MB minified three (tree-shaken) + 0.4 MB game, code-split per scene; about 0.3 MB with Brotli |
| Textures | generated on the CPU at start (about 68 MB GPU at Low incl. two 2048² head skins ≈ 45 MB) | KTX2 baked: about 3 MB download for the Prologue, about 20 MB GPU at Low |
| Hands and heads | sculpted at runtime: 2.9–4.1 s of worker time | baked glb with meshopt: about 0.6 MB, no sculpting |
| Models | 5.6 MB (mostly the UBC bodies, used only for heads) | heads cut and baked: about 0.4 MB; skinned characters about 0.3–0.5 MB each with meshopt and KTX2 (Phase 5) |
| Audio | none (synthesised) | about 2 MB per area of Opus samples (Phase 7) |
| Fonts | system | 3 woff2 subsets, about 150 KB |
| **Initial download to playable (title + Prologue)** | about 9.1 MB uncompressed, ready at 7.5 s | **under 8 MB, ready in about 3 s** on this PC |

Everything after the Prologue streams: city chunks and the next mission's assets load in the background once
the player starts; interiors load when the player comes within 60 m of their entrance or on mission start, with a
short loading card only if they aren't ready. A service worker (PWA) precaches the shell (HTML, JS, fonts, UI
sprite) and runtime-caches assets cache-first under content-hashed file names from the build, so an update only
downloads what changed. A web manifest gives installable standalone play. Brotli must be enabled on the host
(the Python dev servers don't compress; most static hosts do).

---

## 6. Phased roadmap

Order: safety net → quick wins on the look and frame rate → foundations (build, assets, tiers) → content
(materials, world, characters) → presentation (feel, audio, UI, cinematics) → certification. Whole phases use their own
effort scale (one developer with Claude Code; tasks in sections 1 and 4 use the scale in the header): S ≤ 2 days, M ≤ 1 week, L 2–3 weeks, XL 4+ weeks.

**How every phase stays shippable:** each change lands behind a flag until it is verified (`?legacy=post`,
`?body=rigid`, `?recipe=old`); after each phase the existing scripted runs (Prologue cart search, M1 tail,
M2 escape, recorded in PLAN.md and driven through `window.__game.sim`) and the HTML test pages
(`campaign-test.html`, `dialogue-test.html`, `board-test.html`, `interact-test.html`, `inventory-test.html`) must
pass, and the benchmark route and screenshot set (Phase 0) are re-recorded and compared.

### Phase 0: Safety net and correctness (M)
- **Status: done 9 Dec 2026.** Built as planned, with one change to the timestep: only the player runs in fixed
  1/60 s steps (camera position smoothed between steps, view turned every frame); the world (guards, people,
  fights, scripted cameras) follows real time in pieces of at most 1/15 s, because running the world's 4–8 ms
  update several times in a slow frame would make slow frames slower on the target GPU (`src/loop.js`). Game
  time now keeps real time (checked with `?slow=60`: 6.01 s of game in 6.00 s). Baseline:
  `bench/baseline-phase0.json` (noisy on this machine: run the route two or three times).
- **Goal:** measure before changing anything; fix the bugs that distort feel and performance.
- **Tasks:** (1) benchmark route `?bench`: a scripted camera path through 6 fixed views (bazaar gateway, chowk,
  camp night, rooftop dusk, prison cell, palace hall) via `__game.setView`, recording median and 90th-percentile
  frame time, draw calls and triangles (`renderer.info`) to the console and a JSON download; (2) a screenshot set
  of the same views; (3) fixed 60 Hz step with an accumulator (E1); (4) first-run default to Low until
  auto-detect exists (`src/quality.js:64`); (5) bug fixes B1, B4, B7, J10, G5, J6 (section 10); (6) minimal Credits
  screen with the camel credit (B5).
- **Files:** `src/game.js`, new `src/loop.js`, new `src/dev/bench.js`, `src/quality.js`, `index.html`, `src/ui.js`,
  `src/audio.js`, `src/guard.js`, `src/lighting.js`, `src/scenes/base.js`, new `src/data/credits.js`,
  `assets/models/ubc/` (the two missing hair textures, or strip their references).
- **Dependencies:** none. **Risk:** low; the fixed step can shift jump arcs slightly, so climbing routes are
  re-run.
- **Verify:** bench JSON saved as the baseline; with an artificial 60 ms frame (`?slow=60`) game time keeps pace
  with wall time; scripted runs pass; no console 404s.
- **Visible improvement:** no slow motion on slow frames; steadier feel; credits present.

### Phase 1: Quick wins that transform the look (L)
- **Goal:** same content, but clearer, warmer and grounded, at 40 fps on Low.
- **Tasks:** (1) remove the composer; direct rendering with the hands pass; CSS vignette, fade and hurt layers;
  Neutral tone mapping; sky dither (A1, A2); (2) `src/data/lighting.js` recipes replacing `TIMES`, fog density
  per recipe with height falloff, one PMREM per recipe (3.4, A3, A7); (3) "Sangarh Lit v1": wrap diffuse,
  shadow tint and the grade as one shader patch applied through the existing `weather()` hook
  (`src/textures.js:661-731`) to all standard materials (3.3); (4) palette lock: hand skin, sandstone, plaster,
  dyes, far materials from tokens (3.2, A15); (5) indexed merges and the `aBake` vertex bake (AO, sky visibility)
  in workers with an IndexedDB cache (A4, A9); (6) people: rigid-skin merge, shared costume materials, shadow
  proxies, blob shadows, NPC hand cell 0.008, player hand cell per tier (D3 interim, D4, A5); (7) shadow tiers
  including Low's static re-render (5.1).
- **Files:** `src/lighting.js`, `src/game.js`, `index.html`, `src/textures.js`, new `src/data/lighting.js`,
  `src/scenes/chunks.js`, `src/merge.js`, new `src/bake/vertexbake.js` (+ worker), `src/guard.js`, `src/people.js`,
  `src/hands.js`, `src/sculptworker.js`, `src/quality.js`, `src/scenes/*` (time-slot calls).
- **Dependencies:** Phase 0. **Risk:** medium: colour retuning takes iterations per recipe; the rigid-skin merge
  touches every place that reads joint positions (hit tests, takedown alignment, the indicator), so those are
  checked one by one.
- **Verify:** bench on Low: bazaar median ≤ 25 ms, main-pass draw calls ≤ 250; screenshot set side by side with
  the baseline; scripted runs pass.
- **Visible improvement:** the largest single jump: depth and haze by day, warm shaded buildings with contact
  darkening, matching skin tones, grounded people, smooth 40 fps on Low.
- **Status: built 9 Dec 2026; frame time not yet verified.** All seven tasks are in. Changes from the plan:
  Sangarh Lit is a set of global three.js shader-chunk patches (`src/shading.js`: shadow tint, `wrapLight()`
  define, split tone, night desaturation, highlight desaturation, the `USE_BAKE` ambient) instead of a `weather()`
  patch, so every lit material gets it with no extra programs; the palette is `src/data/palette.js`
  (`tintOver()` sets a material's colour so its texture's average lands on the token); the bake is `src/bake.js`
  + `src/bakeworker.js`, cast against the collision boxes (big quads are split to a 2 m grid first); people
  merge in `src/rigidskin.js` (one skeleton per person; cloth, leather and skin share one material per person,
  not across people, so a struck guard still flashes alone); blob shadows in `src/blobs.js`; far stand-ins
  are one mesh per chunk with vertex colours. Flags: `?body=parts` (people unmerged), `?bake=off`. Not built:
  separate shadow-proxy meshes (on Medium and High the merged meshes cast; on Low people cast nothing and the
  blobs stand in), and animals have no blobs. Measured on the HD 4600 at Low, 870×651: main-pass draw calls
  in the bazaar 235 (507 before the people merge); bench draw calls (all passes) bazaar 754 → 258, chowk 459 → 139, camp 425 → 226,
  roofs 331 → 149, prison 192 → 141; triangles bazaar 1.11 M → 0.71 M. Frame times could not be measured
  (the browser pane was hidden, so the page ran at about 1 fps). A synchronous render-and-wait timing of the
  bazaar was 31–36 ms (about 9 ms of it CPU), so the 25 ms target is probably not met yet: re-run `?bench`
  with the window in view. Test pages: 64 of 65 pass. The failure (`interact-test.html`, objectives) dates
  from before this phase: M1 gained the "Tell Nur" step after the test was written.

### Phase 2: Foundations: build, asset pipeline, tiers, loading (XL)
- **Goal:** a real build and asset pipeline, fast loading, settings that fit the machine.
- **Tasks:** (1) Vite for dev and build; scenes code-split with dynamic `import()`; test pages served by Vite; (2)
  `AssetManager` with `GLTFLoader` + `KTX2Loader` + `MeshoptDecoder`, reference counts and dispose (replaces
  `src/glb.js` fetching); (3) tools: `tools/build-assets.mjs` (glTF-Transform: prune, dedup, weld, LOD simplify,
  meshopt, KTX2 via `toktx`), `tools/bake-textures.mjs` (the procedural generators run in Node → KTX2),
  `tools/bake-sculpts.mjs` (hands and heads → glb), nav grids and the `aBake` bake at build time; (4) four tiers,
  auto-detect, benchmark and governor (5.2); a settings store; (5) loading screen with progress, interiors
  loaded on approach (5.3); (6) PWA manifest and service worker.
- **Files:** new `package.json`, `vite.config.js`, `tools/*`, `assets-src/`, `public/assets/`, new
  `src/assets/manager.js`, `src/glb.js` (retired), `src/heads.js`, `src/hands.js`, `src/sculptpack.js`,
  `src/textures.js`, `src/quality.js` (becomes `src/settings/tiers.js`), `src/main.js`, `index.html`, `.claude/launch.json`
  (dev server entry), new `public/sw.js`, `public/manifest.webmanifest`.
- **Dependencies:** Phase 1 (bake code). **Risk:** medium-high: the dev workflow changes; worker and test-page
  paths change; keep the Python server working until Vite is proven.
- **Verify:** initial transfer ≤ 10 MB (DevTools, transfer size); ready ≤ 4 s on this PC; offline reload works;
  auto-detect picks Low on the HD 4600; the governor holds 40 fps on the bench route.
- **Visible improvement:** start-up in seconds, no runtime sculpting stall, sharper textures for less memory.
- **Status: started 9 Dec 2026; tasks 1 and 2 built, 3 partly (sculpts and textures baked), 4 partly (render scale, governor, depth pre-pass, character far versions), 5–6 to do.** (1) Vite 8 (`package.json`, `vite.config.js`;
  `npm run dev` on port 8170, `npm run build` → `dist/`, `npm run preview` on 8171; launch entries `vite` and
  `vite-build`). three.js now comes from npm (`three@0.187.0`, byte-identical to the vendored r187, which nothing
  uses any more); the import maps in `index.html` and `lab.html` point at `node_modules/three`, so the Python
  servers keep working, and Vite drops the map. The sculpt modules import three by path (they run in a worker,
  which has no import map); Vite maps that path back to `three`, so the page holds one copy. Scenes load with
  `import()` (`SCENES` in `src/game.js`): the build gives each place its own file. The dev server takes the
  `/__shot` screenshot posts. (2) `src/assets/manager.js`: `GLTFLoader` + `KTX2Loader` (Basis transcoder copied
  to `dist/app/basis/` by the build) + `MeshoptDecoder`, one load per file with reference counts, `instance()`
  for fresh copies (own skeletons, shared geometry and materials), `release()` disposes; a texture filter skips
  images nobody uses (the UBC normal, roughness and hair maps, which aren't shipped). `heads.js` and
  `animals.js` use it; the heads release the full bodies after the cut. `?loader=legacy` keeps `glb.js` for
  comparison; delete both once this has been played. Checked: old and new readers give the same node, bone and
  material names, maps, clips and tracks for all four models, rest-pose vertices within 6×10⁻⁷ m; copies animate
  apart; a face close-up matches. Measured (production build, Prologue start, Low): code 330 kB gzip + 55 kB for
  the city, 5.6 MB transferred in all (nearly all the UBC bodies and textures), ready at about 7.5 s (the
  sculpting and the CPU textures, which tasks 3 bakes away). Test pages 64/65 under Vite, the same as before
  (the stale `interact-test.html` "Tell Nur" case). Every scene builds through `import()`; the M2 start and the
  move into the prison work under Vite, the build and the Python server. The Phase 1 frame-time check is still
  open: the preview pane was hidden again, so `?bench` was not re-run.
  (3, part) **Sculpts baked** (9 Dec): `tools/bake-sculpts.mjs` runs the same sculptors in Node with the same
  settings (now shared constants in `src/sculptpack.js`) and writes `assets/baked/chr_hands_{low,medium,high,npc}.glb`
  and `chr_head_{guard,people}.glb` (meshopt, not quantized, so lossless; bone inverses and nail bones in the
  file's extras). It re-bakes only when a source changes (hash in `assets/baked/sculpts.json`); Vite runs it before
  the dev server and the build and again when a sculptor file changes; `npm run bake` forces it. The game loads
  them through the asset manager (`src/bakedsculpts.js`); `?sculpt=live` sculpts as before, and a missing file
  falls back to that. Checked against live sculpting for every tier: vertex data bit-identical; triangles the
  same with the same winding (meshopt's index codec rotates where a triangle starts); bone inverses within one
  float64 step (1×10⁻¹⁶, identical as float32). Loading takes 17–65 ms instead of 1.8–2.4 s of worker time.
  Low downloads 4.2 MB of them (3.2 MB gzip): quantizing would bring that under 1 MB at a tiny precision cost.
  Start-up on Low (production build) is now: textures generated on the main thread 2.9 s, then the city built
  and compiled 4.0 s, ready at about 6.9 s; so the textures and the city build are what stand between here and
  4 s.
  (3, part) **Textures baked** (9 Dec): `tools/bake-textures.mjs` runs `generateTextures()` in Node at each
  texture size a tier uses (512 Low; 1024 Medium and High) and writes KTX2 with `ktx2-encoder` (npm, MIT): the
  Basis Universal 2.x encoder as WebAssembly, so KTX-Software is not needed. Settings as in 5.1 step 4: ETC1S
  quality 128 for colour maps, UASTC level 2 + RDO + zstd for normal maps (normal-map preset) and for the data
  maps (roughness/metalness in G/B, the grime map's three noises): ETC1S ties channels together and can't keep
  those apart. A colour map whose worst channel falls below 32 dB in ETC1S is re-encoded in UASTC automatically:
  today only the two striped cloths (23–26 dB in ETC1S: one colour per 4×4 block bleeds narrow stripes of
  different dyes; 40–45 dB in UASTC). Mipmaps are box-filtered as the GPU made them (in linear light for colour,
  wrapping for tiling maps); the encoder's default Kaiser filter made distant paving visibly sharper. Files are
  named by a hash of pixels and settings, so the textures both sizes share are one file and a changed generator
  re-encodes only its own textures; `textures-<size>.json` carries wrap, anisotropy, repeat, span and mean colour.
  The full bake takes about 95 s on the 4-core i5 (four workers), and the build skips it when nothing changed.
  `src/bakedtextures.js` loads them through the asset manager (`assets.loadTexture`) into the same object
  `generateTextures()` returns; `?tex=live` generates as before, and a missing file falls back to that.
  `npm run bake:check` decodes every file with three's own transcoder and reports the error: colour maps 34–49 dB,
  roughness 39–75 dB, normals 0.1–2° mean at 512 (cloth weave at 1024 and water about 3–4°, nearly all of it
  UASTC's own floor: RDO off gains 0.4°). Mip means match a box-filtered source within 0.6 levels. Screenshots of
  six views with the weathering seed fixed (it is random per load) agree with generated textures at 41–45 dB
  on textured surfaces; the rest is the crowd. Measured (production build): Low downloads 1.67 MB of textures
  (49 files) + 257 kB transcoder, Medium/High 4.98 MB; GPU memory for textures 5.3 MB instead of 21.3 MB at Low
  (all BC7 on the HD 4600), 18 MB instead of 72 MB at Medium; textures ready 0.3–0.8 s after page start instead
  of about 3 s; Low ready at 4.3–4.9 s instead of about 6.9 s (what remains is the city build and shader compile,
  3.9–4.1 s). Frame time unchanged within the noise (runs of the same build differ by up to 8 ms with the pane
  hidden). Initial download on a cold Low start is now 11.7 MB, over the 10 MB target until the UBC heads are cut
  (−4.7 MB) and the baked sculpts quantized (about −2.5 MB). Test pages 64/65 (the stale "Tell Nur" case); Vite,
  the build and the Python server all load the baked set. Still to do in task 3: the UBC heads cut at build
  time, quantized sculpts, nav grids.
  (4, part) **Frame rate on Low** (9–10 Dec). Measured first, at the user's screen size (1360×768; the canvas
  1156×653 at the old Low scale) with GPU timer queries in the bazaar gateway view: 21–22 ms of GPU a frame,
  7 ms of CPU to submit it; real play with the pane visible gave 40.6 fps in the bazaar (43% of frames late),
  52 in the chowk and on the roofs, 60 in the camp, the prison and the palace. The GPU was the limit, and mostly
  fragment shading: 13 ms of the 22 went to shading (depth only 7.5 ms, flat colour 9.2 ms), and each pixel was
  shaded 1.8 times on average (three sorts opaque objects by material before distance). Shading costs inside
  that: the environment light 2.2 ms, shadow lookups 1.7 ms, normal maps 0.7, roughness maps 0.6, colour maps
  0.5, fog 0.1. People: 5.4 ms for 10 in view (3.9 ms of it vertex work: 254k skinned triangles, 35k a person,
  17.9k of that the merged clothing). Built: (a) `src/prepass.js`: the city's detail chunks and ground (127
  meshes ≥ 0.7 m, about 50 in view) are drawn into depth first by stand-ins that share their geometry, in a scene
  of their own; only opaque lit or basic materials, nothing that moves vertices in its shader
  (`material.userData.movesVertices`: awnings, plants, camels). Bazaar GPU −27% at the same scale, and pixel-for-
  pixel the same picture in four views (bazaar day, chowk dusk, camp night, roofs dusk). `?prepass=off` compares.
  (b) `src/shading.js`: three's skinning reads a bone matrix only where its weight isn't zero; people's rigid
  clothes follow one joint each, so three of four reads were wasted: −1.7 ms in the bazaar, exactly the same
  result for blended meshes. (c) Render scale (5.1): `renderScale` per tier (Low 0.75 with minimum 0.6, Medium
  0.9, High 1.0) of the screen's pixels with the device pixel ratio capped at 1.5, replacing `pixelRatioCap`
  (Low was 0.85): about −2.7 ms. (d) `src/governor.js`: the 5.2 governor on the render scale, judged on GPU time
  from timer queries (frame intervals where those are missing), p75 of 3 s over budget × 1.15 for 3 s → −0.05,
  under × 0.7 for 10 s → +0.05, 10 s cooldown, nothing in the first 2 s of an area, paused, fading or with a
  scripted camera; on by default at Low (`dynamicResolution`), `?dynres=off|on`; the bench holds it still; the
  FPS panel shows the scale and the GPU p75. Its other knobs (people's full-rate distance, chunk distance,
  particles) aren't runtime settings yet. Together, on one run with the window throttled (all times inflated
  about 1.6×): old Low 35.2 ms → new Low 22.3 ms of GPU in the bazaar (−37%); on yesterday's visible scale that
  is about 21 → 13 ms, inside 60 fps. Not yet measured with the window in view: real-play fps on the bench route
  (the next `?bench` run). The bakes now hash only the tier values they use, so tier edits don't re-bake. Test
  pages 64/65 (the stale "Tell Nur" case); the build passes; the prison and palace (no pre-pass) unchanged. Next
  for frame rate: a distance LOD for people's merged clothing (roadmap D3, LOD1 from 12 m on Low), then the
  environment light (2.2 ms) if Low still misses.
  (4, part) **Real-play check and character far versions** (10 Dec). `?bench` with the window in view at the
  user's screen size (1360×768 emulated, canvas 1020×576, production build), before the far versions: bazaar
  49.0 and 57.5 fps on two runs (median 16.7 ms, p90 16.8–33.4), chowk 58.7–59.9, camp, roofs, prison and
  palace 59.3–59.9. So Low now holds 60 everywhere but the bazaar gateway, which drops some frames (was 40.6 /
  52 / 52 before 9–10 Dec). The people's merged cloth (17.9k triangles) turned out to be 75% one part: the
  baked turban sculpt (13.4k; the guards' set, worn by the courtyard guard, 33.8k turban, 44k veil, 71.5k head,
  82k of cloth in all). Built: `tools/bake-sculpts.mjs` (layout version 2) writes a far version of the head,
  veil and turban into each head file: the same vertex accessors, an index simplified by meshoptimizer to 2 mm
  absolute error (under a tenth of a pixel where it is first drawn: 12 m on Low, 25 m on High). People's set:
  head 28,450 → 671 triangles, veil 17,468 → 406, turban 13,444 → 604; guards' set: 71,500 → 646, 43,952 → 456,
  33,788 → 562. Files +10 kB each. `src/bakedsculpts.js` hands the far index to `src/rigidskin.js`
  (`setFarIndex`, a WeakMap so clones never carry it); `rigidSkin` appends each merged mesh's far triangles
  after its full ones in the same index buffer; `personLod` switches the draw range beyond `charLod1`
  (`src/quality.js`: Low 12 m, Medium 18, High 25, the D3 table), set by `lighting.applyQuality`. No extra mesh,
  upload or load time; nothing at runtime simplifies. `?charlod=off` compares; `?sculpt=live` and
  `?body=parts` have no far versions. A townsperson's cloth mesh: 17,868 → 5,028 triangles when far; the
  courtyard guard's cloth 82,164 → 5,442 and head 71,500 → 646. Checked: on one frozen bazaar frame at the game's
  field of view, far vs full differ in 54 of 587,520 pixels (PSNR 70 dB, silhouette edges); a 2° zoom on two
  turbans at 15 m shows softer fold ridges, no holes or seams. GPU time (timer queries, the frozen bazaar spawn
  view, 12 people in view all beyond 12 m, medians of 20 frames alternated 4 times): 23.8 ms full vs 20.9 ms
  far (−2.9 ms, −12%); bazaar triangles in the bench view 866k → 776k. The after-`?bench` fps run is NOT
  valid yet: the app window was covered during both attempts (frames at 1 s, the palace at 13 fps). Test pages
  64/65 (the stale "Tell Nur" case). Next for frame rate: re-run `?bench` with the window in view; then the
  tier's draw distance and count cap for people (35 m, 8 on Low): the bazaar crowd stops at 36 m
  (`scenes/bazaar.js`), but Mir Bakhsh (60 m), the captain (45 m) and the city guards have no tier limit, and
  people 40–53 m away are shown in the bazaar spawn view; then the environment light (2.2 ms) if Low still misses.

### Phase 3: Sangarh material system and unification (L)
- **Goal:** one coherent look, enforced by code.
- **Tasks:** (1) material registry with the slots in 3.3; retire per-call `matFromSet` materials and per-guard
  materials (A8); (2) the full Sangarh Lit shader: cloth translucency, edge wear from `aBake.z`, variation from
  `aBake.w`, a far variant for stand-ins (A15 #4); (3) trim sheets and a KTX2 texture set per palette family
  (A10); (4) foliage rebuilt as card clusters with wrap lighting; smooth-normal animals (A15 #2–3); (5) a script
  that checks atlas colours against the palette tokens (3.5 checklist).
- **Files:** new `src/render/materials.js`, new `src/render/sangarh.glsl.js`, `src/textures.js`, `src/scenes/chunks.js`,
  `src/plants.js`, `src/animals.js`, `src/scenes/countryside.js`, `src/scenes/*` (material lookups), `tools/check-palette.mjs`.
- **Dependencies:** Phase 2. **Risk:** medium: special materials (water, glowing windows, gold leaf, glass) must
  become explicit slots, not regressions.
- **Verify:** city scene under 80 materials and 30 programs; no near/far colour pop at the chunk swap
  (screenshot pairs at 44 and 56 m); bench no worse than Phase 2.
- **Visible improvement:** nothing looks borrowed from another game; the near/far swap disappears.
- **Status: started 10 Dec 2026; task 1 (registry) built for texture-set materials, people and plain colours (the
  palette); task 2 (Sangarh Lit) built 11–12 Dec: the shader module, cloth translucency, wind, the far variant, edge
  wear and variation, and one shared program (the city at 27–29 programs, target under 30 met); task 3 (trim sheet,
  plaster, shared cloth) built 12 Dec; the 80-material target is still open (101 in the city); tasks 4–5 to do.**
  Measured first (dev server, Low, bazaar spawn): the city scene held 572 materials and 51 programs; 403 of the
  materials were people's (about 15 a person, 28 people), identical between people except for a few tints, plus
  47 copies of the torch flame and 29 of brass. Built: `src/render/materials.js`. `shared(key, make)` makes a
  material once per key; `keyOf` turns options into a stable key (colours and vectors by component, textures by
  id); `variant(base, tag, fn)` gives a shared material's patched form (weathering, wrap light, skin shading) its own
  shared material instead of changing the one others draw with, and patches a material of the caller's own in place
  as before; `ownCopy` copies what three's `clone()` leaves out (the shader patch and its cache key, a standard
  material's defines, `onBeforeRender`), so a copy uses the same program. `matFromSet`, `uniqueMatFromSet` (a new
  material each call, for the three places that change theirs afterwards: awnings with wind, animal hides, bazaar
  prints) and `weather` moved there from `src/textures.js`, so material edits no longer change the texture bake's
  source hash. A shared material's weathering seed is fixed by its key with textures by name (`keyOf(v, true)`; was
  random per load, and texture ids are new each load), so the city weathers the same way on every load. `wrapLight`
  (shading.js) and the registry's `skinShading` (wrapping sdfmesh.js's, which stays as it is: it runs in the sculpt
  worker and is a sculpt-bake source) return shared variants: use the result. People (guard.js): colours worked out
  first, then fetched; the skin family draws with the default face's material and each person's tone in vertex
  colours; skirts (deformed every frame, never merged) take the cloth family's material with a colour attribute of
  their own (`familyColours`, rigidskin.js); the story people's painted heads use four shared materials (heads.js
  `headMaterials` + `headTints`) with the tint in vertex colours through `withColour` (a geometry that reuses every
  buffer and adds only a colour attribute); the eye texture, nails, flames and Firoz's eye band are shared. The hit
  flash swaps the struck guard to copies of his own while he glows and back after. `mergeStatic` and the rigid merge
  now keep vertex colours for materials that read them (they were dropped). `auditShared()` runs at every scene
  activation and warns, by key, about any shared material changed after it was made (it found one: the ground
  weathering added its define at compile time; now set up front). `?mats=old`: a material per call and per-person
  head and skin materials, as before. `window.__game.materials()` reports the registry.
  Measured: materials per place (old → new) city 572 → 172, prison 79 → 48, palace 59 → 34, loft 42 → 31,
  courtyard 62 → 59, course 45 → 45, test room 15 → 15; programs over all places 118 → 120 (the vertex-coloured
  heads and skin); the bazaar bench view's draw calls and triangles unchanged (359, 852k). People drawn alone
  (guard, townsman, Nur, Lakshmi Bai, Firoz, the Kotwal; face and full figure) against `?mats=old`: 69–99 dB,
  at most 1–3 levels in a few thousand pixels (rounding through vertex colours) and one edge pixel. Hit flash:
  the struck guard glows, someone sharing his materials doesn't, and his meshes return to the shared materials.
  Test pages 64/65 (the stale "Tell Nur" case); `npm run build` passes. Not run: `?bench` frame times (the app
  window was not in view) and the scripted story runs (nothing in game logic changed but the flash, checked
  directly).
  **The palette (10 Dec):** plain colours (fruit, spices, marigolds, ledgers, drains, leaves, dye in the vats and
  the cloth drying over them, the alarm drums, the melon basket, the dropped list, animal tack, gate iron, the dark
  window and door openings of every chunk) come from `flat(color, roughness, { metalness, side, flatShading })`
  (render/materials.js): one shared material per colour, carrying its palette entry. Where the chunk Builder
  (world.js) merges them, each part's colour goes into vertex colours and its roughness and metalness into an
  `aPal` attribute (`stampPalette`), and all of a chunk's plain colours merge into one mesh per palette material
  (front, two-sided, faceted) and shadow casting; standalone pieces switch with `toPalette(root)` (a geometry that
  reuses the old one's buffers). The palette material is a standard material with `vertexColors` that scales
  roughness and metalness by `aPal`. `mergeStatic` and the animals' `mergeChildren` keep the palette attributes
  (`keptAttributes`). Emissive, transparent or textured materials stay as they were. `?palette=off`: plain colours
  stay shared materials of their own (the registry without the palette). Measured (`?palette=off` → on, every
  object counted, hidden ones too): city 165 → 128 materials, programs 44 → 44; prison 46 → 42; other places
  unchanged or within one material and one program; bazaar view (x 0, z −132) 138 → 129 draw calls, triangles
  445k → 452k (bigger merged meshes are culled less often). Pictures: four city views (fruit stall, chowk drum, dye
  vats, cloth lane; `?bake=off`, separate loads) and the spice cart with its zebu are pixel-identical with the
  palette on and off. The vertex bake has to be worked out again once for the newly merged meshes (cached after).
  Test pages 64/65 (the stale "Tell Nur" case); build passes; the audit is clean. Not run: `?bench`, scripted runs.
  Left for the 80-material target (128 in the city), among others: the far stand-ins' Lambert
  materials (14, task 2's `SANGARH_FAR`), each guard's vision cone and indicator (19), the torch-flame shaders (9),
  silk and print cloths (textured, per colour: candidates for a palette-tinted cloth material), awnings. Programs
  (44 in the city by this count) are task 2's work.
  **The Sangarh shader, part one (11 Dec):** Sangarh Lit moved from `shading.js` to `src/render/sangarh.glsl.js`
  (still global ShaderChunk patches; `shading.js` re-exports it). New there: `thinCloth(mat)`, a variant with wrap
  and `SANGARH_TRANSLUCENT`: sun from behind a cloth comes through it, times the sun's shadow taken about 20 cm
  toward the sun, so a cloth in a wall's shadow stays dark. Used for the bazaar silks and prints, the cloth lanes'
  cloths and canvas (chunks.js), the palace silk and the courtyard awnings. `windCloth(mat)`, a variant with
  `SANGARH_WIND` (sway by the `aSway` attribute, time set in `lighting.update`), replaces the awnings' own wind
  patch, so they are shared materials now. `SANGARH_FAR` (`farHouseMat`, scenes/farshade.js): the far stand-ins,
  cityscape and countryside are standard materials (roughness 0.9, no maps; the painted roofs and lane shade and
  the custom fog as before) lit like the near city, environment light included, instead of Lambert. A bazaar
  house's stand-in now takes its own material's tone (sand, buff, plaster, paving, wood, clay…: the texture's
  linear mean times the colour, `farTone` in `greyboxMaterials`) instead of one brick red for every house.
  `FAR_GAIN` 1.2, measured. `?sangarh=old`: Lambert far materials, own cloth materials and the old awning patch.
  Measured: swap check (each of the city's 9 detailed chunks drawn from 50 m as detail and as stand-in, same view;
  mean colour over the pixels both cover; brightness of stand-in ÷ detail): before, day 0.74–1.05 and night
  0.44–1.06; now day 0.95–1.08 (mean 0.99) and night 0.85–1.09 (mean 0.97). What is left at night is the lit
  windows and lanterns, which only the detailed chunks have. Cityscape and countryside (the pixels they cover from
  25 m up at the spawn, four directions): day 11% and 5% brighter than before, night 17% and 12% (from a dark
  base), in step with the stand-ins. Programs: the five Lambert ones (stand-ins, terrain and fields, villages and
  roads, mountains, trees) became two `sangarh-far` ones (plain and instanced); translucency added none; the city
  after compiling at the start 52 → 48. Materials (every object, hidden ones too): city 128 → 121; room 15,
  loft 31, courtyard 59, prison 43, course 45, palace 34, unchanged. Pictures (old against new, same views): from
  22 m over the city by day and night the far city reads the same, the stand-ins right of the chowk take the buff
  of the houses they stand for, the hills at night are a shade lighter; a cloth across a bazaar lane with the sun
  behind it glows warm where it was flat; the awnings still move. Every place loads with no shader errors in both
  modes; the audit is clean; test pages 64/65 (the stale "Tell Nur" case); build passes. Not run: `?bench` (the
  app window was not open) and the scripted story runs (no game logic changed but the loading wait below).
  Loading no longer stops in a background tab: `game.js` waited for one animation frame before building the first
  scene, and a hidden page draws none; it now goes on after 50 ms if no frame comes (`nextPaint`).
  **The Sangarh shader, part two (11 Dec): edge wear and variation.** `aBake` is now four bytes a vertex
  (normalised, was two floats): x contact and y sky occlusion from the worker as before (`bake-v2` cache: old
  caches are ignored, so the first load re-bakes once), and two values set on the main thread while the chunk
  Builder (world.js `flush`) still has its pieces apart (bake.js `surfacePieces`, `stampSurface`). **z, edge
  wear:** for an upright box piece, each vertex stores how far it is below the box's top edge (linear over a
  face, so the shader draws the same crisp band whatever the triangulation); a top edge with another box just
  above it does not wear; a top no wider than 45 cm (sill, band, coping, beam) wears all over. The shader
  (`bakeSurface`, after the vertex colours) mixes toward `#E8DCC4` and up to 0.6 rougher, filtered by the band's
  size on screen (no flicker far off). Holds (a box whose top meets a `hang: true` collider's top) wear 4 cm and
  clearly (0.62), every other edge 2.5 cm and faintly (0.2), so a pale lip means a hold. **w, variation:** a seed
  per building (the largest solid collider around the piece), brightness ±6% and warmth ±2%; +128 marks a hold.
  `?wear=off` (and `?sangarh=old`): z and w stay 0. Thin cloth gets no wear.
  Measured: city 505k baked vertices, the attribute 3.85 → 1.92 MB; 18k vertices on holds, 144k with some wear;
  stamping 160 ms on the main thread at the city build (62 ms for the bazaar chunk); welding lost 0.3% of shared
  vertices to the new values; programs unchanged (city 48 at the start; all places as before); materials
  unchanged; holds found in the city (548 pieces), the prison ledge and the movement course. Swap check: stand-in
  ÷ detail day 0.94–1.07 (mean 0.98), night 0.83–1.08 (mean 0.95), a percent or two below part one (the wear and
  tones brighten the detail a little); `FAR_GAIN` kept. Pictures (wear on and off, same views, bake landed): on a
  climbable face (x −7.9, z −81, sun and shade) the floor band, almost lost against wall of the same stone
  without wear, reads as a pale lip with it, and the timber beams over the shop fronts get a pale top edge; from
  the roofs and from 22 m the generic wear is too faint to pick out and the buildings differ slightly in tone,
  with no seams. Every place loads with no shader errors; the audit is clean; second load reads every chunk from
  the cache; test pages 64/65 (the stale "Tell Nur" case); build passes. Not run: `?bench` (the app window was
  not open) and the scripted story runs (no game logic changed).
  **The Sangarh shader, part three (12 Dec): one program for many materials.** What a material uses of Sangarh
  (wrap, translucency, wind, skin, weathering, the bake, the palette) is now set by uniforms of its own (`sgOf` in
  render/materials.js: `sgLight`, `sgSkin`, `sgFlags`, and the weathering's), not by a define or a shader patch each
  (so the defines `USE_BAKE`, `SANGARH_WIND` and `SANGARH_TRANSLUCENT` named above are gone). Every standard
  material gets them through `MeshStandardMaterial.prototype.onBeforeCompile` (`sangarhCompile`); one with a hook of
  its own calls that first (plants.js). Materials short of a map get a 1×1 stand-in (`allMaps`, `untextured`), so
  they draw with the textured ones' program; metalness is read from the roughness map's blue. Flat shading is in
  the geometry (a normal per face). The ox's hump and dewlap are skinned to their bone. Only the animals' hide
  (`SANGARH_HIDE`) and the courtyard floor's wet ring (`SANGARH_GROUND`) keep a define.
  **The rule this taught:** the HD 4600's compiler runs both sides of a small `if`, so with every part in every
  program the city cost about 10% more GPU time (18.6 → 20.6 ms at the chowk). The rarer parts are compiled only
  into programs that can use them, by what three splits programs on anyway (`PARTS` in render/materials.js:
  skinned, vertex colours, two-sided), which adds no programs; a material that asks for a part its program lacks
  logs an error. The wrap's division is worked out once per material (`setWrap`; per light and pixel it cost 0.45 ms).
  Measured (Low, old build against new): city programs 49–51 → 27–29 by route (all seven places visited in one
  session 120 → 77); materials 121 → 117; compiling the city's programs from cold 3.5 → 1.8 s. GPU time, the two
  builds alternated frame by frame in one page (the card changes its clock, so timing one after the other
  misleads), final build, average of four views a place: bazaar 12.75 → 13.22 ms (+4%), chowk 16.91 → 16.59, roofs
  7.46 → 7.54, camp 7.33 → 7.19 (single views are noisier); CPU time level. Pictures: 78 views over the seven
  places (four directions each, people and animals close up) with the camera, clock and random numbers pinned:
  within 3 of 255 steps, but for a far tree's leaves (14 steps on 0.2% of one view) and a few pixels in the
  courtyard. The comparison caught two faults no error message showed: weathering drawn from an unset world
  position (walls 30% darker in linear light), and the courtyard's leaves not drawn at all (a texture unit shared
  by two sampler types, which WebGL drops silently). Those pictures predate the last shader edit (a redundant test
  around the bake removed); after it only the bazaar with the player's hands and the camp's ox were compared again.
  Every place loads with no shader errors and a clean audit; `?mats=old`, `?palette=off&wear=off`, `?bake=off` and
  `?sangarh=old` load cleanly; test pages 64/65 (the stale "Tell Nur" case); build passes. Not run: `?bench` (the
  app window was not in view) and the scripted story runs (no game logic changed).
  **Task 3 (12 Dec): the trim sheet, a lime plaster and one material for thin cloth.**
  - *Trim sheet* (`genTrim` in textures.js, `src/trim.js`): one sheet of carved stone in four rows (bead and reel,
    cornice moulding, lotus petals, star panels). The chunk Builder's flush (`splitTrims`) gives a long, low stone
    box's upright faces a row by its height (under 0.16 m bead, 0.26 cornice, 0.44 lotus, 0.75 panel), with a whole
    number of motifs on each face. No vertices, colliders or layout change. Holds are thin, so they only get plain
    mouldings and bead: carving never blurs "a pale lip means hang here". It is the family's own colour and
    weathering over the sheet (`withTrim`: red and buff stone). `carve: false` on a block keeps it plain (the
    palace's servants' stair). `?trim=off` compares.
  - *Plaster* (`genPlaster`): lime wash with hairline cracks for the plastered walls, which had borrowed the buff
    stone's blocks (palace, plain houses, the test room). The first version had a few sharp flakes, which dotted the
    palace walls every 2 m: keep single marks out of tiling textures.
  - *Bolts of cloth* (`src/render/bolts.js`): the 9 silks, 8 prints and 2 canvases draw with one material. The dye,
    or the print's number in a texture array, is in the vertices (`aCloth`); the shader part is in the thin cloth's
    program only (SG_THIN). Meshes outside the Builder would show a print as plain weave (there are none).
  - Not done from A10: no ashlar row (walls must tile both ways, which a strip can't), no jali strip (the jali
    keeps its own see-through texture), no worn-lip row (edge wear already draws it). The prints are still painted
    at load, not KTX2: the painter needs a canvas, which Node lacks.
  Measured (Low): city materials 117 → 101, programs still 27–29; bazaar draw calls in four directions 293/124/142/150
  → 253/97/145/123, triangles level. GPU time, the builds alternated frame by frame, average of four views:
  bazaar 16.91 → 16.93 ms, chowk 18.36 → 18.60, camp 12.45 → 12.48, roofs 12.57 → 12.69 (both builds slower
  than in part three's run: compare only within a run). Texture files: Low 1.7 → 2.1 MB, Medium/High 5.2 → 6.7 MB.
  All seven places compared with the old build in pictures; `?trim=off`, `?mats=old`, `?palette=off`,
  `?sangarh=old`, `?tex=live` and `?bake=off` load with no shader or GL errors; test pages 64/65 (the stale "Tell
  Nur" case); build passes. Not run: `?bench`, the scripted story runs (no game logic changed), and the 44/56 m
  near/far screenshot pairs.
  What the 101 are: flame glows and guard cones or icons (about 30 see-through ones), people's and animals' skins,
  and one per colour for coarse cloth, wood, leather and metal. Getting under 80 means merging those last ones.
  Left for task 2, not done:
  the roadmap's "rope-worn dark streaks below hang edges" (section I), and a rim band on wide roof tops (a min of
  four distances, which per-vertex values can't draw without more vertices at the corners).
  **Tasks 4 and 5 (12 Dec):** the chowk neem is clusters of small leaves (bazaar.js `leafClump`, opaque diamonds
  with outward normals, in the palette mesh); the downloaded camel and ox get smooth normals at load (animals.js
  `smoothModel`); `node tools/check-palette.mjs` reports code colours more than 6% from a token (66 of 109 now:
  report only, not fixed). Countryside crowns left as they are (far backdrop). **Phase 3 closed with the 80-material
  target not met (101).** Checked in the dev build: neem, camel, ox, no console errors. Not run: `?bench`.

### Phase 4: Architecture kit and world pass (XL)
- **Goal:** silhouettes and places with purpose.
- **Tasks:** (1) silhouette kit: chamfers, chajjas, cornices, parapets, chhatris, cusped arches, beam ends,
  wobble (A9); (2) climbable visual language and roof variety (I); (3) the area-by-area pass in section I; (4) the
  life budget, ambient events, light shafts, cloth wind everywhere, birds, dust (A6, A13, A14); (5) chunk merges
  split into 20 m cells (J5); collision grid (J7).
- **Files:** `src/world.js` (`Builder`), `src/scenes/chunks.js` (`Greybox`), `src/scenes/*.js` per area, `src/scenes/dressing.js`,
  `src/collision.js`, `src/effects.js`.
- **Dependencies:** Phase 3. **Risk:** medium: kit pieces must not add colliders except where authored; every
  climbing and escape route is re-run.
- **Verify:** scripted runs; bench within 10% of Phase 3; screenshot set per area reviewed against section I.
- **Visible improvement:** the city reads as Rajput architecture, not boxes; each area has landmarks and life.
- **Status: started 12 Dec 2026.** First step: the roofline. Every house's cornice is a two-step moulding
  (chunks.js `house`); the tall houses ringing the play area have a sloping eave on brackets and merlons
  (`roofEave` in dressing.js, city.js `row`). Visual only: no colliders, climbing untouched. Not done: chamfers,
  cusped arches, chhatris, beam ends beyond what was there, wall wobble, tasks 2–5. Not run: `?bench`, scripted runs.
  **Step two (12 Dec): arches and domes.** `archPanel` (dressing.js) on every bazaar shop front (lobed, springing at
  1.65 m so it shows below the sign boards and awnings) and in the head of every `doorway`; `chhatri` domed
  pavilions on every other wide house of the outer ring (city.js). All visual, no colliders. Checked in pictures
  in the dev build: one shop front and the skyline, no load errors. Not checked: doorway arches close up, the
  camera near a shop's side walls (the arch has no collider), `?bench`, scripted runs.
  **Step three (12 Dec): rounded stone corners** (src/bevel.js, `?bevel=off`): the upright edges of sand, buff and
  plaster blocks are cut by up to 6 cm, tops unchanged. Checked on a chowk corner: the sharp vertex is gone, but the
  difference is barely visible in pictures. `?bench` skipped at the user's request for this session.
  **Step four (12 Dec): area pass, first three areas (section I).** Camp: cart ruts to the gate and dry-grass tufts
  (prologue.js `campGround`). Dyers' lane: indigo, madder and turmeric lengths hung across it, high, no effect on
  sightlines. Royal avenue: a dry fountain channel and solid-pillared kiosks every 36 m. Checked in pictures; not
  walked into, no scripted runs, no `?bench`. Still to do from the table: rooftops (loft landmark, roof variety),
  bazaar events and shrines, forecourt, palace interior, prison, loft.
  **Step five (13 Dec): rooftops** (src/scenes/rooftops.js): a pigeon tower with a flag on the loft (15 m, seen over
  the south wall from the camp); water tanks, stair huts and chhatris on the climbing quarter, street, bazaar and
  end-house roofs, solid, kept clear of climbing columns, plank ends and the lookouts' beats; five paper kites by
  day and dusk. Checked in the dev build: pictures, no console errors, no column's pull-up spot blocked (geometry
  check), both lookouts still walk their loops over 150 s; `vite build` passes. Not checked: climbing by hand,
  a chase on the roofs, `?bench`.
  **Step six (13 Dec): bazaar** (src/scenes/bazaar-life.js): shrine niches with lamps at three lane bends; chowk
  stalls of different heights, two with parasols; soft sun shafts in the cloth lane (day and dusk, faded close to
  the eye); a cart that goes up the cloth lane, stands 8 s half way (solid, blocks sight) and comes back; the tea
  seller's call, which brings chowk shoppers to the stall. Both events wait while Mir Bakhsh is being tailed, during
  a hunt, high alert or a capture. Shoppers' loops moved to the west of the lane, clear of the cart. Checked in the
  dev build: pictures, cart and call over a few minutes of game time, the lane guard still walks past; `vite build`
  passes; interact-test 12/13 (the old stale one). Not checked: played by hand, M1 and M2 end to end, sound, `?bench`.
  Still to do from the table: forecourt, palace interior, prison, loft.
  The bazaar handcart was then rebuilt with real parts and the city's textured materials.
  **Step seven (13 Dec): palace forecourt** (src/scenes/forecourt.js): a charbagh garden each side of the way to
  the gate (hedges, flower beds, shrubs, cypresses, a dry basin); two gate sentries who turn to each other now and
  then and a third who paces between them; four hired servants queueing at the service gate with head baskets, the
  head one sent round to the back every 16 s (no queue at night). Scenery only: they do not watch for Azar, and
  there is no guard change (the sentries' turn and the pacer stand in for the rhythm; watching comes with M3).
  Checked in the dev build: pictures, queue rotation over 150 s, `vite build`. Not checked: by hand, at night, M3
  through the service gate, `?bench`. Still to do: palace interior, prison, loft.
  **Step eight (13 Dec): a grander forecourt** (src/scenes/royal-forecourt.js), asked for so that it feels like
  entering palace grounds: a triple-arched entrance gateway where the avenue ends, an inlaid processional way with
  lamp posts and standards, arcaded galleries round the maidan, two long pools with fountains, stone elephants,
  banners, cannons, drums, a palanquin, peacocks, a dressed royal elephant with its mahout, a camel, two more
  sentries and two strolling courtiers; the palace terraces behind the wall now have niches, balconies, domes
  (cityscape.js). Checked in the dev build: pictures by day and night, no console errors, `vite build`; draw calls
  and triangles there (about 200, 0.9 M) are level with the bazaar. Not checked: by hand, M3, `?bench`.
  Then: garden plants rebuilt leaf by leaf (src/scenes/foliage.js); about 1.5 M triangles in the garden view, up
  from 0.9 M (the small leaves cast no shadow). The user then ruled out downloaded models (too realistic, out of place): the elephant,
  the four statues and the peacocks are sculpted in code instead (src/scenes/sculpted.js, with sdfmesh.js); the
  camel stays as it was. Forecourt views are now about 2.1 M triangles (were 0.9 M); `?bench` owed.
  **Step nine (13 Dec): the step-well prison** (src/scenes/prison-detail.js): arcaded pillars, carved terraces
  with niches, eaves and zig-zag stairs, pavilions round the rim, cell fronts with chains and scratched days, a
  makara spout over the overflow, a hanging cage, roots and moss, diyas, a moon, drips and bats; the cistern and
  the dyers' yard dressed too. All visual (no new colliders, no new torches). The channel rock is now drawn only to
  the court's ledge, so the west terraces show. Ambient raised (hemi 0.34 → 0.95) for the near-black cell (B6); the
  cell is still dim. Views there: 60–165 draws, about 0.26 M triangles (was 0.11 M). Checked in the dev build:
  pictures, no console errors, jailer and watchman walk their loops, the loose bar opens and you walk out,
  `vite build`. Not checked: the whole escape by hand, M2 with Firoz, `?bench`. Still to do: the palace's servants'
  stair, the loft.
  **Step ten (13 Dec): the pigeon loft** (src/scenes/loft-detail.js): timber frame and lime plaster, arched coop
  fronts with pigeons, a window over the city (dawn view when Firoz comes home), the board's map and threads, rug,
  bedding, shelves, hung herbs and baskets. Visual only. About 70k triangles. Also: the prison's loose bar now
  snaps off and the bars beside it are levered apart. Checked in the dev build: pictures, no console errors,
  `vite build`. Not checked: by hand, M1/M2 talks in the room. Still to do: the palace's servants' stair.
  **Step eleven (13 Dec): the palace servants' stair** (dressStair in src/scenes/palace-interior.js): cusped vaults
  stepping down with pilasters and lanterns, a painted dado and stone rail on the slope, a rope handline, lamp
  niches, pale step edges, an arch into the Hall of Echoes, the servants' jars and linen on the landing. Checked in
  the dev build: pictures, walking down and back up, no console errors, `vite build`. Not checked: M3, `?bench`.
  **The area pass is done.** Left in Phase 4: tasks 4 (ambient life) and 5 (chunk cells, collision grid), and the
  Verify step (scripted runs, `?bench`).
  **Step twelve (13 Dec): task 4, ambient life.** Washing in the climbing quarter (now plain dyes), the dyed lengths
  in the dyers' lane and the cloth hung at the bazaar shop fronts stir in the wind (`userData.hang` on a bolt piece;
  one extra mesh a chunk, `hungCloth` in sangarh.glsl.js). Two pigeon flocks, over the loft and the chowk, one
  instanced draw, gone at night; soft dust when Azar lands or runs on stone, earth or wood (src/scenes/ambient.js).
  Light shafts and the two bazaar events were already in (step six). Checked in the build: pictures of the dyers'
  lane, the washing and the chowk flock, a landing puff (faint), no console errors. Not checked: the bazaar shop
  cloth and the loft flock in pictures, dusk and night, by hand, `?bench`. Not done: pennants and tent flaps in the
  wind, lamp halos (A6), water rings. Left in Phase 4: task 5 and the Verify step.
  **Step thirteen (13 Dec): task 5, cells and the collision grid.** (J7) `CollisionWorld` lists colliders in 4 m
  squares (`?grid=off` compares); a collider that moves (the cart, people) goes to a short list every query reads.
  Measured in the city (1,519 colliders): sight test 28 → 1.3 µs, ground 16 → 0.7 µs, resolve 60 → 1.8 µs. Same
  answers as the full walk on 360,000 random queries and 12,000 in the city, and 540 runs of random key presses in
  the course, city, prison and palace ended in the same places. (J5) The city's merged meshes are split into 20 m
  squares where a square holds 1,500 triangles or more (`?cells=off`); the same triangles per material in every
  chunk. Fixed views at 1020 × 576: triangles drawn −0 to −29% (bazaar −3 to −16%), draw calls up to +24% (bazaar
  278 → 340), synced frame time level or a little lower (within this machine's noise). The AO bake does not use the
  grid. Not checked: `?bench`, M1–M3 end to end, by hand. Left in Phase 4: the Verify step.
  **Phase 4 Verify (13 Dec).** Scripted runs pass: Prologue (wall and rooftops walked), M1 and M2 to mission done.
  In M2 the jailers were not allowed to act, and the swim, pull-up and well-rope stretch set Firoz's state instead of
  walking the route. M3 has no mission steps yet. Test pages 64/65 (the stale "Tell Nur" case). `?bench` frame times
  NOT measured (the app window was hidden: about 1 fps). Draw calls / triangles at the bench views, and a synced
  render (ms, noisy ±30%) with `?grid=off&cells=off` → on: bazaar 278/961k/46 → 340/918k/39, chowk 181/833k/32 →
  191/539k/29, camp 300/518k/34 → 333/518k/33, loft 204/487k/35 → 221/436k/30, prison 175/264k (unchanged), palace
  129/323k (unchanged). Bazaar triangles against Phase 3 (852k): +8%. Story and M2 runs used a build taken while
  another session's Phase 5 edits were already in the source. Still owed: `?bench` with the window in view.

### Phase 5: Skinned characters and animation (XL)
- **Goal:** believable people.
- **Tasks:** (1) split `Guard` into `GuardBrain` and `GuardBody` (K3) with the rigid-skin body behind the
  interface first; (2) import UBC bodies and UAL clips; fix proportions in Blender; build the garment kit and
  atlases; LODs (D3); (3) the layered animator, clip mapping and procedural post-layer; (4) guards first in
  `src/scenes/test-room.js`, then townsfolk, then story people (Nur, Mir Bakhsh, the Kotwal, Firoz); (5) takedown
  and fight sync driven by the existing `FIGHT` timings (`src/guard.js:37-58`); (6) animals through the pipeline
  (camel 3–4k triangles kneeling and walking; ox; pigeons).
- **Files:** `src/guard.js` → `src/ai/guard-brain.js` + `src/body/guard-body.js`, new `src/anim/animator.js`,
  new `src/data/anims.js`, `src/people.js`, `src/heads.js` (retired), `src/headmesh.js` (retired for NPCs),
  `src/animals.js`, `src/combat.js`, `assets-src/characters/`.
- **Dependencies:** Phases 2 and 3; open questions 2 and 3. **Risk:** high: combat timing and takedown alignment
  were tuned against procedural poses; keep timings in the brain and drive clip rates from them; `?body=rigid`
  stays available per character type until each passes.
- **Verify:** CPU per character ≤ 0.1 ms; ≤ 2 draw calls each; no foot sliding in a 0.25× slow-motion check;
  combat and takedown scripted tests pass.
- **Visible improvement:** the biggest character jump: weight, anticipation, real clothing, varied idles.
- **Status: started 13 Dec 2026.** Task 1 built: `src/guard.js` is now `src/ai/guard-brain.js` (class `Guard`:
  senses, states, paths, fight decisions, takedown timeline) and `src/body/guard-body.js` (class `GuardBody`: model,
  motion state, poses, indicator) behind `setLocomotion`, `setStance`, `play`, `lookAt`, `aim` (plus `gesture` for
  townsfolk). `Npc` uses the body only. Checked: old and new run side by side in one page on the same inputs (patrol,
  noise, investigate, search, chase, jab, sweep, blows, knock-out, get up, takedown, drum, three townsfolk with
  every gesture), 16,363 comparisons of every node with no difference; `vite build`; bazaar takedown, prison,
  courtyard and camp load and run; interact-test 12/13 (the old stale one). No visible change is intended. Not
  checked: by hand, M1–M3 end to end, `?bench`. Phase 4's Verify step is still owed. Tasks 2–6 wait on open
  questions 2 and 3 (section 11).
  Both answered 13 Dec (the user left it to the recommendation): Quaternius clips, Mixamo only for gaps; slim the
  free superhero bodies. Task 2, first part: `node tools/build-bodies.mjs` reshapes the bind pose in code (no
  Blender on this machine) into `assets-src/characters/{male,female}.gltf`, shoulder joints 0.42 -> 0.37 m (male),
  0.30 -> 0.28 m (female), bone names and rotations unchanged. Checked in pictures, front and side. Not in the game
  yet.
  Then the clips: UAL Standard (`assets/_download/ual/`, unpacked to `assets-src/characters/ual1.glb`): 43 clips,
  not the 120+ of the paid versions, on the same 65 bone names as both bodies. They play cleanly on the slimmed
  bodies (walk, jog, sprint, sword idle and attack, death, crouch, talk, sit; checked in pictures) with this rule
  for the animator: take rotations only, plus `root`/`pelvis` position scaled by hip height (body / mannequin:
  male 0.949 / 0.917, female 0.932 / 0.917); other position tracks would undo the narrower shoulders. Missing for
  the clip plan: spear jab and sweep, block, grab, point, drum, get up, takedown victim (UAL2, Mixamo or keep
  procedural). Garment kit, first pass (13 Dec): `node tools/build-garments.mjs` (after build-bodies) writes
  `assets-src/characters/{guard,townsman,townswoman}.glb`: clothes cut from the body's own skin or built round
  it, one cloth and one metal material, hidden skin removed. Each person has one painted 1024 px texture (weave,
  butis, skirt borders; written by the script). Skirts hang on 16 bones of their own, moved by `src/anim/skirt.js`
  after the mixer (no clip has tracks for them): the animator must call it. 8554 / 7848 / 7484 triangles (guard
  still a little over 8k). No Blender. Checked on walk, jog, idle, crouches, sit and sword attack; knees show
  through slightly in the deepest crouch. Still open: weapons, LODs, more colour sets, KTX2 for the textures
  (the .glb files are 1.4-1.7 MB each as PNG). Next: the animator, then a guard in the test room.
  **Task 3 and task 4's first step, 16 Dec:** `src/anim/animator.js` (idle, walk, jog, sprint on one stride cycle,
  each clip's speed measured on the body; upper-body talk clip; additive flinch; death clip scrubbed by the
  takedown timeline), `src/anim/ik.js`, `src/data/anims.js`, and `src/body/skinned-body.js` (`SkinnedGuardBody`:
  GuardBody's interface; spear carry, level, jab, sweep, drum and throat clutch by hand over the clips).
  The test room (city "Go inside", or `__game.goTo('room','fromCity')`) has a guard going through every step
  (`src/scenes/guard-demo.js`; "Next guard action" at the low table). The game's guards are unchanged.
  Measured: a planted foot slides about 0.13 m/s walking, 0.23 m/s at 3 m/s; 8.8k triangles, 6 draw calls
  (target 2); about 0.2 ms CPU (target 0.1). Still open: the fall is backwards (Death01), but a takedown should
  go forwards (task 5); the jog clip is fast (6 m/s), so a chase is mostly walk/jog blend and needs a look by eye;
  no foot correction on steps, turn-in-place clip or turban-tail spring; no weapons at the belt; LODs; the two
  .glb files are 9.3 MB, loaded on entering the room (strip unused clips, KTX2 and meshopt before the city uses
  them).

  **Guard look and movement pass, 16 Dec** (user: "proper realism" for the guards' clothes, figures and
  movement; still the test room only): cloth physics `src/anim/cloth.js` (Verlet chains, leg/body/head capsules,
  floor, bend and swing limits, skirt rings) replaces `skirt.js`; the skirt is 12 chains of 3 bones with deeper
  gathered folds and an uneven hem, the sash has two hanging ends and the turban a tail on the nape, each on its own
  bones (`tools/build-garments.mjs` `chain()`/`along()`). Armour: rounded char-aina plates front and back with brass
  rims and a boss, skinned to the spine only (they had crumpled with the arms); the coat round them follows them.
  Fixed: the coat and shirt covered the ears. Planted feet `src/anim/feet.js` (ball pinned, two-bone leg IK, hips
  drop to reach, steps of their own when turning or shuffling; turning in place no longer plays the walk). Lean into
  turns (v·ω/g) and with speed changes, chest and head lead a turn, breathing, the spear hands ride the chest's bob,
  the fight stance's legs half the sword clip's crouch. Measured: planted-foot slide walking 0.25 -> 0.05-0.07 m/s,
  running 0.71 -> 0.06; CPU about 0.29 ms a guard (cloth 0.09, feet 0.06); guard 14.1k triangles (was 8.6k; the
  townsman is 11.2k, over its 8k budget). Test helpers: `src/dev/guard-lab.js` (pictures, foot-slide numbers) and a
  second dev server without live reload (`.claude/launch.json` "vite-quiet", port 8173) for testing while another
  session edits. Not done: the city's guards still use GuardBody; LOD and cloth switched off at a distance (needed
  before the city gets them); a by-eye look in real time (all checks were stepped pictures).

  **The city guard's look, 16 Dec** (user: "why does it look worse than the guards we had earlier?"; side by side in
  courtyard daylight the skinned guard lost on face, materials, build and pose). Now he wears the city guard's own
  look: the sculpted head, veil, turban, sarpech, eyes and brows (fitted where the body's eyes were:
  `WORN_HEAD` in `tools/build-garments.mjs`, written to the Head bone's extras), the shield, talwar and katar
  (`buildShield`/`buildSword`/`buildDagger`, now shared with GuardBody), and the game's materials: the guard outfit
  is marked `game`, so the glb has a part a material (cloth, sash, leather, skin, brass, steel) with texture
  coordinates in metres and dyed vertex colours, which `skinned-body.js` draws with matFromSet + wrapLight +
  skinShading exactly as GuardBody does. Costume rebuilt to match: long white jama to the shins, sleeveless red
  coat open down the front with its own skirt on the same skirt bones (`skirt({ over })`, so the two never pass
  through each other), one char-aina on the chest with straps over the shoulders, steel forearm guards with brass
  rims, a slim striped patka, churidar and red jutti. The body is broader again (`build-bodies.mjs`: shoulders 0.95,
  upper arms 0.86). The clips' downward head tilt is taken out (85%, half at the neck), so he looks ahead. Fixed on
  the way: things worn on a bone are placed by its inverse bind matrix (the head's rest pose is 18 cm off its bind
  pose, which had put the turban's tail through the face). Cost: 23 draw calls and 165k triangles, against the old
  guard's 21 and 179k (the sculpted head is most of both); the body is 12.0k triangles. Hands are still the base
  body's, not the sculpted SkinnedHand.

  **Mixamo moves and a new face, 19 Dec** (user: the guards were "6 out of ten" on looks and movement; Mixamo
  downloaded through Claude in Chrome on the user's account). 26 moves in `assets-src/characters/mixamo/`
  (licence note there), fitted to the UAL skeleton by `node tools/retarget-mixamo.mjs` (each bone aimed like
  Mixamo's T-pose first, then Mixamo's world-space turn from rest; pelvis in mannequin units; keyframes reduced) into
  `mixamo-clips.json` (2.3 MB, 26 clips), loaded beside `ual1.glb`. `src/data/anims.js` now plays Mixamo idle,
  sword-and-shield fight idle, walk, run (jog 4.5 m/s, was 6), arguing (talk), impact (hit) and the
  sword-and-shield forward fall for the takedown; `?clips=ual` shows the old set. The animator mixes in a
  look-around or bored idle now and then (`IDLE_VARIANTS`). `anim/feet.js`: a walking foot only lands while it
  moves back under the body, and a swinging foot is lifted 4 cm clear of the ground (Mixamo's walk carried the toe
  along the floor on this body). Measured planted-foot slide: walk 0.035 m/s (UAL 0.054), run 0.062 (UAL 0.06).
  Look: the skinned guard wears a beard and upturned moustache (`headmesh.js` `beardShape`, baked as `beard` in
  the head files) instead of the veil; eyes more open; the turban's rolls cross at the front with tight creases
  and leheriya stripes (the city guards share this head, so they changed too); gold zari borders along every
  edge of the red coat and its skirt (`trim()` in `build-garments.mjs`). Not done: the city's guards still use
  GuardBody (LOD and cloth off at a distance first); the takedown and other moves were checked in stepped
  pictures, not by eye in real time; unused Mixamo clips (block, slashes, get up, turns, point, strangled) are
  in the file but not wired.

### Phase 6: First-person presence and game feel (L)
- **Goal:** hands and camera that feel authored.
- **Tasks:** pose library and authored keys (D4); a new dagger model; look sway; running vault (E6); landing
  kick (E7); dust (A14); detection arcs, off-screen chevrons and the noise ring (E9); world-anchored prompts (E10);
  stinger hooks (E11); FOV, invert Y, remapping, crouch toggle and raw input (E2–E4).
- **Files:** `src/hands.js`, new `src/data/hand-poses.js`, `src/player.js`, new `src/input.js`, `src/guard.js` (indicator),
  `src/ui.js`, `src/interact.js`, `src/combat.js`, `src/effects.js`.
- **Dependencies:** Phase 2 (settings). HUD art can use placeholders until Phase 8. **Risk:** low-medium.
- **Verify:** recorded clips of each action reviewed at 0.5× speed; settings persist across reloads.
- **Status: started 16 Dec 2026, alongside Phase 5** (user: player movement, animations and props before the
  guards and townsfolk finish; chose held props, hand animations and movement feel; not control settings yet).
  Built: `src/data/hand-poses.js` (pose table moved out of `hands.js`; keyed moves on combat.js's own timers: the
  draw from the sash, three strikes in turn (slash, backhand, slash, thrust) with anticipation and follow-through,
  pebble throw, pour; relaxed idle, palms down); `src/props/held-props.js` (a Mughal khanjar with a curved,
  midribbed blade, gold koftgari and a jade grip; a pebble; S1's "cord" as a lac-turned kite reel with pink
  manja; the draught bottle with cork, wax and tag; a brass thali laid for a guest, kept level; a chiragh with a
  flickering flame, kept upright and facing forward; folded linen); `hands.js` shows the belt's tool in hand
  (`hands.bindBelt`), dips out of view to change it, stows it for climbs, swims, vaults, takedowns and fights.
  `player.js`: running vault (Space at a run, walls 0.55-1.15 m high and up to about 1 m deep, at most a 2 m
  drop beyond, keeps 82% speed; deeper or taller still climbs), a landing kick to the view (pitch and roll
  spring), dust skids on a roll and at the vault's plant (`player.onDust`). Vault lane added to the movement
  course. Checked: pictures of every prop and every key pose; scripted vaults over all three walls; the 1.2 m
  crate still climbs; strikes cycle on real combat timers; inventory-test 11/11; no console errors. Each prop is
  at most 7 draws and 9k triangles, one at a time. Not checked: by hand, at 0.5× speed, `?bench`, M1-M3 runs.
  Not touched (Phase 5's files): `src/anim`, `src/body`, `src/ai`, `combat.js`. Left in Phase 6: detection arcs,
  chevrons and noise ring, world-anchored prompts, `src/input.js` settings (FOV, invert Y, remapping, crouch
  toggle, raw input), stingers.

### Phase 7: Audio (L)
- **Goal:** places that sound like places.
- **Tasks:** buses and settings (H1); convolver zones with generated impulse responses (H2); occlusion (H3);
  panner pooling (H4); the close-foley sample library with the loudness pipeline (H5, H7); ambience layers per
  area and alert stingers (H); listener orientation (H6).
- **Files:** `src/audio.js` (split into `src/audio/engine.js`, `zones.js`, `foley.js`), `src/scenes/city-sound.js`,
  scene files (zone boxes), `assets-src/audio/`, `tools/build-audio.mjs` (ffmpeg loudnorm + Opus).
- **Dependencies:** Phase 2. Can run alongside Phases 5–6. **Risk:** low.
- **Verify:** loudness within targets (ffmpeg `ebur128` report); A/B listening per area; no audio when the tab is
  hidden.

### Phase 8: UI design system (L)
- **Goal:** AAA-polish menus and HUD, first-class subtitles.
- **Tasks:** fonts, tokens, icon sprite, panel frame (G); title, pause, settings (all tabs), loading screen,
  credits; HUD layout (lamp, belt, lotus life, breath); subtitles; journal board and note restyle; mission cards
  and summaries; the dev panel behind `?dev`.
- **Files:** `index.html`, new `src/ui/` (tokens CSS, components), `src/ui.js`, `src/objectives.js`, `src/inventory.js`,
  `src/combat.js` (HUD part), `src/dialogue.js`, `src/note.js`, `src/board.js`, `public/ui/icons.svg`, `public/fonts/`.
- **Dependencies:** Phase 2 (settings store). Can run alongside Phases 5–7. **Risk:** low.
- **Verify:** every screen at 1024 × 768, 1920 × 1080 and 2560 × 1440; keyboard navigation of menus; text contrast
  at least 4.5:1 on plates; worst-case strings (long names, 3-line subtitles).

### Phase 9: Cinematics (L)
- **Goal:** a studio presentation layer.
- **Tasks:** `CutscenePlayer`, data format, letterbox, hold-to-skip, recorder tool (F); title sequence; convert the
  intro, the Kotwal scene and the loft dialogue; author the beats table in F; ending with credits roll.
- **Files:** new `src/cine/player.js`, `src/cine/recorder.js`, new `src/data/cutscenes.js`, `src/scenes/intro.js`,
  `src/scenes/m2.js`, `src/scenes/loft.js`, `src/memory.js`, `src/campaign.js`.
- **Dependencies:** Phases 5 and 8. **Risk:** medium (state at skip).
- **Verify:** a test page plays every cutscene and skips each at a random time; the end state matches the
  unskipped run.

### Phase 10: Polish and per-tier certification (M–L)
- **Goal:** prove the targets on every tier.
- **Tasks:** bench route across every mission recipe on each tier; reversed depth buffer (A11); interior disposal
  (J11); AI budgeting (J8); `compileAsync` before area entry (J9); final lighting pass per recipe; accessibility
  review; docs update (K10).
- **Verify:** Low: median ≥ 40 fps and 90th percentile ≥ 30 fps on the HD 4600 across the route; no hitch over
  100 ms on area entry; memory under 1.2 GB browser total (est. target); other tiers checked on borrowed hardware or
  left as stated targets.

| Phase | Effort | Depends on | Can run in parallel with |
|---|---|---|---|
| 0 Safety net | M | — | — |
| 1 Quick wins | L | 0 | — |
| 2 Foundations | XL | 1 | — |
| 3 Materials | L | 2 | 7, 8 |
| 4 World | XL | 3 | 7, 8 |
| 5 Characters | XL | 2, 3 | 6, 7, 8 |
| 6 Feel | L | 2 | 5, 7, 8 |
| 7 Audio | L | 2 | 3–6, 8 |
| 8 UI | L | 2 | 3–7 |
| 9 Cinematics | L | 5, 8 | — |
| 10 Certification | M–L | all | — |

---

## 7. Implementation prompts per phase

Paste one prompt per phase into a fresh Claude Code session in `F:\MEC\CC7\stealth-courtyard`. Each prompt is
self-contained but points at this file for detail. The standing rules block is part of every prompt.

**Standing rules (included in every prompt below)**

```
Standing rules for Rooftop Shade (do not break any of these):
- Story, ending, the one kill route, the 5 side quests, stealth first, one-on-one fights, dagger + 4-slot tool belt,
  spotted → suspicion → guards → prison, and the prison escape are fixed. Don't change them.
- First person, no full body. Hang/shimmy only on edges marked hang:true; there is no first-person body, the view
  is limited instead. Don't change this rule.
- No screen-space post-processing (no bloom, SSAO, DoF, god-ray passes, no composer).
- Audio is ambience and SFX only: never add music.
- Lighting is a fixed mood per mission (no day-night cycle).
- Low tier must hold 40 fps on an Intel HD 4600-class GPU.
- Keep the game playable after every step. New behaviour goes behind a flag until verified.
- After changes: run the existing scripted runs (Prologue cart search, M1 tail, M2 escape via window.__game.sim)
  and the HTML test pages; run the ?bench route and compare with the last saved bench JSON; report numbers.
- Credits: any third-party asset gets a line in src/data/credits.js with its licence.
```

### Prompt for Phase 0: safety net and correctness

```
Goal: add measurement and fix correctness bugs before any visual work. Read AAA-ROADMAP.md sections 2, 6 (Phase 0)
and 10 first.
[Standing rules]
Scope:
1. Add a benchmark route at ?bench (new src/dev/bench.js): use window.__game.setView to visit 6 fixed views (bazaar
   gateway, chowk, camp at night, rooftop at dusk, prison cell, palace hall), hold each for 5 s, record median and
   90th-percentile frame time, renderer.info draw calls and triangles; print a table and offer a JSON download.
   Also capture a screenshot per view with the existing shot hook.
2. Replace the variable timestep (src/game.js frame(), Math.min(0.05, ...)) with a fixed 60 Hz simulation and an
   accumulator (max 4 steps per frame) in a new src/loop.js; interpolate camera and hands for rendering.
3. src/quality.js: first-run default 'low' instead of 'medium'.
4. Fix: the 404s for T_Hair_1_BaseColor.png / T_Hair_2_BaseColor.png (copy the textures from the UBC zip or strip
   the references); HUD overlap of #gemLabel and #help (index.html); suspend the AudioContext on visibilitychange
   'hidden' and in the pause menu; render the paused frame at 10 fps; write ui.js DOM only on change; remove the
   per-frame allocations listed in AAA-ROADMAP.md J6.
5. Add a minimal Credits screen reachable from the start and pause menus, fed by new src/data/credits.js, with the
   camel line from assets/models/CREDITS.md.
Files: src/game.js, src/loop.js (new), src/dev/bench.js (new), src/quality.js, index.html, src/ui.js, src/audio.js,
src/guard.js, src/lighting.js, src/scenes/base.js, src/data/credits.js (new), assets/models/ubc/.
Acceptance: bench JSON saved as bench-baseline.json; with ?slow=60 (an added debug busy-wait of 60 ms per frame)
in-game time keeps pace with wall-clock time; scripted runs pass; console shows no 404s; credits visible.
Do not touch: art, lighting values, materials, story data, AI behaviour.
```

### Prompt for Phase 1: quick wins that transform the look

```
Goal: make the existing content look clearer, warmer and grounded, and reach 40 fps on Low. Read AAA-ROADMAP.md
sections 3.2, 3.3, 3.4, 4A, 4D (rigid-skin interim and D4) and 5.1 first.
[Standing rules]
Scope (one commit per item, each behind a flag until verified):
1. Remove the EffectComposer (src/lighting.js buildComposer/render). Render directly to the canvas, then clear depth,
   render the hand occluder depth and the hands layer. Vignette, fade and hurt flash become CSS layers in index.html.
   Use THREE.NeutralToneMapping. Add 1/255 dither to the sky shader. Flag: ?legacy=post keeps the old path.
2. New src/data/lighting.js with the recipes in section 3.4; replace TIMES/timeForPart with recipe lookups per mission
   slot. Fog density per recipe with height falloff; build one PMREM per recipe at load and cache it.
3. "Sangarh Lit v1": extend the existing weather() onBeforeCompile patch (src/textures.js) with wrap diffuse, shadow
   tint and the grade from section 3.3, for every MeshStandardMaterial.
4. Palette lock: set Azar's hand skin to skin.azar #A97C5E (src/hands.js), and move sandstone, plaster, dye and far
   colours to the tokens in 3.2.
5. Merge indexed (src/merge.js: no toNonIndexed) and bake aBake (AO, sky visibility) per vertex in a worker with an
   IndexedDB cache (method in A4); read it in the shader patch.
6. People: turn guard/NPC joint Groups into Bones and merge parts per shared material into one SkinnedMesh per
   material with weight-1 skinning; one shared costume material set; shadow-only proxy per person on a SHADOW_ONLY
   layer (sun.shadow.camera.layers); instanced blob shadows; NPC hands sculpt cell 0.008; player hands cell by tier
   (0.0034 Low, 0.0024 Medium, 0.0016 High). Check every reader of joint positions (hit tests, takedown alignment,
   indicator).
7. Shadow tiers from 5.1, including Low's re-render only when the snapped box moves.
Files: src/lighting.js, src/game.js, index.html, src/textures.js, src/data/lighting.js (new), src/scenes/chunks.js,
src/merge.js, src/bake/vertexbake.js (new), src/guard.js, src/people.js, src/hands.js, src/sculptworker.js,
src/quality.js, scene files that call setTime.
Acceptance: on the HD 4600 at Low the bench median in the bazaar is ≤ 25 ms and main-pass draw calls ≤ 250;
screenshot set compared side by side with the Phase 0 set and attached; scripted runs pass.
Do not touch: AI logic, story data, climbing rules, combat timings.
```

### Prompt for Phase 2: build, asset pipeline, tiers, loading

```
Goal: introduce a build and asset pipeline, fast loading, four quality tiers with auto-detect, and PWA support.
Read AAA-ROADMAP.md sections 3.5, 5 and 6 (Phase 2) first.
[Standing rules]
Scope:
1. Vite (dev + build). Code-split scenes with dynamic import(). Keep the Python dev server working until Vite is
   proven, then update .claude/launch.json. Test pages must run under Vite.
2. src/assets/manager.js: GLTFLoader + KTX2Loader (basis transcoder from three's addons) + MeshoptDecoder, with
   reference counts and dispose. Replace src/glb.js fetching.
3. tools/: build-assets.mjs (glTF-Transform: prune, dedup, weld, LOD simplify, meshopt, KTX2 via toktx),
   bake-textures.mjs (run the generators from src/textures.js in Node, write KTX2), bake-sculpts.mjs (hands per tier
   and heads to glb), and move the aBake and nav-grid bakes to build time. Folder layout and naming per 3.5.
4. Tiers Low/Medium/High/Ultra per the table in 5.1; auto-detect, benchmark and governor per 5.2; a settings store
   (localStorage) used by all settings.
5. Loading screen with progress; interiors load on approach (5.3).
6. public/manifest.webmanifest and public/sw.js (precache shell, cache-first hashed assets).
Acceptance: initial transfer ≤ 10 MB; ready ≤ 4 s on this PC; offline reload works; auto-detect picks Low on the
HD 4600; governor holds 40 fps along the bench route; scripted runs and test pages pass.
Do not touch: gameplay code paths, AI, story data, art values set in Phase 1.
```

### Prompt for Phase 3: Sangarh material system

```
Goal: one material family for the whole game. Read AAA-ROADMAP.md sections 3.2, 3.3, 3.5 and A8, A10, A15.
[Standing rules]
Scope:
1. src/render/materials.js: a registry keyed by slot + options returning shared materials; replace matFromSet's
   per-call materials and Guard's per-instance materials. Water, glowing windows, gold leaf and glass are explicit
   slots.
2. src/render/sangarh.glsl.js: the full Sangarh Lit chunks (wrap diffuse, shadow tint, cloth translucency, edge wear
   from aBake.z, variation from aBake.w, grade, SANGARH_FAR for stand-ins, SANGARH_WIND).
3. Trim sheets and KTX2 sets per palette family (tools/bake-textures.mjs).
4. Rebuild the chowk neem and countryside crowns as card clusters; smooth-normal animals (remove the ox hump
   flatShading).
5. tools/check-palette.mjs: fail when an atlas colour is more than 6% from its token.
Acceptance: city scene < 80 materials and < 30 programs (renderer.info.programs); no visible colour pop at the
45–55 m chunk swap (screenshot pairs); bench no worse than Phase 2.
Do not touch: geometry layout, colliders, gameplay.
```

### Prompt for Phase 4: architecture kit and world pass

```
Goal: Rajput architecture silhouettes and purposeful places. Read AAA-ROADMAP.md A9, A6, A13, A14, I, J5, J7.
[Standing rules]
Scope:
1. Kit in src/world.js (Builder) and src/scenes/chunks.js (Greybox): chamfered blocks, chajja eaves on brackets,
   moulded cornices, parapets with merlons, chhatris, cusped arch frames, projecting beam ends, wall lean/wobble.
   Kit pieces add no colliders unless authored.
2. Climbable language: wear channel on authored holds and hang:true edges only (no UI highlight).
3. Area pass per the table in section I, within the moderate life budget.
4. Light shafts (generalise the palace oculus shaft), cloth wind, birds, dust puffs.
5. Split chunk merges into 20 m cells per material; uniform-grid spatial index in src/collision.js.
Acceptance: all climbing and escape routes pass scripted runs; bench within 10% of Phase 3; per-area screenshots.
Do not touch: hang/climb rules in src/player.js, mission scripts, story data.
```

### Prompt for Phase 5: skinned characters and animation

```
Goal: replace procedural bodies with skinned characters and layered clip animation. Read AAA-ROADMAP.md D1–D3,
K3 and section 11 answers first.
[Standing rules]
Scope:
1. Split src/guard.js into src/ai/guard-brain.js (perception, states, paths, fight decisions) and
   src/body/guard-body.js (model, animation, indicator) behind: setLocomotion(speed, turnRate), setStance(s),
   play(action, opts), lookAt(p), aim(p). Ship this with the current rigid body first and verify nothing changed.
2. Import the Quaternius UBC body and Universal Animation Library clips through tools/build-assets.mjs; adjust
   proportions per the decision in section 11; garment kit with weight transfer; one palette atlas per role; LOD0–2
   within the budgets in 3.5.
3. src/anim/animator.js: locomotion blend with speed-matched rate, turn-in-place, upper-body masked layer, additive
   layer, procedural post-layer (look-at with eye lead, spear aim, foot correction, cloth springs). Clip mapping
   in src/data/anims.js per the clip plan table.
4. Order: guards in src/scenes/test-room.js, then townsfolk (src/people.js), then story people. ?body=rigid keeps
   the old body per type.
5. Fight and takedown timing stay in the brain (FIGHT constants); clip playback rates follow them.
6. Animals: camel (kneel, walk) and ox through the pipeline; pigeons.
Acceptance: ≤ 0.1 ms CPU and ≤ 2 draw calls per character; no foot sliding at 0.25× speed; combat and takedown tests
pass; scripted runs pass; credits updated.
Do not touch: AI decisions and perception values, mission scripts, the first-person hands.
```

### Prompt for Phase 6: first-person presence and game feel

```
Goal: authored-feeling hands and camera, readable stealth feedback, control options. Read AAA-ROADMAP.md D4 and E.
[Standing rules]
Scope:
1. src/data/hand-poses.js pose library and keyed moves for idle, crouch, dagger draw/stab/slash/block, pebble
   throw, belt tools, interactions; blend from the procedural result in src/hands.js. New dagger model.
2. Look sway; landing pitch kick; running vault over 0.6–1.1 m obstacles; dust puffs by surface.
3. Detection: brass arc over guards, off-screen chevrons, noise ring; world-anchored interaction prompts.
4. src/input.js: remapping, invert Y, crouch toggle/hold, FOV 65–95 (hands keep a fixed 60° FOV), raw input
   (unadjustedMovement where supported).
Acceptance: recorded clips reviewed at 0.5× speed; settings persist; no change to the hang/shimmy rule.
Do not touch: climbing and hang logic, AI, story data.
```

### Prompt for Phase 7: audio

```
Goal: buses, rooms, occlusion and recorded close foley; ambience layers per area. No music. Read AAA-ROADMAP.md H.
[Standing rules]
Scope: buses (ambience, sfx, foley, ui) with settings; convolver zones with impulse responses generated in code;
occlusion low-pass from col.segmentBlocked every 0.25 s; HRTF only for close important sounds, pooled panners;
recorded close-foley samples (CC0 or royalty-free sources from section 8 only) with 4–8 variations, encoded to Opus
by tools/build-audio.mjs with ffmpeg loudnorm; ambience layers and alert stingers per the tables in H; listener
orientation from the full camera basis.
Acceptance: loudness within the H7 targets (ffmpeg ebur128 report); no audio while the tab is hidden; credits list
every sample source.
Do not touch: gameplay, noise radii used by the AI.
```

### Prompt for Phase 8: UI design system

```
Goal: AAA-polish UI with first-class subtitles. Read AAA-ROADMAP.md G.
[Standing rules]
Scope: self-hosted Rozha One, Alegreya, Alegreya Sans SC (OFL) woff2 subsets; colour tokens as CSS variables; an SVG
icon sprite; the cusped-arch panel frame; title, pause, settings (Graphics, Audio, Controls, Accessibility),
loading screen, credits; HUD layout (visibility lamp, leather belt, lotus life, breath line); subtitles with size,
plate opacity, speaker colours, off-screen markers; journal board and note restyle; mission start cards and end
summaries (no scoring); dev panel behind ?dev; prefers-reduced-motion.
Acceptance: every screen checked at 1024×768, 1920×1080, 2560×1440; keyboard navigation in menus; contrast ≥ 4.5:1
on plates; worst-case strings (long names, 3-line subtitles) don't break layouts.
Do not touch: game logic beyond wiring settings.
```

### Prompt for Phase 9: cinematics

```
Goal: a reusable cutscene system and the beats in AAA-ROADMAP.md F.
[Standing rules] Never show Azar's body: eyes shots or cut-aways only.
Scope: src/cine/player.js (takes game.control, letterbox 2.39:1, hold-Space 0.6 s to skip, eases back to the eyes);
src/data/cutscenes.js format per F; src/cine/recorder.js behind ?dev (K key, P preview, X copy JSON); title
sequence; convert the intro, the Kotwal scene and the loft dialogue; author the remaining beats; ending with
credits roll.
Acceptance: a test page plays every cutscene and skips each at a random time; end state equals the unskipped
run; subtitles shown for every line.
Do not touch: story text, dialogue ids, mission logic beyond start/end hooks.
```

### Prompt for Phase 10: polish and certification

```
Goal: prove the performance targets and finish the details. Read AAA-ROADMAP.md 5, 10 and J.
[Standing rules]
Scope: run ?bench across every mission recipe on each tier available; enable reversedDepthBuffer with fallback;
dispose interiors not visited for 10 minutes; AI update budgeting; renderer.compileAsync before area entry; final
lighting pass per recipe; accessibility review; update README.md and PLAN.md.
Acceptance: Low median ≥ 40 fps and 90th percentile ≥ 30 fps on the HD 4600 along the route; no area-entry hitch
over 100 ms; results table committed as bench-final.json.
Do not touch: story, fixed decisions.
```

---

## 8. Asset and tool shopping list

Licences as published by each source when this audit was written; confirm on the page before downloading.
Every asset used goes into `src/data/credits.js` and the credits screen, required or not.

### Tools and libraries

| Item | URL | Licence | Use |
|---|---|---|---|
| three.js r187 (already vendored, incl. `GLTFLoader`, `KTX2Loader`, `MeshoptDecoder`, `SkeletonUtils`) | https://github.com/mrdoob/three.js | MIT | Renderer, loaders, animation |
| Vite | https://vite.dev | MIT | Dev server, build, code splitting |
| glTF-Transform (CLI and library) | https://gltf-transform.dev | MIT | Asset build: prune, dedup, weld, simplify, meshopt, KTX2 |
| meshoptimizer / gltfpack | https://github.com/zeux/meshoptimizer | MIT | Mesh compression, LOD simplification |
| KTX-Software (`toktx`, `ktx`) | https://github.com/KhronosGroup/KTX-Software | Apache-2.0 | KTX2 / Basis Universal texture encoding |
| ktx2-encoder | https://github.com/gz65555/ktx2-encoder | MIT (Basis Universal: Apache-2.0) | KTX2 encoding in Node without an install: `tools/bake-textures.mjs` |
| Blender | https://www.blender.org | GPL (files you make are yours) | Restyle script, proportions, garment kit, weight transfer |
| ffmpeg | https://ffmpeg.org | LGPL/GPL (tool only) | Opus encoding, loudness normalisation |
| Inkscape | https://inkscape.org | GPL (tool only) | Icons, ornament frames |
| Workbox (optional) | https://developer.chrome.com/docs/workbox | MIT | Service worker helpers; about 80 lines by hand is the alternative |

### Characters and animation

| Item | URL | Licence | Use | Restyle |
|---|---|---|---|---|
| Quaternius Universal Base Characters (already used for heads) | https://quaternius.com/packs/universalbasecharacters.html | CC0 | Body base for every person | Proportion edit (open question 3); garment kit; palette atlas; textures to 512² |
| Quaternius Universal Animation Library | https://quaternius.com/packs/universalanimationlibrary.html | CC0 | Locomotion, idles, combat, reactions | Map names in `src/data/anims.js`; trim, make in-place, mark additive clips |
| Quaternius Universal Animation Library 2 | https://quaternius.com/packs/universalanimationlibrary2.html | CC0 | More actions and idles (same rig) | As above |
| Mixamo (fallback only) | https://www.mixamo.com | Adobe terms: free, royalty-free in games; raw files may not be redistributed | Gaps in the Quaternius sets (e.g. a limp, a blind shuffle) | Retarget to the UBC rig; ship only baked into the game's glb |
| Existing: camel | https://poly.pizza/m/7XeLogrxLad | CC-BY 3.0: credit "Camel by Poly by Google [CC-BY] via Poly Pizza" | Camp and caravans until replaced | Smooth normals; replace with a 3–4k-triangle kneeling/walking camel in Phase 5 |
| Existing: bull | https://poly.pizza/m/a8PIIYwF7r | CC0 | Ox | Through the pipeline; smooth hump |

### Textures and detail

| Item | URL | Licence | Use | Restyle |
|---|---|---|---|---|
| Poly Haven textures | https://polyhaven.com/textures | CC0 | Reference and detail normal/roughness for sandstone, plaster, marble, wood | Detail maps only, greyscale, tinted by the palette; never use their albedo as-is (photo look) |
| ambientCG | https://ambientcg.com | CC0 | Detail maps for plaster, fabric weave, rope | Same rule: detail channels only |

### Audio

| Item | URL | Licence | Use | Restyle |
|---|---|---|---|---|
| Sonniss GDC Game Audio Bundles | https://sonniss.com/gameaudiogdc | Royalty-free for commercial use, no attribution required (bundle licence; don't redistribute the raw library) | Close foley: footsteps on stone, earth and wood; cloth; metal; doors; crowd beds; water | Trim, loudness-normalise, Opus |
| Freesound (CC0 filter only) | https://freesound.org | CC0 only (avoid CC-BY-NC; CC-BY only with a credit line) | Specific sounds: pigeons, camels, brass, tea kettle | Same pipeline |
| Kenney audio packs | https://kenney.nl/assets | CC0 | UI clicks and interface sounds | Pitched and filtered to match the brass/wood UI |
| Generated impulse responses (in code) | — | own | Reverb zones | — |
| OpenAIR impulse responses (only if generated ones fall short) | https://www.openair.hosted.york.ac.uk | Per IR (several are CC-BY) | Reference for real halls and cisterns | Check each IR's licence; credit |

### UI

| Item | URL | Licence | Use |
|---|---|---|---|
| Rozha One | https://fonts.google.com/specimen/Rozha+One | SIL OFL 1.1 | Titles, mission cards |
| Alegreya | https://fonts.google.com/specimen/Alegreya | SIL OFL 1.1 | Subtitles, notes, journal |
| Alegreya Sans SC | https://fonts.google.com/specimen/Alegreya+Sans+SC | SIL OFL 1.1 | Labels, prompts, key caps |
| game-icons.net | https://game-icons.net | CC-BY 3.0 (credit each author) | Base shapes for tool and state icons | Redrawn in the brush style |

---

## 9. Design suggestions (L)

Separate from the technical plan. Each says why, and whether it touches a fixed decision. None changes the story,
the ending, the kill route, the number of side quests, stealth first, one-on-one fights, the dagger and 4-slot
belt, the suspicion → guards → prison rule or the prison escape, unless flagged.

| # | Suggestion | Why | Touches a fixed decision? |
|---|---|---|---|
| L1 | **World-anchored detection** (brass arc over the guard, edge chevrons for watchers off-screen, a noise ring after loud actions) | First-person stealth lacks the third-person view of AC, so the player needs to know who is watching and how loud they were; today only the guard in view shows a cue | No |
| L2 | **Subtitled guard barks by state** ("Who's there?", "Must be the cats.", "Over here!"), voiced by the existing formant murmur, not recorded VO | Tells the player the AI state without HUD; makes guards people; subtitles are already first-class | No |
| L3 | **Hiding spots** (awning shade, cloth bales, haystacks, charpais on end) as built in PLAN Stage 3 | Stealth first needs places to wait out a search; today the only answer to a search is running | No (already planned) |
| L4 | **Moving a knocked-out guard** into shade (slow walk, hands visible holding the collar) | Gives takedowns a consequence and a choice; fits stealth first | No, but adds a system; optional |
| L5 | **Running vault** over waist-high obstacles | Keeps flow in chases on the rooftops and in the bazaar; AC-style traversal without a body (one palm planted is enough) | No |
| L6 | **Prologue tutorial through the camp** (one lesson per fire: light, noise, sightlines, cover) with short on-screen hints that fade after first use | The first 10 minutes decide whether stealth reads; today the help line carries all of it | No |
| L7 | **Stealth assist settings** (detection speed 75/100/125%, longer suspicion before alert) under Accessibility | Lets more players finish a fixed story without changing it | No |
| L8 | **Set pieces:** the M7 escape over the domes at `preDawn` with lamp-lighters moving along parallel roofs; the M6 feast crowd as moving cover | Gives the late game a climax using existing systems | No (both missions already exist in the story) |
| L9 | **Mission summary without scoring** (what Azar learned, pins added, time passed, captures) | Gives closure and pacing; a rank would push replay-for-score, which a fixed one-ending story doesn't need | No |
| L10 | **Diegetic strike readiness:** replace the small recharge bar under the crosshair (`src/combat.js:38`, `81-84`) with the dagger hand returning to a ready grip plus a faint glint on the blade | Removes a HUD element from a first-person fight; the hands already exist | No fixed decision, but it changes a UI element that was accepted when combat was built; optional |
| L11 | **Photo mode** (free camera exists in the dev tools; hide HUD, recipe preview, FOV) | Cheap marketing and a reason to admire the new lighting | No; low priority |
| L12 | **Side quests visible on the journal board** as their own pin colour, with progress | Makes the 5 side quests discoverable without a quest log | No (count unchanged) |

Considered and **not recommended** because they would change fixed decisions: a struggle minigame to break free
when grabbed (would weaken spotted → guards → prison); group fights or a crowd-combat mode (breaks one-on-one);
non-lethal alternatives to the one kill (changes the kill route); a dynamic time of day (breaks fixed mood per
mission).

---

## 10. Bugs and risks

### 10.1 Functional bugs (found in this audit or recorded in PLAN.md)

| # | Bug | Repro | Likely cause | Severity |
|---|---|---|---|---|
| B1 | Two 404s on every load | Open the game; console and network panel | `Superhero_*_FullBody.gltf` reference `T_Hair_1_BaseColor.png` and `T_Hair_2_BaseColor.png`, which were not copied into `assets/models/ubc/` | Low |
| B2 | Slow motion when a frame takes over 50 ms | Bazaar on Low on the HD 4600: the slowest 10% of frames measured 53–66 ms, one at 300 ms | `Math.min(0.05, ...)` in `src/game.js:496` with a variable-step simulation | High |
| B3 | First run defaults to Medium on integrated GPUs | Clear localStorage, open the game | `loadQualityName()` returns `'medium'` (`src/quality.js:64`) | High |
| B4 | "VISIBILITY" label overlaps the help line | 1024 × 768 window | `#gemLabel` at `bottom: 8px` centred vs `#help` bottom-right (`index.html:38`, `43`) | Medium |
| B5 | No in-game credit for the CC-BY camel | Play through: there is no credits screen | Missing screen; `assets/models/CREDITS.md` says the credit is required | High (licence) |
| B6 | The prison cell is nearly black on Low | Start the step-well prison on Low, look at the grate | No ambient floor in the underground lighting at Low (live capture) | Medium |
| B7 | Audio keeps playing in a hidden tab | Switch tabs during play | No `visibilitychange` handling | Low |
| B8 | Reloading mid-M2 restarts M2 from its first step | Known, PLAN M2 notes | Mission step not saved (K9) | Medium |
| B9 | The Kotwal's face is dark at night | Known, PLAN | No face fill in the night recipe | Low |
| B10 | The alarm drum can still be beaten during the scripted M2 melon chase | Known, PLAN | `src/scenes/bazaar-alarm.js` not aware of the scripted capture | Medium |
| B11 | Hitch when the time slot changes in the city | Change slot while in the city | PMREM rebuilt on the main thread (`src/lighting.js:269`) | Low |
| B12 | GC spikes from per-frame allocations | Profile the bazaar | J6 | Medium |
| B13 | Debug readout shown to players ("Guard: Calm · 0%") | Any scene | `src/ui.js:75-80` | Low |

Not verified by hand in this audit (no input injection beyond the test hooks): the Prologue cart search, the M1
tail and the M2 escape end to end. PLAN.md records scripted runs for each; they are the regression check after
every phase.

### 10.2 Risks

| # | Risk | Likelihood / impact | Mitigation |
|---|---|---|---|
| R1 | Low tier misses 40 fps after Phase 1 (the 5.1 estimate is built from per-owner measurements, not measured as a whole) | Medium / High | Bench route after each Phase 1 item; the governor and Low's static shadows as fallbacks; people LOD distances as the next lever |
| R2 | Phase 5 breaks combat and takedown timing | Medium / High | Brain/body split shipped first with the old body; timings stay in the brain; `?body=rigid` per character type |
| R3 | Superhero proportions look wrong for townsfolk | High / Medium | Blender proportion edit or other proportions (open question 3) before building garments |
| R4 | The build step disrupts the workflow and test pages | Medium / Medium | Keep the Python server until Vite passes every test page |
| R5 | KTX2 transcoding unsupported or slow on some GPUs | Low / Medium | KTX2Loader falls back to RGBA; the HD 4600 supports BC7 and S3TC (checked) |
| R6 | IndexedDB bake cache serves stale AO after a geometry change | Medium / Low | Key by a hash of the chunk's source data and the bake version |
| R7 | Licence slip (CC-BY or Mixamo files shipped wrongly) | Medium / High | Credits data file checked in CI-style script; Mixamo clips only baked into the game's glb |
| R8 | Scope: phases 2, 4 and 5 are XL for one developer | High / Medium | Each phase ships on its own; Phase 1 alone delivers most of the visible gain |
| R9 | The fixed timestep changes jump arcs and climbing feel | Low / Medium | Same constants at 60 Hz; scripted climbing runs re-checked |
| R10 | Docs drift (PLAN.md section 1 "No downloaded models"; README describes the Stage 0 courtyard) | High / Low | Update with Phase 2 |
| R11 | Browser support: `unadjustedMovement`, `reversedDepthBuffer` and HRTF vary by browser | Medium / Low | Feature-detect each, fall back silently |

---

## 11. Open questions (blocking only)

1. **Style and palette:** approve the hybrid "painted light" stylised realism (3.1) and the palette tokens (3.2)?
   Blocks Phase 1 item 4 and all of Phase 3.
2. **Animation source:** Quaternius Universal Animation Library (CC0, same rig family as the heads already in the
   game) as the main source with Mixamo only for gaps, or Mixamo as the main source? Blocks Phase 5.
3. **Body proportions:** the UBC Standard files contain only the Superhero bodies. Edit them in Blender to ordinary
   proportions (time, no cost), or get other proportions from Quaternius if offered (check the pack page; may cost)?
   Blocks Phase 5 garment work.
4. **Hosting:** where will the game be served (needed for Brotli, the service worker scope and HTTPS)? Blocks only
   the release part of Phase 2, not development.

---

*End of report.*

**Play-test fixes, 16 Dec.** Heavier cloth (more drag and pull, the skirt rises at most 50 degrees), a robe fitted at the waist with the fullness falling from the hips, the coat skirt laid on the robe's own vertices (no white showing through), knees kept inside the skirt, a fist worked out on the bind pose so every finger rests on the shaft, the spear turned out of the chest, head, robe, legs and shield, and the levelled spear aimed through the left hand's reach so both hands stay on it.
