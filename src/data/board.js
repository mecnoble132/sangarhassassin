// The journal board in the pigeon loft: pins, red threads and story items, from STORY.md
// ("Board:" lines in each mission) and PLAN.md 1b (story items take no tool-belt slot).
//
// pin: {
//   id, text, kind: 'person' | 'place' | 'clue' | 'plan' | 'quest' | 'item',
//   after: when the pin is on the board for sure (rebuilt from the campaign after loading a save).
//          'M1' = mission done, 'flag:name' = story flag on, 'quest:S2' = side quest done,
//          '!…' = not, an array = all of them. Mission scripts can also pin it earlier with board.add().
//   live: true = taken down again when `after` stops holding (an open side-quest lead).
//   replaces: id of a pin this one covers (Firoz moves from the prison to the loft).
//   note: the longer text shown when the pin is selected.
//   x, y: centre of the card on the board, in board units (1200 × 700).
// }

export const BOARD_SIZE = { w: 1200, h: 700 };

export const PINS = [
  // ---- M1: The Green Turban ----
  { id: 'mir_bakhsh', kind: 'person', text: 'Mir Bakhsh — Steward', after: 'M1', x: 110, y: 70,
    note: 'Green turban, a limp. Runs everything in the palace, from the kitchens to the bedding.' },
  { id: 'firoz_prison', kind: 'person', text: 'Ustad Firoz — step-well prison', after: 'M1', x: 110, y: 200,
    note: 'Alive. The Wazir wants him kept alive: a blind architect who remembers too much.' },
  { id: 'moon_chamber', kind: 'place', text: 'Moon Chamber — king alone on festival night', after: 'M1', x: 360, y: 70,
    note: 'On his birthday the king sleeps alone. Even the guards stay outside the doors.' },
  { id: 'servants', kind: 'clue', text: 'Servants hired — Day 2 afternoon', after: 'M1', x: 600, y: 70,
    note: '20 extra servants for the Weighing. Report to the service gate, Day 2 afternoon.' },

  // ---- M2: Below the Step-Well ----
  { id: 'escape_route', kind: 'place', text: 'Escape route: overflow channel', after: 'M2', x: 110, y: 330,
    note: 'Through the water channel, along the ledge, up the well shaft into the dyers\' yard.' },
  { id: 'firoz_safe', kind: 'person', text: 'Firoz — safe at the loft', after: 'M2', replaces: 'firoz_prison', x: 110, y: 200,
    note: 'Out of the step-well. He designed the passage and still remembers it.' },

  // ---- M3: The Servant's Thread ----
  { id: 'mirror_whispers', kind: 'clue', text: 'Mirror whispers heard in hall below', after: 'M3', x: 600, y: 200,
    note: 'Whisper in front of the Moon Chamber mirror and you are heard in the Hall of Echoes beneath.' },
  { id: 'left_hand', kind: 'clue', text: "Real king: left hand can't open", after: 'M3', x: 840, y: 200,
    note: 'An old cobra bite. If the man waves with his left hand, it is not Daulat Shah.' },
  { id: 'passage_exit', kind: 'place', text: 'Passage exit confirmed', after: 'M3', x: 360, y: 200,
    note: 'A hairline seam in the frame of the great mirror.' },
  { id: 'wazir', kind: 'person', text: 'Wazir Haidar Jalal', after: 'M3', x: 110, y: 460,
    note: "The king's chief minister. Black and gold robes, prayer beads he never prays with." },
  { id: 'ink_gold', kind: 'clue', text: 'Ink Hand gold', after: 'M3', x: 360, y: 460,
    note: 'The money behind the contract. Clean gold.' },
  { id: 'trap', kind: 'clue', text: 'Trap: the Wazir wants the king killed, then the rebels blamed', after: 'M3', x: 620, y: 460,
    note: 'He sits on the throne with clean hands and hangs every one of the Ink Hand for it.' },

  // ---- M4: What Nur Didn't Know — the final plan ----
  { id: 'plan_door', kind: 'plan', text: 'Step-well door', after: 'M4', x: 90, y: 610 },
  { id: 'plan_passage', kind: 'plan', text: 'Passage', after: 'M4', x: 255, y: 610 },
  { id: 'plan_mirror', kind: 'plan', text: 'Mirror', after: 'M4', x: 420, y: 610 },
  { id: 'plan_king', kind: 'plan', text: 'King', after: 'M4', x: 585, y: 610 },
  { id: 'plan_confess', kind: 'plan', text: 'Wazir confesses at the mirror', after: 'M4', x: 750, y: 610 },
  { id: 'plan_kotwal', kind: 'plan', text: 'Kotwal hears', after: 'M4', x: 915, y: 610 },

  // ---- M5 and M6 ----
  { id: 'door_open', kind: 'place', text: 'Passage door — open', after: 'M5', x: 360, y: 330,
    note: 'Seventh landing of the old step-well by the Sun Gate. The Ink Hand lowers the water on Day 3.' },
  { id: 'double', kind: 'clue', text: 'Feast king = double. Real king is in the Moon Chamber', after: 'M6', x: 640, y: 330,
    note: 'A potter who plays the king in public. He waved with his left hand, fully open.' },

  // ---- Side-quest lead (found on the board) ----
  { id: 's2_lead', kind: 'quest', text: 'The Wazir\'s messages: how does he talk to the moneylender?', after: ['M3', '!quest:S2'], live: true, x: 860, y: 70,
    note: 'Side quest: Pigeon Post. Ask Nur.' },

  // ---- Story items (no tool-belt slot; PLAN.md 1b) ----
  { id: 'item_list', kind: 'item', text: "Mir Bakhsh's list", after: 'M1', x: 1080, y: 60,
    note: 'Hiring: 20 extra servants for the Weighing — report to the service gate, Day 2 afternoon.' },
  { id: 'item_letters', kind: 'item', text: "The Wazir's letters", after: 'flag:wazir_letters', x: 1080, y: 145,
    note: 'In his own hand, about the gold and the plan. (S2)' },
  { id: 'item_wax_seal', kind: 'item', text: 'Wax copy of the seal', after: 'flag:palace_papers', x: 1080, y: 230,
    note: "Pressed from the Kotwal's new seal. (S4)" },
  { id: 'item_papers', kind: 'item', text: 'Palace papers', after: 'flag:palace_papers', x: 1080, y: 315,
    note: 'Walk through the inner palace gate in M3 and M6. Guards stop questioning the disguise. (S4)' },
  { id: 'item_journal', kind: 'item', text: "The Kotwal's journal", after: 'flag:kotwal_journal', x: 1080, y: 400,
    note: '"The Wazir asks too many questions about the festival guard. I don\'t like it. I don\'t like him." (S4)' },
  { id: 'item_drawings', kind: 'item', text: "Daud's drawings", after: 'flag:daud_chisel', x: 1080, y: 485,
    note: 'A spy hole in the passage next to the mirror, and a shortcut through the flooded section. (S5)' },
  { id: 'item_chisel', kind: 'item', text: "Daud's chisel", after: 'flag:daud_chisel', x: 1080, y: 570,
    note: "Your stone, Abba. Your chisel. Your door. (S5)" },
];

// Red threads. Drawn only when both ends are on the board.
export const THREADS = [
  ['mir_bakhsh', 'firoz_prison'],
  ['mir_bakhsh', 'moon_chamber'],
  ['mir_bakhsh', 'servants'],
  ['firoz_safe', 'escape_route'],
  ['firoz_safe', 'passage_exit'],
  ['passage_exit', 'moon_chamber'],
  ['mirror_whispers', 'passage_exit'],
  ['left_hand', 'double'],
  ['double', 'moon_chamber'],
  ['wazir', 'ink_gold'],
  ['ink_gold', 'trap'],
  ['door_open', 'plan_door'],
  ['plan_door', 'plan_passage'],
  ['plan_passage', 'plan_mirror'],
  ['plan_mirror', 'plan_king'],
  ['plan_king', 'plan_confess'],
  ['plan_confess', 'plan_kotwal'],
  ['item_letters', 'wazir'],
  ['item_journal', 'plan_kotwal'],
  ['item_drawings', 'plan_passage'],
];
