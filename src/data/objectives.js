// Mission goals and steps for Rooftop Shade, from STORY.md. Change the story there first.
// Steps are played in order; the HUD shows the current one. Steps exist for the Prologue, M1 and M2;
// later missions get theirs when they are built.
//
// step: { id, text, optional?: true (doesn't block finishing the mission) }

export const OBJECTIVES = {
  // ---------------- Main missions ----------------
  prologue: {
    title: 'Into Sangarh',
    goal: 'Get inside the city walls and reach the pigeon loft.',
    steps: [
      { id: 'talk_nur', text: 'Talk to Nur' },
      { id: 'cart', text: "Hide in Lakshmi Bai's spice cart" },
      { id: 'gate', text: 'Stay still while the guard searches the cart (hold C)' },
      { id: 'alley', text: 'Slip out of the cart' },
      { id: 'loft', text: 'Climb the wall and cross the rooftops to the pigeon loft' },
    ],
  },
  M1: {
    title: 'The Green Turban',
    goal: 'Follow Mir Bakhsh through the bazaar without being seen. Listen to his conversations.',
    steps: [
      { id: 'talk_nur', text: 'Talk to Nur at the loft' },
      { id: 'find', text: 'Find Mir Bakhsh at the cloth market' },
      { id: 'follow', text: 'Follow Mir Bakhsh without being seen' },
      { id: 'listen', text: 'Listen to Mir Bakhsh and the captain (crouch within 4 m)' },
      { id: 'list', text: 'Pick up and read the paper Mir Bakhsh dropped' },
      { id: 'rooftop', text: 'Get back up on the rooftops' },
      { id: 'report', text: 'Tell Nur what you learned' },
    ],
  },
  M2: {
    title: 'Below the Step-Well',
    goal: 'Get caught on purpose, find Ustad Firoz in the prison and get him out.',
    steps: [
      { id: 'talk_nur', text: 'Talk to Nur at the loft' },
      { id: 'melon', text: 'Steal a melon in the bazaar chowk, where a patrol can see you' },
      { id: 'grabbed', text: "Let the patrol catch you (don't run)" },
      { id: 'firoz', text: 'Find Ustad Firoz in the deepest cell' },
      { id: 'free', text: "Take the jailers' keys and let Firoz out" },
      { id: 'out', text: "Get out with Firoz: the overflow channel, the ledge, the old well" },
      { id: 'home', text: 'Back to the loft' },
    ],
  },
  M3: { title: "The Servant's Thread", goal: 'Get into the palace as a servant and scout the Moon Chamber.', steps: [] },
  M4: { title: "What Nur Didn't Know", goal: 'Tell Nur who really paid for the contract, and make the final plan.', steps: [] },
  M5: { title: 'The Drowned Door', goal: 'Drain the old step-well and find the passage door on the seventh landing.', steps: [] },
  M6: { title: 'The Weighing Feast', goal: 'Serve at the feast and watch the king.', steps: [] },
  M7: { title: 'The Moon Chamber', goal: 'Go through the passage into the Moon Chamber.', steps: [] },

  // ---------------- Side quests ----------------
  S1: { title: 'Rooftop Eyes', goal: "Beat Chotu's kite fighters to the high water tank and cut their strings.", steps: [] },
  S2: { title: 'Pigeon Post', goal: "Catch the Wazir's grey pigeons and steal the moneylender's reply letters.", steps: [] },
  S3: { title: "The Taster's Secret", goal: "Bring Bibi Zubaida's grandson Arif out of the step-well prison.", steps: [] },
  S4: { title: "The Forger's Seal", goal: "Copy the Kotwal's new seal in wax without stealing it.", steps: [] },
  S5: { title: "My Father's Chisel", goal: "Find Daud's toolbox in Hamid's workshop.", steps: [] },
};
