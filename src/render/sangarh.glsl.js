// Sangarh Lit (AAA-ROADMAP.md section 3.3): one lighting model for every lit material, added to three's own
// shader chunks rather than as a new material. Imported once, through shading.js, before anything is drawn.
//
// One program for many materials. Every MeshStandardMaterial (except the far variant) compiles the same
// Sangarh code, and what a material uses of it is set by its own uniform values (sgOf in render/materials.js:
// sgLight, sgSkin, sgFlags, and the weathering's), never by a define or a patch of its own. So the wrap of
// cloth, the light through thin cloth, the wind, skin, the painted hides, weathering and the vertex bake cost
// no program each: a material with none of them draws with the same program as one with all of them, and
// only three's own differences (maps, vertex colours, skinning, sides, alpha test) still split programs.
// The rarer parts (weathering, the bake, the palette, thin cloth, skin) are compiled only into the programs that
// can use them: SG_WEATHER, SG_BAKE, SG_PALETTE, SG_THIN, SG_SKIN, set by PARTS in render/materials.js from what
// three splits programs by anyway. Keep them behind those: the GPU pays for both sides of a small `if`.
// (Before 12 Dec 2026 each of these was a define or a patch: 35 lit programs in the city, 49 in all.)
//
// Shadow tint. Where the sun doesn't reach (its shadow, or a face turned away), part of its strength comes
// back as the recipe's shadow colour: shade goes violet at dusk and blue at noon instead of grey. The sun's
// shadow factor is the one three already works out for directional light 0 (the only directional light is
// the sun), so this costs no extra texture read.
//
// Wrap (sgLight.x; cloth 0.25, leaves 0.3: wrapLight() below) lets the light wrap past the edge where a face
// turns from the sun, the soft fall-off of cloth.
//
// Translucency (sgLight.y; thin cloth: awnings, hanging silks and prints, thinCloth() below) lets the sun
// through from behind: seen from under an awning, its sunlit cloth glows in its own colour.
//
// Wind (sgLight.z; windCloth() below) moves a cloth's vertices in the vertex shader by their aSway weight
// (0 where it is tied, 1 at the free edge), from one shared clock. Cloth hung from a line (sgLight.z 2;
// hungCloth()) swings sideways instead, more the further below the line.
//
// Painted hide (the define SANGARH_HIDE; the animals, animals.js): darker towards the ground like soft contact shadow, with
// a faint light rim at grazing angles for short fur.
//
// Skin (sgSkin: wrap, scatter colour; skinShading in render/materials.js): light wraps a little past the
// terminator with a warm tint, so skin looks soft instead of plastic.
//
// Weathering (sgFlags.y, the courtyard ground's wet ring the define SANGARH_GROUND; weather() in render/materials.js): large-scale variation,
// rising damp, streaks under ledges, dust on upward faces.
//
// The vertex bake (sgFlags.x; bake.js useBake): contact and sky occlusion dim the ambient light, never the sun.
// Edge wear and variation (aBake z and w): a few centimetres under a box's exposed top edge, and all of a
// narrow top (sill, band, coping, beam), the surface goes toward pale dust and gets rougher: 4 cm and clearly on
// holds (authored hang edges), 2.5 cm and faintly elsewhere, so a pale lip reads as "you can hang here". The
// band is drawn from a distance the vertices carry (linear over a face, so any triangulation draws it the same)
// and filtered by its screen size, so it neither flickers far off nor vanishes. Each building takes a slightly
// different tone (brightness ±6%, warmth ±2%).
//
// Bolts of cloth (sgFlags.z; render/bolts.js): the dye, or which print of the array uPrints, from the vertices
// (aCloth), so all the thin cloth of a place is one mesh. In the thin cloth's program (SG_THIN).
//
// The palette (sgFlags.w; paletteMaterial in render/materials.js): plain colours in the vertices, with each
// one's roughness and metalness in aPal.
//
// Far. SANGARH_FAR marks the far version of a building or of the countryside (scenes/farshade.js): no maps,
// one roughness, detail painted on in the shader. It has a program of its own (none of the above), lit by the
// shadow tint and the grade as the near city is, so nothing changes but detail when a chunk swaps to its
// stand-in.
//
// Grade (after tone mapping, drawing to the canvas only): cool shadows and warm highlights, and at night the
// darks lose their colour towards blue-grey the way the eye does, while torchlit areas keep their warmth.
// This is what the old full-screen pass did, now done in each material.
//
// ?sangarh=old: the far buildings and countryside as Lambert, cloth without translucency or wind (as before).
import * as THREE from 'three';
import { variant, sgOf, sangarhCompile } from './materials.js';

const C = THREE.ShaderChunk;

export const SANGARH_OLD = typeof location !== 'undefined' && new URLSearchParams(location.search).get('sangarh') === 'old';

/** Shared values (plain objects, shared by every material like FOG.height). lighting.js sets them per frame. */
export const SANGARH = {
  shadowTint: { x: 0, y: 0, z: 0 },          // linear colour shadows lean to, times the sun's strength
  gradeShadow: { x: 0, y: 0, z: 0, w: 0 },   // rgb: tint of the darks (offset from 1); w: night (0–1)
  gradeHigh: { x: 0, y: 0, z: 0, w: 0 },     // rgb: tint of the highlights (offset from 1)
  wind: { x: 0, y: 1 },                      // x: the wind's clock (s); y: its strength (0 still air)
};

for (const lib of Object.values(THREE.ShaderLib)) {
  if (!lib.uniforms) continue;
  lib.uniforms.gradeShadow = { value: SANGARH.gradeShadow };
  lib.uniforms.gradeHigh = { value: SANGARH.gradeHigh };
  lib.uniforms.sangarhWind = { value: SANGARH.wind };
  if ('directionalLights' in lib.uniforms) lib.uniforms.sunShadowTint = { value: SANGARH.shadowTint };
}
/** The grade's uniforms, for a ShaderMaterial that should be graded like the rest (the sky). */
export function gradeUniforms() { return { gradeShadow: { value: SANGARH.gradeShadow }, gradeHigh: { value: SANGARH.gradeHigh } }; }

// every standard material hands its Sangarh values to the shared program (a patch of a material's own, like
// the far variant's, replaces this and so draws with a program of its own)
THREE.MeshStandardMaterial.prototype.onBeforeCompile = sangarhCompile;

// (dot + w) / (1 + w), as a scale and an offset worked out here once: a division per light on every pixel of
// the city cost 0.45 ms a frame
function setWrap(m, w) { const v = sgOf(m).sgLight.value; v.x = w / (1 + w); v.w = 1 / (1 + w); }

/** Soft light wrap for cloth (0.25) or leaves (0.3). Use the returned material (a shared one gets a variant). */
export function wrapLight(mat, w = 0.25) {
  return variant(mat, 'wrap ' + w.toFixed(3), (m) => {
    if (m.isMeshStandardMaterial) { setWrap(m, w); return; }
    // Lambert (the far city with ?sangarh=old): a define, as before
    m.defines = Object.assign(m.defines || {}, { SANGARH_WRAP: w.toFixed(3) });
    m.needsUpdate = true;
  });
}

/** Thin cloth hung in the light (awnings, laundry, silks): wrap and translucency. A standard material. */
export function thinCloth(mat, w = 0.25, through = 0.35) {
  if (SANGARH_OLD) return wrapLight(mat, w);
  return variant(mat, `thin ${w.toFixed(3)} ${through.toFixed(3)}`, (m) => {
    setWrap(m, w);
    sgOf(m).sgLight.value.y = through;
  });
}

/** Cloth that moves in the wind: its geometry needs an aSway attribute (0 tied … 1 free). */
export function windCloth(mat) {
  return variant(mat, 'wind', (m) => {
    sgOf(m).sgLight.value.z = 1;
    m.userData.movesVertices = true; // moves in the shader: no depth pre-pass (prepass.js)
  });
}

/** Cloth hung from a line or a pole, stirring sideways: aSway 0 at the line, about 1 at the foot. */
export function hungCloth(mat) {
  return variant(mat, 'hung', (m) => {
    sgOf(m).sgLight.value.z = 2;
    m.userData.movesVertices = true;
  });
}

function patch(name, find, replace) {
  const src = C[name];
  if (!src.includes(find)) throw new Error(`sangarh.glsl.js: ${name} has changed (three update?): "${find.slice(0, 60)}"`);
  C[name] = src.replace(find, replace);
}

// SANGARH_LIT: the shared Sangarh code (standard materials, not the far variant). Its uniforms are declared
// for both shaders (unused ones compile away); every material drawn with the program sets them all
// (sangarhCompile), so no material inherits another's values.
C.common = C.common + `
#if defined( STANDARD ) && ! defined( SANGARH_FAR )
#define SANGARH_LIT
uniform vec4 sgLight; // x and w the wrap (setWrap), y light through (thin cloth), z wind (0/1)
uniform vec4 sgSkin;  // x skin wrap (0: none), yzw the scattered light's colour
uniform vec4 sgFlags; // x the vertex bake, y weathering, z bolts of cloth, w the palette (0/1 each)
#ifdef SG_WEATHER
uniform sampler2D uGrime;
#endif
#ifdef SG_THIN
varying vec4 vCloth; // rgb the dye (square roots), w the print's layer (1: none)
#endif
uniform float uVar; uniform vec3 uTint2; uniform float uTintAmt;
uniform float uDamp; uniform float uDampH; uniform float uBaseY; uniform float uStreak; uniform float uTopY;
uniform float uDust; uniform vec3 uDustColor; uniform float uRoughVar; uniform vec2 uSeed; uniform vec3 uFountain;
varying vec3 vSgWPos; // world position and normal (weathering, the painted hide)
varying vec3 vSgWNrm;
#endif
`;

// the sun's shadow factor, kept from the directional-light loop; sunThru: the same read a little nearer the
// sun, for light coming through thin cloth (the cloth's own shadow is not a shadow on it)
C.lights_pars_begin = C.lights_pars_begin + `
uniform vec3 sunShadowTint;
float sunShadowFactor = 1.0;
float sunThru = 1.0;
`;
patch('lights_fragment_begin',
  'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;',
  `float dirShadow = ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;
		directLight.color *= dirShadow;
		#if UNROLLED_LOOP_INDEX == 0
		sunShadowFactor = dirShadow;
		#ifdef SG_THIN
		// 0.0017 of the shadow camera's 120 m depth: about 20 cm towards the sun, past the cloth itself
		if ( sgLight.y > 0.0 ) sunThru = ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias - 0.0017, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;
		#endif
		#endif`);
// shade colour into the ambient (irradiance), before it is applied; the light through thin cloth
patch('lights_fragment_end', 'RE_IndirectDiffuse( irradiance,', `#if NUM_DIR_LIGHTS > 0
		{
			float sunFacing = smoothstep( 0.0, 0.25, dot( geometryNormal, directionalLights[ 0 ].direction ) );
			float shade = 1.0 - sunShadowFactor * sunFacing;
			irradiance += shade * sunShadowTint * dot( directionalLights[ 0 ].color, vec3( 0.2126, 0.7152, 0.0722 ) ) * 0.12;
		}
		#ifdef SG_THIN
		// the face turned from the sun takes part of it through the cloth, tinted by the cloth's own colour
		if ( sgLight.y > 0.0 ) reflectedLight.directDiffuse += max( 0.0, - dot( geometryNormal, directionalLights[ 0 ].direction ) ) * sgLight.y
			* sunThru * directionalLights[ 0 ].color * BRDF_Lambert( material.diffuseContribution );
		#endif
	#endif
	#ifdef SG_BAKE
		irradiance *= bakeAmbient(); iblIrradiance *= bakeAmbient();
	#endif
	RE_IndirectDiffuse( irradiance,`);

// the vertex bake (bake.js): contact and sky occlusion dim the ambient light, never the sun
patch('lights_fragment_end', 'RE_IndirectSpecular( radiance,', `#ifdef SG_BAKE
		radiance *= mix( 1.0, bakeAmbient(), 0.7 );
	#endif
	RE_IndirectSpecular( radiance,`);
C.uv_pars_vertex = C.uv_pars_vertex + `
#ifdef SANGARH_LIT
#ifdef SG_BAKE
attribute vec4 aBake;
varying vec4 vBake;
#endif
#ifdef SG_PALETTE
attribute vec2 aPal;
varying vec2 vPal;
#endif
#ifdef SG_THIN
attribute vec4 aCloth;
#endif
attribute float aSway;
uniform vec2 sangarhWind;
#endif
`;
// a material without the bake reads none (an unbaked mesh's missing attribute could hold anything)
C.uv_vertex = C.uv_vertex + `
#ifdef SANGARH_LIT
#ifdef SG_BAKE
vBake = sgFlags.x > 0.5 ? aBake : vec4( 0.0, 0.0, 0.0, 1.0 );
#endif
#ifdef SG_PALETTE
vPal = sgFlags.w > 0.5 ? aPal : vec2( 1.0 );
#endif
#ifdef SG_THIN
vCloth = sgFlags.z > 0.5 ? aCloth : vec4( 1.0 );
#endif
#endif
`;
C.uv_pars_fragment = C.uv_pars_fragment + `
#ifdef SANGARH_LIT
#ifdef SG_PALETTE
varying vec2 vPal;
#endif
#if defined( SG_THIN ) && defined( USE_MAP )
uniform lowp sampler2DArray uPrints;
#endif
float bakeWear = 0.0; // how worn this point is (0–1), for the roughness after the colour
#ifdef SG_BAKE
varying vec4 vBake;
float bakeAmbient() { return ( 1.0 - 0.75 * vBake.x ) * ( 1.0 - 0.6 * vBake.y ); }
void bakeSurface( inout vec3 albedo ) {
	// w is stored as 255 minus (seed + 128 on a hold), so 255 (an open bake, or none) means neither
	float wv = 255.0 - floor( vBake.w * 255.0 + 0.5 );
	float hold = step( 127.5, wv );
	float seed = wv - 128.0 * hold;
	// the building's tone: brightness and a touch of warmth from its seed (0: none)
	float on = step( 0.5, seed );
	float tb = fract( seed * 0.6180340 + 0.13 ) - 0.5, tw = fract( seed * 0.3819660 + 0.71 ) - 0.5;
	albedo *= 1.0 + on * ( vec3( tb * 0.12 ) + vec3( 0.04, 0.0, -0.04 ) * tw );
	// the worn band: d metres below a worn edge (bake.js WEAR_RANGE), covered by this pixel's share of it
	float d = ( 1.0 - vBake.z ) * 2.55;
	float band = mix( 0.025, 0.04, hold );
	float cover = clamp( ( band - d ) / max( fwidth( d ), 1e-4 ) + 0.5, 0.0, 1.0 );
	bakeWear = cover * mix( 0.2, 0.62, hold );
	albedo = mix( albedo, vec3( 0.807, 0.716, 0.552 ), bakeWear ); // #E8DCC4 in linear light
}
#endif
#endif
`;

// weathering (render/materials.js weather): world-space variation, damp, streaks, dust; after the texture
// (the vertex half sits in worldpos_vertex, after skinning: shading.js replaces fog_vertex)
C.worldpos_vertex = C.worldpos_vertex + `
#ifdef SANGARH_LIT
{
	vec4 wpW = vec4( transformed, 1.0 );
	vec3 wnW = objectNormal;
	#ifdef USE_INSTANCING
		wpW = instanceMatrix * wpW;
		wnW = mat3( instanceMatrix ) * wnW;
	#endif
	wpW = modelMatrix * wpW;
	vSgWPos = wpW.xyz;
	vSgWNrm = normalize( mat3( modelMatrix ) * wnW );
}
#endif
`;
C.map_fragment = C.map_fragment + `
#ifdef SANGARH_LIT
	#if defined( SG_THIN ) && defined( USE_MAP )
	{
		float layer = floor( vCloth.w * 255.0 + 0.5 );
		vec3 print = texture( uPrints, vec3( vMapUv, min( layer, 254.0 ) ) ).rgb;
		diffuseColor.rgb = layer > 254.5 ? diffuseColor.rgb * vCloth.rgb * vCloth.rgb : print;
	}
	#endif
	float wBig = 0.5, wDust = 0.0, wWet = 0.0, wEdge = 0.0, wDamp = 0.0;
	#ifdef SG_WEATHER
	if ( sgFlags.y > 0.5 ) {
		vec3 wN = normalize( vSgWNrm );
		vec3 aN = abs( wN );
		vec2 gp = aN.y > 0.7 ? vSgWPos.xz : ( aN.x > aN.z ? vSgWPos.zy : vSgWPos.xy );
		vec4 gA = texture2D( uGrime, gp * 0.043 + uSeed );
		vec4 gB = texture2D( uGrime, gp * 0.157 + 0.37 + uSeed.yx );
		wBig = gA.r;
		float wMid = gB.b;
		diffuseColor.rgb *= 1.0 + ( wBig - 0.5 ) * 2.2 * uVar;
		diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * uTint2, smoothstep( 0.42, 0.75, wMid ) * uTintAmt );
		float wVert = 1.0 - smoothstep( 0.55, 0.8, aN.y );
		float dEdge = uDampH * ( 0.5 + 1.0 * gB.r );
		wDamp = ( 1.0 - smoothstep( dEdge * 0.5, dEdge, vSgWPos.y - uBaseY ) ) * uDamp * wVert;
		diffuseColor.rgb *= 1.0 - wDamp * 0.42;
		float wSt = texture2D( uGrime, vec2( gp.x * 0.37 + uSeed.x, vSgWPos.y * 0.03 ) ).g;
		float wTop = smoothstep( uTopY - 4.0 * ( 0.4 + gA.g ), uTopY, vSgWPos.y );
		float wStreak = smoothstep( 0.5, 0.78, wSt ) * wTop * uStreak * wVert;
		diffuseColor.rgb *= 1.0 - wStreak * 0.4;
		float wUp = smoothstep( 0.6, 0.95, wN.y );
		wDust = wUp * uDust * smoothstep( 0.3, 0.8, wMid + wBig * 0.4 );
		diffuseColor.rgb = mix( diffuseColor.rgb, uDustColor, wDust * 0.5 );
		#ifdef SANGARH_GROUND
		{
			float rc = length( vSgWPos.xz - uFountain.xy );
			wWet = ( 1.0 - smoothstep( uFountain.z, uFountain.z + 0.7 + 0.9 * gB.r, rc ) ) * step( uFountain.z - 0.25, rc );
			diffuseColor.rgb *= 1.0 - wWet * 0.38;
			float edgeD = max( abs( vSgWPos.x ), abs( vSgWPos.z ) );
			wEdge = smoothstep( 12.0, 15.0, edgeD + ( gA.r - 0.5 ) * 2.0 );
			diffuseColor.rgb = mix( diffuseColor.rgb, uDustColor, wEdge * 0.3 );
		}
		#endif
	}
	#endif
#endif
`;
// after the colour (texture, weathering, vertex colours): wear and tone; the painted hide's ground shade
C.color_fragment = C.color_fragment + `
#ifdef SANGARH_LIT
	#ifdef SG_BAKE
	bakeSurface( diffuseColor.rgb ); // an unbaked material's vBake changes nothing (uv_vertex)
	#endif
	#ifdef SANGARH_HIDE
	diffuseColor.rgb *= mix( 0.45, 1.0, smoothstep( 0.0, 0.7, vSgWPos.y ) );
	#endif
#endif
`;
// A plain colour has a level stand-in for its normal map (materials.js allMaps, normalScale 0): skip the tangent
// frame and the texture read for it. The frame is worked out where it is used instead of in normal_fragment_begin.
patch('normal_fragment_begin', '#if defined( USE_NORMALMAP_TANGENTSPACE ) ||', '#if ( defined( USE_NORMALMAP_TANGENTSPACE ) && ! defined( SANGARH_LIT ) ) ||');
C.normal_fragment_maps = `
#if defined( SANGARH_LIT ) && defined( USE_NORMALMAP_TANGENTSPACE )
	#ifdef SG_PALETTE
	if ( normalScale.x != 0.0 )
	#endif
	{
		mat3 tbnS = getTangentFrame( - vViewPosition, normal, vNormalMapUv );
		#ifdef DOUBLE_SIDED
			tbnS[0] *= faceDirection;
			tbnS[1] *= faceDirection;
		#endif
		vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
		#if defined( USE_PACKED_NORMALMAP )
			mapN = vec3( mapN.xy, sqrt( saturate( 1.0 - dot( mapN.xy, mapN.xy ) ) ) );
		#endif
		mapN.xy *= normalScale;
		normal = normalize( tbnS * mapN );
	}
#else
` + C.normal_fragment_maps + `
#endif
`;
// the weathered and the worn are rougher (the wet ring smoother)
C.roughnessmap_fragment = C.roughnessmap_fragment + `
#ifdef SANGARH_LIT
	roughnessFactor = mix( roughnessFactor, 1.0, bakeWear * 0.6 );
	#ifdef SG_WEATHER
	if ( sgFlags.y > 0.5 ) roughnessFactor = clamp( roughnessFactor + wDust * 0.12 + ( wBig - 0.5 ) * uRoughVar - wWet * 0.42 + wEdge * 0.06 + wDamp * 0.05, 0.16, 1.0 );
	#endif
	#ifdef SG_PALETTE
	roughnessFactor *= vPal.x;
	#endif
#endif
`;
// metalness from the roughness map's blue (as three reads a metalness map), so metal needs no second map;
// nothing changes for the rest, whose metalness is 0
C.metalnessmap_fragment = C.metalnessmap_fragment + `
#ifdef SANGARH_LIT
	#if defined( USE_ROUGHNESSMAP ) && ! defined( USE_METALNESSMAP )
		metalnessFactor *= texelRoughness.b;
	#endif
	#ifdef SG_PALETTE
	metalnessFactor *= vPal.y;
	#endif
#endif
`;
// the painted hide's rim: short fur catching the light at grazing angles
C.opaque_fragment = `
#if defined( SANGARH_LIT ) && defined( SANGARH_HIDE )
	{
		float rimK = pow( 1.0 - saturate( dot( normalize( normal ), normalize( vViewPosition ) ) ), 3.0 );
		outgoingLight += rimK * ( reflectedLight.indirectDiffuse * 1.4 + reflectedLight.directDiffuse * 0.35 );
	}
#endif
` + C.opaque_fragment;

// wind: a slow swell along the cloth and a quicker ripple across it, scaled by how free each vertex is
C.begin_vertex = C.begin_vertex + `
#ifdef SANGARH_LIT
if ( sgLight.z > 1.5 ) {
	// hung from a line: a gust that travels along the lane and swings the free end, lifting it a little
	float sw = aSway * sangarhWind.y, wt = sangarhWind.x;
	float swing = sin( wt * 1.7 + position.x * 0.45 + position.z * 0.9 ) + 0.35 * sin( wt * 3.6 + position.z * 2.3 + position.x * 1.7 );
	transformed.x += swing * 0.08 * sw;
	transformed.z += ( swing * 0.05 + sin( wt * 1.1 + position.x * 0.8 ) * 0.03 ) * sw;
	transformed.y += abs( swing ) * 0.025 * sw;
} else if ( sgLight.z > 0.5 ) {
	float sw = aSway * sangarhWind.y, wt = sangarhWind.x;
	transformed.y += ( sin( wt * 1.6 + position.x * 0.7 ) * 0.05 + sin( wt * 2.9 + position.x * 2.1 + position.z * 1.3 ) * 0.018 ) * sw;
	transformed.z += sin( wt * 1.3 + position.x * 0.5 ) * 0.02 * sw;
}
#endif
`;

// wrap: in the physical (standard: sgLight.x) and Lambert (the SANGARH_WRAP define) direct-light functions
const WRAP_NL = 'float dotNL = saturate( dot( geometryNormal, directLight.direction ) );';
const WRAPPED = `#if defined( SANGARH_LIT )
		float dotNL = saturate( dot( geometryNormal, directLight.direction ) * sgLight.w + sgLight.x ); // setWrap
	#elif defined( SANGARH_WRAP )
		float dotNL = saturate( ( dot( geometryNormal, directLight.direction ) + SANGARH_WRAP ) / ( 1.0 + SANGARH_WRAP ) );
	#else
		float dotNL = saturate( dot( geometryNormal, directLight.direction ) );
	#endif`;
for (const [name, fn] of [['lights_physical_pars_fragment', 'void RE_Direct_Physical('], ['lights_lambert_pars_fragment', 'void RE_Direct_Lambert(']]) {
  const src = C[name], at = src.indexOf(fn), nl = src.indexOf(WRAP_NL, at);
  if (at < 0 || nl < 0) throw new Error(`sangarh.glsl.js: ${name} has changed (three update?)`);
  C[name] = src.slice(0, nl) + WRAPPED + src.slice(nl + WRAP_NL.length);
}
// skin: the light wrapped a little further, the difference added back in the scatter colour
{
  const src = C.lights_physical_pars_fragment, at = src.indexOf('void RE_Direct_Physical(');
  const find = 'vec3 irradiance = dotNL * directLight.color;', i = src.indexOf(find, at);
  if (at < 0 || i < 0) throw new Error('sangarh.glsl.js: lights_physical_pars_fragment has changed (three update?)');
  C.lights_physical_pars_fragment = src.slice(0, i + find.length) + `
	#ifdef SG_SKIN
	if ( sgSkin.x > 0.0 ) {
		float wrapNL = saturate( ( dot( geometryNormal, directLight.direction ) + sgSkin.x ) / ( 1.0 + sgSkin.x ) );
		reflectedLight.directDiffuse += ( wrapNL - dotNL ) * directLight.color * sgSkin.yzw * BRDF_Lambert( material.diffuseColor );
	}
	#endif` + src.slice(i + find.length);
}

// the grade's uniforms sit with three's tone-mapping functions, which every shader drawn to the canvas has.
// The scene fog is mixed in here too, in linear light before tone mapping (shading.js); a material with its own
// fog (scenes/farshade.js) defines CUSTOM_FOG and mixes it in itself.
C.tonemapping_pars_fragment = C.tonemapping_pars_fragment + `
uniform vec4 gradeShadow;
uniform vec4 gradeHigh;
`;
C.tonemapping_fragment = /* glsl */`
#if defined( USE_FOG ) && ! defined( CUSTOM_FOG )
  gl_FragColor.rgb = mix( gl_FragColor.rgb, linearFogColor(), sceneFogFactor() );
#endif
#if defined( TONE_MAPPING )
  gl_FragColor.rgb = toneMapping( gl_FragColor.rgb );
  {
    vec3 c = gl_FragColor.rgb;
    float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
    float lp = pow( max( l, 0.0 ), 0.4545 ); // as the eye sees it (thresholds below are on this scale)
    c *= mix( vec3( 1.0 ) + gradeShadow.rgb, vec3( 1.0 ) + gradeHigh.rgb, smoothstep( 0.2, 0.8, lp ) );
    // bright colours lose a little saturation, as film (and the old ACES curve) does: lit sandstone at dusk
    // reads warm, not neon
    c = mix( c, vec3( dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ) ), 0.22 * smoothstep( 0.3, 0.85, lp ) );
    float dark = ( 1.0 - smoothstep( 0.03, 0.3, lp ) ) * gradeShadow.w;
    gl_FragColor.rgb = mix( c, vec3( l ) * vec3( 0.58, 0.79, 1.63 ), dark * 0.6 );
  }
#endif
`;
