# Story map — volume 1, level by level

A visual companion to `docs/story.md` (the story in prose) and `docs/wolves.md` (the wolves' rules). Each level
is a flowchart of what the player can do and find, branches included. Edit the charts directly: GitHub renders
Mermaid in Markdown, and so does any Mermaid preview in an editor.

## Legend

Every node is coloured by its state in the code (as of this PR's branch, stacked on #54–#57):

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
- **Built** = in the code (PRs #54–#58, master). **Designed** = written in `docs/story.md` / `docs/wolves.md`,
  rules agreed. **Idea** = proposed, not decided.

## The whole volume

```mermaid
flowchart TD
  L1[1 First Light<br/>GR to his abandoned house]:::built --> |his compass| L2[2 Cold Water<br/>his bearing to the boat]:::partial
  L2 --> |rope| L3[3 Broken Ridge<br/>shepherds' cave]:::partial
  L3 --> |torch| L4[4 Thornwood<br/>forester's cabin]:::partial
  L4 --> |tent| L5[5 Long Lakes<br/>fishing hut at night]:::partial
  L5 --> |binoculars| L6[6 Last Smoke<br/>his handmade cabin]:::designed
  L6 --> END[He won't come back.<br/>Volume 2: the way home]:::designed

  L4 -.-> |radio: give his position?| CHOICE{Give him away?}:::designed
  CHOICE -.-> |yes| HELI[Helicopter over his valley in 6]:::designed
  CHOICE -.-> |no| QUIET[Quiet arrival in 6]:::designed
  HELI --> L6
  QUIET --> L6
  L1 -.-> |fire steel, side quest| FIRE[Stay the night by his fire in 6]:::designed
  FIRE -.-> L6

  classDef built fill:#cfe9cf,stroke:#2e7d32,color:#1b3d1b
  classDef partial fill:#fdebc8,stroke:#c98a12,color:#4a3305
  classDef designed fill:#d6e4f5,stroke:#2f6db5,color:#12304f
  classDef idea fill:#eeeeee,stroke:#888,stroke-dasharray:4 3,color:#444
```

**Threads across the levels**
| Thread | What | State |
|---|---|---|
| His traces get fresher | cold ashes → warm → embers → smoke, dry prints → wet | designed (props not built) |
| Objects carried over | compass, rope, torch, tent, binoculars useful in the next level | designed (items stay within a level today) |
| He covers his tracks | staged traces from level 3, fair rules, they stop near the wolves | designed |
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
  S([08:30 start<br/>'You follow the GR, as planned']):::built --> GR[GR posts every ~88 m<br/>painted marks between]:::built
  GR --> RUIN{Ruin by the trail<br/>a third of the way}:::built
  RUIN -.-> |detour| STEEL[His stove, cold, recent<br/>FIRE STEEL - side quest]:::built
  RUIN --> GR2[GR winds on, easiest ground]:::built
  STEEL -.-> GR2
  GR2 --> CUT{Post at ~60 %:<br/>arrow cut with a knife}:::built
  CUT --> |look around| PRINTS[His boot prints<br/>leave the trail]:::built
  PRINTS --> PRINTS2[More prints<br/>toward a hollow]:::built
  CUT -.-> |keep to the GR| END[GR end: rockfall, barrier<br/>MISSING notice: his face]:::built
  END --> |'last seen near the old farm house'| HOUSE
  PRINTS2 --> HOUSE[Abandoned house<br/>hidden in a hollow]:::built
  HOUSE --> NOTE[His note: 'don't look for me'<br/>'No. Not this time.']:::built
  NOTE --> COMPASS[His compass<br/>bezel set to a bearing]:::built
  NOTE -.-> HOWL[A far howl]:::designed
  COMPASS --> SCORE[Completion screen]:::built
  GR -.-> INIT[Initials carved on a post]:::designed
  HOUSE -.-> PHOTO[Photo of the two brothers]:::partial
  STEEL -.-> CAMP[Camps with fire]:::built

  classDef built fill:#cfe9cf,stroke:#2e7d32,color:#1b3d1b
  classDef partial fill:#fdebc8,stroke:#c98a12,color:#4a3305
  classDef designed fill:#d6e4f5,stroke:#2f6db5,color:#12304f
  classDef idea fill:#eeeeee,stroke:#888,stroke-dasharray:4 3,color:#444
```

Notes: the photo is a blank print on the house wall (no image, no journal photo yet). The intro line exists;
the photo in the journal does not.

## Level 2 — Cold Water

**Goal:** the moored boat. **Start** 19:00, time ×4 (dusk, then night), 40 min. **Reward:** rope.

```mermaid
flowchart TD
  S([19:00 start, golden hour<br/>'his compass, bezel set to 63°']):::built --> LINE[Follow the bearing<br/>compass shows his mark]:::built
  LINE --> OBS{Obstacles on the line<br/>bogs, 8 water crossings, a thicket}:::partial
  OBS --> |detour| BACK[Get back on the line]:::partial
  BACK -.-> MARK[A landmark on the line<br/>after each obstacle]:::designed
  OBS -.-> |swim| DRIFT[Current drifts you<br/>downstream]:::built
  LINE --> TIN[His bait tin]:::partial
  TIN --> DUSK[Dusk: dark after ~15 real min]:::built
  DUSK --> FLIES[Fireflies over his landing spot<br/>only in the dark]:::built
  FLIES --> FLINE[His fishing line]:::partial
  FLINE --> RIVER[The big river:<br/>the catching feature]:::built
  RIVER --> BOAT[The boat]:::built
  BOAT --> ROPE[Rope]:::designed
  DUSK -.-> HOWLS[Wolves howl far away<br/>over the river]:::designed
  LINE -.-> DEER[Deer herds bolt]:::built

  classDef built fill:#cfe9cf,stroke:#2e7d32,color:#1b3d1b
  classDef partial fill:#fdebc8,stroke:#c98a12,color:#4a3305
  classDef designed fill:#d6e4f5,stroke:#2f6db5,color:#12304f
  classDef idea fill:#eeeeee,stroke:#888,stroke-dasharray:4 3,color:#444
```

Notes: obstacles are *chosen* (the boat spot is the one whose line crosses the most varied ground), not
*designed*: no ravine or cliff band crafted on the line yet. The traces' journal lines are the generic ones
("a fishing line… someone came this way"), not written as *his*.

## Level 3 — Broken Ridge

**Goal:** the shepherds' cave. **Start** 12:00, 40 min. **Reward:** torch.

```mermaid
flowchart TD
  S([12:00 start, high noon]):::built --> CAIRN1[Cairn on a ridge<br/>seen from far]:::built
  CAIRN1 --> CAIRN2[Second cairn]:::built
  CAIRN2 --> FAKE{His prints end on a slab}:::designed
  FAKE --> |look closer| BACKSTEP[He walked back in his own steps<br/>'He knows someone follows']:::designed
  BACKSTEP --> PITON[Rusty piton, old rope]:::built
  FAKE -.-> |follow blindly| DEADEND[Dead-end gully<br/>the real route seen from there]:::designed
  DEADEND -.-> PITON
  PITON -.-> CLIFF[Cliff band: the rope<br/>from level 2 to get down]:::designed
  PITON --> CAVE[Shepherds' cave<br/>his cold fire ring]:::built
  CAVE --> TORCH[Torch]:::designed
  CAIRN2 -.-> WSIGN[Wolf sign: scat, carcass, ravens]:::designed
  CAVE -.-> DOG[His dog comes out of the cave]:::idea

  classDef built fill:#cfe9cf,stroke:#2e7d32,color:#1b3d1b
  classDef partial fill:#fdebc8,stroke:#c98a12,color:#4a3305
  classDef designed fill:#d6e4f5,stroke:#2f6db5,color:#12304f
  classDef idea fill:#eeeeee,stroke:#888,stroke-dasharray:4 3,color:#444
```

## Level 4 — Thornwood

**Goal:** the forester's cabin. **Start** 16:30, 40 min. **Reward:** tent.

```mermaid
flowchart TD
  S([16:30 start, low sun in the thorns]):::built --> THORNS[Thorny scrub closes the easy ways<br/>slow, tiring]:::built
  THORNS --> BLAZE[Blazed tree: a forester's mark]:::built
  BLAZE --> CUTPATH[A path cut through the thorns]:::designed
  CUTPATH --> SAW[Rusted saw on a stump]:::built
  SAW --> CABIN[Forester's cabin]:::built
  CABIN --> RADIO{Radio: rescue still calling for him}:::designed
  RADIO -.-> |answer, give his position| TOLD[You gave him away]:::designed
  RADIO -.-> |switch it off| SILENT[You kept quiet]:::designed
  CABIN --> TENT[Tent]:::designed
  BLAZE -.-> FAKE2[A turned trace: fresh scratches<br/>on the blaze]:::designed

  classDef built fill:#cfe9cf,stroke:#2e7d32,color:#1b3d1b
  classDef partial fill:#fdebc8,stroke:#c98a12,color:#4a3305
  classDef designed fill:#d6e4f5,stroke:#2f6db5,color:#12304f
  classDef idea fill:#eeeeee,stroke:#888,stroke-dasharray:4 3,color:#444
```

## Level 5 — Long Lakes

**Goal:** the fishing hut. **Start** 21:00 (blue hour, then night), 45 min. **Reward:** binoculars.

```mermaid
flowchart TD
  S([21:00 start, blue hour]):::built --> SHORE[Lakes decide the path]:::built
  SHORE --> BUOY[Net buoy in the grass]:::built
  BUOY --> LANTERN[A lantern still burning<br/>seen from far in the dark]:::built
  LANTERN --> LEFT['He left it on for you'<br/>he saw your fire last night]:::designed
  LANTERN --> OAR[Broken oar in the reeds]:::built
  OAR --> HUT[Fishing hut, its lamp on]:::built
  HUT --> BINO[Binoculars]:::designed
  SHORE -.-> WOLVES{Wolves: track, shadow, circle}:::designed
  WOLVES -.-> |fire, torch, water, climb, hold your ground| SAFE[They give up]:::designed
  WOLVES -.-> |run| HURT[Charged, maybe hurt]:::designed
  SHORE -.-> TRACKS[Wolf tracks round his old camp<br/>he drove them off]:::designed

  classDef built fill:#cfe9cf,stroke:#2e7d32,color:#1b3d1b
  classDef partial fill:#fdebc8,stroke:#c98a12,color:#4a3305
  classDef designed fill:#d6e4f5,stroke:#2f6db5,color:#12304f
  classDef idea fill:#eeeeee,stroke:#888,stroke-dasharray:4 3,color:#444
```

## Level 6 — Last Smoke (the ending)

**Goal (story):** his handmade cabin. **In the code today:** a village. **Start** 05:30, time ×4 (toward dawn),
45 min.

```mermaid
flowchart TD
  S([05:30 start, dark]):::built --> PIT[Old fire ring]:::built
  PIT --> EMBERS[Embers still glowing<br/>fresh prints in the dew]:::partial
  EMBERS -.-> CHASE[Wolves behind you<br/>until dawn or his fire]:::designed
  EMBERS --> PHOTO[The spot of the old photo]:::designed
  PHOTO --> AXE[An axe heard in the distance]:::designed
  AXE --> SMOKE[Dawn: smoke from his cabin<br/>binoculars help]:::partial
  SMOKE --> CABIN[His handmade cabin]:::designed
  CABIN --> MEET[He is there. He won't come back]:::designed
  MEET --> GIVE{His compass}:::designed
  GIVE -.-> |give it back| GAVE[He can find you if he changes his mind]:::designed
  GIVE -.-> |keep it| KEPT[Volume 2 starts with it]:::designed
  MEET -.-> |fire steel found in level 1| NIGHT[Stay the night by the fire]:::designed
  MEET --> V2([Volume 2]):::designed

  classDef built fill:#cfe9cf,stroke:#2e7d32,color:#1b3d1b
  classDef partial fill:#fdebc8,stroke:#c98a12,color:#4a3305
  classDef designed fill:#d6e4f5,stroke:#2f6db5,color:#12304f
  classDef idea fill:#eeeeee,stroke:#888,stroke-dasharray:4 3,color:#444
```

Notes: today the level ends at a village with smoke (the original rule): the embers clue is built, the smoke is
the village's, not his.

---

## Scores: where to work first

My assessment, 1 (weak) to 5 (strong):
- **Maturity**: how much of the design is built and holds together in play.
- **Originality**: how much it stands out from "follow the clues to the goal".
- **Fun**: what playing it feels like now (not once fully built).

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
