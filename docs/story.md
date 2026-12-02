# Story — volume 1: the search

Working title stays *Bearing*. This doc is the narrative and level-design reference; gameplay rules live in
`docs/redesign-3d-only.md`. Status: **v0 built end to end** (every level has its story beat, the volume can be
finished); what is built and how is in `docs/story-map.md`, each level's notes.

## 1. Premise

You are walking a long-distance trail (a GR) in the mountains. You don't say why. Your brother walked the same
trail a few weeks ago and never came back: he is officially *missing*.

At the end of level 1, in an abandoned house, you find the only thing he wrote: his last words, and his compass.
He is not lost. He left, and he asks not to be looked for. You decide to look anyway. From then on every level
follows the traces he left in the land, each a little fresher than the last, until you find him in a cabin he
built with his own hands. He won't come back with you. Volume 2 is the way home.

**Rules of the telling**
- **One written page in the whole game:** his message. Nothing else he writes is ever found (a person writing
  last words doesn't leave a diary behind).
- **He is never seen before the last scene.** He exists through physical traces only.
- **Very little text:** one intro line per level, short journal lines when you find something, the message, and
  the final exchange. The land tells the rest.
- Tone: quiet, adult, a little melancholic (*Firewatch*, *What Remains of Edith Finch*, *Into the Wild*). No
  villain, no twist for its own sake.

## 2. The six levels

Each level ends at a place he passed through, with one object of his that becomes useful in the next level.
The traces of him get **fresher** level after level: that is the real progress bar of the story.

| # | Level | Start | Arrival | His traces on the way | Freshness | Main object (useful next) |
|---|---|---|---|---|---|---|
| 1 | First Light | 08:30 | **Abandoned house** | almost none: the GR posts, a recent stove in the ruin | weeks | **His compass** (level 2) |
| 2 | Cold Water | 19:00 ×4 | Moored boat | his bait tin, a fishing line, fireflies over his landing spot | days | **Rope** (cliffs of level 3) |
| 3 | Broken Ridge | 12:00 | Shepherds' cave | cairns he rebuilt, an old piton, a cold fire ring in the cave | days | **Torch** (night of level 5) |
| 4 | Thornwood | 16:30 | Forester's cabin | a path cut through the thorns, a blazed tree, a saw left on a stump | a day | **Tent** (camp anywhere) |
| 5 | Long Lakes | 21:00 | Fishing hut | a lantern still burning, warm ashes | hours | **Binoculars** (spot his smoke in level 6) |
| 6 | Last Smoke | 05:30 ×4 | **His cabin** (handmade) | embers, boot prints in the dew, then smoke | now | — end of volume 1 |

The clue kinds of `game/core/goals.ts` already fit; their journal lines get rewritten as *his* traces
("Boot prints dried in the mud, his size, walking {dir}.").

## 3. Level 1 in detail: the prologue

**Intro line:** *"You follow the GR, as planned."* Nothing else. In the journal, a photo can be opened: two
brothers at the start of the same trail, years ago. Not explained.

**Two ways in, not one** (built): the GR does **not** lead to the house. It runs on (~3.6 km of switchbacks; the closure is 600–800 m from the start as the crow flies) to a
closure: a barrier and a board with the **missing-person notice** (his face, the text to read yourself: "last seen
on this trail, heading for the old farm house, off the path"), the trail being **closed for the search** (not a
rockfall: nothing falls on a ridge). The attentive player gets there sooner: on the stretch past the trail's closest
approach to the start, as far from the start as that allows (so it is walked past, not skipped by heading straight
for the house), one post's arrow lies in the grass, **cut clean with a knife** ("Someone wanted the trail to end
here"), and a line of his boot prints leaves the trail ~25 m away, then another every ~45 m, each pointing at the
next, to a hollow where the house stands (≥ 150 m from any trail point, ≥ 500 m from the start, out of sight from
the trail). Both players end at the same table; one knows he is missing before reading the note, the other learns
it from the note itself.

**No compass in level 1, so nothing says "north":** the journal and the cards say what you see, never a bearing.
The arrow on a post, a line of prints and a text on a board are the only directions. The notice has a **search area**: reading
it draws a dashed zone about 200 m round on the map (the house lies inside it, off its centre), so the map, and its
cone showing where you face, is how you find your way there. The player who followed his prints already knows.

**Reading:** a clue with a text on it (the notice, the initials carved on a post) shows a card at the bottom of the
screen when you stand within 2 m: what it is, apart, and the text whole on a paper, to read yourself.
The GR is drawn on the map between the posts you have found (also across a post you missed).

**On the way** (all optional, easy to miss):
- The GR posts (built): about 110 m apart, each arrow pointing straight at the next post (sooner where the trail bends); no painted marks on trees or rocks, they misled more than they helped. The stretches of the GR you have seen are drawn on the map. The cut arrow (built: where he left the trail).
- Initials carved on one post, his and yours, from that old hike.
- The **ruin** (built): a shepherd's hut by the GR, about a third of the way. By its cold hearth, a camping
  stove, recent, cold: someone slept here not long ago. Under it, the **fire steel** (side quest): from then on
  a camp with wood gets a fire; without it, "wood, but nothing to light it" and a colder, worse rest.

**The abandoned house:** a sleeping bag rolled up, a cleaned mess tin, the photo's twin pinned on the wall, his
compass on the table on top of a sheet of paper. The message:

> *If you're the one reading this: don't look for me. I'm not lost. I left.
> Go home. I mean it.*

**Your answer**, one journal line, then the level ends: *"No. Not this time."*

The completion screen opens with the campaign title for the first time.

## 4. Side quests (not needed to finish)

Two families only (no collectible pages):

**Survival and comfort**: useful at once, in the level.
- *Fire steel* (level 1, ruin): any camp can have a fire. Warmer nights, better rest, a light seen from afar.
- *Food*: wild apples in an old orchard by the ruin, mushrooms at forest edges, a trout in a pool. Raises the
  reserve, not only energy.
- *Blanket*, *water flask* (later levels): less cold, slower reserve wear.

**Observation**: nothing to pick up, only to notice.
- Wildlife: a deer at dawn, an eagle over the ridge, a marmot in the scree (rare, by hour and ecotope).
- Viewpoints: a summit with an orientation table that names the peaks and reveals a large part of the map.
- Remarkable places: the ruin, a waterfall, a lone summit tree.

## 5. End-of-level screen

```
Abandoned house reached — 37 min
Main            ✔ His compass
Side quests     ▣ Fire steel   ▢ Wild apples
Discoveries     ▣ Deer at dawn   ▢ Orientation table
Completion      72 %   (main 50 % + side quests 30 % + discoveries 20 %)
```

Missed items show as silhouettes: you know something was there, not where. Optional 1–3 stars.

## 6. The ending

Level 6 arrival: a cabin of logs and branches, a vegetable patch, smoke, a water barrel, tools hung neatly.
He is there. A short, quiet exchange (a few lines each, no choice tree). He is well, thin, calm. He won't come
back. Then the one decision of volume 1 (§12): **do you give him away or not**.

---

## 7. Review: ideas to make it sharper

Read back, the first draft was coherent but **passive**: the player collects traces and reaches places. These
ideas give the brother agency, give the player choices, and turn existing mechanics into story.

**Status after review with the author** (adopted ✅, to explore 🔍, parked ⏸):
| # | Idea | Status | Detailed in |
|---|---|---|---|
| 7.1 | The compass is set to a bearing | ✅ | §8 (level 2) |
| 7.2 | He covers his tracks | ✅ must be fair, never frustrating | §11 |
| 7.3 | Freshness as the progress bar | ✅ | §2 |
| — | Wolves at night: a real danger besides the search | ✅ new | §9 |
| — | Animated animals, for life and as clues | ✅ new | §10 |
| 7.4 | His dog | 🔍 open, decide once animals exist | §10.4 |
| 7.5 + 7.8 | Give him away or not | ✅ the ending's choice | §12 |
| 7.6 | The photo's spot found again in level 6 | ✅ | |
| 7.7 | The lantern left on for you | ✅ | |
| 7.9 | The season turns | ⏸ | |

### 7.1 The compass is set to a bearing ⭐
When you pick up his compass in level 1, its rotating bezel is **set to a bearing**: 47°. Nothing says what it
means. Level 2's whole mystery starts there: following 47° from the house's region leads to the river where his
boat waited. Later, each level's main object carries a similar unspoken hint (a knot tied at a length on the
rope, a torch battery taped with a date). The objects *are* the dialogue.
*Cost: low (a number on the compass HUD, level 2 laid out along that bearing).*

### 7.2 He covers his tracks ⭐
He doesn't want to be followed, and it shows. From level 3 on, some traces are **deliberately false**: boot prints
that go one way then stop on rock, a cairn kicked down, a GR arrow turned the wrong way. Retroactively, the
broken arrow of level 1 was **him**. Reading which traces are honest becomes the skill of the game (fresh vs.
staged: a staged fire has no ashes under the stones; real prints sink deeper going uphill).
*Cost: medium (a "decoy" flag on clues, a few visual tells).*

### 7.3 Freshness as the progress bar ⭐
Make the "his traces get fresher" idea tangible: ashes cold → lukewarm → embers → smoke; prints dry → damp →
water still seeping in. The player *feels* the gap closing without any UI. In level 6 you hear him (an axe in
the distance) before you see the smoke.
*Cost: low to medium (variants of existing props).*

### 7.4 His dog
In level 3 a thin dog comes out of the shepherds' cave: his. It follows you from then on, sometimes runs ahead
on his scent (a living clue), sometimes chases a hare the wrong way. In level 6 it runs to the cabin first: you
follow its barking. Emotional anchor, never a word of text, and it makes the ending land: the dog stays with him.
*Cost: high (an animated companion), the most engaging idea here.*

### 7.5 The radio: you could report him
Level 4's forester's cabin has a working radio. Mountain rescue is still calling for him on it ("…missing since
the 12th, anyone on the GR…"). You can answer and give his last known position, or switch it off. No lecture,
no immediate consequence, but volume 2 remembers (rescuers are or aren't looking for him; he knows who told).
*Cost: low (one choice, one saved flag).*

### 7.6 The return of the photo
The photo of the two brothers is taken at a recognisable spot. In level 6 you pass **that exact spot** (same
rock, same tree, older): the first hint he is near. Bookend between prologue and ending.
*Cost: low.*

### 7.7 He leaves something for you, not to you
In level 5 the lantern still burning isn't forgotten: he saw your fire the night before (level 4 → 5 continuity)
and **left the light on** so you wouldn't get lost in the lakes at night. Ambiguous: he wants you gone, but not
hurt. It recolours his message.
*Cost: none (a journal line and a placement).*

### 7.8 The ending has one gesture, not a dialogue tree
At the cabin you can do one thing before leaving: **give him back his compass**, or keep it. Keep it: volume 2
starts with it (you'll need it to get home). Give it back: you leave without one, harder, and he has a way to
find you if he changes his mind. A single silent choice, one line of his in reply. Optionally, staying the night
(campfire, the two of you, no words) unlocks only with the fire steel: the side quest of level 1 pays off in the
very last scene.
*Cost: low.*

### 7.9 The season turns
Real-time days are short in the game, but the levels can still show weeks passing: late summer in level 1,
first yellow birches in 4, frost at dawn in 6. Adds stakes (he means to winter up there) without one line.
*Cost: medium (palette and ground cover per level).*

### 7.10 Ideas kept for later
- A second walker on the GR in level 1 who says they saw "a man going down to the river". Breaks the solitude
  rule; only if playtests find level 1 too cryptic.
- Night levels lit only by your torch (after level 3).
- A cabin interior you can walk into at the end, every object in it telling something.

## 8. Level 2: following a bearing for real

Following a bearing on open ground is trivial: hold the heading, walk. Level 2 is built so that **the straight
line is never walkable for long**, and getting back onto it is the game. It also teaches real orienteering,
without a tutorial.

**Built (first pass):** the boat spot is chosen among the river banks 0.9–1.5 km away so that the straight
line from the start crosses the most varied obstacles (water, thickets, steep ground, bogs: variety weighs more
than count); the bezel is that line's bearing (level 2: 63°, line through bogs, eight water crossings, a
thicket). His traces lie on the line. The HUD compass shows the bezel when you haven't set a bearing of your own.

**The setup.** The compass found in level 1 shows its bezel set to a bearing (the number comes from level 2). Level 2 starts at the house's side of
the valley, the boat lies ~1.5 km away on that bearing, by the big river. The HUD compass strip now exists (it
was hidden in level 1) and marks the bezel's bearing.

**Obstacles across the line** (each forces a detour, then a way back to the bearing):
| Obstacle | What it asks | Technique it teaches |
|---|---|---|
| **Ravine** with a stream at the bottom | go round: find where it narrows, or climb down and up (rope not yet owned) | *detour and return*: count your paces or pick a landmark across, rejoin the line behind it |
| **Cliff band** on a slope | traverse to a gully, climb or scramble | *aim off*: aim to one side on purpose so you know which way to turn when you hit the river |
| **Fast river** (strong current, cold) | find a ford: where it widens and riffles; swimming drifts you downstream | *handrail*: follow the bank to the ford, then back up the other side |
| **Dense thicket / windthrow** (fallen trees, thorns) | slow, tiring (energy), or a long way round | choose: cost in energy vs. cost in time |
| **Bog** (lowland level) | ground that slows and chills, pools to avoid | read the vegetation: reeds and cotton grass = wet |
| **Lake** on the line | go round left or right | *back-bearing*: look back at the bearing's reverse to check you are on line again |
| **Dusk then night** (level starts 19:00 ×4) | visibility drops, the compass becomes the only reference | trust the needle, not the eyes |

**Fair design**
- Every obstacle is **visible before you hit it** (from a rise, through trees) so a detour is a choice, not a
  punishment.
- One **landmark on the line** after each obstacle (a lone pine, a big rock with a fisherman's cairn) to confirm
  you are back on it.
- The boat is **on the river**: missing the bearing by 100 m still brings you to the river, and the bank leads
  to it (the "catching feature" of orienteering). Aiming off is rewarded.
- His traces sit **on the line**, not beside it: the bait tin, then fireflies over the bank where he launched.

**Other levels can reuse it**: a bearing given by an object (a knot on the rope at a length = a distance; the
torch's last batteries dated = how many hours ahead he is).

## 9. Wolves

A real danger other than the cold and the falls. They make nights tense, give the fire steel and the torch a
purpose, and they say something about him: **he avoids them too**, and his choices of route show it.

### 9.1 Realism first
Wild wolves very rarely attack people; they avoid them. The game stays plausible: a **hungry pack late in the
season**, curious, then bolder in the dark if you look weak (alone, hurt, running, no fire). They test you before
they come close. Never a horde, never a monster: 3–5 animals.

### 9.2 Escalation (each step readable, each with a way out)
| Step | What you notice | Distance | What works |
|---|---|---|---|
| 1. Heard | howls at dusk, from a direction (stereo) | far | knowing where they are: stay away, change route, make camp early |
| 2. Followed | a shape crossing the trail behind you; twigs snapping; birds startled | 50–100 m | keep walking, **don't run**; head for open or rocky ground, water |
| 3. Circling | eyes reflecting your torch / fire; low growls; they keep pace on both sides | 15–40 m | stand tall and face them, **shout** (key), light, fire; back to a rock or tree |
| 4. Bluff charge | one rushes in and stops short | 5 m | hold your ground (don't turn and run): they break off |
| 5. Attack | only if you run, are hurt and alone, without light | contact | injury (big health loss), never instant death; climb a tree or rock, they wait below until dawn or until you make fire |

### 9.3 What keeps them away
- **Fire** at a camp (needs the fire steel, level 1 side quest): they won't come inside its light.
- **Light**: the torch (level 3 object) pushes them back while pointed at them; its battery runs down.
- **Height**: climb a rock or a tree (existing climbing); they can't follow.
- **Water**: crossing a river or wading a stretch breaks your scent; they lose you.
- **Noise and posture**: shout, stand still, face them. Running triggers the chase (predator instinct).
- **Wind**: they smell you from downwind. A wind indicator (grass and leaves bending already exist) tells you
  where they will come from.
- **Daylight**: they withdraw at dawn.

### 9.4 Wolves as a clue to the brother
- His old camps have **big fire rings** and are on rocks or by water: he knew about them.
- His route **goes round their territory** (marked by scat, scratched ground, a deer carcass). Following his
  route is safer: the trust between brothers, told through gameplay.
- In level 5 or 6, **wolf tracks around his camp, then leaving**: he drove them off the night before (fresh).
- After he misled you once (§11), the wolves are the reason you start trusting his route again.

### 9.5 Where
- Level 2: howls at dusk only (step 1). Introduction, no encounter.
- Level 3: tracks and scat in the scree; a carcass. Step 2 if you are out late.
- Level 5 (night, lakes): full escalation possible. Fire and torch matter.
- Level 6 (before dawn): the last stretch with them behind you; dawn ends it, his cabin's smoke appears.

### 9.6 Gameplay needs (to design in detail before building)
Pack AI (wander, follow by scent and wind, circle, charge, flee from fire/light/height), a "fear" value per wolf
vs. a "boldness" value of the pack (rises with night, your injuries, your running; falls with fire, light, noise,
height). Sound is half of it (howls, growls, steps) and must carry direction. A shout key. A way to see the
wind. Tests: a player who knows nothing must survive a first encounter by doing the intuitive things (don't run,
climb, make light).

## 10. Animals

Animated animals make the world alive and carry information without text.

### 10.1 Cast
| Animal | Where / when | Behaviour | What it tells |
|---|---|---|---|
| Red deer | forest edges, dawn and dusk | grazes, raises its head, bolts at 60 m | a fleeing herd = something coming (wolves) |
| Chamois / ibex | scree and cliffs | still on ledges, bounds away | a passable line up a rock face |
| Marmot | alpine meadows | whistles and dives into its burrow | you were seen; nothing more |
| Hare | meadows | zigzag sprint | life, and the dog's distraction (§10.4) |
| Birds (jay, crows) | woods | take off in alarm | someone passed here recently (the brother, or wolves) |
| Golden eagle | over ridges | circles | a summit / carcass nearby |
| Trout | pools | dart away | food (side quest) |
| Fireflies (exist) | water at night | drift | his landing spot (level 2) |
| Wolves | §9 | | |

### 10.2 Tech (low-poly, like the explorer)
Same approach as the player: a few boxes and wedges per animal, **procedural animation** (gait cycles, head and
tail motion computed in code, `game/world/poses.ts` style), no imported rigs. Each species: idle, walk, run,
alarm. Spawned near the player by ecotope and hour (like ground cover), despawned far away. Cheap: a handful at
a time.

**Built (first pass):** `game/world/Animals.tsx`. Red deer herds (2–4, sometimes a stag) spawn 130–260 m away
in meadows, edges and open woods, graze and wander, raise their heads and face you within ~70 m, bolt ~160 m
away within ~42 m (farther if you run), never into water; dropped beyond 340 m, at most 2 herds. Small birds
burst out of a tree crown 8–26 m away as you pass (likelier when you move fast), fly off and vanish after 7 s.

**Built (second pass, #73):** who is about depends on the hour. Deer mostly at dawn and dusk (fewer by day and
at night); rabbits by day in meadows and at edges (they hop); foxes, wild boars (a sow and piglets) and badgers at
night, dawn and dusk; a tawny owl heard at night, sometimes answered (sound only). At most 3 groups at a time; each
kind has its own distances to look up and to run, speed and flight (`KINDS` in `game/world/Animals.tsx`).

**Built (life and sky, part of #77):** stars at night; crickets at dusk and at night, frogs by the water; a
woodpecker and a buzzard's cry by day, and the buzzard circling high over you; animals' eyes shine in your torch beam
at night.

### 10.3 Order
Deer and birds first (most life for the effort, and they work as wolf warnings), then wolves, then the rest.

### 10.4 The dog (open)
**For**: an emotional anchor with no text; a living clue (sniffs his scent, runs ahead); a wolf alarm (growls
before you hear them); the ending lands harder (the dog chooses to stay with him). **Against**: a companion AI
that must never get stuck or annoy; it competes with the solitude of the game. **Decide** after deer and wolves
exist: if the animal tech feels good, try the dog in level 3.

## 11. Misleading traces, fairly

He wants not to be followed, so from level 3 on some traces are staged. Rules so it is clever, not unfair:
1. **Taught first.** The first fake is obvious once found: in level 3, boot prints end on a slab, and right
   there, a clean set goes back the other way. The journal says it plainly: *"He walked back in his own steps.
   He knows someone follows."* From then on, the player knows it can happen.
2. **Always a tell.** A staged trace has a physical tell the attentive player can read: a fake fire has no ash
   under the stones; prints walked backwards are deeper at the heel and spaced short; a turned GR arrow has
   fresh scratches on the post; a kicked cairn has stones without lichen on their tops.
3. **Never a dead end.** A wrong trace leads somewhere bounded (a dead-end gully, a lake shore) with a way to
   see the real route from there. It costs a few minutes, never the level.
4. **Never two in a row.** After a fake, the next trace is true.
5. **His reasons show.** Late in the game the fakes stop: near the wolves' territory he stops hiding his route
   (he wants you safe, §9.4). The player notices the change of heart without a word.
6. **Level 1's broken arrow**, in hindsight: it was him. The arrow lies in the grass with clean cut marks
   (a new tell, readable on a second playthrough).

## 12. The ending's choice: give him away or not

Two moments, one decision:
- **Level 4, the forester's cabin radio.** Mountain rescue is still calling for him ("…missing since the 12th…").
  You can answer and give his last known position, or switch it off. No immediate consequence shown.
- **Level 6, his cabin.** If you answered the radio, a helicopter is heard over the valley as you arrive: he
  understands. If you didn't, it's quiet. Either way he stays; what changes is **how you leave each other**
  (his last line, and whether he lets you stay the night by the fire: needs the fire steel).
- **The compass**: you can give it back or keep it. Volume 2 remembers both choices (rescuers looking for him or
  not; you go home with or without a compass).

No morality meter, no lecture: one radio, one gesture.

## 13. What to build first

Done: 1. level 1 house, note and compass (#54) · 2. ruin and fire steel (#54) · 3. completion screen (#54) ·
4. level 2 on the bearing (#55) · 5. deer and birds (#56) · 6. wolves designed (`docs/wolves.md`, #57), not built ·
7. **v0 of the whole volume** (one PR): his cabin and the ending (level 6), the first fake traces (levels 3–4), the
radio (level 4), objects carried over (`game/core/story.ts`), traces written as his and two cairns on the line
(level 2), the initials and the howl (level 1).

**v0 rules worth knowing** (decided while building, change freely):
- Objects carry over through the local save (`Progress.story.kept`): the level's main object when you win it, plus
  what you found (fire steel). Replaying an earlier level keeps what later levels gave.
- In campaign levels a fire needs the fire steel: missing it in level 1 means no fire until the end, and no night by
  his fire. Free valleys (`?seed=`) don't need it.
- Effects: rope = falls hurt half as much; torch = T, a spot light from the camera; tent = camps +0.2 quality and
  half the cold without a fire; binoculars = hold B (field of view 12°).
- The radio and the compass are questions on the end screen (asked again on a replay, the last answer is saved).
- The ending is told on the end screen, not played as a 3D scene.

**Next: see the "Suggested order (after v0)" in `docs/story-map.md`**, also in `docs/progress.md` → Next action.
