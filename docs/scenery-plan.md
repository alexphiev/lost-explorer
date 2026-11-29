# Scenery realism plan

Status: agreed with the user on 2026-11-29. I run it on my own, one PR per block, until the result is satisfying. An automatic resume is scheduled after each credit reset (01:31 Paris).

## Goal
Go from "an empty map sprinkled with a few objects" to a believable low-poly landscape. Every element grows where nature would put it, in groups, with transitions between zones, and with 5–10× the current density at 60 fps on a mid laptop. The style stays low-poly with vertex colours, made rich and dense; no photorealism.

## Steps (one PR each, in order)
1. **Performance base**:
   - Trees, rocks and bushes are built per 250 m chunk as instanced meshes, so off-screen chunks are culled.
   - Level of detail: full meshes near the player, simple meshes in the middle distance, and nothing beyond (the fog hides it).
   - A density budget per layer.
2. **Ecotope map** (`game/core/ecology.ts`, pure TypeScript):
   - Each place gets an ecotope from height, slope, moisture, aspect (sunny or shaded side), curvature (hollow or ridge) and distance to water.
   - Ecotopes: conifer forest, beech wood, birch wood, forest edge, flower meadow, alpine grass, scree, rock outcrop, riverside, bog, scrub.
   - A debug overlay on the map shows them.
3. **Natural placement**:
   - Cluster processes: stands of trees, clearings, edges thick with shrubs, isolated trees, patches of a single flower, boulder fields.
   - Mixed ages, dead trees.
   - Relations between elements: ferns and mushrooms in the shade, moss on wet rocks, scree under cliffs, pebbles and reeds on banks.
4. **Variety**:
   - New species: spruce, fir, pine, larch, birch, oak, beech, juniper, hazel, bramble.
   - Rock types: slabs, boulders, scree, outcrops.
   - Several grasses and flowers; 4–6 variants per species.
   - Per-instance lean, proportions and hue.
5. **Ground**:
   - Terrain colour follows the ecotope: needles, earth, rock, scree, gravel and sand on banks, moss.
   - Darker ground under the trees.
6. **Set pieces and atmosphere**:
   - Erratic boulders, remarkable trees.
   - Human traces: low stone walls, a ruined shepherd's hut, a woodpile, old fences.
   - Valley mist in the morning.

## Rules
- Same seed, same world: one seeded RNG per layer.
- No allocation in the frame loop.
- Verify with `npm run build` only, plus a few Node checks of counts and timings.
- Log progress in `docs/progress.md` under "Scenery".
