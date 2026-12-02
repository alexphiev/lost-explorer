# Story map — volume 1, level by level

A visual companion to `docs/story.md` (the story in prose) and `docs/wolves.md` (the wolves' rules). Each level
is a flowchart of what the player can do and find, branches included. Edit the charts directly: GitHub renders
Mermaid in Markdown, and so does any Mermaid preview in an editor.

## Legend

Every node is coloured by its state in the code (v0 of the whole volume, master after this PR):

```mermaid
flowchart LR
  B[Built and playable]:::built
  P[Partly built: works, but not as designed]:::partial
  D[Designed, not built]:::designed
  I[Idea, not decided]:::idea
  classDef built fill:#cfe9cf,stroke:#2e7d32,color:#1b3d1b
  classDef partial fill:#fdebc8,stroke:#c98a12,color:#4a3305
  classDef designed fill:#d6e4f5,stroke:#2f6db5,color:#12304f
  classDef idea fill:#eeeeee,stroke:#888,stroke-dasharray:4 3,color:#444
```

- Solid arrow: the way most players go. Dotted arrow `-.->`: optional, a branch, or something missed.
- **Built** = in the code (PRs #54–#58 and the v0 story PR), often as a first pass (see each level's notes). **Designed** = written in `docs/story.md` / `docs/wolves.md`,
  rules agreed. **Idea** = proposed, not decided.

## The whole volume

```mermaid
flowchart TD
  L1[1 First Light<br/>GR to his abandoned house]:::built --> |his compass| L2[2 Cold Water<br/>his bearing to the boat]:::built
  L2 --> |rope| L3[3 Broken Ridge<br/>shepherds' cave]:::built
  L3 --> |torch| L4[4 Thornwood<br/>forester's cabin]:::built
  L4 --> |tent| L5[5 Long Lakes<br/>fishing hut at night]:::built
  L5 --> |binoculars| L6[6 Last Smoke<br/>his handmade cabin]:::built
  L6 --> END[He won't come back.<br/>Volume 2: the way home]:::built

  L4 -.-> |radio: give his position?| CHOICE{Give him away?}:::built
  CHOICE -.-> |yes| HELI[Helicopter over his valley in 6]:::built
  CHOICE -.-> |no| QUIET[Quiet arrival in 6]:::built
  HELI --> L6
  QUIET --> L6
  L1 -.-> |fire steel, side quest| FIRE[Stay the night by his fire in 6]:::built
  FIRE -.-> L6

  classDef built fill:#cfe9cf,stroke:#2e7d32,color:#1b3d1b
  classDef partial fill:#fdebc8,stroke:#c98a12,color:#4a3305
  classDef designed fill:#d6e4f5,stroke:#2f6db5,color:#12304f
  classDef idea fill:#eeeeee,stroke:#888,stroke-dasharray:4 3,color:#444
```

**Threads across the levels**
| Thread | What | State |
|---|---|---|
| His traces get fresher | cold ashes → warm → embers → smoke, dry prints → wet | **v0**: told in the journal lines (days → a day → hours → now), props mostly generic |
| Objects carried over | compass, rope, torch, tent, binoculars useful in the next level | **v0** (`game/core/story.ts`): rope halves falls, T torch, tent warmer camps, hold B binoculars, fire steel needed for fires in 2–6 |
| He covers his tracks | staged traces from level 3, fair rules, they stop near the wolves | **v0**: one in level 3 (prints that stop), one in level 4 (a blaze too fresh), each tells on itself |
| Wolves | howls in 2, signs in 3, full nights in 5, chase in 6 | designed (`docs/wolves.md`), nothing built |
| Animals | deer herds, birds taking off | **built** (first pass, #56) |
| Completion | main 50 / side quests 30 / his traces 20 | **built** (#54) |
| Real time, an hour per level | 08:30, 19:00 ×4, 12:00, 16:30, 21:00, 05:30 ×4 | **built** (#52) |
| Seasons turning | late summer → frost | parked |

---

## Level 1 — First Light (prologue)

**Goal:** his abandoned house. **Start** 08:30, no limit, **no compass**. **Reward:** his compass.

```mermaid
flowchart TD
  S([08:30 start<br/>'You follow the GR, as planned']):::built --> GR[GR posts every ~110 m<br/>each arrow straight at the next post<br/>the GR drawn on the map once seen]:::built
  GR --> RUIN{Ruin by the trail<br/>a third of the way}:::built
  RUIN -.-> |detour| STEEL[His stove, cold, recent<br/>FIRE STEEL - side quest]:::built
  RUIN --> GR2[GR winds on, easiest ground]:::built
  STEEL -.-> GR2
  GR2 --> CUT{Post at ~60 %:<br/>arrow cut with a knife}:::built
  CUT --> |look around| PRINTS[His boot prints<br/>leave the trail]:::built
  PRINTS --> PRINTS2[More prints<br/>toward a hollow]:::built
  CUT -.-> |keep to the GR| END[GR end: closed for the search<br/>MISSING notice: his face]:::built
  END --> |'last seen near the old farm house'| HOUSE
  PRINTS2 --> HOUSE[Abandoned house<br/>hidden in a hollow]:::built
  HOUSE --> NOTE[His note: 'don't look for me'<br/>'No. Not this time.']:::built
  NOTE --> COMPASS[His compass<br/>bezel set to a bearing]:::built
  NOTE -.-> HOWL[A far howl<br/>end screen line]:::built
  COMPASS --> SCORE[Completion screen]:::built
  GR -.-> INIT[Initials carved on a post]:::built
  HOUSE -.-> PHOTO[Photo of the two brothers]:::partial
  STEEL -.-> CAMP[Camps with fire]:::built

  classDef built fill:#cfe9cf,stroke:#2e7d32,color:#1b3d1b
  classDef partial fill:#fdebc8,stroke:#c98a12,color:#4a3305
  classDef designed fill:#d6e4f5,stroke:#2f6db5,color:#12304f
  classDef idea fill:#eeeeee,stroke:#888,stroke-dasharray:4 3,color:#444
```

Notes: the photo is a blank print on the house wall (no image, no journal photo yet). The initials are a journal
line on the second post after you join the GR (counted as one of his traces); the howl is a line on the end screen.

## Level 2 — Cold Water

**Goal:** the moored boat. **Start** 19:00, time ×4 (dusk, then night), 40 min. **Reward:** rope.

```mermaid
flowchart TD
  S([19:00 start, golden hour<br/>'his compass, bezel set to 63°']):::built --> LINE[Follow the bearing<br/>compass shows his mark]:::built
  LINE --> OBS{Obstacles on the line<br/>bogs, 8 water crossings, a thicket}:::partial
  OBS --> |detour| BACK[Get back on the line]:::partial
  BACK -.-> MARK[Two fresh cairns on the line<br/>'he checked his line here']:::built
  OBS -.-> |swim| DRIFT[Current drifts you<br/>downstream]:::built
  LINE --> TIN[His bait tin]:::built
  TIN --> DUSK[Dusk: dark after ~15 real min]:::built
  DUSK --> FLIES[Fireflies over his landing spot<br/>only in the dark]:::built
  FLIES --> FLINE[His fishing line]:::built
  FLINE --> RIVER[The big river:<br/>the catching feature]:::built
  RIVER --> BOAT[The boat]:::built
  BOAT --> ROPE[Rope]:::built
  DUSK -.-> HOWLS[Wolves howl far away<br/>over the river]:::designed
  LINE -.-> DEER[Deer herds bolt]:::built

  classDef built fill:#cfe9cf,stroke:#2e7d32,color:#1b3d1b
  classDef partial fill:#fdebc8,stroke:#c98a12,color:#4a3305
  classDef designed fill:#d6e4f5,stroke:#2f6db5,color:#12304f
  classDef idea fill:#eeeeee,stroke:#888,stroke-dasharray:4 3,color:#444
```

Notes: obstacles are *chosen* (the boat spot is the one whose line crosses the most varied ground), not
*designed*: no ravine or cliff band crafted on the line yet. Two cairns stand on the line (≤ 30 m off it) to confirm
it, not one after *each* obstacle. Every trace is written as his; the boat is not his (his stake is empty), the rope
under the bench is.

## Level 3 — Broken Ridge

**Goal:** the shepherds' cave. **Start** 12:00, 40 min. **Reward:** torch.

```mermaid
flowchart TD
  S([12:00 start, high noon]):::built --> CAIRN1[Cairn on a ridge<br/>seen from far]:::built
  CAIRN1 --> CAIRN2[Second cairn]:::built
  CAIRN2 --> FAKE{His prints end on a slab}:::built
  FAKE --> |look closer| BACKSTEP[He walked back in his own steps<br/>'He knows someone follows']:::built
  BACKSTEP --> PITON[Rusty piton, old rope]:::built
  FAKE -.-> |follow blindly| DEADEND[Dead-end gully<br/>the real route seen from there]:::designed
  DEADEND -.-> PITON
  PITON -.-> CLIFF[Cliff band: the rope<br/>from level 2 to get down]:::partial
  PITON --> CAVE[Shepherds' cave<br/>his cold fire ring]:::built
  CAVE --> TORCH[Torch]:::built
  CAIRN2 -.-> WSIGN[Wolf sign: scat, carcass, ravens]:::designed
  CAVE -.-> DOG[His dog comes out of the cave]:::idea

  classDef built fill:#cfe9cf,stroke:#2e7d32,color:#1b3d1b
  classDef partial fill:#fdebc8,stroke:#c98a12,color:#4a3305
  classDef designed fill:#d6e4f5,stroke:#2f6db5,color:#12304f
  classDef idea fill:#eeeeee,stroke:#888,stroke-dasharray:4 3,color:#444
```

Notes (v0): the fake is a clue of its own ("Prints that stop"): nine prints walk off sideways onto a slab, the
journal line explains the tell and gives his real way. No dead-end gully is crafted. The rope is passive (falls hurt
half as much), no rappel and no cliff band laid on the route. The cave gives his head torch (T, levels 4–6).

## Level 4 — Thornwood

**Goal:** the forester's cabin. **Start** 16:30, 40 min. **Reward:** tent.

```mermaid
flowchart TD
  S([16:30 start, low sun in the thorns]):::built --> THORNS[Thorny scrub closes the easy ways<br/>slow, tiring]:::built
  THORNS --> BLAZE[Blazed tree: a forester's mark]:::built
  BLAZE --> CUTPATH[A path cut through the thorns]:::partial
  CUTPATH --> SAW[Rusted saw on a stump]:::built
  SAW --> CABIN[Forester's cabin]:::built
  CABIN --> RADIO{Radio: rescue still calling for him}:::built
  RADIO -.-> |answer, give his position| TOLD[You gave him away]:::built
  RADIO -.-> |switch it off| SILENT[You kept quiet]:::built
  CABIN --> TENT[Tent]:::built
  BLAZE -.-> FAKE2[A turned trace: fresh scratches<br/>on the blaze]:::built

  classDef built fill:#cfe9cf,stroke:#2e7d32,color:#1b3d1b
  classDef partial fill:#fdebc8,stroke:#c98a12,color:#4a3305
  classDef designed fill:#d6e4f5,stroke:#2f6db5,color:#12304f
  classDef idea fill:#eeeeee,stroke:#888,stroke-dasharray:4 3,color:#444
```

Notes (v0): the fake is "A blaze too fresh" (pale wood, chips at the foot), between a true blaze and his saw. The
radio is the end screen's question: answer and give his position, or switch it off (saved, read in level 6). The
cut path through the thorns exists only in the saw's journal line. The tent: camps +0.2 quality and half the cold
without a fire.

## Level 5 — Long Lakes

**Goal:** the fishing hut. **Start** 21:00 (blue hour, then night), 45 min. **Reward:** binoculars.

```mermaid
flowchart TD
  S([21:00 start, blue hour]):::built --> SHORE[Lakes decide the path]:::built
  SHORE --> BUOY[Net buoy in the grass]:::built
  BUOY --> LANTERN[A lantern still burning<br/>seen from far in the dark]:::built
  LANTERN --> LEFT['He left it on for you'<br/>he saw your fire last night]:::built
  LANTERN --> OAR[Broken oar in the reeds]:::built
  OAR --> HUT[Fishing hut, its lamp on]:::built
  HUT --> BINO[Binoculars]:::built
  SHORE -.-> WOLVES{Wolves: track, shadow, circle}:::designed
  WOLVES -.-> |fire, torch, water, climb, hold your ground| SAFE[They give up]:::designed
  WOLVES -.-> |run| HURT[Charged, maybe hurt]:::designed
  SHORE -.-> TRACKS[Wolf tracks round his old camp<br/>he drove them off]:::designed

  classDef built fill:#cfe9cf,stroke:#2e7d32,color:#1b3d1b
  classDef partial fill:#fdebc8,stroke:#c98a12,color:#4a3305
  classDef designed fill:#d6e4f5,stroke:#2f6db5,color:#12304f
  classDef idea fill:#eeeeee,stroke:#888,stroke-dasharray:4 3,color:#444
```

Notes (v0): the lantern's line says he left it on for you; the hut gives the binoculars (hold B). No wolves.

## Level 6 — Last Smoke (the ending)

**Goal:** his handmade cabin (built, v0). **Start** 05:30, time ×4 (toward dawn),
45 min.

```mermaid
flowchart TD
  S([05:30 start, dark]):::built --> PIT[Old fire ring]:::built
  PIT --> EMBERS[Embers still glowing<br/>fresh prints in the dew]:::built
  EMBERS -.-> CHASE[Wolves behind you<br/>until dawn or his fire]:::designed
  EMBERS --> PHOTO[The spot of the old photo]:::built
  PHOTO --> AXE[An axe heard in the distance]:::partial
  AXE --> SMOKE[Dawn: smoke from his cabin<br/>binoculars help]:::built
  SMOKE --> CABIN[His handmade cabin]:::built
  CABIN --> MEET[He is there. He won't come back]:::built
  MEET --> GIVE{His compass}:::built
  GIVE -.-> |give it back| GAVE[He can find you if he changes his mind]:::built
  GIVE -.-> |keep it| KEPT[Volume 2 starts with it]:::built
  MEET -.-> |fire steel found in level 1| NIGHT[Stay the night by the fire]:::built
  MEET --> V2([Volume 2]):::designed

  classDef built fill:#cfe9cf,stroke:#2e7d32,color:#1b3d1b
  classDef partial fill:#fdebc8,stroke:#c98a12,color:#4a3305
  classDef designed fill:#d6e4f5,stroke:#2f6db5,color:#12304f
  classDef idea fill:#eeeeee,stroke:#888,stroke-dasharray:4 3,color:#444
```

Notes (v0): the cabin (logs, sod roof, smoking chimney, garden, barrel, tools, fire ring) stands by running water,
1–1.25 km away; he sits on the step. Reaching it opens the ending on the end screen: the exchange, the helicopter
or the quiet (from the level 4 radio), the compass choice, the night by the fire if you carry the fire steel, then
"End of volume 1". The axe is a line of the photo spot's journal text, not a sound yet. Binoculars (hold B) help
spot the smoke.

---

## Scores: where to work first

My assessment, 1 (weak) to 5 (strong):
- **Maturity**: how much of the design is built and holds together in play.
- **Originality**: how much it stands out from "follow the clues to the goal".
- **Fun**: what playing it feels like now (not once fully built).

After the v0 story PR (every level has its story beat; nothing playtested yet, so Fun is a guess):

| Level | Maturity | Originality | Fun | Why | Priority |
|---|:-:|:-:|:-:|---|:-:|
| 1 First Light | 4 | 4 | 3 | Two ways in, the cut arrow, the initials, the note, the howl. ~3.6 km of GR can still drag; the ruin is the only detour. | 4 |
| 2 Cold Water | 3 | 4 | 3 | His bearing, two cairns on the line, every trace his, the rope. Obstacles are still picked, not crafted. | 3 |
| 3 Broken Ridge | 3 | 3 | 3 | The first fake trace exists and teaches the rule. No dead-end gully, the rope has no cliff band to earn it. | **2** |
| 4 Thornwood | 3 | 4 | 2 | The radio choice gives the volume its moral hook; the fake blaze. Thorns are still just slow. | 3 |
| 5 Long Lakes | 3 | 3 | 3 | "He left it on for you" and the torch at night. Without wolves it is still a walk round lakes. | 3 |
| 6 Last Smoke | 3 | 4 | 3 | The ending exists: smoke, his cabin, him on the step, the exchange, the two choices, the fire. Told on the end screen, not played in 3D. | **2** |

**Suggested order (after v0)**: playtest the whole volume first, then
1. **Level 6 in 3D**: the meeting as a scene (walk up, he stands, the lines as subtitles), the axe heard before the smoke.
2. **Level 3**: the dead-end gully and a cliff band on the route that the rope gets you down (a real rappel).
3. **Wolves** (`docs/wolves.md`): levels 5 and 6 first.
4. **Level 2**: a crafted obstacle (ravine) and a landmark after each.
5. **Level 1**: the photo in the journal; a second detour.

<details><summary>Before the v0 story PR</summary>

| Level | Maturity | Originality | Fun | Why | Priority |
|---|:-:|:-:|:-:|---|:-:|
| 1 First Light | 4 | 4 | 3 | Two ways in, the cut arrow, the note: strong. But ~3.6 km of GR with posts can drag; the ruin is the only detour. | 4 |
| 2 Cold Water | 3 | 4 | 3 | Following his bearing is a real idea; obstacles are picked, not crafted, and nothing confirms you are back on line. Dusk and fireflies work. | 3 |
| 3 Broken Ridge | 2 | 2 | 3 | Still generic cairns → piton → cave. The first fake trace (the best story beat after level 1) isn't built. Climbing is fun on its own. | **2** |
| 4 Thornwood | 2 | 2 | 2 | Thorns slow you, that's all; the radio choice (the moral hook of the volume) isn't built. | **2** |
| 5 Long Lakes | 2 | 3 | 3 | Night and lights are atmospheric, but without wolves, torch or "he left it on for you" it's a walk round lakes. | 3 |
| 6 Last Smoke | 1 | 4 | 2 | The ending is the payoff of everything, and in the code it still ends at a village. | **1** |

**Suggested order**
1. **Level 6 ending**: his cabin as the goal, the meeting, the compass gesture, the fire night (uses level 1's
   fire steel). Without it the story has no end.
2. **Level 3**: the first misleading trace and its fair "tell", and the rope from level 2 on the cliff band.
3. **Level 4**: the radio and its choice (and the helicopter it causes in 6).
4. **Objects carried over** between levels (compass, rope, torch, tent, binoculars): small, unlocks 2→6.
5. **Level 2**: a landmark after each obstacle; his traces written as his.
6. **Wolves** (`docs/wolves.md`): after 3, 4 and 6 have their story beats.
7. **Level 1**: a second detour (initials on a post, the photo in the journal), and the far howl.

</details>
