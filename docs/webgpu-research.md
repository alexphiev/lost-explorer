# WebGPU research (Nov 2026): what's feasible, what's smooth

Desk research only (forum threads, user benchmarks). Evidence is mostly anecdotal: treat numbers as orders of magnitude, not guarantees.

## Findings

1. **WebGPURenderer is not faster by itself.** Maintainers and users agree: same draw calls ≈ same or slower. r183 report (4,000 meshes, RTX 4090 laptop): CPU in `render()` 9.7 ms vs 4.5 ms for WebGLRenderer, cold first frame 167 ms vs 32 ms; `forceWebGL` is no better (343 ms). Suspected cause: per-object uniform/bind-group cost (three.js issue #30560). 20,000 non-instanced cubes: ~15 fps vs ~60 fps in WebGL.
2. **Instancing is the way out.** Plant benchmark (r186, RTX 5070 Ti): 1k and 10k instances of a 6k-triangle plant hold 60 fps on WebGL, WebGPU and forced WebGL2; 100k instances (≈600 M triangles) fall to ~20 fps on all three. So triangle throughput is equal; the WebGPU penalty is on draw/object count, not on instances. `BatchedMesh` costs ~1,000 render calls natively on WebGPU vs 1 on WebGL at 1k items: avoid it.
3. **Budgets quoted by practitioners:** ~100 draw calls on mobile, a few hundred to low thousands on desktop. Shadow maps 512–1024 on mobile, 1024–2048 desktop; CSM 2 cascades mobile, 4 desktop. Cap DPR at 2 (or lower); half-resolution post effects can nearly double fps when fill-bound.
4. **Compute shaders (TSL `instancedArray`) are WebGPU-only**: no fallback on WebGL2. GPU-driven culling or grass is possible but would make the fallback path look different. Author of a forest demo found custom per-tree culling gave 15 → 60 fps on an older iPhone only when the view sees a small part of the forest; for fast camera sweeps, native frustum culling was better.
5. **Shader compile stutter cannot be fully removed on the web.** Warm up every material (render once off-screen / `compileAsync`) behind the loading screen; browsers cache shaders so test cold starts by clearing the cache.
6. **Support:** Chrome/Edge desktop and Android 12+ (Qualcomm/ARM), Safari 26 (macOS/iOS), Firefox Windows 141+ and Apple-silicon macOS 145+. Firefox Android, Linux and Intel Macs are not shipped yet. No usage-share figure found: check caniuse. The `forceWebGL` fallback stays mandatory.
7. **No quality-tier tooling in three.js core.** R3F `PerformanceMonitor` (DPR up/down) exists; everything else (tiers, hysteresis, lock after a drop) is hand-rolled.

## What this means for Bearing

- Our vegetation is already chunked instanced layers (chunks 500 m, LODs), the right shape. The risk is the **count of draw calls / render items** (layers × chunks × tiers, shadow pass counted again), not the 71k trees.
- Not verified: our real draw-call count, cold first-frame time, fps on integrated GPU or phone. One measurement is needed on the user's machine, not guesses.

## Proposed next steps (in this order)

1. Debug overlay (`?debug=1`): `renderer.info` draw calls, triangles, frame CPU ms, first-frame time. Gives the real numbers with no headless run.
2. Material warm-up on the loading screen (`compileAsync`) so nothing compiles mid-walk.
3. Quality tiers (auto, with hysteresis): DPR 0.75–1.5, shadow map 1024/2048, cascade count, tree/grass radii (NEAR 300 / FAR 850), bloom on/off. Persist the choice.
4. Cut draw calls if step 1 shows too many: fewer layers per chunk, merge small species, shadows only for near trees.
5. Only if still needed: compute-based culling for grass (WebGPU only, fallback keeps the CPU path).

## Sources

- https://discourse.threejs.org/t/webgpurenderer-2x-slower-cpu-and-5-10x-slower-first-frame-than-webglrenderer-on-many-mesh-scenes-r183-same-on-both-backends/91904
- https://discourse.threejs.org/t/three-js-plant-instancing-benchmark-240-desktop-samples-csv-json-and-a-standalone-harness/95719
- https://discourse.threejs.org/t/procedural-instanced-forest-high-performance-real-trees/88610
- https://discourse.threejs.org/t/webgpu-significant-performance-drop-and-shadow-quality-regression-in-r182-vs-webgl-r170/89322
- https://web.dev/blog/webgpu-supported-major-browsers
- https://www.utsubo.com/blog/threejs-best-practices-100-tips
- https://r3f.docs.pmnd.rs/advanced/scaling-performance
