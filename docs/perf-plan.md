# Performance plan (later)

**Status:** not urgent. The author's machine holds 60 fps (vsync cap), so there is headroom we can't see. These
are the moves to make when a slower machine, a phone or new content (wolves, more animals) needs it. Background
research: `docs/webgpu-research.md`. Measured in headless tests: ~270–330 draw calls and 3–4 M triangles per
frame on wide views.

Principle: trade **loading time** for **in-level frame rate**. Anything that can be computed once (at load, or
offline for the 6 fixed levels) shouldn't be recomputed every frame.

## 0. Measure first (small)
Debug toggles behind `?debug=1` to switch off, one at a time, and watch the readout (bottom left):
shadows, ground cover (grass/flowers), far trees, animals, water, fog, the hill-shadow texture. Also enable
WebGPU timestamp queries (`trackTimestamp`) to split GPU time from CPU time. Decide the next step from numbers.

## 1. Baked static shadows (likely the biggest win)
Today the shadow pass redraws the terrain and every tree within ~90 m each frame. In real time the sun barely
moves during a level, so: bake the shadows of static things (terrain, trees, rocks, buildings) into a texture
(like the hill-shadow texture, finer, around the player, refreshed when the player has moved ~50 m or the sun
~1°), and keep a small real-time shadow map only for the player and animals.

## 2. Impostors for far trees
Most triangles are trees. Beyond ~300 m a tree is a few pixels: replace it with a camera-facing quad (or an
8-angle impostor) whose image is rendered once per species at load. Expected: triangles / 3–4, invisible in
the haze.

## 3. Lighter terrain geometry (simple, no visual change)
Terrain chunks are non-indexed (three vertices per triangle). With the flat-shaded material the facets come from
derivatives in the shader, so shared, indexed vertices look identical: ~6× fewer vertices processed, much less
GPU memory, same picture.

## 4. Fewer draw calls (~300 today)
- Far vegetation: one mesh per chunk for all species (merged geometry, colour per instance) instead of one per
  species per chunk.
- Animals: each deer is ~15 meshes; merge into one skinned-free mesh per pose part, or one instanced herd.
- Small props (GR marks, clue props): merge per level at load.

## 5. Adaptive resolution
Lower the internal resolution (DPR 1.5 → 1 → 0.75) when the frame time stays above budget, raise it back when it
recovers, with hysteresis. Nearly invisible, often the largest win on high-DPI laptops. A quality setting can
pin it.

## 6. Prebuilt levels (loading time, not fps)
The 6 campaign levels are deterministic: generate terrain heights, flora instances, the ecotope grid and hill
shadows offline (a build script) and ship them as compressed binary files. Load time drops from 1–3 s of
generation per level to a download; it also frees time for heavier precomputation (ambient occlusion baked into
terrain colours, finer baked shadows).

## Other small ones
- Shrink the far vegetation radius (850 m) with slightly denser haze on low tiers.
- Ground cover rebuild (every 60 m walked) in a worker, to avoid a CPU spike.
- Reuse geometries/materials everywhere (done for animals in #56).
