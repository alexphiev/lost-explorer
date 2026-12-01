# Wolves — gameplay design (draft for review, nothing built)

Goal: a real danger besides cold and falls that makes nights tense and **rewards knowing what to do**, without
ever feeling unfair or arcade-like. Wolves also tell the story: your brother avoids them, and his route shows it
(`docs/story.md` §9). This doc fixes the rules and numbers to build against.

## 1. Principles
1. **Readable before dangerous.** Every step of escalation is heard or seen before it can hurt you.
2. **Intuition works.** A player who has never read anything survives a first encounter by doing what a person
   would: don't run, get high, make light, shout, stand your ground.
3. **Never a death sentence.** Worst case is a heavy injury and a night up a tree. Losing the level comes from
   what follows (cold, exhaustion), not from one mistake.
4. **Plausible.** 3–5 wolves, curious more than aggressive, bolder only in the dark when you look weak.
5. **Few, rare, memorable.** At most one pack per level, one real encounter per night at most.

## 2. The pack
- 3–5 wolves, one **leader** (decides) and followers (keep formation, spread wide when circling).
- Territory: an area ~400 m across, marked in the world before any encounter: scat on stones, scratched ground,
  a deer carcass with ravens (the eagle/crow birds of the animal system). Seeing the marks once fills a journal
  line and a map pin: "Wolf sign".
- Active from dusk (20:00) to dawn (07:00). By day they sleep at a den; the territory is safe but marked.

## 3. Two numbers drive everything
**Boldness** (pack, 0..1): how close they dare come.
| Raises it | per | Lowers it | per |
|---|---|---|---|
| darkness (night) | +0.15 base | your fire (within 15 m) | blocks entry |
| you run | +0.25 while running | torch beam on a wolf | −0.4/s on that wolf |
| your health < 50 | +0.15 | a shout (key **Y**), facing them | −0.3, cooldown 8 s |
| you're inside their territory | +0.1 | you stand still facing them | −0.05/s |
| you are wounded and bleeding (recent fall) | +0.1 | you are up a tree / on a rock ≥ 2.5 m | they can't reach: stays, they wait |
| it's been a while without a reaction | +0.02/s | dawn | resets to 0, they leave |

**Scent** (where they think you are): they track by smell, from downwind. A wind direction (already visible in
the grass) decides where they come from. Crossing **water** (wading ≥ 10 m along a stream, or swimming) wipes
your scent: they lose you and go back to searching from your last known point.

## 4. Escalation (state machine of the pack)
| State | Trigger | What you notice | They do |
|---|---|---|---|
| **Roam** | night, you anywhere | distant howls (stereo, direction true) every few minutes | wander their territory |
| **Track** | your scent reaches them (downwind, < 600 m) | howls nearer; birds take off; a deer herd bolts past you | follow your scent trail at a walk |
| **Shadow** | < 120 m and boldness > 0.25 | a shape crossing the trail behind you, eyes in your torch, twigs snapping | keep pace out of the light, 40–80 m, both sides |
| **Circle** | < 50 m and boldness > 0.5 | growls, they show themselves, closing slowly | ring at 15–25 m, one tests from behind |
| **Charge** | boldness > 0.75 and you turn your back or run | a rush, the sound first | one wolf rushes to 3–5 m |
| **Attack** | charge reaches you *and* boldness > 0.9 | — | contact: −35 health, knocked down (the fall animation), then they back off to Circle |
| **Retreat** | boldness < 0.15, fire, dawn, scent lost | they melt away, a last howl further | back to Roam |

A charge that meets you **standing and facing** stops short (bluff) and drops boldness by 0.3: holding your
ground is the core skill, and it is the realistic one.

## 5. What you can do (verbs)
| Verb | Key | Effect | Cost |
|---|---|---|---|
| Stand your ground | stop, face them | bluffs fail, boldness slowly drops | time |
| Shout | **Y** | −0.3 boldness, interrupts a charge if facing | 8 s cooldown, a little energy |
| Torch | **T** (needs the torch, level 3) | beam pushes the wolf it touches back | battery (~15 min of use per level) |
| Fire | camp **C** with the fire steel | no wolf enters its light (15 m) | wood, a camp spot |
| Climb | existing | ≥ 2.5 m up a rock or tree: unreachable; they wait below, boldness frozen | you lose the night there if they stay |
| Water | existing | crossing water loses them | cold, current |
| Leave their territory | walk | boldness −0.1 outside it | a detour |
| Throw a stone / branch | later, if needed | −0.2 on the one hit | — |

## 6. Senses and information (half of the design is sound)
- **Howls** positioned in stereo, true direction, more frequent as they get closer.
- **Growls and steps** only within 40 m: if you hear them, they are close.
- **Eyes**: two small glints (lit like `NightGlow`) when a light falls on them, the only thing you see of a
  wolf in the dark beyond 20 m.
- **Animals as warnings**: deer herds bolting toward you, birds taking off at night (they never do otherwise).
- **Wind**: the grass already bends; a clearer cue may be needed (blowing seeds, leaves drifting).
- **Journal lines** at each first: first howl, first wolf sign, first shape.

## 7. The brother and the wolves
- His camps: big fire rings on rock ledges or by water, never in a hollow.
- His route skirts their territory: the marks are always on the *other* side of his traces.
- Level 5/6: wolf tracks circling his old camp, a burnt branch thrown, tracks leaving fast: he drove them off.
- When his traces stop being fake (story §11.5) it is near their territory: following him becomes the safe way.

## 8. Per level
| Level | Wolves |
|---|---|
| 1 | none; one far howl when the note is read (end screen) |
| 2 | howls at dusk, far, over the river: they exist |
| 3 | territory marks and a carcass in the scree; Track/Shadow if you are out after dark |
| 4 | none (thorns) or marks only |
| 5 | full escalation at night by the lakes; fire, torch, water all matter |
| 6 | they follow you before dawn; dawn ends it as his cabin's smoke appears |

## 9. Tech notes
- Wolf model: same low-poly approach as the deer (`game/world/Animals.tsx`), grey, lower and longer, a tail
  that tells the mood (down = wary, up = bold).
- Pack AI runs in the frame loop on refs (no setState), decisions at ~5 Hz.
- Pathing: straight lines with terrain checks are enough at their speed; they avoid water (except to follow).
- New keys: **Y** shout, **T** torch.
- Tests (by hand): a player who runs at the first growl gets a charge and is bluffed or hit once; a player who
  stands, shouts and climbs gets through without damage.

## 10. Decisions (author, Dec 2026)
1. Shout **Y**, torch **T** (both free today: the controls use ZQSD/WASD, Shift, Space, E, C, R, M, N).
2. Attack: −35 health and knocked down. OK.
3. Can wolves end a level on their own? **Open**, to decide later. Until then the rules below make a second
   attack impossible while you are down.
4. Level 1 ends with **one far howl** when the note is read (on the end screen, whatever the hour): the teaser.

## 11. Rules made precise (review of this draft)
**Boldness is one number for the pack, fear is per wolf.**
- Pack boldness `B = clamp(base + acc, 0, 1)`, decided by the leader.
  - `base` is recomputed from the situation: night 0.15, inside their territory +0.1, your health < 50 +0.15,
    hurt by a fall in the last 2 min +0.1, running +0.25 (only while running).
  - `acc` collects events and rates: impatience +0.02/s (capped at +0.3), standing still facing them −0.05/s,
    shout −0.3, a bluffed charge −0.3, an attack −0.4, torch beam on any wolf −0.1/s.
- Each wolf has a `fear` (0..1): the torch on it (+0.6/s) or a stone hitting it (+0.5) makes **that** wolf back
  off to 25 m until its fear decays (−0.2/s); the pack's state doesn't change.

**Transitions, all states covered**
| From | Condition | To |
|---|---|---|
| Roam | night, you inside territory + 200 m, your scent reaches them (downwind, < 600 m) | Track |
| Track | closer than 120 m and B > 0.25 | Shadow |
| Track | B ≤ 0.25 | follows but stops at 40 m and waits there |
| Shadow | closer than 50 m and B > 0.5 | Circle |
| Shadow | B ≤ 0.5 | keeps 40–80 m, out of the light |
| Circle | B > 0.75 and (you turn your back on the nearest wolf, or run) | Charge (by a wolf **in your view cone**, never from behind) |
| Circle | otherwise | feints: one comes to 8 m behind you and goes back (a sound cue, never contact) |
| Charge | you face it (within ±60° of the charging wolf) | bluff: stops at 3–5 m, B −0.3 → Circle (or Retreat if B < 0.15) |
| Charge | you don't face it and B > 0.9 | Attack |
| Charge | you don't face it and B ≤ 0.9 | stops at 3–5 m → Circle |
| Attack | — | −35 health, knocked down, B −0.4, **no charge for 20 s** → Circle |
| any | B < 0.15, dawn, fire within 15 m, scent lost | Retreat |
| Retreat | — | **no Track again for 10 real minutes** (at most one real encounter per night) → Roam |

**Climbing.** Up ≥ 2.5 m on a rock or tree they can't reach you: impatience stops (passive rates frozen) but
shout and torch still work; if B falls under 0.15 they retreat, otherwise they give up after 5 real minutes.

**Water.** They never enter water. Crossing a stream ≥ 3 m wide, or wading ≥ 10 m along one, loses your scent
(narrow streams don't). They search from your last known point for 2 minutes, then Retreat.

**Pathing.** Not straight lines: a coarse path on the map grid (the same easiest-path search as the GR, cliffs
and water excluded), recomputed once a second.

**Fire mid-encounter.** A camp can be pitched only while B < 0.5 (they keep their distance); wolves inside its
15 m step out. A burning branch taken from a fire acts as a torch (later).

**Level 6 dawn.** Time-based: they leave at 07:00. Arriving earlier at his cabin ends it too (his fire).

**Den by day.** Near their den by day they wake and shadow you at 80 m; never a charge by day.

**Testing.** The pack logic goes in `game/core/wolves.ts` (pure TS, no React/three) so it can be tested once
tests are allowed (AGENTS.md: none during the MVP); until then, the hand tests of §9.
