# Rooftop Shade — Full Story Script

A fixed story over 3 days, one way to kill the king, one ending, and 5 side quests that each feed the main story.
If you are caught you go to prison and escape. You never restart.

---

## Story at a glance

| | |
|---|---|
| **City** | Sangarh, a red sandstone fortress city (Mughal-style, invented) |
| **Player** | **Azar**, a masked assassin. The rooftop children call Azar "the Shade" |
| **Target** | **Badshah Daulat Shah**, the king |
| **Deadline** | The Weighing, the king's birthday festival, 3 days away. At sunset on day 3, 40 captured rebels hang |
| **Motive** | A contract from the rebel cell **the Ink Hand**, plus revenge: Azar's father, a mason, helped build the king's secret passage and was drowned to keep it secret |
| **The kill** | Through the secret passage into the king's **Moon Chamber** on the night of the Weighing |
| **Twist** | **Wazir Haidar Jalal** secretly paid for the contract. He wants the king dead so he can rule, then blame and wipe out the Ink Hand |
| **Ending** | Azar kills the king, makes the Wazir confess in front of the Kotwal's men, and escapes over the rooftops at dawn |

### Cast

| Character | Who they are | How the player recognises them |
|---|---|---|
| **Azar** (the player) | Quiet, dry, patient. Speaks rarely, means every word | First-person hands, leather bracers, a mason's ring on one finger |
| **Nur** | Kite-maker, Azar's contact in the Ink Hand | Indigo shawl, paint-stained fingers, always holding a spool of string |
| **Ustad Firoz** | The old architect who designed the passage. Blinded by the king | White cloth over his eyes, a walking stick tapped on every step |
| **Mir Bakhsh** | Palace steward. Fussy and frightened | Green turban, a limp, mutters lists to himself |
| **Kotwal Bhairav Singh** | Chief of the city police. Hard, but honest | Red sash, iron mace, a heavy, steady walk |
| **Wazir Haidar Jalal** | The king's chief minister. Smooth, patient, ruthless | Black and gold robes, carries prayer beads he never prays with |
| **Badshah Daulat Shah** | The king. Paranoid and tired | His left hand stays half-closed (an old cobra bite). Always escorted by 6 guards |
| **The Double** | A potter who plays the king in public | Waves with his left hand, which the real king can't do |
| **Bibi Zubaida** | The royal food taster. Old and sharp | Silver bangles that clink when she walks |
| **Saeed** | Forger in the paper quarter | Ink-black fingertips, spectacles on a cord |
| **Chotu** | Leader of the rooftop kite children | Bare feet, a red kite on his back |
| **Hamid** | Old carver, Azar's father's best friend | Covered in stone dust, coughs constantly |

---

## Time and structure

Each day has 4 time slots: **Morning, Afternoon, Evening, Night**. Main missions are fixed to their slots. The free slots are for side quests.

| | Morning | Afternoon | Evening | Night |
|---|---|---|---|---|
| **Night 0** | | | | Prologue: *Into Sangarh* |
| **Day 1** | M1 *The Green Turban* | free | free | M2 *Below the Step-Well* |
| **Day 2** | free | M3 *The Servant's Thread* | M4 *What Nur Didn't Know* | M5 *The Drowned Door* |
| **Day 3** | free | free | M6 *The Weighing Feast* | M7 *The Moon Chamber* |

- 6 free slots and 5 side quests. Play cleanly and you can do all of them.
- **Getting caught** sends you to prison and the escape costs exactly one free slot. In practice, every capture costs you a side quest. The main missions always happen.

### Prison rule

If a guard catches Azar, the screen fades. Azar wakes in **the step-well prison**, a flooded cell block below the city. Azar escapes the same way as in M2: through the water channel, along a ledge and up the well shaft. Every capture costs exactly one free slot. If Azar is caught in a free slot, the escape uses up that slot (the side quest can be tried again later). If Azar is caught during a main mission, the mission waits until Azar is out and is played again, and the next free slot is lost instead.

Wake-up lines (one picked each time):
> **Azar:** *(coughing)* "Same cell. Same rats. Still breathing."
> **Azar:** "Third bar from the left is still loose. Good."
> **Azar:** "Sloppy, Shade. Again."

---

## Prologue — *Into Sangarh* (Night 0)

**Location:** a caravan camp outside the city walls. Torches on the gate, drums in the distance.

*The game opens on a memory, painted in faded sepia ink (src/memory.js): a drop of water falling in the dark; a lamplit doorway where Daud kneels to his son; Daud walking up the road to the palace, scaffolding on its tower; a stone door sliding shut on the builders and water flooding in. A child's voice, remembered:*

> **Young Azar (memory):** "Abba, when will you come home?"
> **Daud (Azar's father, memory):** "When the king's door is finished, little one. Three more days."
> *(A heavy stone door grinding shut. Water rushing. Silence.)*

*Then the present: the camera flies over Sangarh at night (src/scenes/intro.js) — the whole walled city, the palace, the bazaar, the rooftops, the south gate — each place named at the side with a small map, and comes down over the caravan camp into Azar's eyes. Space skips it. First-person view. Azar's hands adjust the bracers. A woman steps out from behind a camel.*

> **Nur:** "You're late, Shade."
> **Azar:** "I'm early. You're nervous."
> **Nur:** "Forty of my people are in a cell under that city. In three days they hang at the Weighing. So yes. I'm nervous."
> **Nur:** "The Ink Hand wants Daulat Shah dead before the rope drops. No king, no hanging. The purse is paid: half now, half when the throne is empty."
> **Azar:** "The Ink Hand never had that much gold."
> **Nur:** "We have friends now. Don't ask, Shade." *(foreshadows the Wazir, M4)*
> **Azar:** "Your letter said the passage exists."
> **Nur:** "The old men in the paper quarter still whisper about it. A door into the king's bedroom that the king built himself, so he could leave if the city ever turned on him. And then he killed everyone who built it."
> **Azar:** *(quietly)* "Not everyone. My father's master lived. Ustad Firoz."
> **Nur:** "Your father was one of the builders?"
> **Azar:** "He went in to finish the king's door. The water came out instead."
> **Nur:** *(after a moment)* "Then find Firoz. And be quick about it. Three days, Shade."

*Nur points at a spice cart.*

> **Nur:** "Lakshmi Bai's cart goes in at moonrise. Saffron, cloves and you. Lie still and don't sneeze."

### Optional: walking up to the gate
If Azar ignores Nur and walks up to the gate on foot, the guards deal with him (no invisible wall):
first a warning, then a spear-shaft shove back towards the camp, and if he still tries to get through
they seize him and throw him out. He comes to by the fire, Nur standing over him. Nothing is lost.

> **Gate guard:** "Halt! Gate's shut to walkers. Back to your fire."
> **Gate guard:** "Deaf? I said back!"
> **Gate guard:** "That's enough. Grab him!"
> **Nur:** "Walking up to the King's gate with your face showing. Brilliant. The cart, Shade. Under the sacks."

### Optional: found under the sacks
If Azar moves three times while the spear goes into the sacks, the guard finds him. The guards drag
him out and throw him out of the gate, and the cart goes back to the camp to try again. Nothing is lost.

> **Gate guard:** "Something moved under there. Out! Out, I said!"
> **Lakshmi Bai:** "He paid me to carry spice, not thieves! I never saw him before!"
> *(by the fire)* **Nur:** "You wriggled like a fish in a basket. Again. And this time, be a sack."
> *(the second time and after)* **Nur:** "Breathe slow. When the spear goes in, don't move. Not a finger."

### Gameplay: the cart
- Azar climbs into the cart and hides under sacks. The cart rolls to the gate.
- **Tutorial:** look through the gaps in the slats. A gate guard pokes a spear into the sacks. Hold **C** to stay still while the visibility gem dims.

> **Gate guard:** "What's under the cloves, woman?"
> **Lakshmi Bai:** "More cloves. Want to count them? Take your time. The Wazir is waiting for his order."
> **Gate guard:** "...Go on."

- Inside the walls the cart stops in a dark alley. Azar slips out.
- **Tutorial:** climb a low wall, cross two rooftops, and reach the pigeon loft.

---

## M1 — *The Green Turban* (Day 1, Morning)

### The hideout (no time cost)

**Location:** a pigeon loft on a rooftop in the paper quarter. Pigeons coo. The **journal board** is a wooden screen with pins and red thread.

> **Nur:** "Welcome to the nest. Pigeons, paper and one leaky roof. Your board is there. Pin everything."
> **Azar:** "Where do I start?"
> **Nur:** "The king's steward, Mir Bakhsh. Green turban, a limp. He runs everything in the palace, from the kitchens to the bedding. If a mouse moves in there, he wrote it down first."
> **Nur:** "He's at the cloth market every morning, shouting at someone. Follow him. Don't let him see you. Find out where the king sleeps on the festival night, and where they keep Firoz."

*Board unlocked: first pin **"Mir Bakhsh — Steward"**.*

### Mission

**Goal:** follow Mir Bakhsh through the bazaar without being seen. Listen to his conversations.

1. Find him at the cloth market. He's arguing with a merchant.
> **Mir Bakhsh:** "Silk for three hundred guests, not two hundred! The Weighing is in three days. Three! Do you want my head on a spike?"

*If he catches Azar following him (the suspicion meter fills), he shouts for the bazaar guards:*
> **Mir Bakhsh:** *(shouting)* "Guards! Guards! That one has been creeping after me since the cloth market!"
> **Guard:** *(shouting)* "You! Stop right there!"

*If Azar chokes one of the Kotwal's men where a townsperson can see it, they cry out (one of):*
> **Townsman:** *(crying out)* "Guards! He's strangling him! Guards!" / "Help! Over here! A man is attacking the guard!" / "Ya Allah! Someone, call the Kotwal's men!"

*While the bazaar is quiet, the tea seller calls now and then, and shoppers drift over to the stall (one of):*

> **Tea seller:** "Chai! Hot chai, fresh from the pot!"
> **Tea seller:** "Come, sit! Ginger in the pot today!"
> **Tea seller:** "One cup and your legs forget the road!"

*A lookout on the bazaar roofs who spots Azar up there (one of):*
> **Guard:** *(shouting)* "On the roofs! A thief on the roofs!" / "You there! Come down from there!" / "Up here! He is up on the roofs!"

*A guard on his beat who finds a downed comrade (one of):*
> **Guard:** *(calling out)* "Hey! Who did this? Wake up, brother!" / "Man down! Search the lane!" / "He's breathing... Whoever did this is still close."

*A grab means the step-well prison (prison rule). Running and hiding until they give up lets the tail go on. Running past another guard on his beat during the hunt brings him in too:*
> **Guard:** *(shouting, one of)* "There he is! Stop him!" / "Here! He went this way!" / "Stop, thief! In the Kotwal's name!"

*While Azar follows close enough (about 9 m), Mir Bakhsh mutters his lists to himself, one now and then:*
> **Mir Bakhsh:** *(muttering)* "Lamp oil, forty jars. No, fifty. The Wazir wants the garden lit like noon."
> **Mir Bakhsh:** *(muttering)* "Rosewater for the Moon Chamber. Fresh sheets. Every night fresh sheets, and never a thank you."
> **Mir Bakhsh:** *(muttering)* "Twenty more servants. Twenty! Where do I find twenty honest faces by tomorrow?"
> **Mir Bakhsh:** *(muttering)* "Saffron, almonds, gold leaf for the great scale... it's all on the list. Where is the list?"

2. Follow him to a tea stall. He meets a palace guard captain. **Eavesdrop** (crouch within 4 m):
> **Captain:** "Any news of the blind man?"
> **Mir Bakhsh:** "Still in the step-well cells. The Wazir says keep him alive, Allah knows why. A blind architect who remembers too much."
> **Captain:** "And the Badshah's bed for the festival night?"
> **Mir Bakhsh:** "The Moon Chamber, as always on his birthday. He sleeps alone. Even the guards stay outside the doors. He trusts no one with his sleep."

3. Mir Bakhsh limps away. In the east lane a folded paper slips out of his sash and flutters to the ground. It glints until Azar picks it up.
> *(A folded paper slips from his sash.)*
> **Azar:** *(quietly)* "He dropped something."

**Pick it up (E):** the game pauses and the page fills the screen, in Mir Bakhsh's fussy hand: his festival list with lines crossed out (silk for ~~200~~ 300 guests, lamp oil, rosewater for the Moon Chamber, gold leaf for the scale) and, circled at the bottom, *"Hiring: 20 extra servants for the Weighing — report to the service gate, Day 2 afternoon."* E puts it away.
> **Azar:** "Twenty new faces in the palace, and nobody looks twice at a servant."
> **Azar:** "That's my way through the gate."

*Azar, back on a rooftop:*
> **Azar:** "Firoz is alive. In the step-well prison. He knows where the passage is."
> **Azar:** "The king sleeps alone on his birthday, in the Moon Chamber. Behind a door my father built."
> **Azar:** "A man who knows the way, a night he's alone, and a way through the gate. Nur needs to hear this."

4. *(A fade: Azar crosses the rooftops back to the loft.)* **Tell Nur what you learned:**
> **Nur:** "Well? Did the green turban see you?"
> **Azar:** "He saw half the bazaar. Not me."
> **Azar:** "Firoz is alive. They keep him in the step-well cells. The Wazir wants him breathing."
> **Nur:** "The Wazir? What does the Wazir care about a blind old mason?"
> **Azar:** "Don't know yet. The king sleeps alone in the Moon Chamber on his birthday. Guards outside the doors, none inside."
> **Azar:** *(holding up the list)* "And the palace is hiring twenty servants for the Weighing. Day 2, the service gate."
> **Nur:** *(a short laugh)* "The Shade, carrying soup. I'd pay to see it."
> **Nur:** "Firoz first. Without him there's no door to walk through."

**Board:** pins **"Ustad Firoz — step-well prison"**, **"Moon Chamber — king alone on festival night"**, **"Servants hired — Day 2 afternoon."**

---

## M2 — *Below the Step-Well* (Day 1, Night)

*At the loft, evening.*

> **Nur:** "The step-well prison? Nobody breaks into that place."
> **Azar:** "Then I won't break in."
> **Nur:** "...You're going to let them catch you."
> **Azar:** "The Kotwal's men drag everyone they catch to the same place. It's the shortest way down."
> **Nur:** "And the way back up?"
> **Azar:** "Firoz built half this city. He'll know."

### Mission

1. **Get caught on purpose.** Steal a melon in front of a patrol and let them grab you. (First and only scripted capture.)

> **Kotwal Bhairav Singh:** *(lifting Azar's chin with his mace)* "Masked. Climbing boots. Mason's ring. You're no melon thief."
> **Azar:** "I was hungry."
> **Kotwal:** "You're a liar. Throw this one in the deep cells. I'll talk to it after the Weighing."

*Taking a melon with no patrol watching:*
> **Azar:** *(putting the melon back)* "Nobody saw. That's the trouble. A patrol has to watch me take it."

*The patrol sees it:*
> **Guard:** *(shouting)* "Thief! You, with the melon! Stand still!"

*Running until they give up:*
> **Azar:** *(under his breath)* "Lost them. Wrong way round, Shade. Let them catch you."

*Thrown in the cell:*
> **Azar:** *(quietly)* "The deep cells. Shortest way down. Now find Firoz."

2. **The prison.** Dark, flooded to the ankles, water dripping from carved steps far above. Azar searches the cells, avoiding the jailer's lamp.

3. **Find Firoz** in the deepest cell, sitting in the water.

> **Firoz:** "New footsteps. Light. Careful. Not a jailer."
> **Azar:** "Ustad Firoz. My father was Daud. Your mason."
> **Firoz:** *(long silence)* "Daud... Daud had a child who sang too loudly in my workshop."
> **Azar:** "I sing less now."
> **Firoz:** "Your father carved the last stone of the king's passage. The day it was done, the king thanked us with a feast. Then his soldiers opened the sluice gates, and the passage flooded with all of us inside. I got out. They took my eyes for that. The others..."
> **Azar:** "I know what happened to the others."
> **Firoz:** "Then you're here to finish what the king started. Or what he deserves."
> **Azar:** "Tell me where the door is."
> **Firoz:** "Not here. These walls carry sound. Get me out, and I'll draw it for you, blind as I am."

4. **Learn the escape.** Firoz explains:
> **Firoz:** "This prison was a well before it was a prison. I built the overflow channel. Third bar from the left in the grate is rusted through. Swim the channel, take the ledge, climb the old well shaft. It comes out in the dyers' yard."

**Gameplay:** loosen the bar, swim under the grate (hold breath meter), shuffle along the ledge while a jailer patrols above, climb the shaft. Firoz holds Azar's shoulder and follows; Azar moves slower with him.

*Firoz's cell is locked.* The jailers hang their keys on a peg by the stair door, in the lamp's light.
> **Azar:** *(under his breath, at the locked grate)* "Locked. The jailers hang their keys by the stair door."

*Unlocked, Firoz gets up out of the water and reaches for Azar.*
> **Firoz:** *(quietly)* "Your shoulder, child. Walk, don't run. I'll keep up."

*Into the water: Azar tows him through the overflow channel, Firoz holding his belt (slower, and the breath goes faster).*
> **Firoz:** *(quietly)* "Water. I dug this channel; I know every stone of it. I'll hold your belt. Breathe deep, and don't stop for me."

*In the cistern, Azar takes the ledge; Firoz swims along the wall under it.*
> **Firoz:** *(treading water, quietly)* "A ledge? Not for these hands. I'll go along the wall, under it, in the water. Wait for me at the far end."
> **Firoz:** *(reaching up, as Azar pulls him into the niche)* "Here. Your hand, child."

*At the foot of the shaft.*
> **Firoz:** "There's a rope on the well up top, if the dyers still draw water. Climb. Pull me up after."

*Azar winds him up on the well's windlass (it creaks: the watchman may wake).*
> **Firoz:** *(breathing hard)* "Air. Real air. Indigo and wet wool... I would know this yard blind."
> **Azar:** *(at the gate, if Firoz isn't with him)* "Not without Firoz."

*This is the escape route used every time Azar is caught for the rest of the game.*

5. **Dawn on the rooftops.** They reach the loft as the sun comes up.

> **Nur:** "You brought him."
> **Firoz:** "And he brought me. Who are you, girl? You smell of glue and paper."
> **Nur:** "The one who's paying for all this."
> **Firoz:** "Hm. Then I hope your gold is clean."

*(The line plants the twist.)*

**Board:** **"Escape route: overflow channel"**, **"Firoz — safe at the loft."** The city's **heat rises**: in Day 2 there are wanted posters and extra patrols in the paper quarter.

---

## M3 — *The Servant's Thread* (Day 2, Afternoon)

*Morning at the loft. Firoz traces lines on the floor with his finger.*

> **Firoz:** "The passage starts in the old step-well by the Sun Gate, behind a door under the water. It ends behind the great mirror in the Moon Chamber. But you must see the chamber yourself before you go in blind. I can tell you what I built. Not what they changed."
> **Firoz:** "And remember this. The Moon Chamber's mirror is no ordinary mirror. Whisper in front of it and you are heard in the Hall of Echoes beneath. I built it so the king could hear his guards plotting. The king forgot. Kings always forget."
> **Azar:** "One more thing. How do I know it's the king?"
> **Firoz:** "Daulat Shah was bitten by a cobra as a boy. His left hand cannot open. If the man you see waves with his left hand, it is not Daulat Shah."

**Board:** pins **"Mirror whispers heard in hall below"**, **"Real king: left hand can't open."**

### Mission

1. Go to the palace **service gate**. Line up with other workers. Mir Bakhsh inspects them.

> **Mir Bakhsh:** "Hands. Show me your hands. Calluses... you've worked. Good. Name?"
> **Azar:** "Azar."
> **Mir Bakhsh:** "Azar. Lamps and linens, east wing. If you steal so much as a candle, I'll have your fingers. Go."

*Azar puts on the **servant's uniform** (white tunic, cloth over the lower face). **Disguise gameplay:** guards ignore Azar while Azar carries a tray, lamp or linen, walks, and stays in servant areas. Running, climbing or going into restricted areas without a task item raises suspicion.*

2. **Light the lamps** in the east wing (a set of tasks that gives cover while you scout).

3. **Scout the Moon Chamber.** Carry fresh linen in. A silver room, moon-shaped skylight, the great mirror on the wall. Look at the mirror's frame closely: a hairline seam. **Board pin: "Passage exit confirmed."**

4. **The Hall of Echoes.** On the way out, Azar passes below the chamber. Two voices. **Hide behind a pillar and listen:**

> **Wazir Haidar Jalal:** "Your men will not guard the Moon Chamber doors on the festival night, Kotwal. The Badshah's order."
> **Kotwal:** "The Badshah's order? Or yours, Wazir?"
> **Wazir:** "Does it matter? The king has enemies. If one of them reaches him on his birthday... that is the will of God. And then you will find the Ink Hand guilty, and you will hang every last one of them."
> **Kotwal:** "That's a lot to know before it happens."
> **Wazir:** "I know many things, Bhairav Singh. That is why I'm the Wazir and you are a man with a stick."

*The Kotwal leaves, angry. The Wazir stays and speaks to a hooded man:*
> **Wazir:** "Did the kite girl get the last of the gold?"
> **Hooded man:** "Through the moneylender, as always. She thinks it comes from merchants who love freedom."
> **Wazir:** *(laughs softly)* "Freedom is very expensive."

5. **Leave the palace** in disguise before the gates close at evening.

> **Azar:** *(walking out, under breath)* "Clean gold. Firoz was right."

**Board:** red thread from **"Wazir Haidar Jalal"** to **"Ink Hand gold."** New pin: **"Trap: the Wazir wants the king killed, then the rebels blamed."**

---

## M4 — *What Nur Didn't Know* (Day 2, Evening)

**A dialogue scene at the loft.** No combat. This is the emotional turn of the story.

> **Azar:** "Where did the gold come from, Nur?"
> **Nur:** "Donors. Merchants. People who hate the king."
> **Azar:** "One person who hates the king. The Wazir."
> **Nur:** *(she drops her spool of string)* "...No."
> **Azar:** "He wants the king dead on his birthday. Then he hangs every one of you for it and sits on the throne with clean hands."
> **Nur:** "Then we've been his puppets. All of us. I sent you here for him."
> **Firoz:** "Child, puppets don't get to know they are puppets. You do. That is the difference."
> **Nur:** "So what do we do? Walk away? Let the forty hang?"
> **Azar:** "No. The king still signs the executions. And the king still owes me a father."
> **Azar:** "We do it exactly as the Wazir wants. And when he comes to catch the assassin, he'll find out what that mirror does."
> **Firoz:** *(smiling for the first time)* "Ah. The whispering mirror. Daud would have liked this."
> **Nur:** "And the forty?"
> **Azar:** "When the palace burns with shouting, nobody will be watching the cells. That's your job."
> **Nur:** "...Then we both have work to do."

**Board:** final plan pinned. Thread: **Step-well door → passage → mirror → king → Wazir confesses at mirror → Kotwal hears.**

---

## M5 — *The Drowned Door* (Day 2, Night)

**Location:** the old step-well near the Sun Gate. A great carved pit of stairs going down into black water. Two guards on the rim.

> **Firoz:** *(over the shoulder, before Azar leaves)* "The door is on the seventh landing, under the water. It will not open while the well is full. There is a sluice wheel in the guardhouse. Turn it, and the water drops for a little while. Then it rises again."

### Mission

1. Sneak past the two rim guards. Snuff the torch by the guardhouse.
2. **Turn the sluice wheel** (hold E). It creaks loudly, so a guard comes to check. Hide, wait, or take him down quietly.
3. The water drains down the steps. Run down to the **seventh landing** before it rises again (timer: the water rising step by step).
4. Find the door: a stone with a mason's mark carved into it. **It's the same mark as on Azar's ring.**

> **Azar:** *(touching the mark)* "Abba."

5. Push the door open. A short way inside, a stone room with old tools and... bones, still lying where the water left them. **Azar stops.**

> **Azar:** *(very quietly)* "Three more days, you said."

6. Mark the way in, and get out before the water seals the door again. The door is now **known**. On Day 3 the Ink Hand lowers the water for Azar.

**Board:** **"Passage door — open."** Everything is set for the Weighing.

---

## M6 — *The Weighing Feast* (Day 3, Evening)

**Location:** the palace's great garden court, lanterns everywhere. Music, dancers, the giant golden scale. Azar is back in servant disguise (Mir Bakhsh's hiring list from M1 still stands).

> **Mir Bakhsh:** "You! Lamps-and-linens! Wine to the high table. Don't look at the Badshah. Nobody looks at the Badshah."

### Mission

1. **Serve wine** along the high table. The Wazir sits at the king's right hand.
2. **Watch the king.** He's weighed on the golden scale against gold coins; the crowd cheers. He raises his hand to wave... **his left hand, fully open.**

> **Azar:** *(under breath)* "Left hand. Open. It's not him."

3. **Follow the double** when he leaves early. In a side corridor, he takes off the heavy turban and rubs his face. He is just a tired potter in a king's clothes.

> **The Double:** *(to himself)* "Five more years of waving, and they promised my family a house. Five more years."

*Azar does not touch him. Pin on board: **"Feast king = double. Real king is in the Moon Chamber."***

4. **Overhear the Wazir** passing by with a captain:
> **Wazir:** "When the shouting starts tonight, the Hall of Echoes. Bring the Kotwal. I want him to see the rebel with his own eyes."

> **Azar:** "Good. Bring everyone."

5. **Slip out** at the end of the feast before the gates close.

---

## M7 — *The Moon Chamber* (Day 3, Night)

### Part 1: The passage

*At the step-well, the water is already falling. Nur waves from the guardhouse, hands on the sluice wheel.*

> **Nur:** "Go. I'll hold it as long as my arms last. Then I'm going for the cells."
> **Azar:** "Nur. After tonight, buy your kites with clean money."
> **Nur:** "After tonight, I'll make you one. Go!"

- Walk the passage. Pitch dark except a small lamp. Stone carvings line the walls: masons' marks. Daud's mark appears again and again.
- Water is rising behind Azar the whole way. Don't stop.
- At the end: a narrow stair up to the back of the great mirror.

### Part 2: The king

*Push the mirror. It swings silently. The Moon Chamber is lit only by the moon through the skylight. The real **Badshah Daulat Shah** sits awake on the edge of the bed, his left hand curled like a claw.*

> **King:** *(without turning)* "So the door still works. I wondered. I always wondered."
> **Azar:** "You built it to run away from your people."
> **King:** "I built it because I knew someone would come. Every king knows. Who sent you? My Wazir? My son? The rebels?"
> **Azar:** "A mason named Daud."
> **King:** *(he turns, confused)* "Daud? I don't... There were so many of them."
> **Azar:** "Every man who built your door. You drowned them in it."
> **King:** "Then you are a ghost, and I am already dead."

*Interaction: **E — Strike.** The king does not fight. Azar's hands. A short, quiet moment. The king falls back onto the silver sheets.*

> **Azar:** *(quietly)* "The door is finished, Abba."

### Part 3: The trap

*Running footsteps outside. The doors burst open. The Wazir, with four of his own guards.*

> **Wazir:** "Murderer! Guards, the Badshah has... *(he stops and smiles, seeing they're alone)* ...Oh. Good work. Truly. You cut faster than I hoped."
> **Azar:** *(Azar has stepped back in front of the mirror)* "You paid for this."
> **Wazir:** "Every coin. The Ink Hand thought freedom was cheap. In an hour the Kotwal will hang every one of them, and Sangarh will thank me for my grief."
> **Azar:** "And the forty in the cells?"
> **Wazir:** "Hanged at dawn. You'll watch, from the rope next to them. Take the assassin alive!"

*Below, in the **Hall of Echoes**, every word has come through the mirror. The Kotwal and twenty of his men heard it all.*

> **Kotwal:** *(shouting from the stairs, coming up)* "WAZIR HAIDAR JALAL!"

### Part 4: The fight and the fall

- The Wazir's four guards attack. Azar fights in the narrow room: use the moonlight, the bedposts, the curtains.
- The Kotwal's men pour in and seize the Wazir.

> **Wazir:** "Bhairav Singh, you fool, the assassin is right in front of you!"
> **Kotwal:** "I know. I heard. Every word, Wazir. The whole hall heard."
> **Kotwal:** *(turning to Azar, mace raised, then slowly lowering it)* "The king is dead, and the man who paid for it is in chains. I don't know what you are."
> **Azar:** "A mason's child."
> **Kotwal:** "Then go, mason's child. Before I remember my duty. The skylight. Now."

### Part 5: The escape

- Climb up through the moon skylight onto the palace domes.
- **Rooftop run:** bells ringing everywhere, archers coming onto the walls. Run along domes, jump between rooftops, across the city, back to the paper quarter.
- The sun rises behind Azar.

---

## Ending — *Dawn Over Sangarh*

*The pigeon loft at sunrise. Smoke from the palace. Bells everywhere. Below, in the streets, people are running and shouting the news.*

*Nur climbs onto the roof, out of breath, wet to the knees.*

> **Nur:** "The cells are open. All forty. The jailers ran when the bells started."
> **Azar:** "And the Wazir?"
> **Nur:** "The Kotwal is dragging him through the bazaar in chains. Half the city is following to throw fruit."
> **Firoz:** *(sitting on a crate, face turned to the sun)* "Can you see it, Azar? Tell me what you see."
> **Azar:** *(a long look over the rooftops)* "Red stone. Smoke. Pigeons. Kites going up already."
> **Firoz:** "Kites. Good. When children fly kites, a city is still alive."

*Nur hands Azar a small kite: indigo, with a mason's mark painted on it.*

> **Nur:** "I said I'd make you one."
> **Azar:** *(lets it go into the wind, watches it rise)*
> **Azar:** "Three days, Abba. You were right."

*The camera rises from the loft above the domes of Sangarh as the kite climbs into the morning sky.*

**ROOFTOP SHADE**

---

## Side quests

Five side quests. Each one gives something the main story actually uses. They don't change the story or the ending, but they make the main missions easier, safer, or reveal more of the world. All dialogue below is fixed.

### S1 — *Rooftop Eyes* (available Day 1 onward)

**Giver:** Chotu, leader of the kite children, at the loft.

> **Chotu:** "Oi! Masked one! That's our roof. You want to cross our rooftops, you beat us in a kite fight first."
> **Azar:** "And if I lose?"
> **Chotu:** "Then you give us your boots."

**Gameplay:** a rooftop race and kite fight. Run a rooftop course with climbing and jumps, reach the high water tank before Chotu's three fighters, and cut their kite strings with a cord.

> **Chotu:** *(after losing)* "...Fine. You're a roof person. Roof people help roof people."

**Reward:**
- **Rooftop shortcuts** marked with red cloth across the whole city.
- **Lookouts:** for the rest of the game, the children whistle when a patrol is near (an audio warning before guards see you).
- **Story value:** in the M7 escape, the children fill the sky with kites to block the archers' view. The rooftop run becomes much easier, and Chotu's voice shouts "Run, Shade!" from a roof.

### S2 — *Pigeon Post* (available after M3, Day 2 evening onward)

**Giver:** found on the journal board ("The Wazir's messages: how does he talk to the moneylender?").

> **Nur:** "The Wazir doesn't trust messengers. He trusts birds. Grey pigeons with black ribbons. They fly over my loft every evening."
> **Azar:** "Then let's borrow a few."

**Gameplay:** at the loft, catch the Wazir's grey pigeons as they land at a rooftop feeding spot nearby (sneak up silently, grab with E). Then reach the moneylender's balcony and steal his reply letters from his desk.

**Reward:**
- **The Wazir's letters**, in his own hand, about the gold and the plan.
- **Story value:** in M7, when the Kotwal arrives, Azar throws the letters at his feet.
> **Kotwal:** *(reading)* "His own seal. His own hand. Take him." 
  The Kotwal's men turn on the Wazir's guards immediately, so the fight in the Moon Chamber is only 2 guards instead of 4.

### S3 — *The Taster's Secret* (available after M3, Day 2 onward)

**Giver:** Bibi Zubaida, the royal food taster, met while Azar is disguised in the palace kitchens during M3.

> **Bibi Zubaida:** "You, with the linen. You hold yourself like a soldier, not a servant. Sit. I'm old and I see everything."
> **Azar:** "Then you see I'm busy."
> **Bibi Zubaida:** "My grandson Arif is in the step-well prison. For stealing bread. Bread! Bring him to me and I'll give you anything in my kitchen."

**Gameplay:** go back down to the step-well prison (sneak in through the dyers' yard shaft, the way you escaped) and bring Arif out through the overflow channel. If Azar is captured at any point before this quest, the quest can be finished during the prison escape instead, which saves a slot.

> **Bibi Zubaida:** *(holding Arif)* "...Here. Poppy and honey. Put it in the guards' water jars. They'll sleep like babies."

**Reward:**
- **Sleeping draught.** In M6, pour it into the water jars at the guard post outside the Moon Chamber wing.
- **Story value:** in M7, the hallway guards are asleep. The Wazir only has the guards he brings with him, and there's no alarm before the mirror scene.

### S4 — *The Forger's Seal* (available Day 1 onward)

**Giver:** Saeed, forger in the paper quarter.

> **Saeed:** "Palace papers? Ha! The new seal is in the Kotwal's office. Without it, my papers are as good as toilet paper."
> **Azar:** "Where's the office?"
> **Saeed:** "In the Kotwal's house. Next to the Kotwal. Who has a very big mace."

**Gameplay:** break into the Kotwal's house at evening while he eats. Copy the seal by pressing it into soft wax; don't steal it, or the city's heat rises. Here Azar can read the Kotwal's personal journal on his desk:
> *"The Wazir asks too many questions about the festival guard. I don't like it. I don't like him."*

**Reward:**
- **Palace papers:** Azar can walk through the inner palace gate during M3 and M6 instead of sneaking, and guards stop questioning the servant disguise.
- **Story value:** the Kotwal's journal shows that he already distrusts the Wazir. A board pin unlocks a new Azar line in M7: *"You never trusted him, Kotwal. I read your journal."*, and the Kotwal answers *"...Then you know I'm not his man."*

### S5 — *My Father's Chisel* (available after M2, Day 2 morning onward)

**Giver:** Firoz, at the loft.

> **Firoz:** "Your father had a friend, Hamid the carver. He wasn't on the work crew that last day. He was sick. He lived."
> **Azar:** "Hamid... he used to bring me sugar."
> **Firoz:** "He kept Daud's tools. And Daud kept his drawings with his tools."

**Gameplay:** find Hamid's workshop in the stone-cutters' quarter. It's been taken over by the Wazir's men, who are using it to store weapons for after the coup. Sneak in, avoid or take down three guards, and find the toolbox under the floor.

> **Hamid:** *(found hiding in the attic, coughing)* "Daud's little one... you have his eyes. Take it. Take it all. I'm too old to be brave."

**Reward:**
- **Daud's chisel and drawings.** The drawings show a **spy hole** in the passage next to the mirror.
- **Story value:**
  - In M5, a drawing shows a **shortcut** through the flooded section, so Azar has more time before the water rises.
  - In M7, through the spy hole, Azar sees the king and hears his voice before stepping through.
  - The chisel replaces Azar's dagger for the final strike on the king. The line changes to: *"Your stone, Abba. Your chisel. Your door."*
  - Emotional value: in the ending, Azar gives the chisel to Firoz, who holds it in both hands without speaking.

---

## Story flags summary (for the code)

| Flag | Set by | Used in |
|---|---|---|
| `firoz_rescued` | M2 | Unlocks Day 2 dialogue, S5, the passage |
| `passage_exit_seen` | M3 | M7 |
| `wazir_plot_known` | M3 | M4 |
| `passage_door_open` | M5 | M7 |
| `double_identified` | M6 | M7 king dialogue |
| `kite_kids` | S1 | Guard whistle warnings, M7 rooftop escape |
| `wazir_letters` | S2 | M7: fewer guards, Kotwal line |
| `sleep_draught` | S3 | M6 water jars, M7 empty hallway |
| `palace_papers` | S4 | M3/M6 gate access |
| `kotwal_journal` | S4 | M7 extra dialogue |
| `daud_chisel` | S5 | M5 shortcut, M7 spy hole, final line, ending |
| `times_caught` | prison | Wake-up line variety, lost slots |
