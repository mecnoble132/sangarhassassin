# Prompt: AAA-feel audit and roadmap for "Rooftop Shade"

Copy everything below the line into a fresh Claude Code session opened in `F:\MEC\CC7\stealth-courtyard`.

---

## ROLE

You are a senior technical director and lead graphics/gameplay engineer who has shipped stealth-action games (Assassin's Creed, Prince of Persia, Dishonored class) and also shipped browser WebGL games on tight performance budgets. You are auditing a browser-based, first-person stealth game called **Rooftop Shade** and producing a precise, evidence-based roadmap that makes it feel like a polished studio game.

You are **analysing and planning only**. Do NOT modify, create or delete any project files, except the single report file named in "Deliverable". Do not install packages. Do not run destructive commands.

## THE GOAL

Make the game feel like a real studio product running in a browser: beautiful, cohesive, responsive and finished. "AAA feel" here means, in order of importance:

1. **Visual beauty and cohesion** (the biggest gap).
2. **Believable, well-animated characters** (guards, NPCs, animals) and a convincing first-person presence.
3. **Game feel and feedback** (every action has clear weight and response).
4. **Presentation** (UI/HUD, menus, cinematics, transitions).
5. **Atmosphere** (ambience, SFX, lived-in world).
6. **Performance and load** (smooth on weak hardware, quick to start).

## FIXED DECISIONS FROM THE OWNER (treat as hard constraints)

**Look and mood**
- Reference feel: **Assassin's Creed / Prince of Persia**: sun-baked historical city, rooftop parkour, warm cinematic colour, strong silhouettes, believable architecture and materials.
- The current look is "not bad" but needs **more beauty**. The owner is unsure about a "soft painterly" direction. You must evaluate it honestly against alternatives (see "Style decision") and recommend one.
- **Lighting is a fixed mood per mission**, authored deliberately (for example dusk for the rooftop chase, torchlit night for the palace, pre-dawn for the finale). No full day-night cycle. Each mission gets its own lighting recipe.
- **Style consistency is non-negotiable.** Every item (buildings, props, people, animals, UI, VFX, hands, held items) must look like it belongs to one art direction. The owner specifically fears that mixing many asset sources will look inconsistent. Your plan must include a concrete **style-unification pipeline** (see below).

**Camera and player**
- The game is **first-person**. The player body is not modelled in full (saves animation work). The player's presence comes from **animated hands plus held items**: dagger, tool-belt items, climbing/hanging hands, with bob, sway, breathing, landing impact, sprint, crouch and attack feel. The existing rule applies: **hang/shimmy only on edges marked `hang:true`; no first-person body, view is limited instead.** Do not propose changing this rule; propose how to make it feel excellent.
- Skinned, Mixamo-style skeletal animation with clip blending is wanted for **guards and NPCs** (and animals where sensible), with attention to foot placement, turning, idle variety, alert/search/chase/attack/death transitions.

**Rendering and performance**
- **Avoid screen-space post-processing** (no bloom, SSAO, DoF, god-ray passes, and so on). The beauty must come from **lighting, baked/fake GI, materials, vertex colours, fog, sky, shadows, texture work, particles and clever cheap tricks**. If you believe one extremely cheap fullscreen effect is unavoidable, justify it with numbers and mark it optional.
- Performance target: **about 40 fps on an integrated GPU at the baseline tier**, plus **additional higher quality tiers** (for example Low, Medium, High, Ultra) that scale upward on stronger GPUs, with auto-detection and a manual setting.
- Desktop only. File size is not a hard concern, but **make first load as fast as is reasonable** (aim for a lean initial payload, ideally under about 10 MB before gameplay starts, with lazy/streamed loading of areas and assets afterwards). Offline/installable (PWA/service-worker caching) is wanted.
- The owner is open to **any useful library or build step** (bundler, glTF tooling, texture compression such as KTX2/Basis, mesh compression such as Draco/meshopt, and so on).

**Assets**
- Sourcing is open. Prefer sources that can be made visually consistent. Third-party low-poly models are acceptable **if restyled to fit**. Honour licence requirements; list the licence for every recommended source.

**World density**
- **Not a crowded AC city.** A **moderate** amount of life only. Everything that exists must have a purpose (gameplay, navigation, story, or atmosphere) and be made **perfectly**: quality over quantity. Recommend what to add, what to cut, and what to make better.

**Presentation**
- **Full cinematic presentation:** authored intros, cutscene cameras, letterboxing, camera moves for key story beats, polished transitions.
- **UI/HUD and menus at full AAA polish:** custom themed art, era-appropriate typography and iconography, animated transitions, subtle diegetic hints where possible. Subtitles remain a first-class feature.

**Audio**
- Direction is **ambience + SFX only** (city bustle, wind, footsteps by surface, cloth, dagger, doors, alerts, UI sounds), positional where sensible. No music. Do not plan music.

**Game feel**
- Cover game feel **thoroughly**: hit-stop, camera shake, view kick, footstep dust, landing impact, stealth-state cues (noise, light, detection), UI feedback, interaction prompts, haptic-style visual feedback.

**Scope on design**
- The owner is **open to suggestions on mechanics and design** that would improve the AAA feel. Put these in a separate clearly labelled section, with reasoning, and keep them distinct from presentation/technical work so the owner can accept or reject them. Existing known design decisions (fixed story, one ending, one kill route, 5 side quests, stealth first, one-on-one fights, dagger plus 4-slot tool belt, suspicion leading to guards leading to prison, prison escape) were deliberate; if you propose changing any of them, say explicitly which one and why.
- Also report **functional bugs, broken flows and fragile code** you encounter. Mark them separately.

## STEP 0: BEFORE YOU AUDIT

1. Read any project docs first: `CLAUDE.md`, `README*`, `docs/`, notes, TODO/changelog files, and `graphify-out/` if present (use the graphify knowledge graph to navigate before raw searching).
2. Read your memory notes for this project if available (they record design decisions, build status per milestone, and rules like authored hang spots).
3. Establish the **ground truth of the tech stack** yourself (renderer and version, any physics/audio libs, how code is organised, whether there is a build step, how assets are loaded). Do not assume. State what you found.

## STEP 1: EXHAUSTIVE AUDIT

Inspect every source file, shader/material definition, data file and asset in the repo. Build an inventory before judging. If you can run the game (use the built-in browser or preview tools), do so, take screenshots of every area and interior, and record real measurements. If you cannot run it, say so and mark the affected findings as "static analysis only".

Audit each area below. For every finding give: **what exists now, what is wrong or missing, evidence (file path and line, or screenshot), and the fix**.

### A. Rendering and visual fidelity
- Renderer setup: pixel ratio, antialiasing, tone mapping, colour space/output encoding, shadow type/resolution/cascades/bias, fog, sky, environment/reflection maps, render order, transparency handling.
- Lighting: light count and types, how mission mood could be authored per mission, fake bounce/ambient light, baked AO or lightmaps/vertex AO, light probes, sun shafts faked with geometry, emissive windows/lanterns, contact shadows.
- Materials and textures: are they flat colours? Texture resolution, tiling, UV usage, normal/roughness use, vertex-colour opportunities, trim sheets, texture atlases, wear/grime/edge-highlight tricks, colour palette discipline.
- Geometry: silhouette quality of architecture (cornices, arches, domes, balconies, awnings, wooden beams, uneven stone), prop quality, modular kit approach, repeated-object variety, bevels, scale and proportion consistency, level-of-detail.
- Sky, horizon, distant countryside backdrop, atmosphere/aerial perspective, haze, dust motes, heat shimmer faked cheaply.
- Water, cloth, foliage, flags and laundry: cheap vertex-shader wind/sway animation opportunities.
- Particle/VFX: dust, embers, smoke, torches, birds, footstep puffs. Check they are batched/instanced.
- Visual consistency: list every place where style, scale, palette, texel density or shading model is inconsistent.

### B. Style decision (you must make a recommendation)
Evaluate at least these options against (a) the AC/Prince of Persia reference, (b) the integrated-GPU 40 fps target, (c) the no-post-processing rule, (d) consistency across mixed-source assets, and (e) what the repo already does:
1. Soft painterly stylised (hand-painted textures, gradient ramps, soft light, limited palette).
2. Stylised toon/cel with banded lighting.
3. Semi-realistic PBR.
4. A hybrid you design (for example painterly textures plus ramp-lit materials plus vertex AO).

Output a clear verdict, a **palette specification** (hex values, per-mission variants), a **shading model specification**, and sample material recipes. Explain honestly how close the current look already is and what the smallest set of changes would be to reach the recommended style.

### C. Style-unification pipeline for mixed asset sources
Design a concrete, repeatable pipeline so assets from different sources end up looking like one game. Cover: unified palette/colour remapping, a shared gradient or atlas texture strategy, a single custom material/shader family, vertex-colour conventions, polycount and texel-density budgets, scale and pivot rules, naming and folder conventions, glTF export/optimisation steps (Draco/meshopt, KTX2), a review checklist to approve or reject any new asset, and what to do with models that cannot be made to fit. Include specific tools for restyling (Blender scripts, glTF-Transform, gltfpack, and so on) and how each step would run on this Windows machine.

### D. Characters, animation and first-person presence
- Current guard/NPC/animal rigs: skeleton or procedural, bone counts, skinning, clip list, state machine, blending, root motion, foot sliding, turn-in-place, head-look, idle variety, hit reactions, death, search/alert/chase transitions.
- Recommend the rig and clip plan: where Mixamo-style skinned animation fits, how to retarget onto the chosen character models, how to restyle the character meshes to match the art direction, expected clip list per character type, animation-mixer/state-machine architecture, LOD for animated meshes, and an instancing/GPU-skinning approach if there are several characters visible.
- Cost: bone count, draw calls and CPU skinning budget on integrated GPU.
- First-person hands and held items: model/animation plan for idle, walk, sprint, crouch, climb, hang, shimmy, vault, dagger attack/stab/block, each tool-belt item use, pick-up, interaction, landing, stunned/caught. Procedural layers: bob, sway, lag, breathing, recoil, FOV kick.
- Make clear what can be done cheaply procedurally versus what needs authored clips.

### E. Camera, movement and game feel
- First-person camera: FOV logic, bob, tilt/lean, near-plane clipping, collision, head-bob on stairs, climb and vault camera, landing impact, mouse smoothing/raw input, sensitivity and invert options, view-limit behaviour when hanging.
- Movement feel: acceleration curves, coyote time, jump buffering, ledge grab forgiveness, vault/mantle snap, step-up, slope handling, stuck/clipping scenarios.
- Juice inventory and plan: hit-stop, camera shake, view kick, dust/footstep particles per surface, impact flashes, damage/alert vignette (cheap, non-post-process, e.g. CSS or geometry overlay), stealth-state cues (visibility meter, noise rings, shadow/light-level indicator, detection indicators over guards), interaction prompts, feedback on success/fail.
- Input: keyboard/mouse bindings, remapping, pointer lock handling, focus/blur/pause handling.

### F. Cinematics and presentation
- Current intro/outro and any cutscenes. Plan an authored cinematic system: camera rails/splines, letterbox bars, timed subtitles, dialogue framing, skippable cutscenes, transitions between mission and cinematic, title sequence, mission cards, mission end/summary screens. Define the cutscene data format and tooling so cutscenes are cheap to author. List which story beats deserve cinematics.
- First-person cutscene approach (what the player sees while body is absent).

### G. UI/HUD/menus
- Inventory every screen and HUD element. Evaluate typography, layout, hierarchy, icons, animation, accessibility, responsiveness to window size, readability over bright scenes, controller/keyboard navigation, subtitles.
- Recommend a full themed design system: fonts (with licences), colour tokens that match the art direction, iconography approach (SVG sprite set), ornamental borders, button/hover/press animation, screen transitions, loading screen with tips/art, pause menu, settings menu (graphics tier, audio, controls, accessibility, subtitles size), map/journal/inventory screens, tool-belt wheel/bar design.
- Diegetic and semi-diegetic ideas that fit first-person stealth.

### H. Audio (ambience and SFX only)
- Current audio implementation (WebAudio, HTMLAudio, libraries, procedural?), mixing buses, positional audio, occlusion/muffling, reverb zones for interiors, surface-based footsteps, cloth/movement foley, dagger/combat, tools, doors, UI, alert stingers (SFX only, no music), ambience layers per area (bazaar, rooftops, palace, prison, courtyard, countryside edge) and per mission mood.
- Where to source or synthesise sounds with licence notes, loudness targets, compression format and loading strategy.

### I. World content and density
- Review all areas (the city's four areas, two interiors, the countryside backdrop, the prison, the palace). For each: composition, landmarks, readability for navigation (visual language for climbable versus not, guard sightlines, hide spots), scale consistency, art-direction gaps.
- Moderate-density plan: which props/NPCs/animals/ambient events each area needs and why (purpose for each), and what should be removed because it adds nothing. Treat every kept element as something to be made perfectly.
- Cheap life: instanced birds, flags, laundry, smoke, lanterns, pennants, shutters, carts, awnings; NPC routines that matter to stealth or story.

### J. Performance, scaling and loading
- Profile or statically estimate: draw calls, triangles, texture memory, shadow cost, overdraw, per-frame allocations (GC spikes), physics/raycast cost, AI update cost, DOM/UI cost, JS main-thread hotspots, asset sizes, load waterfall.
- Techniques to evaluate with specific recommendations: geometry/material merging, instancing, static batching, LODs, frustum/occlusion culling and portals, shadow cascade tuning or baked shadows, texture atlasing, KTX2/Basis, mesh compression, object pooling, spatial hashing, AI update budgeting/LOD, adaptive resolution scaling, worker/offscreen use, WebGL2 versus WebGPU readiness.
- Define the **quality tier table** (Low/Medium/High/Ultra, or your better design): exact settings for each (render scale, shadow resolution and distance, light count, draw distance, animated-NPC count, particle counts, texture size, MSAA, foliage/wind detail, reflection quality). The Low tier must hit about 40 fps on an integrated GPU. Include auto-detect logic (GPU string heuristics plus a live frame-time governor that steps tiers up/down) and a manual override.
- Load strategy: critical path for first interactive frame, what to defer, per-area streaming, loading screen, service worker/PWA caching strategy and versioning, build/bundling plan, compression settings, expected payload sizes.

### K. Code quality, architecture and bugs
- Module structure, global state, update-loop ordering, event system, save/load, data-driven versus hard-coded content, error handling, memory leaks (disposed geometries/textures/listeners), resize and visibility handling, input edge cases.
- Anything that would block or complicate the upgrades above (monolithic files, tight coupling). Recommend the minimum refactor needed to make the roadmap safe.
- Functional bugs and broken flows found in any milestone (prologue, M1, M2, M3 and beyond): list reproduction steps and likely cause.

### L. Design suggestions (separate, optional section)
Mechanics and design changes that would raise the AAA feel: stealth readability, guard behaviour clarity, mission structure and pacing, set-piece moments, tutorialisation, difficulty options, accessibility. For each: the problem, the proposal, the cost, and whether it conflicts with a fixed decision.

## STEP 2: DELIVERABLE

Write a single file: `F:\MEC\CC7\stealth-courtyard\AAA-ROADMAP.md`. Do not paste the whole report into chat; in chat give a short summary (top 10 findings and where the file is).

Structure it as:

1. **Executive summary:** where the game stands today (honest score out of 10 for: visuals, characters/animation, game feel, UI, audio, performance, presentation), and the 10 highest impact-per-effort moves.
2. **Tech stack and inventory** (what you found: files, systems, assets, sizes).
3. **Style bible:** the style verdict, palette spec, shading model, per-mission lighting recipes, asset-consistency pipeline and approval checklist.
4. **Findings by area A–K,** each with evidence, severity (Critical / High / Medium / Low) and the fix.
5. **Quality tier table** and auto-scaling design.
6. **Phased roadmap**, ordered by impact-per-effort. For each phase: goal, tasks, effort size (**S** under 2 hours, **M** about half a day, **L** 1–3 days, **XL** more), files to touch, dependencies, risk, how to verify (what to look at in the browser, what metric to confirm), and the expected visible improvement. Make Phase 1 a "quick wins that transform the look" phase. Be explicit about the order: foundations (build/assets/material system, tiering) before content, content before polish.
7. **Per-phase implementation prompts:** for each phase, a ready-to-paste prompt I can give a Claude instance to implement that phase safely (scope, constraints from this document, files, acceptance criteria, what not to touch).
8. **Asset shopping list:** every external asset or library recommended, with source URL, licence, what it is used for, and how it gets restyled to fit.
9. **Design suggestions** (section L), clearly separated and optional.
10. **Bugs and risks list.**
11. **Open questions** for the owner (only those that truly block a decision).

## RULES FOR YOUR ANALYSIS

- **Evidence over opinion.** Every claim cites a file path and line, a screenshot, or a measurement. If something is a guess, label it "assumption".
- **Be specific.** Not "improve lighting" but "replace the single directional light at `file:line` with a hemisphere plus warm key light at colour #…, intensity …, shadow map 2048 with these cascades, add vertex AO to the building kit by doing …".
- **Respect the budget.** Every recommendation must state its rough cost on an integrated GPU and which quality tier it belongs to.
- **Respect the constraints** above (first-person, no post-processing, ambience/SFX only, moderate density, fixed per-mission lighting, style consistency). If a constraint blocks the best solution, say so and offer the nearest compliant alternative.
- **Prefer reuse.** Prefer extending existing systems over rewriting. Recommend a rewrite only when you can show the existing approach cannot reach the goal.
- **Do not pad.** No generic game-dev advice. Every line must be about this repo.
- **Be honest about the current state.** If something is already good, say so and leave it alone. Do not invent problems.
- **Order matters.** The roadmap must be executable in sequence by someone who only reads that section.
- Treat the current Prologue and earlier milestones as needing to stay playable after every phase (no phase may leave the game broken); say how each phase stays shippable.
- Do not touch the story, one-ending rule or the fixed side-quest count unless you flag it explicitly in section L.

Begin with Step 0 and report your stack findings in one short paragraph before continuing the audit.
