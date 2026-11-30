# Story — volume 1: the search

Working title stays *Bearing*. This doc is the narrative and level-design reference; gameplay rules live in
`docs/redesign-3d-only.md`. Status: **draft, nothing built yet**.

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

**On the way** (all optional, easy to miss):
- The GR posts and painted marks (built), one arrow snapped off (built).
- Initials carved on one post, his and yours, from that old hike.
- The **ruin**: a camping stove, recent, cold. Someone slept here not long ago. The **fire steel** is in the
  ruin's hearth (side quest).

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
back. Volume 1 ends on you leaving alone, or staying the night (see §7.8).

---

## 7. Review: ideas to make it sharper

Read back, the draft is coherent but **passive**: the player collects traces and reaches places. These ideas
give the brother agency, give the player choices, and turn existing mechanics into story. Ranked by impact for
the effort.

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

## 8. What to build first (proposal)

1. Level 1 arrival becomes the abandoned house (new goal kind `house`), with the message and the compass. The
   compass HUD strip is hidden in level 1 and given at its end.
2. The ruin and its fire steel; fire at camps only with the fire steel.
3. The end-of-level completion screen.
4. Then 7.1 (compass bearing) and 7.3 (freshness) while laying out level 2.
