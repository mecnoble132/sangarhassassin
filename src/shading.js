// Changes to three's shader chunks shared by every material in the game (AAA-ROADMAP.md section 3.3).
// Imported once, before anything is drawn (game.js); a chunk changed here changes every material that
// includes it, so the game needs no per-material patch for these.
//
// Fog before tone mapping. three mixes the fog in after tone mapping and the conversion to the screen's
// colours, which only looks right when the frame is tone mapped as a whole afterwards (the old full-screen
// pass did that). The game now draws straight to the canvas (lighting.js), so the fog is mixed in while the
// colour is still linear light, and tone mapped with the rest: fog, sky and walls go through the same curve.
//
// Height fog (AAA-ROADMAP.md A3): the fog thins above a base height, so lanes keep a soft haze while roof
// lines and towers stay crisp. FOG.height = (base height in m, thinning per metre above it); the active
// scene's lighting sets it every frame (lighting.js).
import * as THREE from 'three';
import './render/sangarh.glsl.js'; // Sangarh Lit: patches three's chunks when imported

const C = THREE.ShaderChunk;

/** Shared by every material: one object, so changing it changes them all. */
export const FOG = { height: { x: 0, y: 0 } };

// every built-in shader with fog gets the uniform. A plain {x, y} object is shared, not copied, when three
// copies a shader's uniforms for a material, so FOG.height reaches every material that has fog.
for (const lib of Object.values(THREE.ShaderLib)) {
  if (lib.uniforms && 'fogDensity' in lib.uniforms) lib.uniforms.fogHeight = { value: FOG.height };
}

C.fog_pars_vertex = /* glsl */`
#ifdef USE_FOG
  varying float vFogDepth;
  varying float vFogWorldY;
#endif
`;
C.fog_vertex = /* glsl */`
#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  // world height from the view-space position (works with instancing, skinning and sprites alike)
  vFogWorldY = ( ( mvPosition.xyz - viewMatrix[ 3 ].xyz ) * mat3( viewMatrix ) ).y;
#endif
`;

C.fog_pars_fragment = /* glsl */`
#ifdef USE_FOG
  uniform vec3 fogColor;
  uniform vec2 fogHeight;
  varying float vFogDepth;
  varying float vFogWorldY;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
  // three hands the fog colour over in the output's colour space: sRGB when drawing to the canvas, linear
  // into a render target (a reflection). Mixing happens in linear light, so undo the sRGB step when needed.
  vec3 linearFogColor() {
    return linearToOutputTexel( vec4( 0.5 ) ).r > 0.6 ? sRGBTransferEOTF( vec4( fogColor, 1.0 ) ).rgb : fogColor;
  }
  float fogThinning() { return exp( - max( 0.0, vFogWorldY - fogHeight.x ) * fogHeight.y ); }
  float sceneFogFactor() {
    #ifdef FOG_EXP2
      return ( 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth ) ) * fogThinning();
    #else
      return smoothstep( fogNear, fogFar, vFogDepth ) * fogThinning();
    #endif
  }
#endif
`;

// the fog is applied in tonemapping_fragment (render/sangarh.glsl.js), which every built-in material includes
C.fog_fragment = '';

// A material with its own fog (scenes/farshade.js) defines CUSTOM_FOG and mixes it in itself.

// ---------------------------------------------------------------- Sangarh Lit: render/sangarh.glsl.js
// Shadow tint, wrap, translucency, wind, the vertex bake's ambient, the far variant and the grade live there.
export { SANGARH, SANGARH_OLD, gradeUniforms, wrapLight, thinCloth, windCloth, hungCloth } from './render/sangarh.glsl.js';

// ---------------------------------------------------------------- skinning: only the bones a vertex uses
// three fetches four bone matrices for every skinned vertex (16 texel reads), whatever the weights. A person's
// clothes, leather and skin are rigid (rigidskin.js: each vertex follows one joint with weight 1), so three of
// those four reads are wasted on every vertex of every person: about 1.7 ms a frame in the bazaar on the
// HD 4600. A bone whose weight is zero is skipped (its matrix stays zero and adds nothing, as it added zero
// before), so blended meshes (hands, heads, animals) come out exactly as they did.
C.skinbase_vertex = /* glsl */`
#ifdef USE_SKINNING
  mat4 boneMatX = getBoneMatrix( skinIndex.x );
  mat4 boneMatY = mat4( 0.0 );
  mat4 boneMatZ = mat4( 0.0 );
  mat4 boneMatW = mat4( 0.0 );
  if ( skinWeight.y != 0.0 ) boneMatY = getBoneMatrix( skinIndex.y );
  if ( skinWeight.z != 0.0 ) boneMatZ = getBoneMatrix( skinIndex.z );
  if ( skinWeight.w != 0.0 ) boneMatW = getBoneMatrix( skinIndex.w );
#endif
`;
