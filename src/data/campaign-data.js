// Campaign data for Rooftop Shade: the calendar, main missions, side quests and story flags.
// Source of truth for the story is STORY.md ("Time and structure", "Side quests",
// "Story flags summary"). Change the story there first, then here.

export const PART_NAMES = ['Morning', 'Afternoon', 'Evening', 'Night'];

// The 11 story flags (times_caught is a counter on the campaign, not a flag).
export const FLAGS = [
  'firoz_rescued',      // M2
  'passage_exit_seen',  // M3
  'wazir_plot_known',   // M3
  'passage_door_open',  // M5
  'double_identified',  // M6
  'kite_kids',          // S1
  'wazir_letters',      // S2
  'sleep_draught',      // S3
  'palace_papers',      // S4
  'kotwal_journal',     // S4
  'daud_chisel',        // S5
];

// Main missions, in story order. `day` and `part` fix them to their slot.
// `sets` = flags turned on when the mission is finished. `heat` = heat added.
export const MAIN_MISSIONS = [
  { id: 'prologue', title: 'Into Sangarh',            day: 0, part: 3, sets: [] },
  { id: 'M1', title: 'The Green Turban',               day: 1, part: 0, sets: [] },
  { id: 'M2', title: 'Below the Step-Well',            day: 1, part: 3, sets: ['firoz_rescued'], heat: 1 },
  { id: 'M3', title: "The Servant's Thread",           day: 2, part: 1, sets: ['passage_exit_seen', 'wazir_plot_known'] },
  { id: 'M4', title: "What Nur Didn't Know",           day: 2, part: 2, sets: [] },
  { id: 'M5', title: 'The Drowned Door',               day: 2, part: 3, sets: ['passage_door_open'] },
  { id: 'M6', title: 'The Weighing Feast',             day: 3, part: 2, sets: ['double_identified'] },
  { id: 'M7', title: 'The Moon Chamber',               day: 3, part: 3, sets: [] },
];

// Side quests. They can only be played in a free slot.
// `from` = earliest slot (day, part). `afterMissions` = main missions that must be finished first.
// `prisonFinish` = can be finished during a prison escape, costing no slot (S3, see STORY.md).
export const SIDE_QUESTS = [
  { id: 'S1', title: 'Rooftop Eyes',       giver: 'Chotu',        from: { day: 1, part: 0 }, afterMissions: [],     sets: ['kite_kids'] },
  { id: 'S2', title: 'Pigeon Post',        giver: 'Journal board', from: { day: 2, part: 2 }, afterMissions: ['M3'], sets: ['wazir_letters'] },
  { id: 'S3', title: "The Taster's Secret", giver: 'Bibi Zubaida', from: { day: 2, part: 0 }, afterMissions: ['M3'], sets: ['sleep_draught'], prisonFinish: true },
  { id: 'S4', title: "The Forger's Seal",  giver: 'Saeed',        from: { day: 1, part: 0 }, afterMissions: [],     sets: ['palace_papers', 'kotwal_journal'] },
  { id: 'S5', title: "My Father's Chisel", giver: 'Firoz',        from: { day: 2, part: 0 }, afterMissions: ['M2'], sets: ['daud_chisel'] },
];

// The calendar: Night 0, then Days 1–3 with 4 parts each. Each entry is one time slot.
export const CALENDAR = (() => {
  const slots = [{ day: 0, part: 3 }];
  for (let day = 1; day <= 3; day++) for (let part = 0; part < 4; part++) slots.push({ day, part });
  return slots.map((s, index) => {
    const m = MAIN_MISSIONS.find((m) => m.day === s.day && m.part === s.part);
    return { index, day: s.day, part: s.part, partName: PART_NAMES[s.part], main: m ? m.id : null };
  });
})();

export function slotIndexOf(day, part) {
  const s = CALENDAR.find((c) => c.day === day && c.part === part);
  return s ? s.index : -1;
}

export function slotLabel(index) {
  const s = CALENDAR[index];
  if (!s) return '—';
  return s.day === 0 ? 'Night 0' : `Day ${s.day} ${s.partName}`;
}
