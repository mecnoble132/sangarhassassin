// Tools for the 4-slot tool belt (PLAN.md 1b). Story items are NOT here: they go on the journal
// board (src/data/board.js). The dagger is always carried and takes no slot.
//
// tool: {
//   name, stack: how many fit in one slot,
//   use: 'throw' (left mouse throws one) | 'spot' (E at the right place) | 'carry' (just held),
//   spot: for 'spot' tools, the id of the place it is used at,
//   spotLabel: prompt text at that place,
//   disguise: true = while held, the servant disguise holds (M3, M6),
//   consumed: true = gone after use,
//   icon: small SVG drawn in the belt (24 × 24, currentColor),
// }

export const TOOLS = {
  pebbles: {
    name: 'Pebbles', stack: 5, use: 'throw', consumed: true,
    note: 'Throw to make a noise and draw a guard away. Refill from the ground.',
    icon: '<circle cx="8" cy="14" r="4"/><circle cx="16" cy="16" r="3.2"/><circle cx="14" cy="8.5" r="2.6"/>',
  },
  cord: {
    name: 'Cord', stack: 1, use: 'carry',
    note: "For the kite fight on Chotu's rooftops (S1).",
    icon: '<path d="M4 18c4-10 8 4 12-6s4-4 4-4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><circle cx="4" cy="18" r="2"/>',
  },
  sleeping_draught: {
    name: 'Sleeping draught', stack: 1, use: 'spot', spot: 'water_jars', spotLabel: 'Pour the sleeping draught into the jars', consumed: true,
    note: "Poppy and honey from Bibi Zubaida. Pour it into the guards' water jars in M6.",
    icon: '<path d="M10 3h4v4l3 4v8a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2v-8l3-4z"/>',
  },
  tray: {
    name: 'Tray', stack: 1, use: 'carry', disguise: true,
    note: 'Carry it and the servant disguise holds.',
    icon: '<ellipse cx="12" cy="15" rx="9" ry="3.2"/><rect x="9" y="7" width="3" height="6" rx="1"/><rect x="13" y="9" width="3" height="4" rx="1"/>',
  },
  lamp: {
    name: 'Lamp', stack: 1, use: 'carry', disguise: true,
    note: 'Carry it and the servant disguise holds.',
    icon: '<path d="M3 15c3 3 13 3 17 0l-3-3H7z"/><path d="M12 5c2 2 1 4 0 5-1-1-2-3 0-5z"/><path d="M19 13l3-2" stroke="currentColor" stroke-width="2"/>',
  },
  linen: {
    name: 'Linen', stack: 1, use: 'carry', disguise: true,
    note: 'Carry it and the servant disguise holds.',
    icon: '<rect x="4" y="8" width="16" height="4" rx="1"/><rect x="4" y="13" width="16" height="4" rx="1" opacity=".75"/><rect x="5" y="5" width="14" height="2.5" rx="1" opacity=".5"/>',
  },
};

export const BELT_SLOTS = 4;
