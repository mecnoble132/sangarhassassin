// Which clip plays when (AAA-ROADMAP.md Phase 5): names in the UAL Standard pack
// (assets-src/characters/ual1.glb). The animator (src/anim/animator.js) measures each walking clip's own
// speed on the body it plays on, so nothing here needs tuning when a body or a clip changes.

const UAL = {
  idle: 'Idle_Loop',
  fightIdle: 'Sword_Idle',  // the standing base when fighting
  walk: 'Walk_Loop',
  jog: 'Jog_Fwd_Loop',
  sprint: 'Sprint_Loop',
  talk: 'Idle_Talking_Loop', // upper body only, over whatever the legs do
  hit: 'Hit_Chest',          // added on top
  death: 'Death01',          // scrubbed by the takedown timeline, not played
};

// Mixamo moves (mx_*, tools/retarget-mixamo.mjs) where they are better; ?clips=ual shows the UAL ones
const MIXAMO = {
  idle: 'mx_idle',
  fightIdle: 'mx_ss_idle',
  walk: 'mx_walk',
  jog: 'mx_run',
  talk: 'mx_argue',
  hit: 'mx_ss_impact',
  death: 'mx_ss_death_fwd',   // a takedown drops him forwards
};

/** Idles mixed in now and then while he stands (not fighting); none with ?clips=ual. */
export const IDLE_VARIANTS = useUalClips() ? [] : ['mx_look_around', 'mx_bored'];
function useUalClips() { return typeof location !== 'undefined' && new URLSearchParams(location.search).get('clips') === 'ual'; }
export const CLIPS = useUalClips() ? UAL : { ...UAL, ...MIXAMO };

/** Clips the hands' shapes are taken from (first frame): a fist round a shaft, and a loose fist. */
export const GRIPS = { r: 'Sword_Idle', l: 'Punch_Jab' };

/** Bones from here up take the upper-body layer. */
export const UPPER_ROOT = 'spine_01';

/** Hip height of the pack's mannequin: root and pelvis positions are scaled by (body / this). */
export const CLIP_HIP = 0.917;
