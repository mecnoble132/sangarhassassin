# Graph Report - stealth-courtyard  (2026-12-09)

## Corpus Check
- 402 files · ~232,956 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 9 file(s) not represented in the graph (top: .glb 2, .bin 2, .gltf 2)

## Summary
- 1600 nodes · 4051 edges · 74 communities (49 shown, 25 thin omitted)
- Extraction: 94% EXTRACTED · 6% INFERRED · 0% AMBIGUOUS · INFERRED: 253 edges (avg confidence: 0.84)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- clamp() / utils.js / textures.js
- Npc / M1Tail / m1.js
- world.js / buildWorld() / courtyard.js
- PrisonScene / .build() / CollisionWorld
- Player / lerp() / angleDiff()
- AudioEngine / .tone() / .burst()
- Greybox / Chunk / .block()
- hands.js / .constructor() / .update()
- animals.js / matFromSet() / figures.js
- bazaar.js / buildBazaar() / bazaar-props.js
- city.js / ref_three / mulberry32()
- memory.js / MemoryReel / CityIntro
- Board / src/board.js / BoardView
- guard.js / .build() / combat.js
- Prologue / .buildActors() / .setup()
- Combat / .update() / .onThrust()
- ToolBelt / ._emit() / BeltHud
- main.js / enterGame() / useFallback()
- Campaign / ._advance() / ._log()
- Rooftop Shade Full Story  / M3 The Servant's Thread / S5 My Father's Chisel
- prologue.js / dressing.js / palace.js
- Game / .wire() / .build()
- Guard / .update() / .fightAnim()
- BazaarAlarm / .setup() / .reset()
- Interactions / interact.js / .add()
- Courtyard at Dusk README / Stylised heads from Quate / Stage 0 test courtyard
- PalaceScene / .build() / .buildCourt()
- handmesh.js / sculptpack.js / buildHandAssets()
- sculpt() / Ell / headShape()
- box() / xf() / palace-approach.js
- Pass / EffectComposer.js / UnrealBloomPass.js
- FullScreenQuad / UnrealBloomPass / OutputPass
- Rooftop Shade Build Plan / Fortress Assassin Game Pl / Stage 1 Game skeleton
- DialoguePlayer / ._finish() / ._nextLine()
- BazaarGuards / .update() / .down()
- heads.js / faceFor() / cutHead()
- lighting.js / .constructor() / .setTime()
- Objectives / .bindCampaign() / .complete()
- EffectComposer / ShaderPass.js / ShaderPass
- BufferGeometryUtils.js / deinterleaveAttribute() / computeMikkTSpaceTangents
- UI / .simulate() / .onBoardClosed()
- lab.js / EYES / EYE_R
- BazaarUnrest / .update() / .reset()
- NavGrid / .findPath() / collision.js
- prison.js / loft.js / addEyeBand()
- serve.py / devserver.py / NoCache
- headmesh.js / sdfmesh.js / buildGuardHead()
- .update() / .update() / LoftScene
- bazaar-guards.js / bazaar-alarm.js / bazaar-unrest.js
- M7 The Moon Chamber / M6 The Weighing Feast / Wazir Haidar Jalal
- src/dialogue.js / Subtitles / data/dialogue.js
- CitySound / city-sound.js / .around()
- GTAOPass / .constructor() / .render()
- Pass.js / OutputPass.js / RenderPass.js
- Stage 4 Stealth and peopl / City scene (scenes/city.j / Combat rules (one-on-one)
- campaign.js / campaign-data.js / slotLabel()
- Lighting / .buildComposer() / .applyQuality()
- game.js / quality.js / audio.js
- ObjectiveHud / src/objectives.js / ._nextBanner()
- GTAOPass.js / GTAOShader.js / PoissonDenoiseShader.js
- .buildStory() / SaveStore / .autosave()
- GameScene / .lightLevel() / .build()
- SimplexNoise / ._generateNoise() / .noise()
- Step-well prison scene an / Stage 3 Movement for roof / Hang and ledge shimmy (au
- night-lamps.js / makeFlame() / addLamp()
- Stage 5 Locations / Bazaar (cloth lane, chowk / Bazaar guards (suspicion,
- Stage 2 Story systems / 4-slot tool belt / Inventory rules
- Reflector / Reflector.js / .getReflectionCamera()
- CourseScene / .update() / .dist()
- RoundedBoxGeometry.js / RoundedBoxGeometry / getUv()
- NoteView / .readNote() / .close()
- SkinnedHand / poseHand() / makeHandBones()
- save.js / defaultStorage() / memoryStorage()

## God Nodes (most connected - your core abstractions)
1. `clamp()` - 62 edges
2. `AudioEngine` - 57 edges
3. `Player` - 49 edges
4. `mulberry32()` - 48 edges
5. `box()` - 48 edges
6. `PrisonScene` - 47 edges
7. `lerp()` - 46 edges
8. `Guard` - 44 edges
9. `smoothstep()` - 43 edges
10. `Rooftop Shade Full Story Script` - 38 edges

## Surprising Connections (you probably didn't know these)
- `Four time slots per day` --semantically_similar_to--> `3 days x 4 time slots`  [INFERRED] [semantically similar]
  Fortress Assassin Game Plan.pdf → STORY.md
- `Version 1 and 7-stage build order` --semantically_similar_to--> `Stage 6 Missions in story order`  [INFERRED] [semantically similar]
  Fortress Assassin Game Plan.pdf → PLAN.md
- `Open questions` --conceptually_related_to--> `Rooftop Shade Build Plan`  [INFERRED]
  Fortress Assassin Game Plan.pdf → PLAN.md
- `Three kill routes (poison, rooftop shot, secret passage)` --conceptually_related_to--> `Secret passage`  [INFERRED]
  Fortress Assassin Game Plan.pdf → STORY.md
- `Universal Base Characters (Quaternius, CC0)` --references--> `Stylised heads from Quaternius UBC`  [INFERRED]
  assets/models/CREDITS.md → PLAN.md

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Stage 2 story systems** — plan_campaign_state, plan_dialogue_system, plan_journal_board, plan_interact_objectives, plan_tool_belt [INFERRED 0.85]
- **Stage 3 movement moves** — plan_gap_jumps, plan_ledge_shimmy, plan_shaft_climb, plan_swimming [INFERRED 0.85]
- **Third-party models** — assets_models_credits_camel, assets_models_credits_ubc, assets_models_credits_bull [INFERRED 0.85]

## Communities (74 total, 25 thin omitted)

### Community 0 - "clamp() / utils.js / textures.js"
Cohesion: 0.10
Nodes (48): CITY, GATES, houseMat(), CENTER, Countryside, distPoly(), distRect(), FLOOR (+40 more)

### Community 1 - "Npc / M1Tail / m1.js"
Cohesion: 0.05
Nodes (17): Npc, BAZAAR, ARGUE, CAPTAIN, CAPTAIN_KIT, EXIT, FAR, M1Tail (+9 more)

### Community 2 - "world.js / buildWorld() / courtyard.js"
Cohesion: 0.06
Nodes (34): Campfire, _sz, Effects, NOISE_GLSL, ParticleSet, WATER_SHADER, mergeStatic(), bladeGeometry() (+26 more)

### Community 3 - "PrisonScene / .build() / CollisionWorld"
Cohesion: 0.06
Nodes (3): CollisionWorld, lerpN(), PrisonScene

### Community 4 - "Player / lerp() / angleDiff()"
Cohesion: 0.09
Nodes (15): _e, NO_NAV, _q, _q2, _aim, _aim2, BREATH_TIME, _hp (+7 more)

### Community 6 - "Greybox / Chunk / .block()"
Cohesion: 0.10
Nodes (9): timeForPart(), TIMES, Chunk, ChunkManager, Greybox, greyboxMaterials(), CityScene, ROOFS (+1 more)

### Community 7 - "hands.js / .constructor() / .update()"
Cohesion: 0.06
Nodes (38): Arm, AX, AY, AZ, BASE_Q, blendPose(), _bm, _bodyQ (+30 more)

### Community 8 - "animals.js / matFromSet() / figures.js"
Cohesion: 0.12
Nodes (39): add(), cache, camelBend(), camelFromModel(), _d, drape(), ell(), fringe() (+31 more)

### Community 9 - "bazaar.js / buildBazaar() / bazaar-props.js"
Cohesion: 0.12
Nodes (39): addTownsfolk(), bazaarMats(), buildBazaar(), col(), FOLK, handcart(), MAN, neem() (+31 more)

### Community 10 - "city.js / ref_three / mulberry32()"
Cohesion: 0.11
Nodes (31): DETAIL_IN, DETAIL_OUT, FAR_MATS, farMat(), HAZE, setFarHaze(), tintFar(), WALL (+23 more)

### Community 11 - "memory.js / MemoryReel / CityIntro"
Cohesion: 0.12
Nodes (13): along(), archPath(), child(), kneelingMan(), limb(), makeGrain(), MemoryReel, roofline() (+5 more)

### Community 12 - "Board / src/board.js / BoardView"
Cohesion: 0.10
Nodes (8): Board, boardCondition(), BoardView, esc(), kindName(), BOARD_SIZE, PINS, THREADS

### Community 13 - "guard.js / .build() / combat.js"
Cohesion: 0.08
Nodes (25): COMBAT_SCENES, GANG_GAP, _v, _ax, _ay, _az, FIGHT, group() (+17 more)

### Community 16 - "ToolBelt / ._emit() / BeltHud"
Cohesion: 0.11
Nodes (4): BELT_SLOTS, TOOLS, BeltHud, ToolBelt

### Community 17 - "main.js / enterGame() / useFallback()"
Cohesion: 0.08
Nodes (7): AUTOSTART, canvas, enterGame(), game, goBtn, params, useFallback()

### Community 19 - "Rooftop Shade Full Story  / M3 The Servant's Thread / S5 My Father's Chisel"
Cohesion: 0.16
Nodes (25): Azar (the Shade), Daud (Azar's father), Rooftop Shade Full Story Script, Ustad Firoz, Story flags summary, Hall of Echoes, Hamid, The Ink Hand (+17 more)

### Community 20 - "prologue.js / dressing.js / palace.js"
Cohesion: 0.23
Nodes (21): teaStall(), bar(), charpai(), hay(), hitchRail(), matka(), placer(), ridgeTent() (+13 more)

### Community 24 - "Interactions / interact.js / .add()"
Cohesion: 0.15
Nodes (6): escapeHtml(), facingAngle(), flatDist(), Interactions, lowerFirst(), view()

### Community 25 - "Courtyard at Dusk README / Stylised heads from Quate / Stage 0 test courtyard"
Cohesion: 0.12
Nodes (20): Bull model (Quaternius, CC0), Camel model (Poly by Google, CC-BY 3.0), Third-party models credits, Poly Pizza source, Universal Base Characters (Quaternius, CC0), game.js engine and scene switcher, Npc people system (people.js), Prologue playable build (+12 more)

### Community 27 - "handmesh.js / sculptpack.js / buildHandAssets()"
Cohesion: 0.19
Nodes (16): buildHandAssets(), buildNail(), cache, colourFn(), distPoly(), FINGERS, lerp3(), PALM_LINES (+8 more)

### Community 28 - "sculpt() / Ell / headShape()"
Cohesion: 0.20
Nodes (11): sculpt(), Band, headShape(), turbanShape(), veilShape(), Ell, RBox, Seg (+3 more)

### Community 29 - "box() / xf() / palace-approach.js"
Cohesion: 0.30
Nodes (16): buildClimbQuarter(), climbFace(), climbHouse(), hold(), laundry(), STOREY, winAbove(), bastion() (+8 more)

### Community 30 - "Pass / EffectComposer.js / UnrealBloomPass.js"
Cohesion: 0.16
Nodes (5): ClearMaskPass, MaskPass, Pass, CopyShader, LuminosityHighPassShader

### Community 31 - "FullScreenQuad / UnrealBloomPass / OutputPass"
Cohesion: 0.15
Nodes (3): OutputPass, FullScreenQuad, UnrealBloomPass

### Community 32 - "Rooftop Shade Build Plan / Fortress Assassin Game Pl / Stage 1 Game skeleton"
Cohesion: 0.15
Nodes (17): Version 1 and 7-stage build order, Concept: first-person browser stealth, kill the king, Fortress Assassin Game Plan (original pitch), Three kill routes (poison, rooftop shot, secret passage), Open questions, Pressure: suspicion and city reactions, Four time slots per day, Visuals and technology expectations (+9 more)

### Community 35 - "heads.js / faceFor() / cutHead()"
Cohesion: 0.21
Nodes (16): beardFrom(), cutHead(), extract(), faceFor(), faces, FILES, loadHeads(), moustache() (+8 more)

### Community 36 - "lighting.js / .constructor() / .setTime()"
Cohesion: 0.15
Nodes (10): buildEnvironment(), _cam, createSky(), DEPTH_ONLY, FinalShader, HANDS_LAYER, HandsPass, OCCLUDER_LAYER (+2 more)

### Community 39 - "BufferGeometryUtils.js / deinterleaveAttribute() / computeMikkTSpaceTangents"
Cohesion: 0.15
Nodes (9): computeMikkTSpaceTangents(), computeMorphedAttributes(), deepCloneAttribute(), deinterleaveAttribute(), deinterleaveGeometry(), mergeAttributes(), mergeGeometries(), mergeVertices() (+1 more)

### Community 41 - "lab.js / EYES / EYE_R"
Cohesion: 0.12
Nodes (14): EYE_R, EYES, camera, controls, hands, info, nails, P (+6 more)

### Community 43 - "NavGrid / .findPath() / collision.js"
Cohesion: 0.26
Nodes (3): Heap, levelNav(), NavGrid

### Community 44 - "prison.js / loft.js / addEyeBand()"
Cohesion: 0.14
Nodes (13): addEyeBand(), OUTFITS, FIROZ_DOOR, FIROZ_HOME, BELOW_NICHE, COURT_BEAT, FIROZ_SIT, _hand (+5 more)

### Community 45 - "serve.py / devserver.py / NoCache"
Cohesion: 0.18
Nodes (5): NoCache, Server, run.sh script, NoCache, Server

### Community 46 - "headmesh.js / sdfmesh.js / buildGuardHead()"
Cohesion: 0.29
Nodes (11): beardAt(), buildGuardHead(), cleanFace(), eyeTexture(), headColour(), OffscreenCanvasOr(), rayToSurface(), clampMag() (+3 more)

### Community 48 - "bazaar-guards.js / bazaar-alarm.js / bazaar-unrest.js"
Cohesion: 0.14
Nodes (11): POSTS, RESERVE_KIT, SPAWNS, WAVES, KIT, ROOF_BEATS, ROOF_KIT, ROUTES (+3 more)

### Community 49 - "M7 The Moon Chamber / M6 The Weighing Feast / Wazir Haidar Jalal"
Cohesion: 0.16
Nodes (14): Bibi Zubaida, Chotu, The Double, Ending Dawn Over Sangarh, Badshah Daulat Shah, M6 The Weighing Feast, M7 The Moon Chamber, S1 Rooftop Eyes (+6 more)

### Community 50 - "src/dialogue.js / Subtitles / data/dialogue.js"
Cohesion: 0.19
Nodes (6): CONVERSATIONS, NOTES, SPEAKERS, conditionHolds(), readingTime(), Subtitles

### Community 51 - "CitySound / city-sound.js / .around()"
Cohesion: 0.17
Nodes (5): CAMP_TALK, CitySound, FIRE, GATE, _v

### Community 53 - "Pass.js / OutputPass.js / RenderPass.js"
Cohesion: 0.17
Nodes (5): _camera, FullscreenTriangleGeometry, _geometry, RenderPass, OutputShader

### Community 54 - "Stage 4 Stealth and peopl / City scene (scenes/city.j / Combat rules (one-on-one)"
Cohesion: 0.18
Nodes (12): Alarm drums and reserves (combat overhaul), District chunks with far stand-ins, City scene (scenes/city.js), Combat rules (one-on-one), Countryside backdrop, Getting caught flow (section 8), Built-in graphics budget (Low/Medium default), Capture heat (cancelled) (+4 more)

### Community 55 - "campaign.js / campaign-data.js / slotLabel()"
Cohesion: 0.26
Nodes (8): CAMPAIGN_VERSION, CALENDAR, FLAGS, MAIN_MISSIONS, PART_NAMES, SIDE_QUESTS, slotIndexOf(), slotLabel()

### Community 57 - "game.js / quality.js / audio.js"
Cohesion: 0.27
Nodes (4): SCENES, loadQualityName(), QUALITY, saveQualityName()

### Community 59 - "GTAOPass.js / GTAOShader.js / PoissonDenoiseShader.js"
Cohesion: 0.33
Nodes (8): generateMagicSquare(), generateMagicSquareNoise(), GTAOBlendShader, GTAODepthShader, GTAOShader, generateDenoiseSamples(), generatePdSamplePointInitializer(), PoissonDenoiseShader

### Community 63 - "Step-well prison scene an / Stage 3 Movement for roof / Hang and ledge shimmy (au"
Cohesion: 0.39
Nodes (8): Dyers' quarter and yard, Firoz leading, tow, haul (M2), Gap jumps, Hang and ledge shimmy (authored hang spots only), Shaft climbing (brace), Stage 3 Movement for rooftops and water, Step-well prison scene and escape route, Swimming with breath meter

### Community 64 - "night-lamps.js / makeFlame() / addLamp()"
Cohesion: 0.57
Nodes (7): makeFlame(), addLamp(), bazaarLamps(), quarterLamps(), setNightLamps(), V3(), wallTorch()

### Community 65 - "Stage 5 Locations / Bazaar (cloth lane, chowk / Bazaar guards (suspicion,"
Cohesion: 0.29
Nodes (7): Bazaar (cloth lane, chowk, tea stall), Bazaar guards (suspicion, chase, takedowns), M1 tail and eavesdrop (M1Tail), Palace approach and interior (M3 piece 1), Roof lookout guards, Servant disguise system, Stage 5 Locations

### Community 66 - "Stage 2 Story systems / 4-slot tool belt / Inventory rules"
Cohesion: 0.33
Nodes (7): Campaign state and save (campaign.js, save.js), Dialogue and subtitles system, Interaction prompts and objectives, Inventory rules, Journal board (board.js), Stage 2 Story systems, 4-slot tool belt

### Community 70 - "RoundedBoxGeometry.js / RoundedBoxGeometry / getUv()"
Cohesion: 0.40
Nodes (3): getUv(), RoundedBoxGeometry, _tempNormal

### Community 72 - "SkinnedHand / poseHand() / makeHandBones()"
Cohesion: 0.50
Nodes (3): makeHandBones(), poseHand(), SkinnedHand

### Community 73 - "save.js / defaultStorage() / memoryStorage()"
Cohesion: 0.67
Nodes (3): defaultStorage(), memoryStorage(), SAVE_KEY

## Knowledge Gaps
- **25 isolated node(s):** `Fixed decisions table`, `Stage 7 Detail and performance pass`, `Vertical slice (Prologue + hideout + M1)`, `Work board`, `Interior scenes behind fades` (+20 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 389 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **25 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `AudioEngine` connect `AudioEngine / .tone() / .burst()` to `game.js / quality.js / audio.js`, `Game / .wire() / .build()`?**
  _High betweenness centrality (0.072) - this node is a cross-community bridge._
- **What connects `Fixed decisions table`, `Stage 7 Detail and performance pass`, `Vertical slice (Prologue + hideout + M1)` to the rest of the system?**
  _25 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `clamp() / utils.js / textures.js` be split into smaller, more focused modules?**
  _Cohesion score 0.10221327967806841 - nodes in this community are weakly interconnected._
- **Why does `clamp()` connect `clamp() / utils.js / textures.js` to `Npc / M1Tail / m1.js`, `Player / lerp() / angleDiff()`, `Greybox / Chunk / .block()`, `hands.js / .constructor() / .update()`, `city.js / ref_three / mulberry32()`, `memory.js / MemoryReel / CityIntro`, `guard.js / .build() / combat.js`, `headmesh.js / sdfmesh.js / buildGuardHead()`, `Combat / .update() / .onThrust()`, `Prologue / .buildActors() / .setup()`, `prologue.js / dressing.js / palace.js`, `Guard / .update() / .fightAnim()`, `game.js / quality.js / audio.js`, `handmesh.js / sculptpack.js / buildHandAssets()`, `sculpt() / Ell / headShape()`, `GameScene / .lightLevel() / .build()`?**
  _High betweenness centrality (0.064) - this node is a cross-community bridge._
- **Should `Npc / M1Tail / m1.js` be split into smaller, more focused modules?**
  _Cohesion score 0.05314685314685315 - nodes in this community are weakly interconnected._
- **Why does `Combat` connect `Combat / .update() / .onThrust()` to `UI / .simulate() / .onBoardClosed()`, `game.js / quality.js / audio.js`, `Game / .wire() / .build()`, `guard.js / .build() / combat.js`?**
  _High betweenness centrality (0.049) - this node is a cross-community bridge._
- **Should `world.js / buildWorld() / courtyard.js` be split into smaller, more focused modules?**
  _Cohesion score 0.0597567424643046 - nodes in this community are weakly interconnected._