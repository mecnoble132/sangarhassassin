# Courtyard at Dusk — first-person stealth test scene

A Mughal fortress courtyard at dusk, built with Three.js (WebGL). Every model, texture, animation and
sound is generated in code. The only third-party code is Three.js r187, included in `vendor/` (MIT licence),
so the scene runs offline with no build step.

## How to run

Browsers won't load JavaScript modules from a file opened by double-click, so serve the folder locally.
You need Node.js (for three.js and the build tools) and, for the old way, Python 3.

1. Unzip the folder and run `npm install` in it once (fetches three.js r187 and Vite into `node_modules/`).
2. Start a local server in that folder:
   - **Vite (the new way):** `npm run dev`, then open **http://localhost:8170**. `npm run build` writes a
     finished copy to `dist/` (code split per place, minified); `npm run preview` serves that copy on
     **http://localhost:8171**.
   - **Python (still works until Vite is proven):** on Windows double-click `run.bat` or run
     `py serve.py`; on macOS / Linux run `./run.sh` or `python3 serve.py`.
3. Open **http://localhost:8000** (Python) in Chrome, Edge or Firefox (desktop) if it didn't open by itself.
4. Pick a graphics quality, click **Build the scene** (a few seconds), then **Enter the courtyard**. The
   mouse is captured; press **Esc** to release it and open the menu.

The textures, hands and heads are baked files (`assets/baked/`), made by `tools/bake-textures.mjs` and
`tools/bake-sculpts.mjs` from the same code the game used to run at start. Vite re-bakes them by itself when
their sources change (the textures take about a minute and a half); `npm run bake` forces both, and
`npm run bake:check` reports how far each compressed texture is from its source. `?tex=live` and
`?sculpt=live` make them at start instead, as before.

On Low the game draws at 0.75 of the screen's pixels and lowers that to 0.6 by itself when the GPU falls
behind (dynamic resolution; the FPS panel shows the scale). `?dynres=off` turns that off and `?dynres=on`
turns it on at Medium and High. `?prepass=off` drops the city's depth pre-pass, for comparing.

## Controls

| Key | Action |
|---|---|
| Mouse | Look |
| W A S D | Move |
| Shift | Run (loud: the guard hears it from about 13 m) |
| C, or hold Ctrl | Crouch (quiet and harder to see) |
| Space | Jump. Facing a ledge 0.45–2.2 m high: climb onto it |
| E | Silent takedown when behind the guard · snuff or light a torch |
| F | FPS counter (frame time, draw calls, triangles) |
| V | Show the guard's vision cone (a debug aid; it ignores walls) |
| R | Reset the player, guard and torches |
| Esc | Menu: quality, FPS, vision cone, mouse sensitivity, volume |

The gem at the bottom of the screen shows how visible you are. Sunlight and nearby torches make you
easier to see; shadows, crouching and staying still help. Snuffing a torch darkens its area.

## Guard behaviour

- **Calm:** walks a looping patrol and pauses at four spots to look around.
- **Suspicious** (yellow "?"): something caught his eye or ear. He stops and turns, then walks over to
  investigate and searches. If he finds nothing he returns to his patrol.
- **Alert** (red "!"): he has clearly seen you. He lowers his spear and runs at you. If he reaches you,
  the scene resets. If he loses sight of you for about 7 seconds he goes back to searching.
- Noise alone can make him suspicious but never fully alert; he has to see you for that.
- **Takedown:** come up behind him (within about 1.6 m, roughly inside the 130° behind his back) while
  he isn't alert, then press E. You lock your right forearm across his throat and press his head forward
  with your left hand. He drops his spear and claws at your arm, then goes limp and sinks to his knees.
  You let him slump forward onto his front, then stand and step back. It takes about 3.6 seconds.

## Graphics quality

| | Low | Medium | High |
|---|---|---|---|
| Render scale (of screen pixels, capped) | 0.85× | 1× | up to 1.5× on high-DPI screens |
| Sun shadow map | 1024 | 2048 | 4096 |
| Ambient occlusion (GTAO) | off | half resolution | 0.75 resolution, more samples |
| Bloom | off | on | on |
| Anti-aliasing (MSAA) | off | 2× | 4× |
| Water | sky-only reflections | planar reflection at 35% res | planar reflection at 60% res |
| Torch lights that light the scene | 3 of 6 | 6 | 6 |
| Texture resolution | 512 | 1024 | 1024 |

You can switch quality from the Esc menu at any time. Only texture resolution needs a page reload.

## Code layout (`src/`)

| File | What it does |
|---|---|
| `main.js` | Start and pause menus, pointer lock, test hooks (`window.__game`) |
| `game.js` | The game: renderer, camera, player, hands, audio, loop, input, scene switcher with fade, and the story systems (save, dialogue, objectives, journal board, tool belt) |
| `scenes/base.js` | What every scene has: its own THREE.Scene, collision, lights, spawns, doors, E prompts, light level |
| `scenes/chunks.js` | City district chunks (detailed near, cheap stand-in far) and the `Greybox` blockout kit |
| `scenes/city.js` | The outdoor city: two test districts, a street, the city wall, far skyline and palace |
| `scenes/test-room.js` | A small test interior behind a door in the city |
| `scenes/prologue.js` | The Prologue: caravan camp, south gate, the spice-cart ride and gate search, the alley, the roofs to the loft |
| `scenes/loft.js` | The pigeon loft hideout (interior): journal board, Nur at the start of M1 |
| `scenes/figures.js` | Grey-box stand-ins: people, camel, ox, the spice cart, flames |
| `scenes/courtyard.js` | The Stage 0 courtyard with the guard (`index.html?scene=courtyard`) |
| `world.js` | Courtyard architecture (walls, arcade, jharokha, chhatri, gate, fountain), props, awnings, colliders |
| `textures.js` | Procedural colour, normal and roughness maps; a "weathering" shader patch for stains, damp and dust |
| `lighting.js` | Sky shader, sun and soft shadows, ambient and environment light, fog, torch lights, post-processing |
| `player.js` | First-person movement, collision, crouch, jump, ledge climb, head bob, noise, takedown camera |
| `hands.js` | First-person arms: sculpted skinned hands, sleeves, leather bracers, two-bone IK, procedural animation, takedown hold |
| `ai/guard-brain.js` | Guard patrol, sight and hearing, states, fight decisions, takedown timeline |
| `body/guard-body.js` | Guard and townsfolk model, walk, fight, takedown and gesture poses, alert sign |
| `sdfmesh.js` | Sculpting toolkit: signed-distance shapes, smooth blending, mesh extraction (surface nets), skin weights, skin shading |
| `handmesh.js` | The hand: sculpted palm, fingers, knuckles, creases and nails; 17-bone rig and finger posing |
| `headmesh.js` | The guard's head: sculpted face, eyes, brows, draped veil and wrapped turban |
| `sculptworker.js`, `sculptpack.js` | Run the sculpting in background workers and hand the meshes back to the page |
| `effects.js` | Flames, embers, smoke, dust motes, fountain spray, falling water sheet, reflective water |
| `plants.js` | Tree, potted plants and weeds with wind sway |
| `audio.js` | Synthesised sound: wind, fountain, torches, crickets, pigeons, footsteps per surface, cues |
| `collision.js` | Box, cylinder and ring colliders; line-of-sight rays; navigation grid with A* pathfinding |
| `ui.js`, `quality.js`, `merge.js`, `utils.js` | HUD and menus, quality presets, mesh merging, noise and maths |

`lab.html` is a development page, not part of the game. It shows the sculpted models on their own so you
can orbit round them: `lab.html?m=hand` for the hand, `lab.html?m=head` for the guard's head.

## What does not look realistic (honest notes)

- **Hands are sculpted and skinned in code, not modelled by an artist.** Knuckles, creases, tendons and
  nails are there and the skin has a soft, warm edge, but there is no fine skin detail (pores, wrinkles
  that change as the fingers bend), and the skin bends at the joints without the bulging of real flesh.
- **The guard's body is still built from simple shapes.** His head and hands are sculpted, but the torso,
  arms and legs are lathed tubes, and his robe is a stiff bell shape that the legs push around.
- **Cloth is faked.** Awnings, robe and turban tail sway with simple waves, not a cloth simulation.
- **The guard's face** has a brow, eye sockets with lids, a nose, cheekbones and ears, and his eyes move,
  but he has no expressions and doesn't blink. Up close the skin looks smooth, like a carved figure.
- **Animation is procedural**, with no motion capture. Feet can slide slightly, especially when he turns
  on the spot. The takedown is posed rather than physical: he struggles on a loop of shakes and kicks, and
  when he lies down some cloth under his body passes a few centimetres into the floor (hidden from view).
- **Carvings are suggested, not sculpted.** Cusped arches, fluted columns and jali screens are geometry or
  cut-out textures. There is no fine relief carving or pietra dura inlay detail.
- **Bounce light is approximated** by a fill light plus screen-space ambient occlusion. There is no global
  illumination, so shaded areas are flatter than in a real courtyard, and the AO can leave faint halos.
- **Torches don't cast shadows**; only the sun does, to keep the frame rate up.
- **Water** has reflections and ripples but no refraction or caustics. The falling sheet from the bowl is
  a scrolling transparent shader.
- **Textures** read best on stone and paving. Wood, cloth and leather look procedural up close, and the
  paving repeats every 4 m (large-scale tinting hides most of it).
- **Sound** is synthesised. Footsteps, torches, fountain, pigeons and crickets are convincing enough;
  there are no voices.
- **Performance** was tested in a software renderer here, so I could not measure real frame rates.
  Medium is the intended 60 FPS setting for a mid-range GPU at 1080p. Press F to see your numbers.
