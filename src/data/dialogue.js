// Dialogue lines for Rooftop Shade, copied from STORY.md. Change the story there first, then here.
//
// SPEAKERS: id -> { name, color }. The colour is the speaker's name colour in the subtitles,
// picked from what the player recognises them by (Nur's indigo shawl, Mir Bakhsh's green turban…).
//
// CONVERSATIONS: id -> { where, kind, lines }
//   kind: 'scene' (normal talk), 'eavesdrop' (overheard; can be missed when out of range),
//         'thought' (Azar alone), 'pick' (one line is chosen, e.g. prison wake-up lines)
//   line: { s: speaker id, t: text, how?: stage direction like 'quietly',
//           cue?: true (a sound or action caption, no speaker), note?: true (written text Azar reads),
//           if?: flag condition ('flag', '!flag' or an array that must all hold),
//           key?: true (eavesdrop: the line the mission needs Azar to hear),
//           hold?: seconds (override the automatic reading time) }

export const SPEAKERS = {
  azar:       { name: 'Azar',          color: '#e8dfd4' },
  youngAzar:  { name: 'Young Azar',    color: '#c9bfb4', memory: true },
  daud:       { name: 'Daud',          color: '#d8b98a', memory: true },
  nur:        { name: 'Nur',           color: '#8f9cf0' },
  gateGuard:  { name: 'Gate guard',    color: '#d98a6a' },
  guard:      { name: 'Guard',         color: '#d98a6a' },
  chaiwala:   { name: 'Tea seller',    color: '#c8a870' },
  jailer:     { name: 'Jailer',        color: '#b9946a' },
  watchman:   { name: 'Watchman',      color: '#c9a878' },
  townsman:   { name: 'Townsman',      color: '#c9b98f' },
  lakshmi:    { name: 'Lakshmi Bai',   color: '#f0b85a' },
  mirBakhsh:  { name: 'Mir Bakhsh',    color: '#8fd08a' },
  captain:    { name: 'Captain',       color: '#d98a6a' },
  firoz:      { name: 'Ustad Firoz',   color: '#e6e6e6' },
  kotwal:     { name: 'Kotwal',        color: '#e06060' },
  wazir:      { name: 'Wazir',         color: '#d4b04a' },
  zubaida:    { name: 'Bibi Zubaida',  color: '#c8d0dc' },
  saeed:      { name: 'Saeed',         color: '#a0a8b8' },
  chotu:      { name: 'Chotu',         color: '#f07a6a' },
  hamid:      { name: 'Hamid',         color: '#cbbfa8' },
  narrator:   { name: '',              color: '#a8998a' }, // cues and notes only
};

export const CONVERSATIONS = {
  // ---------------- Prologue: Into Sangarh (Night 0) ----------------
  'prologue.memory': {
    where: 'Black screen, before the caravan camp',
    kind: 'scene',
    lines: [
      { s: 'narrator', cue: true, t: 'Water dripping.' },
      { s: 'youngAzar', t: 'Abba, when will you come home?' },
      { s: 'daud', t: "When the king's door is finished, little one. Three more days." },
      { s: 'narrator', cue: true, t: 'A heavy stone door grinding shut. Water rushing. Silence.', hold: 4 },
    ],
  },
  'prologue.nur': {
    where: 'Caravan camp outside the walls',
    kind: 'scene',
    lines: [
      { s: 'nur', t: "You're late, Shade." },
      { s: 'azar', t: "I'm early. You're nervous." },
      { s: 'nur', t: "Forty of my people are in a cell under that city. In three days they hang at the Weighing. So yes. I'm nervous." },
      { s: 'nur', t: 'The Ink Hand wants Daulat Shah dead before the rope drops. No king, no hanging. The purse is paid: half now, half when the throne is empty.' },
      { s: 'azar', t: 'The Ink Hand never had that much gold.' },
      { s: 'nur', t: "We have friends now. Don't ask, Shade." },
      { s: 'azar', t: 'Your letter said the passage exists.' },
      { s: 'nur', t: "The old men in the paper quarter still whisper about it. A door into the king's bedroom that the king built himself, so he could leave if the city ever turned on him. And then he killed everyone who built it." },
      { s: 'azar', how: 'quietly', t: "Not everyone. My father's master lived. Ustad Firoz." },
      { s: 'nur', t: 'Your father was one of the builders?' },
      { s: 'azar', t: "He went in to finish the king's door. The water came out instead." },
      { s: 'nur', how: 'after a moment', t: 'Then find Firoz. And be quick about it. Three days, Shade.' },
    ],
  },
  'prologue.cart': {
    where: 'Caravan camp, Nur points at the spice cart',
    kind: 'scene',
    lines: [
      { s: 'nur', t: "Lakshmi Bai's cart goes in at moonrise. Saffron, cloves and you. Lie still and don't sneeze." },
    ],
  },
  'prologue.gate': {
    where: 'City gate, Azar hidden in the cart',
    kind: 'scene',
    lines: [
      { s: 'gateGuard', t: "What's under the cloves, woman?" },
      { s: 'lakshmi', t: 'More cloves. Want to count them? Take your time. The Wazir is waiting for his order.' },
      { s: 'gateGuard', t: '...Go on.' },
    ],
  },
  // found under the sacks: moved three times while the guard searched (prologue.js)
  'prologue.cart_found': {
    where: 'City gate, Azar found in the cart', kind: 'scene',
    lines: [
      { s: 'gateGuard', how: 'shouting', t: 'Something moved under there. Out! Out, I said!' },
      { s: 'lakshmi', t: 'He paid me to carry spice, not thieves! I never saw him before!' },
    ],
  },
  'prologue.cart_thrown_out': {
    where: 'Caravan camp, after being found in the cart', kind: 'scene',
    lines: [
      { s: 'narrator', cue: true, t: 'The gate bar drops. The cart creaks back to the camp.' },
      { s: 'nur', t: 'You wriggled like a fish in a basket. Again. And this time, be a sack.' },
    ],
  },
  'prologue.cart_hint': {
    where: 'Caravan camp, found in the cart again', kind: 'scene',
    lines: [{ s: 'nur', t: "Breathe slow. When the spear goes in, don't move. Not a finger." }],
  },
  // walking up to the gate on foot instead of taking the cart (prologue.js, gate guards)
  'prologue.gate_warn': {
    where: 'City gate, Azar on foot', kind: 'scene',
    lines: [{ s: 'gateGuard', how: 'shouting', t: "Halt! Gate's shut to walkers. Back to your fire." }],
  },
  'prologue.gate_shove': {
    where: 'City gate, the guard shoves Azar back', kind: 'scene',
    lines: [{ s: 'gateGuard', how: 'shouting', t: 'Deaf? I said back!' }],
  },
  'prologue.gate_seize': {
    where: 'City gate, the guards seize Azar', kind: 'scene',
    lines: [{ s: 'gateGuard', how: 'shouting', t: "That's enough. Grab him!" }],
  },
  'prologue.gate_thrown_out': {
    where: 'Caravan camp, Azar thrown out by the guards', kind: 'scene',
    lines: [
      { s: 'narrator', cue: true, t: 'Laughter from the gate. Boots walking away.' },
      { s: 'nur', t: "Walking up to the King's gate with your face showing. Brilliant. The cart, Shade. Under the sacks." },
    ],
  },

  // ---------------- M1: The Green Turban (Day 1, Morning) ----------------
  'm1.loft': {
    where: 'Pigeon loft hideout',
    kind: 'scene',
    lines: [
      { s: 'nur', t: 'Welcome to the nest. Pigeons, paper and one leaky roof. Your board is there. Pin everything.' },
      { s: 'azar', t: 'Where do I start?' },
      { s: 'nur', t: "The king's steward, Mir Bakhsh. Green turban, a limp. He runs everything in the palace, from the kitchens to the bedding. If a mouse moves in there, he wrote it down first." },
      { s: 'nur', t: "He's at the cloth market every morning, shouting at someone. Follow him. Don't let him see you. Find out where the king sleeps on the festival night, and where they keep Firoz." },
    ],
  },
  'm1.cloth_market': {
    where: 'Bazaar, cloth market',
    kind: 'eavesdrop',
    lines: [
      { s: 'mirBakhsh', t: 'Silk for three hundred guests, not two hundred! The Weighing is in three days. Three! Do you want my head on a spike?' },
    ],
  },
  // muttered to himself while he walks, one at a time, in order (m1.js: Azar within 9 m)
  'm1.mutter': {
    where: 'Bazaar, Mir Bakhsh walking', kind: 'pick',
    lines: [
      { s: 'mirBakhsh', how: 'muttering', t: 'Lamp oil, forty jars. No, fifty. The Wazir wants the garden lit like noon.' },
      { s: 'mirBakhsh', how: 'muttering', t: 'Rosewater for the Moon Chamber. Fresh sheets. Every night fresh sheets, and never a thank you.' },
      { s: 'mirBakhsh', how: 'muttering', t: 'Twenty more servants. Twenty! Where do I find twenty honest faces by tomorrow?' },
      { s: 'mirBakhsh', how: 'muttering', t: "Saffron, almonds, gold leaf for the great scale... it's all on the list. Where is the list?" },
    ],
  },
  // the suspicion meter fills while tailing him (m1.js): he calls the bazaar guards
  'm1.shout': {
    where: 'Bazaar, Mir Bakhsh spots Azar following him',
    kind: 'scene',
    lines: [
      { s: 'mirBakhsh', how: 'shouting', t: "Guards! Guards! That one has been creeping after me since the cloth market!" },
      { s: 'guard', how: 'shouting', t: 'You! Stop right there!' },
    ],
  },
  // a bazaar guard on his beat joins a hunt when Azar runs past him (bazaar-guards.js)
  'bazaar.guard_join': {
    where: 'Bazaar, during a hunt', kind: 'pick',
    lines: [
      { s: 'guard', how: 'shouting', t: 'There he is! Stop him!' },
      { s: 'guard', how: 'shouting', t: 'Here! He went this way!' },
      { s: 'guard', how: 'shouting', t: "Stop, thief! In the Kotwal's name!" },
    ],
  },
  // a townsperson sees Azar choking one of the Kotwal's men (bazaar-guards.js)
  'bazaar.witness': {
    where: 'Bazaar, a takedown seen by a townsperson', kind: 'pick',
    lines: [
      { s: 'townsman', how: 'crying out', t: "Guards! He's strangling him! Guards!" },
      { s: 'townsman', how: 'crying out', t: 'Help! Over here! A man is attacking the guard!' },
      { s: 'townsman', how: 'crying out', t: "Ya Allah! Someone, call the Kotwal's men!" },
    ],
  },
  // a lookout on the bazaar roofs spots Azar up there (bazaar-guards.js)
  'bazaar.roof_spot': {
    where: 'Bazaar roofs, a lookout spots Azar', kind: 'pick',
    lines: [
      { s: 'guard', how: 'shouting', t: 'On the roofs! A thief on the roofs!' },
      { s: 'guard', how: 'shouting', t: 'You there! Come down from there!' },
      { s: 'guard', how: 'shouting', t: 'Up here! He is up on the roofs!' },
    ],
  },
  // the tea seller calls in custom (bazaar-life.js): shoppers come over to the stall
  'bazaar.tea_call': {
    where: 'Bazaar, the tea stall', kind: 'pick',
    lines: [
      { s: 'chaiwala', how: 'calling', t: 'Chai! Hot chai, fresh from the pot!' },
      { s: 'chaiwala', how: 'calling', t: 'Come, sit! Ginger in the pot today!' },
      { s: 'chaiwala', how: 'calling', t: 'One cup and your legs forget the road!' },
    ],
  },
  // the alarm drum (bazaar-alarm.js): a guard runs for it, it sounds, the guardhouse sends men
  'bazaar.runner': {
    where: 'Bazaar, a guard runs for the alarm drum', kind: 'pick',
    lines: [
      { s: 'guard', how: 'shouting', t: 'To the drum! Sound the alarm!' },
      { s: 'guard', how: 'shouting', t: "Hold him! I'll beat the drum!" },
      { s: 'guard', how: 'shouting', t: "Help! Guards! I'm going for the drum!" },
    ],
  },
  'bazaar.drum': {
    where: 'Bazaar, the alarm drum sounds', kind: 'pick',
    lines: [
      { s: 'guard', how: 'shouting', t: 'The drum! Every man to the bazaar!' },
      { s: 'guard', how: 'shouting', t: 'Alarm! Send for the guardhouse!' },
    ],
  },
  'bazaar.reinforce': {
    where: 'Bazaar, reinforcements arrive from the guardhouse', kind: 'pick',
    lines: [
      { s: 'guard', how: 'shouting', t: 'Where is he? Spread out!' },
      { s: 'guard', how: 'shouting', t: 'From the guardhouse! Which way did he go?' },
    ],
  },
  // a bazaar guard on his beat finds a comrade lying on the ground
  'bazaar.body_found': {
    where: 'Bazaar, a guard finds a downed comrade', kind: 'pick',
    lines: [
      { s: 'guard', how: 'calling out', t: 'Hey! Who did this? Wake up, brother!' },
      { s: 'guard', how: 'calling out', t: 'Man down! Search the lane!' },
      { s: 'guard', t: "He's breathing... Whoever did this is still close." },
    ],
  },
  // the fallout of a spree (bazaar-unrest.js): townsfolk see violence or a body and point Azar out as they flee
  'bazaar.panic': {
    where: 'Bazaar, townsfolk panic at a fight', kind: 'pick',
    lines: [
      { s: 'townsman', how: 'screaming', t: 'Murder! Murder in the bazaar! There, that one!' },
      { s: 'townsman', how: 'screaming', t: "Run! He's killing the Kotwal's men! Guards, there!" },
      { s: 'townsman', how: 'screaming', t: 'Ya Allah, save us! Guards! He went that way!' },
    ],
  },
  'bazaar.panic_body': {
    where: 'Bazaar, townsfolk find a guard lying on the ground', kind: 'pick',
    lines: [
      { s: 'townsman', how: 'screaming', t: 'A guard is lying dead! Guards! It was him!' },
      { s: 'townsman', how: 'screaming', t: "There's a man down here! Help! That one did it!" },
    ],
  },
  // a guard knocked out 2–3 minutes ago comes round
  'bazaar.wake': {
    where: 'Bazaar, a downed guard comes round', kind: 'pick',
    lines: [
      { s: 'guard', how: 'groggy, then shouting', t: 'Ugh... my head... Guards! He was here! Find him!' },
      { s: 'guard', how: 'groggy, then shouting', t: 'The dog jumped me... To me! He is still close!' },
    ],
  },
  'm1.tea_stall': {
    where: 'Bazaar, tea stall (crouch within 4 m)',
    kind: 'eavesdrop',
    lines: [
      { s: 'captain', t: 'Any news of the blind man?' },
      { s: 'mirBakhsh', key: true, t: 'Still in the step-well cells. The Wazir says keep him alive, Allah knows why. A blind architect who remembers too much.' },
      { s: 'captain', t: "And the Badshah's bed for the festival night?" },
      { s: 'mirBakhsh', key: true, t: 'The Moon Chamber, as always on his birthday. He sleeps alone. Even the guards stay outside the doors. He trusts no one with his sleep.' },
    ],
  },
  // the paper slips out of his sash in the east lane (m1.js)
  'm1.list_drop': {
    where: 'Bazaar, east lane', kind: 'scene',
    lines: [
      { s: 'narrator', cue: true, t: 'A folded paper slips from his sash.' },
      { s: 'azar', how: 'quietly', t: 'He dropped something.' },
    ],
  },
  // after reading the list (the page itself is the reading screen, src/note.js + NOTES below)
  'm1.list': {
    where: 'Bazaar, after reading the list',
    kind: 'thought',
    lines: [
      { s: 'azar', t: 'Twenty new faces in the palace, and nobody looks twice at a servant.' },
      { s: 'azar', t: "That's my way through the gate." },
    ],
  },
  'm1.rooftop': {
    where: 'Rooftop after the tail',
    kind: 'thought',
    lines: [
      { s: 'azar', t: 'Firoz is alive. In the step-well prison. He knows where the passage is.' },
      { s: 'azar', t: 'The king sleeps alone on his birthday, in the Moon Chamber. Behind a door my father built.' },
      { s: 'azar', t: "A man who knows the way, a night he's alone, and a way through the gate. Nur needs to hear this." },
    ],
  },
  'm1.debrief': {
    where: 'Pigeon loft, back from the bazaar',
    kind: 'scene',
    lines: [
      { s: 'nur', t: 'Well? Did the green turban see you?' },
      { s: 'azar', t: 'He saw half the bazaar. Not me.' },
      { s: 'azar', t: 'Firoz is alive. They keep him in the step-well cells. The Wazir wants him breathing.' },
      { s: 'nur', t: 'The Wazir? What does the Wazir care about a blind old mason?' },
      { s: 'azar', t: "Don't know yet. The king sleeps alone in the Moon Chamber on his birthday. Guards outside the doors, none inside." },
      { s: 'azar', t: 'And the palace is hiring twenty servants for the Weighing. Day 2, the service gate.' },
      { s: 'nur', how: 'a short laugh', t: "The Shade, carrying soup. I'd pay to see it." },
      { s: 'nur', t: "Firoz first. Without him there's no door to walk through." },
    ],
  },

  // ---------------- Capture (every time a guard grabs Azar, M1 on) ----------------
  'capture.grab': {
    where: 'Wherever Azar is caught', kind: 'pick',
    lines: [
      { s: 'guard', how: 'shouting', t: 'Got you, rat!' },
      { s: 'guard', how: 'shouting', t: "Not so fast! The Kotwal wants a word with you." },
      { s: 'guard', how: 'shouting', t: 'Hold still! Another one for the step-well.' },
    ],
  },
  'prison.bar': {
    where: 'Step-well prison cell, the rusted bar out and the bars beside it bent', kind: 'thought',
    lines: [{ s: 'azar', t: 'Into the court. Mind the lamp. The overflow is in the west corner.' }],
  },
  'prison.jailer_spot': {
    where: 'Step-well prison, a jailer sees Azar out of his cell', kind: 'pick',
    lines: [
      { s: 'jailer', how: 'shouting', t: 'Out of your cell? Not tonight!' },
      { s: 'jailer', how: 'shouting', t: "Who's that in the water? Lamps! Lamps here!" },
      { s: 'jailer', how: 'shouting', t: 'Another rat out of its hole!' },
    ],
  },
  'prison.ledge_hint': {
    where: "Step-well prison, the cistern landing, a torch on the wall over the ledge, the jailers' walkway empty", kind: 'thought',
    lines: [{ s: 'azar', how: 'under his breath', t: 'Nobody guards water at night. The ledge, then. Quick past the torch.' }],
  },
  'prison.yard_hint': {
    where: "Top of the old well shaft, the dyers' yard, a night watchman dozing by the gate lamp", kind: 'thought',
    lines: [{ s: 'azar', how: 'under his breath', t: "A watchman by the gate. Chin on his chest. Softly, then." }],
  },
  'prison.watch_spot': {
    where: "The dyers' yard, the night watchman sees Azar", kind: 'pick',
    lines: [
      { s: 'watchman', how: 'shouting', t: 'Thief! Thief at the vats!' },
      { s: 'watchman', how: 'shouting', t: 'Out of the well? Stop there!' },
      { s: 'watchman', how: 'shouting', t: 'Ho! Who goes there? Thief!' },
    ],
  },
  // ---------------- M2: the loft, the melon, the Kotwal (STORY.md M2 opening and step 1) ----------------
  'm2.loft': {
    where: 'Pigeon loft, evening', kind: 'scene',
    lines: [
      { s: 'nur', t: 'The step-well prison? Nobody breaks into that place.' },
      { s: 'azar', t: "Then I won't break in." },
      { s: 'nur', how: 'slowly', t: "...You're going to let them catch you." },
      { s: 'azar', t: "The Kotwal's men drag everyone they catch to the same place. It's the shortest way down." },
      { s: 'nur', t: 'And the way back up?' },
      { s: 'azar', t: "Firoz built half this city. He'll know." },
    ],
  },
  'm2.melon_unseen': {
    where: 'The fruit stall in the bazaar chowk, no patrol watching', kind: 'thought',
    lines: [{ s: 'azar', how: 'putting the melon back', t: "Nobody saw. That's the trouble. A patrol has to watch me take it." }],
  },
  'm2.thief': {
    where: 'The bazaar chowk, a patrol sees Azar take the melon', kind: 'scene',
    lines: [{ s: 'guard', how: 'shouting', t: 'Thief! You, with the melon! Stand still!' }],
  },
  'm2.lost_them': {
    where: 'The bazaar, the patrol gave up the chase', kind: 'thought',
    lines: [{ s: 'azar', how: 'under his breath', t: "Lost them. Wrong way round, Shade. Let them catch you." }],
  },
  'm2.kotwal': {
    where: 'The bazaar chowk, held by the patrol: the Kotwal comes', kind: 'scene',
    lines: [
      { s: 'kotwal', how: "lifting Azar's chin with his mace", t: "Masked. Climbing boots. Mason's ring. You're no melon thief." },
      { s: 'azar', t: 'I was hungry.' },
      { s: 'kotwal', t: "You're a liar. Throw this one in the deep cells. I'll talk to it after the Weighing." },
    ],
  },
  'm2.cell': {
    where: "Step-well prison cell, thrown in by the Kotwal's men (M2)", kind: 'thought',
    lines: [{ s: 'azar', how: 'quietly', t: 'The deep cells. Shortest way down. Now find Firoz.' }],
  },

  // ---------------- M2: Firoz in the deepest cell (STORY.md M2 steps 3 and 4) ----------------
  'm2.firoz_meet': {
    where: 'Step-well prison, the deepest cell: Firoz sitting in the water behind the grate, Azar outside it', kind: 'scene',
    lines: [
      { s: 'firoz', how: 'without turning', t: 'New footsteps. Light. Careful. Not a jailer.' },
      { s: 'azar', how: 'quietly', t: 'Ustad Firoz. My father was Daud. Your mason.' },
      { s: 'firoz', how: 'after a long silence', t: 'Daud... Daud had a child who sang too loudly in my workshop.' },
      { s: 'azar', t: 'I sing less now.' },
      { s: 'firoz', t: "Your father carved the last stone of the king's passage. The day it was done, the king thanked us with a feast. Then his soldiers opened the sluice gates, and the passage flooded with all of us inside. I got out. They took my eyes for that. The others..." },
      { s: 'azar', t: 'I know what happened to the others.' },
      { s: 'firoz', t: "Then you're here to finish what the king started. Or what he deserves." },
      { s: 'azar', t: 'Tell me where the door is.' },
      { s: 'firoz', t: "Not here. These walls carry sound. Get me out, and I'll draw it for you, blind as I am." },
      { s: 'firoz', t: "This prison was a well before it was a prison. I built the overflow channel. Third bar from the left in the grate is rusted through. Swim the channel, take the ledge, climb the old well shaft. It comes out in the dyers' yard." },
    ],
  },
  'm2.keys_hint': {
    where: "Step-well prison, outside Firoz's locked cell", kind: 'thought',
    lines: [{ s: 'azar', how: 'under his breath', t: "Locked. The jailers hang their keys by the stair door." }],
  },
  'm2.firoz_take': {
    where: "Step-well prison, Firoz out of his cell, reaching for Azar's shoulder", kind: 'scene',
    lines: [{ s: 'firoz', how: 'quietly', t: "Your shoulder, child. Walk, don't run. I'll keep up." }],
  },
  'm2.firoz_tow': {
    where: 'Step-well prison, the sump: Azar in the deep water, Firoz at its edge', kind: 'scene',
    lines: [{ s: 'firoz', how: 'quietly', t: "Water. I dug this channel; I know every stone of it. I'll hold your belt. Breathe deep, and don't stop for me." }],
  },
  'm2.firoz_wall': {
    where: 'The cistern, Azar up on the landing, Firoz in the water below the ledge', kind: 'scene',
    lines: [{ s: 'firoz', how: 'treading water, quietly', t: "A ledge? Not for these hands. I'll go along the wall, under it, in the water. Wait for me at the far end." }],
  },
  'm2.firoz_pull': {
    where: 'The cistern, Azar in the niche reaching down to Firoz in the water', kind: 'scene',
    lines: [{ s: 'firoz', how: 'reaching up', t: 'Here. Your hand, child.' }],
  },
  'm2.firoz_shaft': {
    where: 'The foot of the old well shaft, Azar bracing to climb, Firoz below', kind: 'scene',
    lines: [{ s: 'firoz', t: "There's a rope on the well up top, if the dyers still draw water. Climb. Pull me up after." }],
  },
  'm2.firoz_up': {
    where: "The dyers' yard, Firoz hauled up out of the well", kind: 'scene',
    lines: [{ s: 'firoz', how: 'breathing hard', t: 'Air. Real air. Indigo and wet wool... I would know this yard blind.' }],
  },
  'm2.not_without': {
    where: "The dyers' yard gate, Firoz not with Azar", kind: 'thought',
    lines: [{ s: 'azar', how: 'under his breath', t: 'Not without Firoz.' }],
  },
  'm2.dawn': {
    where: 'Pigeon loft at dawn, Azar and Firoz come in', kind: 'scene',
    lines: [
      { s: 'nur', t: 'You brought him.' },
      { s: 'firoz', t: 'And he brought me. Who are you, girl? You smell of glue and paper.' },
      { s: 'nur', t: "The one who's paying for all this." },
      { s: 'firoz', t: 'Hm. Then I hope your gold is clean.' },
    ],
  },
  'prison.thrown_back': {
    where: 'Step-well prison cell, thrown back in', kind: 'thought',
    lines: [{ s: 'azar', how: 'under his breath', t: "They didn't check the bar. Again, then. Slower." }],
  },
  'prison.out': {
    where: "The dyers' yard, out of the old well", kind: 'thought',
    lines: [{ s: 'azar', t: "Indigo and wet wool. The dyers' yard. Out." }],
  },

  // ---------------- Prison (every capture) ----------------
  'prison.wake': {
    where: 'Step-well prison cell',
    kind: 'pick',
    lines: [
      { s: 'azar', how: 'coughing', t: 'Same cell. Same rats. Still breathing.' },
      { s: 'azar', t: 'Third bar from the left is still loose. Good.' },
      { s: 'azar', t: 'Sloppy, Shade. Again.' },
    ],
  },
};

// ---------------- Written pages Azar reads (src/note.js) ----------------
// NOTES: id -> { title, lines }
//   line: { t, struck?: true (the whole line crossed out), key?: true (circled: what matters),
//           parts?: [{ t, struck? }] (a line with a word crossed out and corrected; replaces t) }
export const NOTES = {
  'm1.list': {
    title: 'For the Weighing — M.B.',
    lines: [
      { parts: [{ t: 'Silk for ' }, { t: '200', struck: true }, { t: ' 300 guests' }] },
      { parts: [{ t: 'Lamp oil, ' }, { t: '40', struck: true }, { t: ' 50 jars' }] },
      { t: 'Rosewater, fresh sheets: the Moon Chamber' },
      { t: 'Gold leaf for the great scale' },
      { t: 'Saffron, almonds, cloves (Lakshmi Bai)' },
      { t: 'Count the kitchen knives (twice)', struck: true },
      { t: 'Hiring: 20 extra servants for the Weighing — report to the service gate, Day 2 afternoon.', key: true },
    ],
  },
};
