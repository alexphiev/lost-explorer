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
| 1 | none (one far howl at the very end, from the house, as night falls? only if the player stays late) |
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

## 10. Open questions for the author
1. Shout key **Y**, torch **T**: fine?
2. Attack damage −35 and "knocked down": too harsh or not enough?
3. Should wolves be able to end a level (a second attack while still down)? Proposal: no.
4. Level 1 far howl at night: keep as a teaser or keep level 1 wolf-free?
