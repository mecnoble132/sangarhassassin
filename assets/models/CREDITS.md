# Third-party models

These files come from Poly Pizza and Quaternius and are used under the licences below. **The camel's licence
(CC-BY 3.0) requires credit in the game**: keep the camel line in the in-game credits when they are
added.

| File | Model | Author | Licence | Source |
|---|---|---|---|---|
| `camel.glb` | Camel (dromedary, static, 822 triangles) | Poly by Google | [CC-BY 3.0](https://creativecommons.org/licenses/by/3.0/) | https://poly.pizza/m/7XeLogrxLad |
| `ubc/Superhero_*_FullBody.gltf` (+ .bin, textures) | Universal Base Characters (heads only are used) | Quaternius | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | https://quaternius.itch.io/universal-base-characters |
| `bull.glb` | Bull (animated: Walk, Idle and more; 2,064 triangles) | Quaternius | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | https://poly.pizza/m/a8PIIYwF7r |

Credit line for the camel: "Camel by Poly by Google [CC-BY] via Poly Pizza".

Changes made in the game (src/animals.js): both are recoloured with the game's painted hide shader;
the bull is dressed as a white zebu (added hump, dewlap, painted horns, bead collar and bell, brow
band); the camel gets a fitted blanket with tassels and halter pom-poms.

`tools/build-bodies.mjs` also makes slimmer copies of the two bodies in `assets-src/characters/` (not shipped yet).

`assets-src/characters/ual1.glb` is Quaternius's Universal Animation Library, Standard version (CC0 1.0,
https://quaternius.itch.io/universal-animation-library), not shipped yet; add it to src/data/credits.js when it is.

The Universal Base Characters are used only for their heads (src/heads.js): cut at the neck, scaled
onto our own head shape, skin tinted per person, worn under our own turbans and scarves.
